---
title: "Istio on GKE"
description: "Configuration reference for deploying Istio on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Istio_GKE.md @ 2ea88681 sha256:3b3f4caca448 -->

# Istio on GKE {#istio-on-gke}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Istio_GKE.png" alt="Istio on GKE" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce module déploie un **cluster GKE Standard** et y installe le **service mesh Istio open-source** — le projet CNCF en amont qui sous-tend Google Cloud Service Mesh et de nombreuses autres offres de mesh géré. Istio est installé directement avec `istioctl`, de sorte que chaque décision de configuration est transparente et vérifiable, ce qui en fait un environnement de lab idéal pour les ingénieurs plateforme qui souhaitent comprendre le fonctionnement d'un service mesh de fond en comble.

Au moment du déploiement, vous choisissez entre deux architectures de plan de données : le **mode sidecar** (un proxy Envoy injecté dans chaque pod pour un contrôle total du trafic par pod) ou le **mode ambient** (un proxy `ztunnel` partagé par nœud plus des proxies waypoint optionnels, avec une surcharge de ressources bien moindre). Parallèlement à Istio, le module installe la pile d'observabilité open-source complète — **Prometheus, Jaeger, Grafana et Kiali** — afin que vous puissiez explorer immédiatement la télémétrie du mesh. Il s'agit d'un module d'infrastructure autonome : il provisionne son propre VPC, son cluster et sa mise en réseau, et ne s'appuie sur aucun socle partagé.

Ce module est destiné à des **fins pédagogiques et d'évaluation**.

---

## Ce que coûte Istio sur RAD, et comment cela se compare {#what-istio-costs-on-rad-and-how-that-compares}

