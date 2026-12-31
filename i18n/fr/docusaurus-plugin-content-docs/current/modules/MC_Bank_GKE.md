---
title: "Multi-Cluster Bank of Anthos on GKE"
description: "Référence de configuration pour déployer Multi-Cluster Bank of Anthos sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/MC_Bank_GKE.md @ 2ea88681 sha256:a04b4bb1268d -->

# Multi-Cluster Bank of Anthos sur GKE {#multi-cluster-bank-of-anthos-on-gke}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/MC_Bank_GKE.png" alt="Multi-Cluster Bank of Anthos on GKE" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce module déploie **Bank of Anthos**, la démo bancaire open source à microservices de Google, sur **plusieurs clusters GKE répartis dans plusieurs régions**, interconnectés pour former une plateforme applicative unique. C'est un module autonome et indépendant : il crée son propre VPC, chaque cluster GKE, les enregistre tous dans une **Gleet GKE**, les associe au sein d'un même **Cloud Service Mesh multi-primaire**, et les place derrière une **passerelle multi-cluster / un équilibreur de charge externe global** de sorte qu'une seule adresse publique dessert la région saine la plus proche.

Il est conçu comme une référence pédagogique pour l'architecture active-active et géo-redondante que les plateformes financières réglementées et de paiement mondial utilisent pour répondre aux exigences de haute disponibilité et de résidence des données. Il ne s'agit pas d'un système bancaire de production.

Ce guide se concentre sur les services Google Cloud exploités par le module ainsi que sur la manière de les explorer et de les piloter depuis la console Cloud et la ligne de commande, avec une attention particulière pour le travail **sur plusieurs clusters simultanément**.

---

## Ce que coûte Bank of Anthos sur RAD et comparaison {#what-bank-of-anthos-costs-on-rad-and-how-that-compares}

