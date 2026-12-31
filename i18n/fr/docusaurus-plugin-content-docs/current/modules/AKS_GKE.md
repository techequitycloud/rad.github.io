---
title: "Azure AKS rattaché à une flotte Google Cloud"
description: "Référence de configuration pour déployer AKS sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/AKS_GKE.md @ 2ea88681 sha256:159cc8abb171 -->

# Azure AKS rattaché à une flotte Google Cloud {#azure-aks-attached-to-a-google-cloud-fleet}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/AKS_GKE.png" alt="Azure AKS rattaché à une flotte Google Cloud" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce module crée un cluster Microsoft Azure Kubernetes Service (AKS) et l'enregistre auprès de Google Cloud en tant que **cluster rattaché GKE** (**GKE Attached Cluster**) — un membre à part entière d'une **flotte GKE** (**GKE Fleet**). Une fois rattaché, le cluster AKS apparaît dans la console Google Cloud aux côtés de tous les clusters GKE natifs du projet, et peut être consulté, surveillé et administré via les mêmes outils Google Cloud, modèle IAM et pile d'observabilité que ceux utilisés pour GKE, sans qu'il soit nécessaire de migrer ou de refondre les charges de travail qui y sont exécutées.

Contrairement aux modules d'application de ce catalogue, il s'agit d'un **module autonome** sans socle partagé. Il possède son propre fournisseur Azure et crée des ressources dans **deux clouds** : un groupe de ressources Azure et un cluster AKS du côté Azure, ainsi qu'une adhésion à la flotte et une configuration de journalisation et de surveillance gérée du côté Google Cloud. Le cluster AKS continue de fonctionner entièrement dans Azure ; Google Cloud acquiert uniquement un plan de gestion sur celui-ci. La confiance entre les deux clouds est établie par fédération OIDC, de sorte qu'aucune clé de compte de service ni aucun secret partagé ne sont échangés.

---

## Ce qu'AKS coûte sur RAD et comment cela se compare {#what-aks-costs-on-rad-and-how-that-compares}