**Istio sur RAD coûte environ 24 $ US par mois dans votre propre projet, et RAD ne facture aucuns frais de module pour celui-ci.** Il s'agit d'un service mesh installé sur un cluster, et non d'une application possédant ses propres données ; par conséquent, la plupart des raisons qui incitent à suspendre d'autres modules plutôt qu'à les supprimer ne s'appliquent pas ici. Consultez la section « Comment se positionnent les tarifs » ci-dessous pour savoir ce que cela implique en pratique. Istio n'est proposé sur RAD que sous forme de module GKE ; il n'y a pas de variante Cloud Run, car Istio est une infrastructure pour un cluster Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | aucun frais | aucun frais |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **24,04 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **51 crédits par jour**, soit environ 1 530 par mois (environ 153 $ US au tarif des recharges ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour votre propre projet. Cette estimation se base sur les prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; c'est pourquoi la confirmation de déploiement ne l'affiche pas.

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins avec un abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; ainsi, une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Go | 18,04 $ US |
| Cloud NAT et mise en réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total** | **environ 24,04 $ US** |

### Comment cela se compare {#how-it-compares}

- Istio ne dispose pas de sa propre offre SaaS : c'est le projet open-source qui se cache derrière plusieurs produits de mesh géré de différents éditeurs, et non un produit hébergé en soi. La comparaison commerciale la plus proche serait un module complémentaire de mesh géré par-dessus un cluster que vous exploitez déjà, plutôt qu'un abonnement autonome, et nous n'avons pas pu vérifier de tarif comparable équivalent à citer ici.
- Le pod de ce module est de petite taille (0,5 vCPU, 0,5 Go) : le plan de contrôle du mesh en lui-même est léger. Ce qui coûte cher, c'est le cluster sous-jacent. Un cluster GKE Autopilot nu de taille similaire, ou un petit cluster Kubernetes sur un droplet Hetzner CPX22 / DigitalOcean 2 vCPU / 4 Go (environ 24 $/mois), fait tourner Istio avec `istioctl` par vos soins — le module de RAD automatise exactement cette installation et vous fournit Prometheus, Jaeger, Grafana et Kiali déjà connectés.
- Ce module étant explicitement destiné à **des fins d'éducation et d'évaluation** plutôt qu'à une charge de travail de production, l'intérêt de RAD ici réside moins dans l'économie d'argent par rapport à un cluster nu que dans le gain de temps, en évitant d'avoir à installer et configurer manuellement la pile d'observabilité.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Istio s'exécute dans un projet géré par RAD et que vous prévoyez d'y revenir — entre deux cours, pendant une période creuse, ou tout simplement si vous ne savez pas encore si vous en aurez besoin le mois prochain —, c'est la meilleure option, et cela ne coûte presque rien.

> **Une restauration n'est pas garantie : conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; par conséquent, la restauration ne peut être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et d'avoir stocké celles-ci en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : il s'agit de la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'Istio en tant que module individuel, cette opération ne démonte pas le cluster GKE, le plan de contrôle du mesh et la mise en réseau un par un : tout le projet s'arrête simplement, et rien n'est facturé pendant son attente puisque la facturation est déjà dissociée.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter Update sur chaque déploiement pour confirmer que tout est revenu en l'ordre. Rien n'ayant été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est acceptée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le seuil minimal du palier (100 crédits pour le palier sandbox utilisé par la plupart conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune notable : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment a la suppression logique (soft-delete) de Cloud Storage explicitement désactivée. Il est donc très probable qu'il disparaisse dès que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Istio ne conserve aucune donnée applicative propre — la configuration du mesh est réappliquée par Terraform lors d'une mise à jour (Update), et non restaurée à partir d'une sauvegarde —, de sorte qu'il n'y a de toute façon rien qui vous appartienne à perdre en supprimant le projet.

### Ne payez que pendant que vous l'utilisez, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois le délai de 30 jours mentionné ci-dessus écoulé, la solution de secours consiste à supprimer purement et simplement Istio pour le redéployer ultérieurement.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Il n'y a ici aucune base de données ni données persistantes, de sorte que la suppression d'Istio supprime à elle seule l'intégralité de son coût d'exécution.
- **Conservez vos données en amont.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui — copiez la dernière sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket que vous conservez) avant la suppression si vous souhaitez la garder.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les cabinets de conseil.** Un partenaire exécute l'application pour le compte d'un client à partir d'un portefeuille cloisonné (wallet) qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause et de restauration. Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un montant.

---

## 1. Vue d'ensemble {#1-overview}

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cluster GKE Standard | Un pool de nœuds unique avec `node_count = 2` **par zone** sur chaque zone UP de la région — 8 nœuds préemptibles `e2-standard-2` (16 vCPU) dans une région à 4 zones telle que `us-central1` ; vous gérez directement la configuration des nœuds (pas d'Autopilot) |
| Mise en réseau | Réseau VPC + sous-réseau | VPC en mode personnalisé, routage global, natif VPC (IP d'alias) avec plages secondaires pour les pods et les services |
| Sortie (Egress) | Cloud Router + Cloud NAT | Provisionné pour le VPC, mais le cluster n'est **pas** privé (pas de `private_cluster_config`) ; les nœuds disposent donc d'IP externes et sortent directement. L'installation d'Istio elle-même s'exécute en tant que `local-exec` sur l'hôte Terraform, et non sur les nœuds |
| Identité | Workload Identity + compte de service de nœud dédié | Compte de service de nœud au moindre privilège ; les pods obtiennent une identité GCP sans fichiers de clés |
| Service mesh | Istio open-source (via `istioctl`) | Mode sidecar **ou** ambient, plus une passerelle d'entrée Istio (Ingress Gateway) exposée via un LoadBalancer externe |
| Observabilité | Prometheus, Jaeger, Grafana, Kiali | Modules complémentaires open-source intégrés au cluster installés dans `istio-system` ; Managed Prometheus de GKE également activé au niveau du cluster |
| Posture de sécurité | Posture de sécurité GKE, Gateway API | Posture BASIC + analyse des vulnérabilités ; canal standard Gateway API activé |

**Points clés à connaître d'emblée :**

- **GKE Standard, et non Autopilot.** Vous contrôlez directement le pool de nœuds, le type de machine et les paramètres du cluster. Le cluster autorise la capacité `NET_ADMIN`, nécessaire au mode sidecar pour sa configuration d'interception du trafic.
- **Le mode sidecar est la valeur par défaut.** `install_ambient_mesh` utilise par défaut `false` (mode sidecar). Définissez cette variable sur `true` pour le mode ambient. Le mode est choisi au moment du déploiement, et son changement nécessite un redéploiement.
- **L'installation d'Istio s'exécute comme une étape du déploiement.** Une fois le cluster créé, la plateforme télécharge `istioctl`, installe Istio avec le profil sélectionné, étiquette l'espace de noms `default` pour l'inscription au mesh, et installe les quatre modules complémentaires d'observabilité. Les échecs transitoires de modules complémentaires sont consignés sous forme d'avertissements et n'entraînent pas l'échec du déploiement.
- **La passerelle d'entrée (Ingress Gateway) obtient une IP publique.** Les deux modes installent un service `istio-ingressgateway` de type `LoadBalancer`, qui provisionne un équilibreur de charge externe GCP. Prévoyez 1 à 2 minutes après l'installation pour que l'adresse IP soit attribuée.
- **Aucune application de démonstration n'est provisionnée.** Le mesh et la pile d'observabilité sont installés, mais aucune charge de travail d'exemple n'est déployée par le module. Pour explorer la gestion du trafic, vous déployez vos propres charges de travail (ou l'exemple Bookinfo d'Istio) dans l'espace de noms `default`, qui est déjà étiqueté pour l'inscription au mesh.
- **Nœuds préemptibles.** Les nœuds peuvent être récupérés avec un préavis d'environ 30 secondes. Cela maintient les coûts bas pour un environnement d'apprentissage, mais ne convient pas à la production.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes `kubectl` / `istioctl` supposent que vous avez préalablement récupéré les identifiants du cluster (la commande exacte est renvoyée dans la sortie `cluster_credentials_cmd` [Sorties](#5-outputs)) :

```bash
gcloud container clusters get-credentials <gke_cluster> --region <region> --project <project>
```

### A. GKE Standard cluster {#a-gke-standard-cluster}

Le cluster exécute un pool de nœuds régional unique composé de deux nœuds préemptibles `e2-standard-2` **par zone** — soit 8 nœuds dans une région à 4 zones telle que `us-central1` — avec une mise en réseau native VPC, Workload Identity, la posture de sécurité GKE (BASIC), Managed Prometheus et le canal standard Gateway API activés. Vérifiez votre quota de vCPU régional (16 vCPU pour `e2-standard-2` × 8) avant de déployer.

- **Console :** Kubernetes Engine → Clusters → sélectionnez le cluster → Détails (canal de publication, version), Nœuds (pool de nœuds), Sécurité (Workload Identity, posture de sécurité).
- **CLI :**
  ```bash
  gcloud container clusters describe <gke_cluster> --region <region> --project <project> \
    --format="value(currentMasterVersion,releaseChannel.channel)"
  kubectl get nodes -o wide
  kubectl top nodes
  ```

### B. VPC networking, firewall, and Cloud NAT {#b-vpc-networking-firewall-and-cloud-nat}

Un VPC en mode personnalisé avec un sous-réseau (plages secondaires pour les pods et les services), des règles de pare-feu et un Cloud Router + Cloud NAT pour la sortie du trafic sortant. L'installation d'Istio dépend de NAT pour télécharger `istioctl` et les manifestes des modules complémentaires.

- **Console :** Réseau VPC → Réseaux VPC (sous-réseau + plages secondaires) ; Réseau VPC → Pare-feu ; Services réseau → Cloud NAT.
- **CLI :**
  ```bash
  gcloud compute networks subnets describe <subnet_name> --region <region> --project <project>
  gcloud compute firewall-rules list --project <project>
  gcloud compute routers get-nat-mapping-info cr1-<region> --region <region> --project <project>
  ```

### C. Istio control plane {#c-istio-control-plane}

`istiod` (le plan de contrôle unifié Pilot / Citadel / Galley) et la passerelle d'entrée Istio s'exécutent dans l'espace de noms `istio-system`. `istiod` pousse la configuration Envoy/ztunnel via le protocole xDS et fait office d'autorité de certification du mesh.

- **Console :** Kubernetes Engine → Charges de travail (Workloads) → filtrer par l'espace de noms `istio-system`.
- **CLI :**
  ```bash
  kubectl get all -n istio-system
  istioctl version
  istioctl proxy-status            # all proxies synced to the control plane
  istioctl analyze -A              # configuration validation
  ```

### D. Data plane — sidecar vs ambient {#d-data-plane--sidecar-vs-ambient}

En **mode sidecar**, un proxy Envoy est injecté dans chaque pod d'un espace de noms étiqueté par `istio-injection=enabled` (le module étiquette `default`). En **mode ambient**, un DaemonSet `ztunnel` gère le mTLS L4 par nœud pour les espaces de noms étiquetés `istio.io/dataplane-mode=ambient`, avec des proxies waypoint optionnels pour le niveau L7.

- **CLI (sidecar) :**
  ```bash
  kubectl get namespace default --show-labels        # expect istio-injection=enabled
  kubectl get mutatingwebhookconfiguration | grep istio
  istioctl proxy-config all <pod>                    # Envoy config for a pod's sidecar
  ```
- **CLI (ambient) :**
  ```bash
  kubectl get namespace default --show-labels        # expect istio.io/dataplane-mode=ambient
  kubectl get daemonset ztunnel -n istio-system
  kubectl get pods -n istio-system -l app=ztunnel -o wide
  istioctl ztunnel-config workloads
  ```

### E. Istio Ingress Gateway {#e-istio-ingress-gateway}

Un proxy Envoy autonome `Deployment` piloté par un service `LoadBalancer` qui provisionne un équilibreur de charge externe GCP — le point d'entrée du trafic dans le mesh.

- **Console :** Kubernetes Engine → Services et entrées (Service & Ingress) → `istio-ingressgateway` ; Services réseau → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  kubectl get svc istio-ingressgateway -n istio-system
  # Read the external IP from the Service (the external_ip output is not reliably populated):
  kubectl get svc istio-ingressgateway -n istio-system \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}'; echo
  ```

### F. Observability stack {#f-observability-stack}

Prometheus, Jaeger, Grafana et Kiali sont installés dans `istio-system`. On y accède par redirection de port (le module ne les expose pas en externe). GKE Managed Prometheus s'exécute en parallèle au niveau du cluster.

- **Console :** Surveillance (Monitoring) → Explorateur de métriques (Metrics Explorer) (Managed Prometheus / PromQL) ; Kubernetes Engine → Charges de travail (`istio-system`) pour les pods des modules complémentaires.
- **CLI :**
  ```bash
  kubectl get pods -n istio-system -l 'app in (prometheus,grafana,jaeger,kiali)'
  kubectl port-forward svc/kiali 20001:20001 -n istio-system        # http://localhost:20001
  kubectl port-forward svc/grafana 3000:3000 -n istio-system        # http://localhost:3000
  kubectl port-forward svc/tracing 16686:80 -n istio-system         # Jaeger UI
  kubectl port-forward svc/prometheus 9090:9090 -n istio-system
  ```

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux système du cluster et des charges de travail convergent vers Cloud Logging ; les métriques du cluster et de Managed Prometheus convergent vers Cloud Monitoring.

- **Console :** Journalisation (Logging) → Explorateur de journaux (Logs Explorer) ; Surveillance (Monitoring) → Tableaux de bord (GKE / Kubernetes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="istio-system"' \
    --project <project> --limit 50
  ```

---

## 3. Comportement {#3-behaviour}

**Séquence au moment du déploiement :**

1. Activer les API du projet requises et attendre l'activation de l'API Container.
2. Créer le VPC, le sous-réseau (avec les plages secondaires pour les pods et les services), les règles de pare-feu et Cloud Router + Cloud NAT — sauf si `create_network = false`, auquel cas le réseau et le sous-réseau existants nommés sont utilisés.
3. Créer le cluster GKE Standard et un pool de nœuds préemptibles à deux nœuds doté d'un compte de service de nœud dédié au moindre privilège — sauf si `create_cluster = false`, auquel cas Istio s'installe sur le cluster existant nommé.
4. Exécuter l'installation d'Istio comme étape de déploiement : télécharger `istioctl` pour la version `istio_version` demandée, récupérer les identifiants du cluster, créer l'espace de noms `istio-system` et installer Istio avec le profil sélectionné.
5. Étiqueter l'espace de noms `default` pour l'inscription au mesh, puis installer les modules complémentaires Prometheus, Jaeger, Grafana et Kiali, et exécuter une vérification de l'installation.

**Mode sidecar (`install_ambient_mesh = false`, par défaut) :**

- Istio est installé avec des identifiants de mesh et une passerelle d'entrée (Ingress Gateway) mise à l'échelle automatiquement (min 2 / max 5 réplicas, cible CPU 80 %). Si ce chemin d'installation échoue, l'étape bascule sur une installation avec le profil `minimal`.
- L'espace de noms `default` est étiqueté `istio-injection=enabled`. Les pods qui y sont créés reçoivent un sidecar Envoy `istio-proxy` ; le cluster autorise `NET_ADMIN` afin que le sidecar puisse programmer l'interception du trafic. **Les pods existants doivent être redémarrés pour intégrer un sidecar.**

**Mode ambient (`install_ambient_mesh = true`) :**

- Istio est installé avec le profil `ambient` ainsi qu'une passerelle d'entrée LoadBalancer, et un quota de ressources est appliqué pour protéger les pods critiques du nœud.
- Un DaemonSet `ztunnel` fournit le mTLS L4 par nœud. L'espace de noms `default` est étiqueté `istio.io/dataplane-mode=ambient` et un proxy waypoint y est appliqué puis inscrit (`istio.io/use-waypoint=waypoint`), de sorte que le trafic HTTP entre les services le traverse et que la stratégie L7 prend effet. L'inscription ne nécessite **aucun redémarrage de pod**.

**Notes d'exécution :**

- **IP d'entrée (Ingress).** Après l'installation, l'adresse IP externe de la passerelle d'entrée met 1 à 2 minutes à apparaître. Les journaux de déploiement l'affichent ; vous pouvez la lire à tout moment avec `kubectl get svc istio-ingressgateway -n istio-system`. La sortie `external_ip` du module est fournie au mieux (best-effort) et indique fréquemment `IP not available` — préférez l'utilisation du Service.
- **Aucune application de démonstration.** Bien qu'un indicateur `deploy_application` soit présent, le module actuel ne provisionne pas de charge de travail de démonstration. Déployez vos propres services (ou l'exemple Istio Bookinfo fourni avec la version d'Istio téléchargée) dans l'espace de noms déjà étiqueté `default` pour tester la gestion du trafic, le mTLS et les stratégies d'autorisation.
- **Changement de mode.** Modifier `install_ambient_mesh` sur un déploiement existant supprime complètement l'ancien mesh, puis installe l'autre. Le mesh est indisponible pendant quelques minutes, la passerelle d'entrée peut obtenir une nouvelle adresse IP, et vos propres objets Istio (passerelles, routes, stratégies) sont supprimés avec l'ancienne installation : réappliquez-les ensuite. Redémarrez vos charges de travail par la suite (`kubectl rollout restart deployment -n default`), car les pods conservent le sidecar de l'ancien mesh, ou en sont dépourvus, tant qu'ils ne sont pas recréés.
- **Mise à jour de la version d'Istio.** Modifier `istio_version` sur un déploiement existant fonctionne de la même manière qu'un changement de mode : l'ancienne installation est supprimée, puis la nouvelle est installée. La mise à jour en elle-même prend environ trois minutes, mais vos sites restent inaccessibles tant que vous n'avez pas réappliqué vos propres objets Istio et redémarré vos charges de travail. La passerelle d'entrée obtient une nouvelle adresse IP ; veillez donc à modifier tout enregistrement DNS pointant vers l'ancienne.
- **Déploiements toujours sous Istio 1.30.3.** Istio a définitivement fermé son ancien registre d'images (`registry.istio.io`, `gcr.io/istio-release`) en décembre 2026. Le module récupère désormais les images d'Istio sur Docker Hub, mais une installation de la version 1.30.3 réalisée antérieurement interroge toujours l'ancienne adresse : elle continue de fonctionner, mais échoue avec l'erreur `ImagePullBackOff` dès qu'un nœud est remplacé. Définissez `istio_version` sur `1.32.2` et cliquez sur **Update**. Une mise à jour (Update) qui laisse la version inchangée ne réinstalle pas Istio.
- **Tracer (Traçage).** Chaque requête fait l'objet d'un suivi (tracée) et est envoyée à Jaeger, qui conserve les traces uniquement en mémoire. Cela convient à un lab ; pour un mesh très sollicité, réduisez la valeur de `randomSamplingPercentage` dans l'objet `mesh-default` `Telemetry` situé dans `istio-system`.
- **mTLS permissif par défaut.** Le mesh accepte à la fois le trafic en texte clair et le trafic mTLS jusqu'à ce que vous appliquiez une stratégie `STRICT` `PeerAuthentication` — un choix volontaire pour faciliter une adoption progressive.
- **Démontage (Teardown).** L'action Destroy exécute une désinstallation propre qui supprime les waypoints, les étiquettes, les modules complémentaires d'observabilité, l'installation d'Istio et l'espace de noms `istio-system` avant que le cluster et le réseau ne soient démontés. Les étapes de nettoyage sont effectuées au mieux (best-effort) et n'bloquent jamais le démontage.

---

## 4. Variables de configuration {#4-configuration-variables}

Groupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Les paramètres de métadonnées du module (Groupe 0) sont gérés par la plateforme et ne sont pas affichés ici.

### Group 1 — Project & Region {#group-1--project--region}

| Variable | Par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet GCP de destination où le cluster et le mesh sont déployés. Doit déjà exister. |
| `tenant_id` | `demo` | Identifiant du tenant. Doit comporter de 1 à 20 caractères alphanumériques minuscules ou tirets. **N'a actuellement aucun effet** — il est validé mais n'est référencé par aucune ressource de ce module ; les noms de ressources utilisent le suffixe d'ID de déploiement à la place. |
| `region` | `us-central1` | Région du cluster, du VPC et de toutes les ressources régionales. Assurez-vous d'avoir un quota suffisant. |

### Groupe 2 — Réseau {#group-2--network}

| Variable | Par défaut | Description |
|---|---|---|
| `create_network` | `true` | Crée un nouveau VPC et un nouveau sous-réseau. Définissez `false` pour l'installer dans un réseau/sous-réseau existant. |
| `network_name` | `vpc-network` | Nom de base du VPC. Lorsque `create_network = true`, le VPC est créé sous le nom `<network_name>-<deployment_id>` (un suffixe aléatoire est ajouté) ; lorsque `create_network = false`, ce nom est comparé à l'identique au réseau existant. |
| `subnet_name` | `vpc-subnet` | Nom du sous-réseau — créé ou référencé selon la valeur de `create_network`. |
| `ip_cidr_ranges` | `["10.132.0.0/16", "192.168.1.0/24"]` | Blocs CIDR pour les plages du sous-réseau (utilisés uniquement lors de la création d'un réseau). Le premier correspond à la plage de nœuds principale. |

### Groupe 3 — Cluster GKE {#group-3--gke-cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `create_cluster` | `true` | Crée un nouveau cluster GKE Standard. Définissez `false` pour installer Istio sur un cluster existant. |
| `gke_cluster` | `gke-cluster` | Nom du cluster — créé ou référencé selon la valeur de `create_cluster`. |
| `release_channel` | `REGULAR` | Canal de publication GKE : `RAPID`, `REGULAR`, `STABLE` ou `NONE` (mises à niveau manuelles). |
| `pod_cidr_block` | `10.62.128.0/17` | Plage secondaire pour les IP des pods. Ne doit pas chevaucher la plage des nœuds ou des services. |
| `service_cidr_block` | `10.64.128.0/20` | Plage secondaire pour les ClusterIPs des services. Ne doit pas chevaucher la plage des nœuds ou des pods. |

### Group 4 — Istio Features {#group-4--istio-features}

| Variable | Par défaut | Description |
|---|---|---|
| `istio_version` | `1.32.2` | Version d'Istio open-source à installer (majeure.mineure.correctif). Doit être prise en charge par le canal de publication choisi. |
| `install_ambient_mesh` | `false` | `false` installe le mode sidecar (Envoy par pod) ; `true` installe le mode ambient (ztunnel par nœud + waypoints optionnels). |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id` | Reprend l'**entrée** `deployment_id` et non le suffixe généré. Lorsque l'entrée est laissée à sa valeur par défaut (`null`), cette sortie est vide bien que les ressources soient tout de même nommées avec un suffixe aléatoire généré automatiquement. |
| `project_id` | L'ID du projet de destination. |
| `cluster_credentials_cmd` | Commande `gcloud container clusters get-credentials` prête à l'emploi pour le cluster. |
| `external_ip` | Renvoie **toujours** `IP not available` — elle lit `scripts/app/external_ip.txt`, un fichier que ce module ne crée jamais. Lisez plutôt l'adresse IP à partir du service `istio-ingressgateway` (ou des journaux de déploiement). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `pod_cidr_block` / `service_cidr_block` / `ip_cidr_ranges` | plages sans chevauchement | Critique | Des plages secondaires qui se chevauchent (entre elles ou avec des réseaux appairés/sur site) empêchent la création du cluster ou provoquent des conflits de routage difficiles à annuler. |
| `install_ambient_mesh` | choisi une fois au déploiement | Élevé | Le modifier ultérieurement supprime le mesh et installe l'autre : prévoyez quelques minutes d'interruption de service, et consultez la section « Changement de mode » ci-dessus. |
| `istio_version` | un vrai tag publié (ex. : `1.32.2`) | Élevé | Une version indisponible ou non prise en charge entraîne l'échec du téléchargement/de l'installation `istioctl`, laissant le cluster sans mesh. |
| `create_cluster` / `gke_cluster` | correspondent à la vraie cible | Élevé | Avec `create_cluster = false`, un nom `gke_cluster` erroné provoque l'échec de la recherche du cluster existant et l'installation est abandonnée. |
| `create_network` avec un réseau existant | `network_name` / `subnet_name` corrects | Élevé | Un nom de réseau/sous-réseau existant erroné fait échouer la recherche ou place le cluster dans un réseau non intentionnel. |
| Attentes concernant l'IP d'ingress | lire depuis le service, pas depuis `external_ip` | Moyen | Compter sur la sortie `external_ip` (souvent `IP not available`) génère de la confusion ; l'IP du LoadBalancer se trouve toujours sur le service `istio-ingressgateway`. |
| `release_channel` | `REGULAR` | Moyen | `RAPID` importe des versions précoces de Kubernetes qui peuvent ne pas être validées par rapport à la version `istio_version` choisie ; `NONE` désactive l'application automatique de correctifs. |
| Nœuds préemptibles (fixes) | acceptables pour les labs uniquement | Moyen | Les deux nœuds peuvent être récupérés simultanément, rendant brièvement le plan de contrôle et la passerelle indisponibles. Ne convient pas à la production. |
| Attente d'une application de démo intégrée | déployer votre propre charge de travail | Faible | Le module installe uniquement le mesh ; aucun trafic n'est servi tant que vous ne déployez pas une charge de travail dans l'espace de noms `default`. |

---

Pour un guide pratique complet sur le déploiement, la vérification, l'exploitation, l'observabilité et le démontage de ce module — incluant l'exploration du mode sidecar par rapport au mode ambient ainsi que la pile d'observabilité —, consultez le **[guide de lab Istio on GKE](../labs/Istio_GKE.md)**.