**Le déploiement de Multi-Cluster Bank of Anthos sur le module GKE de RAD coûte environ 24 $ US par mois dans votre propre projet, et RAD ne facture aucuns frais de module pour celui-ci.** Les mises à jour sont comprises dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars — consultez la section **Le suspendre gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | Gratuit (0 crédit) | Gratuit (0 crédit) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour une suppression ou un build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **24 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **51 crédits par jour**, soit environ 1 530 par mois (environ 153 $ US au prix de la recharge ; estimé d'après les prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console, et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD comprend les frais de gestion du cluster GKE (environ 73 $ US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas.

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, si bien qu'une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 GiB | 18 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ US s'il s'agit de votre unique cluster, sinon ~73 $ US |
| **Total** | **environ 24 $ US** |

### Comment se situe le comparatif {#how-it-compares}

- Bank of Anthos est la propre **architecture de référence** open source de Google pour une plateforme bancaire active-active et géo-redondante. Il ne s'agit pas d'un produit commercial, et il n'existe pas d'équivalent SaaS auquel le comparer.
- La véritable comparaison porte sur **la complexité opérationnelle, pas sur une facture mensuelle** : reproduire manuellement ce que ce module automatise (plusieurs clusters GKE répartis dans les régions, une Fleet, un service mesh multi-primaire et une passerelle multi-cluster) requiert de véritables compétences en Kubernetes multi-cluster et en réseaux inter-régions. Un serveur virtuel unique (même bien dimensionné) ne peut pas remplacer cette architecture, ce qui justifie de l'exécuter ici plutôt que sur une seule machine.
- Le coût sur RAD est d'environ 24 $ US par mois dans votre propre projet **sans aucun frais de module** : ce module existe pour enseigner le modèle et non pour vendre un déploiement, de sorte que RAD ne facture rien au-delà du coût d'infrastructure propre à Google.


### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Bank of Anthos s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour presque rien.** Cette méthode convient bien mieux à Bank of Anthos lorsque vous n'en avez besoin qu'occasionnellement (pour une évaluation, un environnement de démo, une charge de travail saisonnière ou intermittente) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, restera opérationnel après sa restauration. Par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — tout le projet et son contenu s'arrêtent tout simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachche son compte de facturation, puis vous invite à exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne facture plus jamais les frais de module. Pour Bank of Anthos, cela ne coûte rien : il n'y a pas de frais de module, et les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement).
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 153 $ US par mois nécessaires pour le maintenir en fonctionnement.**
  Déployez Bank of Anthos, utilisez-le un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec **Update** (Mettre à jour), et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez les frais de module qu'une seule fois, ainsi que le temps réel pendant lequel il a été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement.
  La restauration est admise de la même manière que la création d'un nouveau projet : le solde de vos crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier bac à sable auquel correspondent la plupart des évaluations). Google indique que la plupart des services sont à nouveau totalement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket n'est **pas** protégé par la suppression douce (soft-delete) de Cloud Storage. Il est donc très probable qu'il disparaisse dès la suppression du projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Bank of Anthos et que vous souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, le moyen d'arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Il n'y a pas de frais de module ici et les builds sont inclus, de sorte qu'un redéploiement ne coûte aucun crédit RAD. La suppression permet de faire des économies dès lors que Bank_of_Anthos resterait autrement inutilisé, que ce soit dans votre propre projet (environ 0,80 $ US par jour) ou dans un projet géré par RAD (51 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour Bank of Anthos, il s'agit de la base de données. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.


**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/rest restauration et les informations concernant les objets Cloud Storage sans suppression douce (soft-delete). Les prix sont susceptibles de changer ; vérifiez chaque source avant de vous fier à un montant.


## 1. Vue d'ensemble {#1-overview}

Le module déploie une plateforme entièrement multi-cluster à partir de zéro, puis y installe l'application bancaire :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot (Standard optionnel) | Un cluster par région ; `cluster_size` clusters, 2 par défaut |
| Gestion multi-cluster | GKE Fleet (Hub) | Chaque cluster est enregistré en tant que membre de Fleet |
| Service mesh | Cloud Service Mesh (Istio géré) | Multi-primaire, activé à l'échelle de la fleet en mode de gestion automatique |
| Découverte inter-cluster | Multi-Cluster Services (MCS) | Fonctionnalité Fleet pour les backends de services inter-cluster |
| Ingress global | Multi-Cluster Ingress + équilibreur de charge d'application externe global | Une adresse anycast unique achemine vers le cluster sain le plus proche |
| TLS | Certificat géré par Google | Provisionné automatiquement pour un domaine `sslip.io` dérivé de l'adresse globale |
| Réseau | VPC partagé, sous-réseaux par cluster, Cloud Router + Cloud NAT, règles de pare-feu | VPC à routage global ; un Cloud Router + Cloud NAT par région de cluster. Les clusters ne sont **pas** privés — le module ne déclare aucun `private_cluster_config`, de sorte que les nœuds et l'adresse IP du plan de contrôle utilisent la configuration publique par défaut de GKE |
| Observabilité | Cloud Logging, Cloud Monitoring, Managed Service for Prometheus, Cloud Trace | Agrégé sur l'ensemble de la fleet |
| Application | Bank of Anthos (v0.6.12) | 9 microservices (Python + Java) plus deux bases de données PostgreSQL intégrées au cluster |

**À savoir au préalable :**

- **C'est véritablement du multi-cluster.** `cluster_size` (par défaut `2`) clusters sont créés et chacun est placé dans une région issue de `available_regions` selon un ordre tourniquet (round-robin). Avec les valeurs par défaut, vous obtenez deux clusters : `gke-cluster-1` dans `us-west1` et `gke-cluster-2` dans `us-east1`. L'ajout de régions supplémentaires ou l'augmentation de `cluster_size` répartit davantage (par exemple, 2 régions + 4 clusters font alterner `us-west1`, `us-east1`, `us-west1`, `us-east1`).
- **Les noms des clusters commencent à l'indice 1** — `gke-cluster-1`, `gke-cluster-2`, …, `gke-cluster-N`. `cluster1` est toujours le **cluster primaire / de configuration** dans `available_regions[0]`.
- **Les bases de données résident uniquement sur le cluster primaire.** Les StatefulSets PostgreSQL `accounts-db` et `ledger-db` ne sont déployés que sur `gke-cluster-1`. Les clusters non primaires exécutent les services sans état ainsi que les *Services* et *ConfigMaps* de base de données, mais pas les pods de base de données — ils sont conçus pour atteindre les bases de données du cluster primaire via la fleet. La perte du cluster primaire met hors ligne la couche de données. Les données résident uniquement dans les pods de base de données : les nouveaux comptes et paiements sont perdus chaque fois qu'un tel pod est recréé, ce qui inclut une mise à jour vers une autre version de Bank of Anthos.
- **Une adresse IP globale, un domaine.** Une adresse globale unique est réservée et l'application est publiée sur `https://boa.<GLOBAL_IP>.sslip.io`, avec un certificat TLS émis automatiquement. `sslip.io` résout n'importe quel nom `<ip>.sslip.io` vers cette adresse IP, de sorte qu'aucune zone DNS n'est requise.
- **Le mesh est multi-primaire.** Cloud Service Mesh est activé au niveau de la fleet avec une gestion automatique ; chaque cluster exécute un plan de contrôle géré et partage un domaine de confiance unique (`<project>.svc.id.goog`), de sorte que les sidecars de n'importe quel cluster s'authentifient mutuellement.
- **Aucun Cloud SQL, Memorystore ou Secret Manager n'est utilisé par l'application.** Bank of Anthos exécute sa propre base de données PostgreSQL intégrée au cluster et une paire de clés JWT stockée dans un Secret Kubernetes. (Certaines API de projet associées sont activées, mais l'application ne dépend pas de ces services managés.)
- **Deux clusters dans une même région nécessitent plus que les quotas minimaux.** Dans un projet disposant de 500 Go de `SSD_TOTAL_GB` par région, deux clusters Autopilot dans la même région ont consommé jusqu'à 462 Go, et des pods isolés sont restés à l'état `Pending` avec l'erreur "GCE quota exceeded". L'application a continué de fonctionner, car l'autre cluster a pris en charge cette partie. Répartissez les clusters sur plusieurs régions ou demandez un quota supérieur.
- **Le premier déploiement est long.** La création de plusieurs clusters, l'enregistrement de la fleet, le provisionnement du mesh géré et la mise en place de l'équilibreur de charge global avec un certificat géré prennent généralement **40 à 60 minutes**.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

S'agissant d'un déploiement multi-cluster, l'essentiel de l'exploration consiste à **basculer entre les contextes des clusters**. Configurez un contexte par cluster et réutilisez-les tout au long :

```bash
export PROJECT="<your-project-id>"
export REGION1="us-west1"   # available_regions[0] — primary/config cluster
export REGION2="us-east1"   # available_regions[1]

gcloud container clusters get-credentials gke-cluster-1 --region "$REGION1" --project "$PROJECT"
gcloud container clusters get-credentials gke-cluster-2 --region "$REGION2" --project "$PROJECT"

# Friendlier context aliases
kubectl config rename-context "gke_${PROJECT}_${REGION1}_gke-cluster-1" cluster1
kubectl config rename-context "gke_${PROJECT}_${REGION2}_gke-cluster-2" cluster2
kubectl config get-contexts
```

L'espace de noms de l'application est `bank-of-anthos` sur chaque cluster.

### A. GKE clusters — the compute fabric {#a-gke-clusters--the-compute-fabric}

Chaque cluster exécute les charges de travail bancaires sur Autopilot (Standard est optionnel). Les clusters sont natifs VPC, inscrits au canal de publication choisi, et disposent des fonctionnalités GKE Security Posture, Managed Prometheus, du pilote CSI GCS FUSE, de Gateway API et de la gestion des coûts activées.

- **Console :** Kubernetes Engine → Clusters répertorie chaque cluster avec son mode, sa région, sa version et son nombre de nœuds.
- **CLI :**
  ```bash
  gcloud container clusters list --project "$PROJECT" \
    --format="table(name,location,autopilot.enabled,currentMasterVersion,status)"
  kubectl --context cluster1 get nodes -o wide
  kubectl --context cluster2 get nodes -o wide
  ```

### B. GKE Fleet (Hub) {#b-gke-fleet-hub}

Chaque cluster est enregistré en tant que membre de Fleet (ID de membre = nom du cluster) sous une unique fleet au niveau du projet. C'est la fleet qui permet au mesh, à MCS et au Multi-Cluster Ingress de s'étendre sur plusieurs clusters.

- **Console :** Kubernetes Engine → Fleets affiche tous les abonnements et les fonctionnalités de fleet activées par cluster.
- **CLI :**
  ```bash
  gcloud container fleet memberships list --project "$PROJECT"
  gcloud container fleet features list --project "$PROJECT"
  ```

### C. Multi-Cluster Services (MCS) {#c-multi-cluster-services-mcs}

MCS est activé en tant que fonctionnalité de fleet afin que les services puissent disposer de backends répartis sur plusieurs clusters. Le frontal est publié à l'échelle de la fleet par le biais d'un `MultiClusterService` (`bank-of-anthos-mcs`) sur le cluster de configuration.

- **Console :** Kubernetes Engine → Services & Ingress (sur le cluster de configuration) affiche le service multi-cluster.
- **CLI :**
  ```bash
  kubectl --context cluster1 get multiclusterservice -n bank-of-anthos
  kubectl --context cluster1 describe multiclusterservice bank-of-anthos-mcs -n bank-of-anthos
  # The MCS importer runs in the gke-mcs namespace on member clusters:
  kubectl --context cluster2 get pods -n gke-mcs
  ```

### D. Cloud Service Mesh (multi-primary) {#d-cloud-service-mesh-multi-primary}

Le mesh est activé à l'échelle de la fleet avec une gestion automatique — Google gère le plan de contrôle Istio pour chaque cluster. L'espace de noms `bank-of-anthos` porte l'étiquette de révision CSM correspondant au canal de release du cluster — `istio.io/rev=asm-managed` pour `REGULAR`, `-rapid`/`-stable` pour les deux autres — de sorte que chaque pod reçoit un sidecar Envoy (chaque pod d'application indique `2/2` prêt). Nommer une révision qu'un canal ne dessert pas ne génère pas d'erreur ; l'injection est ignorée silencieusement et les pods démarrent sans sidecar. Tous les clusters partagent un domaine de confiance unique, ce qui rend le mesh multi-primaire et authentifie mutuellement le trafic entre les clusters.

- **Console :** Kubernetes Engine → Service Mesh affiche la topologie combinée, les signaux clés et l'état mTLS sur l'ensemble des clusters.
- **CLI :**
  ```bash
  gcloud container fleet mesh describe --project "$PROJECT"   # per-membership control/data plane state
  # Confirm sidecar injection on each cluster:
  kubectl --context cluster1 get pods -n bank-of-anthos
  kubectl --context cluster2 get pods -n bank-of-anthos
  # Inspect the SPIFFE identity in a sidecar's certificate:
  POD=$(kubectl --context cluster1 get pod -n bank-of-anthos -l app=frontend -o jsonpath='{.items[0].metadata.name}')
  kubectl --context cluster1 exec "$POD" -n bank-of-anthos -c istio-proxy -- \
    cat /var/run/secrets/workload-spiffe-credentials/certificates.pem \
    | openssl x509 -noout -text | grep -E "URI:"
  ```

### E. Multi-cluster gateway & global load balancing {#e-multi-cluster-gateway--global-load-balancing}

Une adresse IP globale unique (`bank-of-anthos`) est réservée et un `MultiClusterIngress` (`bank-of-anthos-mci`) sur le cluster de configuration provisionne un équilibreur de charge d'application externe global dont les backends couvrent chaque cluster. Le réseau de Google achemine chaque utilisateur vers le cluster sain le plus proche. L'objet `MultiClusterIngress` est lié à l'adresse réservée par son annotation `networking.gke.io/static-ip` et au certificat géré par Google `bank-of-anthos` par l'intermédiaire de `networking.gke.io/pre-shared-certs`, de sorte que l'adresse ne change jamais et que le HTTPS fonctionne une fois le certificat actif. Le trafic HTTP standard sur la même adresse reste ouvert : le module applique un `FrontendConfig`, mais l'ingress ne l'utilise pas, il n'y a donc aucune redirection du HTTP vers le HTTPS. Bank of Anthos construit lui-même ses liens avec `http://` (`SCHEME` dans son manifeste `frontend`), de sorte que le navigateur revient au HTTP non sécurisé après la connexion : utilisez uniquement des données de démonstration. Le manifeste `manifests/ingress.yaml` (un Ingress standard à cluster unique) est généré mais non appliqué.

- **Console :** Network Services → Load balancing affiche l'équilibreur de charge global, ses frontends, le service de backend et l'état de santé de chaque groupe de nœuds de terminaison réseau (Network Endpoint Group) par cluster.
- **CLI :**
  ```bash
  gcloud compute addresses list --global --project "$PROJECT" --filter="name~bank"
  kubectl --context cluster1 get multiclusteringress -n bank-of-anthos
  gcloud compute ssl-certificates describe bank-of-anthos --global --project "$PROJECT" \
    --format="value(managed.status)"
  # Backend health per cluster NEG:
  BACKEND=$(gcloud compute backend-services list --global --project "$PROJECT" \
    --filter="name~bank-of-anthos" --format="value(name)" | head -1)
  gcloud compute backend-services get-health "$BACKEND" --global --project "$PROJECT"
  ```

### F. Networking (VPC, NAT, firewall) {#f-networking-vpc-nat-firewall}

Tous les clusters partagent un VPC à routage global unique. Chaque cluster dispose de son propre sous-réseau avec des plages secondaires pour les pods et les services, d'un Cloud Router + Cloud NAT pour l'accès sortant privé, d'une adresse IP externe statique réservée et d'un ensemble de règles de pare-feu (trafic interne, plan de contrôle GKE, sondes de santé de l'équilibreur de charge et ports de webhook ASM). Notez que le module crée également une règle `allow-ssh-<deployment_id>` ouvrant **TCP/22 vers l'ensemble du VPC depuis `0.0.0.0/0`** — restreignez-la ou supprimez-la si vous conservez le déploiement au-delà d'une démonstration.

- **Console :** VPC network → VPC networks → le réseau du déploiement ; VPC network → Firewall.
- **CLI :**
  ```bash
  gcloud compute networks subnets list --project "$PROJECT" \
    --format="table(name,region,ipCidrRange)"
  gcloud compute firewall-rules list --project "$PROJECT" \
    --format="table(name,direction,allowed[].map().firewall_rule().list())"
  ```

### G. Observability (Logging, Monitoring, Prometheus, Trace) {#g-observability-logging-monitoring-prometheus-trace}

Les logs des pods affluent vers Cloud Logging ; les métriques de GKE et du mesh affluent vers Cloud Monitoring et Managed Prometheus ; le mesh transmet des traces distribuées à Cloud Trace. L'ensemble est agrégé sur l'ensemble de la fleet, ce qui vous permet de comparer les clusters côte à côte.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards (groupe GKE) ; Kubernetes Engine → Service Mesh pour les signaux clés.
- **CLI :**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="bank-of-anthos"' \
    --project "$PROJECT" --limit 20 \
    --format="table(timestamp,resource.labels.cluster_name,resource.labels.location)"
  kubectl --context cluster1 top pods -n bank-of-anthos
  kubectl --context cluster2 top pods -n bank-of-anthos
  ```

### H. L'application Bank of Anthos {#h-the-bank-of-anthos-application}

Bank of Anthos est une simulation de banque de détail : inscription, connexion, consultation des soldes et virement de fonds. Elle comprend un composant `frontend`, `userservice`, `contacts`, `ledgerwriter`, `balancereader`, `transactionhistory`, un `loadgenerator` (générateur de trafic synthétique continu) et les bases de données PostgreSQL `accounts-db` / `ledger-db`. Le générateur de trafic maintient le flux de données afin que les tableaux de bord et les traces du mesh affichent immédiatement des données en direct. L'authentification utilise une paire de clés JWT stockée en tant que `jwt-key` Secret Kubernetes.

- **Console :** Kubernetes Engine → Workloads (filtre par l'espace de noms `bank-of-anthos`), par cluster.
- **CLI :**
  ```bash
  kubectl --context cluster1 get deploy,statefulset,svc -n bank-of-anthos
  kubectl --context cluster2 get deploy,statefulset,svc -n bank-of-anthos   # note: no DB StatefulSets here
  ```

---

## 3. Comportement {#3-behaviour}

**Ce qui est déployé lors de l'apply.** Le module active les API de projet requises, crée (ou réutilise) le VPC partagé et les sous-réseaux/NAT/pare-feu par cluster, puis crée `cluster_size` clusters GKE répartis dans les régions choisies. Chaque cluster est enregistré dans la fleet et le module attend que chaque adhésion atteigne l'état `READY` (interrogé jusqu'à environ 10 minutes) avant de continuer. Si le mesh est activé, il est activé au niveau de la fleet et par adhésion en mode de gestion automatique, et le module attend que le mesh soit configuré sur chaque cluster.

**Déploiement de l'application sur les clusters.** Avec `deploy_application = true`, le module télécharge la version épinglée de Bank of Anthos (v0.6.12), crée l'espace de noms `bank-of-anthos` (étiqueté pour l'injection de sidecar) sur chaque cluster, applique le secret JWT et déploie les manifestes de charges de travail :

- Sur le **cluster primaire** (`cluster1`), l'ensemble complet des manifestes est appliqué, **y compris** les StatefulSets `accounts-db` et `ledger-db`.
- Sur **tous les autres clusters**, les mêmes manifestes sont appliqués mais les StatefulSets de base de données en sont retirés — les services sans état et les Services/ConfigMaps de base de données sont tout de même créés afin que les autres pods puissent les résoudre, et ils sont conçus pour utiliser les bases de données du cluster primaire à travers la fleet. Tous les StatefulSets de base de données préexistants sur les clusters non primaires sont supprimés.

Le module attend que les déploiements soient opérationnels sur chaque cluster avant de signaler un succès.

**Ingress global.** Une fois l'application en cours d'exécution, le module active la fonctionnalité de fleet Multi-Cluster Ingress (cluster de configuration = `cluster1`) et applique, sur le cluster de configuration, l'objet `MultiClusterService` (backends frontaux répartis sur les clusters), l'objet `MultiClusterIngress` (l'équilibreur de charge global), un service NodePort + BackendConfig + FrontendConfig, ainsi qu'un ConfigMap de télémétrie du mesh dans `istio-system`. Le trafic circule alors ainsi : utilisateur → adresse IP anycast globale → NEG du cluster sain le plus proche → pod frontal (sidecar Envoy) → services en aval via le mTLS du mesh.

**Suivi manuel.** Le certificat géré par Google pour `boa.<GLOBAL_IP>.sslip.io` se provisionne de manière asynchrone et peut prendre **10 à 60 minutes** pour devenir `Active` ; jusque-là, le HTTPS peut afficher des avertissements ou échouer. Utilisez les identifiants de démonstration affichés sur la page de connexion de Bank of Anthos pour vous connecter. Pour activer le CDN, des domaines personnalisés, l'IAP ou des règles de trafic inter-cluster (VirtualService/DestinationRule), appliquez les ressources Kubernetes appropriées après le déploiement.

**Notes d'exécution.** Chaque pod d'application exécute `2/2` (application + sidecar). Le mesh partage un domaine de confiance unique, de sorte que les appels inter-cluster sont mutuellement authentifiés. La couche de données résidant uniquement sur le cluster primaire, la réduction du cluster primaire à zéro ou la perte de sa région affecte les bases de données — les frontaux sans état des autres clusters restent joignables via l'équilibreur de charge global mais dépendent du primaire pour les données.

**Destroy (Destruction).** La suppression exécute des étapes de nettoyage ordonnées qui suppriment les ressources Multi-Cluster Ingress/Service, désactivent les fonctionnalités de fleet mesh et Multi-Cluster Ingress, désenregistrent les abonnements de fleet et suppriment les règles de pare-feu MCS ainsi que les NEGs résiduels avant d'effacer les clusters et le VPC. Les API activées par le module sont laissées activées pour éviter de perturber d'autres charges de travail.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière qu'elles apparaissent sur la plateforme de déploiement.

### Group 1 — Project & Regions {#group-1--project--regions}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. Doit déjà exister. |
| `tenant_id` | `demo` | Identifiant de locataire (tenant). Doit comporter entre 1 et 20 lettres minuscules, chiffres et traits d'union — toute autre valeur entraînera un échec de validation. Présent sur le formulaire mais non référencé par une ressource de ce module. |
| `available_regions` | `["us-west1", "us-east1"]` | Régions dans lesquelles les clusters sont placés, selon un ordre tourniquet (round-robin) basé sur l'indice du cluster. S'il y a moins de régions que de clusters, les régions sont alternées. Doit comporter au moins une entrée. |

### Groupe 2 — Réseau {#group-2--network}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_network` | `true` | Crée un nouveau VPC partagé pour tous les clusters. Définissez `false` pour utiliser un réseau existant nommé par `network_name`. |
| `network_name` | `vpc-network` | Nom du VPC partagé. Lors de la création, un suffixe unique est ajouté automatiquement. |
| `subnet_name` | `vpc-subnet` | Nom de base pour les sous-réseaux par cluster (`<subnet_name>-cluster<N>`). Utilisé uniquement lorsque `create_network = true`. |

### Group 3 — GKE Clusters {#group-3--gke-clusters}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_autopilot_cluster` | `true` | Crée des clusters Autopilot (nœuds entièrement gérés). Définissez `false` pour des clusters Standard dotés de pools de nœuds gérés. S'applique à tous les clusters. |
| `release_channel` | `REGULAR` | Canal de release GKE pour tous les clusters : `RAPID`, `REGULAR`, `STABLE` ou `NONE`. |
| `cluster_size` | `2` | Nombre de clusters GKE à créer. Minimum 2 pour une démo multi-cluster pertinente ; limite supérieure restreinte par le quota régional. |

### Group 4 — Service Mesh {#group-4--service-mesh}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_service_mesh` | `true` | Installe et configure Cloud Service Mesh (Istio géré) à l'échelle de la fleet pour le mTLS, le trafic inter-cluster et l'observabilité unifiée. Google sélectionne la version du mesh à partir de l'élément `release_channel` des clusters ; il n'y a pas de saisie de version. |

### Groupe 5 — Application {#group-5--application}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Déploie Bank of Anthos sur tous les clusters une fois qu'ils ont été créés. Définissez `false` pour provisionner uniquement l'infrastructure des clusters. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id` | L'ID de déploiement (fourni ou généré automatiquement) utilisé pour suffixer les noms de ressources. |
| `project_id` | L'ID du projet cible. |

> L'adresse publique de l'application n'est pas exposée en tant que sortie Terraform. Récupérez l'adresse IP globale à partir de l'adresse globale réservée (`gcloud compute addresses list --global --filter="name~bank"`) ou de l'état de l'objet `MultiClusterIngress`, puis accédez à `https://boa.<GLOBAL_IP>.sslip.io`.

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `cluster_size` | `2` (ou plus) | Élevé | Définir `1` va à l'encontre du but recherché — pas d'ingress multi-cluster, d'étendue de mesh ou de basculement. Des valeurs très élevées risquent d'épuiser le quota régional et d'entraîner un échec en cours de déploiement. |
| `available_regions` | ≥ 2 régions distinctes | Élevé | Une seule région supprime la géo-redondance ; tous les clusters partagent le domaine de défaillance d'une seule région. |
| Cluster primaire (`cluster1`) | à traiter comme la couche de données | Critique | Les bases de données `accounts-db` / `ledger-db` s'exécutent uniquement sur le cluster primaire. La perte de sa région ou sa mise à l'échelle à zéro met hors ligne la couche de données pour l'ensemble des clusters. |
| `deployment_id` | à définir une fois, puis à ne plus modifier | Critique | Le modifier après le premier déploiement force la recréation des ressources nommées (VPC, clusters), détruisant l'état en cours d'exécution. |
| `release_channel` | conserver à `REGULAR` sauf raison valable | Élevé | L'étiquette de révision CSM gérée (`asm-managed`/`-rapid`/`-stable`) et le ConfigMap de configuration du mesh `istio-<revision>` en découlent tous les deux. Modifier le canal après le premier déploiement ne déplace **pas** le mesh — CSM conserve le canal avec lequel il a été provisionné. |
| `create_network` / `network_name` | `true` pour un nouveau projet | Moyen | Pointer vers un réseau inexistant ou chevauchant un réseau existant (lorsque `false`) perturbe la création des sous-réseaux et des clusters. |
| Attente du certificat géré | prévoir 10 à 60 min | Moyen | Consulter `https://boa.<IP>.sslip.io` avant que le certificat ne soit `Active` affiche des avertissements ou des erreurs TLS — comportement normal lors du provisionnement, il ne s'agit pas d'une erreur de déploiement. |
| `create_autopilot_cluster` | `true` | Faible | Les clusters Standard ajoutent la gestion des pools de nœuds et un coût par nœud ; Autopilot est plus simple et moins cher pour cette démo. |
| `enable_cloud_service_mesh` | `true` | Moyen | Le désactiver supprime le mTLS, la gestion du trafic inter-cluster et l'observabilité du Service Mesh que le module est conçu pour démontrer. |
| Temps de premier déploiement | prévoir 40 à 60 min | Faible | Le provisionnement multi-cluster + fleet + mesh géré + LB global est intrinsèquement lent ; ne présumez pas d'un blocage. |

---

Il s'agit d'un module pédagogique autonome qui crée son propre VPC, ses clusters, sa fleet, son mesh et son équilibreur de charge global — il ne dépend pas d'un module socle séparé. Pour l'application en amont, consultez le [référentiel Bank of Anthos](https://github.com/GoogleCloudPlatform/bank-of-anthos).