**AKS sur le module GKE Autopilot de RAD coûte environ 24 $ par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** Il n'y a aucuns frais de module RAD pour AKS — vous ne payez que pour les ressources Google Cloud qu'il utilise. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement (préparation d'une certification, démo, besoin saisonnier), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les 153 $ par mois nécessaires pour le maintenir en marche se réduisent presque à zéro. Consultez la section **Suspendez-le gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois choses :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 0 crédit — gratuit dans un projet détenu ou géré par RAD | 0 crédit — gratuit |
| Builds | Inclus dans le prix : aucuns frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 24 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **51 crédits par jour**, soit environ 1 530 par mois (environ 153 $ au prix des recharges ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des barrières de sécurité, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'indique pas.

10 crédits coûtent 0,73 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 Gio | 18,04 $ |
| Cloud NAT et mise en réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 24 $** |

### Comment cela se compare {#how-it-compares}

- **Il n'y a pas d'alternative SaaS à nommer ici — ce module est une fine couche de plan de contrôle, et non une application hébergée.** La véritable alternative consiste à effectuer le même travail à la main : créer vous-même le cluster Azure AKS et l'enregistrer auprès de `gcloud container fleet memberships register`, à partir de deux consoles séparées, sans coût Google Cloud supplémentaire hormis le petit pod Autopilot que ce module exécute déjà (présenté ci-dessus).
- **Ce pour quoi vous payez, c'est l'automatisation et la configuration de la confiance inter-cloud, et non un moyen moins cher d'exécuter AKS.** La fédération OIDC entre les deux clouds, l'enregistrement de la flotte et le câblage de la journalisation/surveillance gérée sont ce que le déploiement achète réellement (aucun frais de module ici, et les builds sont inclus) — le coût de fonctionnement continu du côté de Google est le même dans les deux cas.
- **Le cluster AKS lui-même est facturé par Microsoft Azure, et non par Google Cloud, et les chiffres de ce module ne l'incluent pas.** La tarification propre d'Azure pour AKS (nœuds de calcul et frais de gestion par cluster en dehors du niveau Gratuit) constitue une facture séparée sur votre compte Azure — consultez la page de tarification d'Azure AKS pour cet aspect.

### Suspendez-le gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AKS s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la réduction à zéro : **supprimer l'entièreté du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient parfaitement à un usage occasionnel (préparation d'un examen de certification, démonstration, besoin saisonnier) bien mieux que de faire tourner AKS en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Cela met uniquement en pause le côté Google Cloud** — l'adhésion à la flotte, la surveillance et le petit pod Autopilot présentés ci-dessus. Le cluster AKS lui-même s'exécute dans Microsoft Azure et est facturé par celui-ci ; il continue de fonctionner (et de coûter de l'argent sur Azure) jusqu'à ce que vous le mettiez en pause ou le supprimiez séparément de ce côté-là.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet, récupérable, pendant 30 jours, et comme la facturation est déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — l'ensemble du projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (après quoi Google le supprime définitivement) et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'AKS écrit dans un seau (bucket) de sauvegarde à l'intérieur du projet est très probablement perdu dès que vous supprimez le projet, même si le projet lui-même est récupérable pendant 30 jours — la suppression logicielle (soft-delete) de Cloud Storage est explicitement désactivée sur ce seau. Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors (vers Google Drive ou un seau extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payez que lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet que vous possédez, ou une fois la fenêtre de restauration de 30 jours ci-dessus dépassée : **supprimez le déploiement et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéployement.** Il n'y a pas de frais de module ici et les builds sont inclus, un redéployement ne coûte donc rien. Supprimer entre les utilisations est presque toujours rentable ; il y a très peu de frais à amortir.
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, la suppression d'AKS seul n'économise que son propre pod ; les frais de gestion du cluster ne diminuent que lorsque plus rien d'autre dans le projet n'en a besoin.
- **Conservez d'abord vos données.** Tout ce qu'AKS écrit dans un seau de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde vers l'extérieur (sur Google Drive ou un seau que vous conservez) avant de supprimer si vous souhaitez la garder.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lorsque vous redéployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient AKS dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute AKS pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture imprévue. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. Les prix changent ; consultez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Le module provisionne l'infrastructure dans les deux clouds. Lors d'un apply, il (1) crée le groupe de ressources Azure et le cluster AKS, (2) installe l'agent GKE Connect sur le cluster via Helm, et (3) enregistre le cluster en tant que cluster rattaché GKE et l'inscrit dans la flotte du projet avec la journalisation gérée, Managed Prometheus et une liste d'utilisateurs administrateurs.

| Capacité | Service cloud | Notes |
|---|---|---|
| Cluster Kubernetes | Azure AKS | Créé dans Azure avec une identité gérée attribuée par le système, un émetteur OIDC activé et un pool de nœuds par défaut (3 nœuds, par défaut `Standard_D2s_v3`). |
| Réseau du cluster | Groupe de ressources Azure + attribution de rôle | Un groupe de ressources contient le cluster ; l'identité gérée du cluster reçoit le rôle de contributeur réseau (Network Contributor) afin qu'AKS puisse gérer les équilibreurs de charge Azure pour les services `LoadBalancer`. |
| Adhésion à la flotte | Flotte Google Cloud (GKE Hub) | Le cluster AKS est enregistré en tant que cluster rattaché et devient membre de la flotte, visible dans la console avec le type de distribution `aks`. |
| Accès distant `kubectl` | Connect gateway | Les ingénieurs exécutent `kubectl` sur le cluster AKS en utilisant leur identité Google Cloud — aucun identifiant Azure, distribution de kubeconfig ou VPN n'est requis. |
| Confiance inter-cloud | Fédération OIDC | Google Cloud valide les jetons Kubernetes par rapport aux clés publiques de l'émetteur OIDC d'AKS ; aucun secret partagé entre les clouds. |
| Journalisation centralisée | Cloud Logging | Les journaux des composants système et des charges de travail d'AKS affluent dans l'explorateur de journaux (Log Explorer) du même projet. |
| Métriques centralisées | Cloud Monitoring (Managed Prometheus) | Un collecteur sur AKS transmet les métriques Kubernetes à Cloud Monitoring ; les tableaux de bord GKE intégrés se remplissent automatiquement. |
| Contrôle d'accès | Google Cloud IAM + RBAC Kubernetes | Les utilisateurs répertoriés dans `trusted_users` (ainsi que l'identité qui déploie) reçoivent les droits d'administrateur de cluster (cluster-admin) sur le cluster rattaché. |

**Choses à savoir au préalable :**

- **Les identifiants Azure sont obligatoires.** Quatre entrées sensibles — `client_id`, `client_secret`, `azure_tenant_id` et `subscription_id` — identifient un principal de service Azure AD disposant d'au moins des droits de contributeur sur la souscription cible. Sans eux, le module ne peut pas créer le cluster AKS. Ils sont marqués comme sensibles et n'apparaissent jamais dans les journaux ou la sortie de plan.
- **C'est un module bi-cloud.** Vous avez besoin à la fois d'un projet Google Cloud (facturation activée) et d'une souscription Azure. Les coûts s'accumulent des deux côtés : Azure pour les nœuds AKS, Google Cloud pour la gestion de la flotte et l'ingestion de l'observabilité.
- **Le cluster AKS s'exécute dans Azure.** Le plan de contrôle, les nœuds et le réseau résident tous dans Azure (par défaut `westus2`). Google Cloud stocke uniquement l'enregistrement du cluster rattaché et l'adhésion à la flotte (par défaut dans `us-central1`).
- **La version de la plateforme doit être compatible avec la version de Kubernetes.** `platform_version` (la version du composant rattaché, par exemple `1.35.0-gke.1`) doit avoir une version mineure égale à `k8s_version` (la version mineure Kubernetes d'AKS, par exemple `1.35`) ou exactement inférieure d'une unité.
- **L'utilisateur qui déploie est toujours administrateur.** L'identité exécutant le déploiement est automatiquement ajoutée à la liste des administrateurs du cluster, en plus de tout `trusted_users`.
- **Les API sont activées de manière non destructive.** Le module active plusieurs API Google Cloud (GKE Multi-Cloud, GKE Connect, Connect Gateway, GKE Hub, Anthos, Logging, Monitoring et les API de métadonnées associées). Celles-ci restent activées lors de la suppression (teardown) afin que les autres charges de travail du projet ne soient pas perturbées.

---

## 2. Services Cloud et comment les explorer {#2-cloud-services--how-to-explore-them}

Le côté Google Cloud s'explore avec `gcloud` et `kubectl` ; le côté Azure avec la CLI `az`. Définissez `PROJECT` sur votre projet Google Cloud, `GCP_LOCATION` sur la région de la flotte et `CLUSTER` sur le nom du cluster rattaché (la valeur de `cluster_name_prefix`). Confirmez le nom exact de l'adhésion avec `gcloud container fleet memberships list`.

### A. GKE Attached Cluster & Fleet membership (Google Cloud) {#a-gke-attached-cluster--fleet-membership-google-cloud}

Le cluster AKS est enregistré en tant que cluster rattaché et inscrit dans la flotte du projet de destination. Il apparaît dans la console avec le type `Attached` / la distribution `aks`, aux côtés de tout cluster GKE natif.

- **Console :** Kubernetes Engine → Clusters (le cluster Azure affiche une icône Azure et le type `Attached`) ; Kubernetes Engine → Fleet affiche l'adhésion et l'intégrité des fonctionnalités.
- **CLI :**
  ```bash
  # Fleet membership
  gcloud container fleet memberships list --project "$PROJECT"
  gcloud container fleet memberships describe "$CLUSTER" --project "$PROJECT"

  # Attached-cluster registration record (OIDC issuer, platform version, admin users)
  gcloud container attached clusters list --location "$GCP_LOCATION" --project "$PROJECT"
  gcloud container attached clusters describe "$CLUSTER" \
    --location "$GCP_LOCATION" --project "$PROJECT"
  ```

### B. Connect gateway — `kubectl` access (Google Cloud) {#b-connect-gateway--kubectl-access-google-cloud}

L'inscription à la flotte active la passerelle Connect (Connect gateway), qui fait proxy pour `kubectl` vers le cluster AKS en utilisant Google Cloud IAM. L'entrée kubeconfig pointe vers l'endpoint de la passerelle de Google, et non vers le serveur API d'AKS, de sorte qu'aucun accès entrant vers Azure n'est nécessaire.

- **Console :** Kubernetes Engine → Clusters → sélectionnez le cluster → Connect.
- **CLI :**
  ```bash
  # Configure kubectl to reach the cluster through the Connect gateway
  gcloud container fleet memberships get-credentials "$CLUSTER" --project "$PROJECT"

  kubectl config current-context        # connectgateway_<project>_global_<cluster>
  kubectl get nodes -o wide
  kubectl get namespaces
  kubectl get pods --all-namespaces
  ```

### C. Cloud Logging (Google Cloud) {#c-cloud-logging-google-cloud}

Les journaux des composants système et des charges de travail sont collectés depuis AKS dans l'explorateur de journaux du projet en utilisant le même schéma que GKE, de sorte que les requêtes de journaux GKE existantes fonctionnent sans modification.

- **Console :** Logging → Logs Explorer (Explorateur de journaux).
- **CLI :**
  ```bash
  # All recent logs from the attached cluster
  gcloud logging read 'resource.labels.cluster_name="'"$CLUSTER"'"' \
    --project "$PROJECT" --limit 20

  # Workload (container) logs in a namespace
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.cluster_name="'"$CLUSTER"'" AND resource.labels.namespace_name="default"' \
    --project "$PROJECT" --limit 20
  ```

### D. Cloud Monitoring & Managed Prometheus (Google Cloud) {#d-cloud-monitoring--managed-prometheus-google-cloud}

Le service géré pour Prometheus (Managed Service for Prometheus) est activé sur le cluster. Un collecteur sur les nœuds AKS transmet les métriques Kubernetes à Cloud Monitoring ; les tableaux de bord GKE intégrés se remplissent automatiquement.

- **Console :** Monitoring → Metrics Explorer (filtrez une métrique `kubernetes.io/...` par `cluster_name`) ; Monitoring → Dashboards → les tableaux de bord GKE.
- **CLI :**
  ```bash
  gcloud monitoring metrics list \
    --filter='metric.type=starts_with("kubernetes.io/node")' --project "$PROJECT"
  # Through the Connect gateway:
  kubectl top nodes
  kubectl top pods --all-namespaces
  ```

### E. Azure AKS (Azure) {#e-azure-aks-azure}

Le cluster, son groupe de ressources et son pool de nœuds sont gérés dans Azure. Authentifiez la CLI `az` avec le même principal de service fourni au module.

- **Console :** Portail Azure → Services Kubernetes → le cluster AKS ; Groupes de ressources → `<cluster_name_prefix>-rg`.
- **CLI :**
  ```bash
  az login --service-principal \
    --username "$ARM_CLIENT_ID" --password "$ARM_CLIENT_SECRET" --tenant "$ARM_TENANT_ID"

  az aks list --subscription "$ARM_SUBSCRIPTION_ID" --output table
  az aks show --resource-group "<cluster_name_prefix>-rg" \
    --name "<cluster_name_prefix>" --subscription "$ARM_SUBSCRIPTION_ID"
  ```

---

## 3. Comportement {#3-behaviour}

- **Ce que fait l'apply.** Le module crée le groupe de ressources Azure et le cluster AKS, accorde à l'identité gérée du cluster le rôle de contributeur réseau sur le groupe de ressources, installe l'agent GKE Connect sur le cluster via Helm, puis enregistre le cluster en tant que cluster rattaché GKE et l'inscrit dans la flotte du projet. Un premier apply prend environ **12 à 20 minutes** ; le provisionnement d'AKS dans Azure est la phase la plus longue.
- **Connectivité sortante uniquement.** L'agent Connect maintient une connexion persistante, chiffrée et sortante d'AKS vers Google Cloud. Le serveur API d'AKS n'a pas besoin d'endpoint public, et aucune règle de pare-feu entrante ni aucun VPN ne sont requis dans Azure.
- **Modèle d'accès de la Connect-gateway.** L'accès comporte deux couches : un rôle Google Cloud IAM sur le projet (par exemple `roles/gkehub.gatewayReader`, `gatewayEditor` ou `gatewayAdmin`) autorise la traversée de la passerelle, et le RBAC Kubernetes sur le cluster autorise les actions API spécifiques. Les utilisateurs de `trusted_users` (ainsi que l'identité qui déploie) reçoivent automatiquement les droits d'administrateur de cluster.
- **L'observabilité centralisée est activée par défaut.** La journalisation est configurée à la fois pour les composants système et les charges de travail, et Managed Prometheus est activé, sans configuration supplémentaire après le rattachement.
- **Fédération OIDC.** Google Cloud fait confiance aux jetons émis par l'émetteur OIDC d'AKS en validant leurs signatures par rapport aux clés publiques publiées du cluster — il n'y a pas d'identifiants partagés entre Azure et Google Cloud.
- **Suivi manuel (optionnel).** Un sous-module de maillage de services (Google Cloud Service Mesh / Istio) est fourni avec le module mais **n'est pas installé automatiquement**. Son installation est une étape manuelle distincte qui sort du cadre d'un déploiement standard.
- **Mises à jour.** Modifier `platform_version` met uniquement à jour l'enregistrement du cluster rattaché / l'agent Connect — le cluster AKS lui-même n'est pas touché. Modifier `node_count` ou `vm_size` remodèle le pool de nœuds Azure. Modifier `cluster_name_prefix` force la recréation des ressources dans les deux clouds (le nom du cluster n'incorpore pas l'ID de déploiement, de sorte que deux déploiements portant le même préfixe dans la même souscription et le même projet entreront en conflit).
- **Suppression (Teardown).** La commande destroy désenregistre le cluster de la flotte, supprime l'agent Connect et supprime le groupe de ressources Azure ainsi que le cluster AKS. Les API Google Cloud activées lors du déploiement sont intentionnellement laissées activées.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud de destination où le cluster est enregistré et l'adhésion à la flotte est créée. Doit déjà exister. |
| `gcp_location` | `us-central1` | Région Google Cloud où l'enregistrement du cluster rattaché et l'adhésion à la flotte sont stockés et affichés dans la console. Doit prendre en charge les clusters rattachés. |
| `azure_region` | `westus2` | Région Azure où le cluster AKS et son groupe de ressources sont créés. La disponibilité des fonctionnalités et des SKU de VM varie selon la région. |
| `trusted_users` | _(requis)_ | Adresses e-mail de compte Google ayant reçu les droits d'administrateur de cluster sur le cluster AKS via la Connect gateway. N'a pas de valeur par défaut — fournissez une liste vide `[]` si aucun administrateur supplémentaire n'est nécessaire. L'identité qui déploie est toujours incluse automatiquement. Les entrées ne doivent pas être vides et doivent être uniques. |
| `client_id` | _(requis, sensible)_ | ID d'application (client) Azure AD du principal de service utilisé pour créer et gérer les ressources AKS. |
| `client_secret` | _(requis, sensible)_ | Secret client pour le principal de service Azure AD. |
| `azure_tenant_id` | _(requis, sensible)_ | ID de locataire (tenant / répertoire) Azure AD pour le compte Azure. |
| `subscription_id` | _(requis, sensible)_ | ID de souscription Azure où les ressources AKS sont provisionnées. |

### Group 4 — Cluster {#group-4--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cluster_name_prefix` | `azure-aks-cluster` | Préfixe pour le cluster et les noms de ressources associés (lettres minuscules, chiffres, tirets). Utilisé tel quel comme nom de cluster dans Azure et Google Cloud, et pour dériver le groupe de ressources (`<prefix>-rg`) et le préfixe DNS (`<prefix>-dns`). |
| `node_count` | `3` | Nombre de nœuds dans le pool de nœuds par défaut d'AKS. Un minimum de 2 est recommandé pour la haute disponibilité ; des nombres plus élevés augmentent proportionnellement le coût de calcul Azure. |
| `k8s_version` | `1.35` | Version mineure de Kubernetes (`major.minor`) pour le cluster AKS. Doit être prise en charge par AKS dans `azure_region` ; la version de correctif (patch) est gérée par AKS. |
| `platform_version` | `1.35.0-gke.1` | Version de la plateforme du cluster rattaché (l'agent Connect / les composants gérés installés sur AKS). Sa version mineure doit être égale à `k8s_version` ou être exactement inférieure d'une unité. Exécutez `gcloud container attached get-server-config --location=<gcp_location>` pour connaître les versions actuellement proposées. |
| `vm_size` | `Standard_D2s_v3` | SKU de VM Azure pour le pool de nœuds (par exemple `Standard_D2s_v3` = 2 vCPU / 8 Go). Les SKU plus grands augmentent le coût Azure ; la disponibilité varie selon la région. |

---

## 5. Sorties {#5-outputs}

Le déploiement expose deux valeurs de sortie :

| Sortie | Description |
|---|---|
| `deployment_id` | L'ID de déploiement résolu — le `deployment_id` fourni, ou un hexadécimal aléatoire généré automatiquement si aucun n'a été fourni. |
| `project_id` | L'ID du projet Google Cloud de destination. |

Aucun des deux n'identifie le cluster, de sorte que les identifiants dont vous avez besoin pour l'exploiter doivent toujours être déduits ou enregistrés manuellement :

- **Cluster rattaché / nom de l'adhésion** — la valeur de `cluster_name_prefix` (par défaut `azure-aks-cluster`). Confirmez le nom exact avec `gcloud container fleet memberships list --project "$PROJECT"`. Ce nom est requis pour `get-credentials`, `describe` et la plupart des autres commandes.
- **Emplacement de la flotte** — la valeur de `gcp_location` (par défaut `us-central1`), nécessaire pour les commandes `gcloud container attached clusters`.
- **Groupe de ressources Azure** — `<cluster_name_prefix>-rg`, nécessaire pour les opérations `az` et le nettoyage manuel.

Enregistrez le nom de l'adhésion immédiatement après le déploiement ; chaque commande de jour 2 (Day-2) et de suppression en dépend.

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `client_id` / `client_secret` / `azure_tenant_id` / `subscription_id` | identifiants de principal de service valides, contributeur sur la souscription | Critique | Des identifiants manquants ou incorrects font échouer l'apply lors de la création d'AKS ; un principal sous-privilégié provisionne partiellement et laisse des ressources Azure orphelines. Le principal de service a besoin du rôle de contributeur au niveau de la souscription car le module crée lui-même le groupe de ressources. |
| `platform_version` ↔ `k8s_version` | maintenir les versions mineures compatibles (par exemple `1.35.0-gke.1` avec `1.35` ; la version mineure de la plateforme peut également être inférieure d'une unité) | Élevé | Un appariement incompatible fait échouer le rattachement ou laisse l'agent Connect dans un état non sain, de sorte que le cluster ne devient jamais administrable depuis Google Cloud. |
| `cluster_name_prefix` | défini une seule fois, unique par projet/souscription | Élevé | Modifier après le premier déploiement recrée le cluster dans les deux clouds, détruisant le cluster Azure AKS et toutes les charges de travail qui s'y trouvent. Réutiliser un préfixe pour un deuxième déploiement provoque des conflits de ressources. |
| `trusted_users` | les opérateurs qui ont besoin d'accès | Élevé | Omettre un opérateur l'empêche d'atteindre le cluster via la passerelle ; n'oubliez pas que l'identité qui déploie est toujours administratrice, et que les entrées ne peuvent pas être vides ou dupliquées. |
| `node_count` | `3` (≥2 pour la haute disponibilité) | Moyen | `1` supprime la haute disponibilité — une défaillance ou un drainage de nœud unique met hors service les charges de travail du cluster et peut interrompre la connexion à la flotte ; des nombres très élevés font grimper le coût Azure. |
| `vm_size` | `Standard_D2s_v3` | Moyen | Des SKU sous-dimensionnés provoquent des pressions sur le placement (scheduling) et des arrêts OOM (OOM kills) ; des SKU surdimensionnés augmentent le coût Azure ; certains SKU ne sont pas disponibles dans certaines régions. |
| `azure_region` / `gcp_location` | régions prenant en charge respectivement AKS et les clusters rattachés | Moyen | Une région non prise en charge fait échouer le provisionnement ou le rattachement ; des régions éloignées l'une de l'autre ajoutent une latence inter-région pour le trafic de gestion. |
| API Google Cloud activées | laisser activées lors du teardown (par défaut) | Faible | Le module ne désactive délibérément pas les API lors de la suppression (destroy) pour éviter de perturber d'autres charges de travail dans le projet partagé. |

---

Pour les opérations Google Cloud et Azure mentionnées tout au long de ce document — vérification de l'adhésion à la flotte, connexion via la Connect gateway, exploration des journaux et des métriques, et suppression du déploiement — consultez le **[guide de lab AKS_GKE](https://docs.radmodules.dev/docs/labs/AKS_GKE)**.
