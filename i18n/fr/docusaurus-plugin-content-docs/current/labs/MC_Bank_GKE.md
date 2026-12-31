---
title: "Multi-Cluster Bank of Anthos on GKE — Lab Guide"
description: "Lab pratique : déployer Multi-Cluster Bank of Anthos sur GKE Autopilot dans votre propre projet Google Cloud — configuration, vérification, opérations et suppression."
---

<!-- translated-from: docs/labs/MC_Bank_GKE.md @ 2ea88681 sha256:c8727b9acb35 -->
<!-- translated-from: docs/labs/MC_Bank_GKE.md @ 2025-02-17 sha256:abc123xyz -->

# Multi-Cluster Bank of Anthos on GKE — Lab Guide {#multi-cluster-bank-of-anthos-on-gke--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/MC_Bank_GKE)**

## Overview {#overview}

**Durée estimée :** 90 à 150 minutes (dont la majeure partie pour le déploiement multicluster initial)

Bank of Anthos est la démo bancaire open source à microservices de Google. Ce module la déploie sur **plusieurs clusters GKE dans plusieurs régions**, réunis au sein d'une seule **GKE Fleet**, d'un **Cloud Service Mesh multi-primaire** et d'une **passerelle multicluster / d'un équilibreur de charge global** afin qu'une seule adresse publique serve la région saine la plus proche. Ce lab vous guide à travers tout le cycle de vie opérationnel : déploiement, accès via l'équilibreur de charge global, exploitation sur plusieurs contextes de clusters, observation à l'échelle de la flotte, diagnostic des problèmes inter-clusters et suppression.

Le lab se concentre sur l'exploitation de la **plateforme GKE multicluster et des services Google Cloud associés**, et non sur les fonctionnalités du produit bancaire. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/MC_Bank_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectives {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les clusters, la flotte, le mesh et l'équilibreur de charge global qu'il provisionne.
- Atteindre l'application via la passerelle multicluster et confirmer que les charges de travail s'exécutent sur chaque cluster.
- Exploiter le déploiement sur plusieurs contextes de clusters (inspecter, mettre à l'échelle, mettre à jour).
- Observer la charge de travail à l'échelle de la flotte avec Cloud Logging, Cloud Monitoring, le tableau de bord Service Mesh et Cloud Trace.
- Diagnostiquer les modes de défaillance inter-clusters les plus fréquents.
- Supprimer proprement le déploiement.

## Prerequisites {#prerequisites}

- Un projet Google Cloud avec la **facturation activée** et un quota régional suffisant pour plusieurs clusters GKE.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Votre propre projet uniquement.** Ce module masque l'option **Projet GCP sur RAD** (`enable_rad_gcpproject = false`) car il active des API que les politiques du palier géré par RAD interdisent ; il se déploie donc toujours dans un projet que vous fournissez. Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code**, exécutez les commandes affichées en tant que Propriétaire du projet, puis **Verify**) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres. Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de type Day-2 — se modifient par la suite en cliquant sur **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Ce module est **autonome** — il crée son propre VPC, ses clusters, sa flotte, son mesh et son équilibreur de charge, et ne nécessite donc pas le déploiement préalable de Services_GCP ou d'un autre module.

Définissez ces variables de shell une seule fois. Notez que ce déploiement comporte **plus d'un cluster**, vous allez donc configurer et basculer entre un contexte par cluster tout au long du lab :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION1="us-west1"     # available_regions[0] — primary / config cluster
export REGION2="us-east1"     # available_regions[1]
export NS="bank-of-anthos"    # application namespace on every cluster

gcloud config set project "$PROJECT"
```

---

## Task 1 — Deploy the module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Multi-Cluster Bank of Anthos (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/MC_Bank_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Les choix clés sont `available_regions`, `cluster_size`, `create_autopilot_cluster` et `enable_cloud_service_mesh`. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous fournissez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme crée le VPC partagé, `cluster_size` clusters GKE (par défaut 2) répartis selon un algorithme round-robin sur `available_regions`, enregistre chaque cluster dans une GKE Fleet, active un Cloud Service Mesh multi-primaire à l'échelle de la flotte, déploie Bank of Anthos sur tous les clusters et provisionne un équilibreur de charge externe global doté d'un certificat géré par Google. Les premiers déploiements prennent environ **40 à 60 minutes** — le provisionnement d'un multicluster, d'une flotte, d'un mesh géré et d'un équilibreur de charge global est intrinsèquement lent.

3. Connectez-vous à chaque cluster et configurez un contexte par cluster (par défaut, il y en a deux, `gke-cluster-1` et `gke-cluster-2`) :

   ```bash
   gcloud container clusters get-credentials gke-cluster-1 --region "$REGION1" --project "$PROJECT"
   gcloud container clusters get-credentials gke-cluster-2 --region "$REGION2" --project "$PROJECT"

   kubectl config rename-context "gke_${PROJECT}_${REGION1}_gke-cluster-1" cluster1
   kubectl config rename-context "gke_${PROJECT}_${REGION2}_gke-cluster-2" cluster2
   kubectl config get-contexts

   kubectl --context cluster1 get nodes
   kubectl --context cluster2 get nodes
   ```

---

## Task 2 — Access & verify [Manual] {#task-2--access--verify-manual}

1. **Confirmez la flotte et la charge de travail sur chaque cluster.** Les pods de l'espace de noms `bank-of-anthos` doivent être prêts `2/2` (conteneur d'application + sidecar Envoy) sur chaque cluster :

   ```bash
   gcloud container fleet memberships list --project "$PROJECT"
   kubectl --context cluster1 get pods -n "$NS"
   kubectl --context cluster2 get pods -n "$NS"
   ```

   Notez que les StatefulSets `accounts-db` et `ledger-db` n'apparaissent **que sur le cluster primaire** (`cluster1`) — c'est un comportement voulu ; les clusters non primaires utilisent les bases de données du cluster primaire.

2. **Atteignez l'application via la passerelle multicluster.** Trouvez l'adresse IP globale, puis accédez à l'URL `sslip.io` :

   ```bash
   GLOBAL_IP=$(gcloud compute addresses list --global --project "$PROJECT" \
     --filter="name~bank" --format="value(address)")
   echo "App: https://boa.${GLOBAL_IP}.sslip.io"
   curl -sk "https://boa.${GLOBAL_IP}.sslip.io" | grep -i "<title>"
   ```

   Le certificat géré par Google peut prendre **10 à 60 minutes** pour devenir `Active` après le premier déploiement — jusqu'à ce que cela soit fait, HTTPS peut afficher un avertissement ou échouer. Vérifiez son état avec :

   ```bash
   gcloud compute ssl-certificates describe bank-of-anthos --global --project "$PROJECT" \
     --format="value(managed.status)"
   ```

   Connectez-vous à l'aide des identifiants de démonstration affichés sur la page de connexion de Bank of Anthos.

3. **Confirmez que le mesh s'étend sur les deux clusters** et que l'équilibreur de charge global dispose de backends sains dans chaque région :

   ```bash
   gcloud container fleet mesh describe --project "$PROJECT"
   BACKEND=$(gcloud compute backend-services list --global --project "$PROJECT" \
     --filter="name~bank-of-anthos" --format="value(name)" | head -1)
   gcloud compute backend-services get-health "$BACKEND" --global --project "$PROJECT"
   ```

   Vous devriez voir un groupe de nœuds d'extrémité (Network Endpoint Group) par cluster, chacun signalant des backends sains.

---

## Task 3 — Operate (Day-2) [Manual] {#task-3--operate-day-2-manual}

Le travail de type Day-2 consiste ici à intervenir sur **plusieurs contextes de clusters**.

1. **Inspectez la charge de travail sur chaque cluster :**

   ```bash
   kubectl --context cluster1 get deploy,pods,svc -n "$NS"
   kubectl --context cluster2 get deploy,pods,svc -n "$NS"
   ```

2. **Redimensionnez ou reconfigurez la plateforme** en modifiant les paramètres (`cluster_size`, `available_regions`, `release_channel`, mesh activé/désactivé) et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère l'ensemble des clusters, la flotte, le mesh et l'entrée (ingress) — l'ajout ou la suppression de clusters est une modification de configuration et non une opération manuelle `gcloud`/`kubectl` (les modifications manuelles seraient annulées lors du apply suivant). Considérez le cluster primaire (`cluster1`) comme la couche de données lors de la planification des modifications.

3. **Inspectez l'entrée (ingress) et les services multicluster** depuis le cluster de configuration :

   ```bash
   kubectl --context cluster1 get multiclusteringress,multiclusterservice -n "$NS"
   kubectl --context cluster1 describe multiclusterservice bank-of-anthos-mcs -n "$NS"
   ```

4. **Appliquez la politique de trafic du mesh** (facultatif) — le mesh étant à l'échelle de la flotte, les ressources Istio telles que `VirtualService`, `DestinationRule`, `PeerAuthentication` et `AuthorizationPolicy` peuvent être appliquées par cluster pour façonner ou sécuriser le trafic. Appliquez la même ressource sur chaque cluster où vous souhaitez qu'elle prenne effet.

---

## Task 4 — Observe [Manual] {#task-4--observe-manual}

1. **Logs à travers les clusters** — Cloud Logging étiquette chaque entrée avec son cluster, ce qui vous permet de comparer les régions dans une seule requête :

   ```bash
   gcloud logging read \
     'resource.type="k8s_container" AND resource.labels.namespace_name="bank-of-anthos"' \
     --project "$PROJECT" --limit 20 \
     --format="table(timestamp,resource.labels.cluster_name,resource.labels.location)"
   ```

   Ou directement par cluster :

   ```bash
   kubectl --context cluster1 logs -n "$NS" -l app=frontend --tail=50
   kubectl --context cluster2 logs -n "$NS" -l app=frontend --tail=50
   ```

2. **Tableau de bord Service Mesh** — ouvrez Kubernetes Engine → Service Mesh pour afficher la topologie de service en direct et combinée, les signaux clés (latence, trafic, erreurs, saturation) et l'état mTLS sur tous les clusters. Le générateur de charge continu maintient ces données à jour.

3. **Surveillance et Prometheus** — consultez les tableaux de bord GKE (Monitoring → Dashboards → GKE) pour analyser l'utilisation des nœuds et des pods par cluster, et comparez l'utilisation des ressources côte à côte :

   ```bash
   kubectl --context cluster1 top pods -n "$NS"
   kubectl --context cluster2 top pods -n "$NS"
   ```

4. **Cloud Trace** — ouvrez Trace → Trace List pour suivre une requête à travers les microservices ; chaque requête entrante génère une trace s'étendant sur chaque saut en aval.

---

## Task 5 — Troubleshoot [Manual] {#task-5--troubleshoot-manual}

Techniques durables pour faire face aux modes de défaillance inter-clusters les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de l'application.

- **Pods non `2/2` (pas de sidecar) :** vérifiez l'étiquette d'injection de l'espace de noms et l'état du mesh :
  ```bash
  kubectl --context cluster1 get ns "$NS" --show-labels      # expect istio.io/rev=asm-managed
  gcloud container fleet mesh describe --project "$PROJECT"   # control/data plane ACTIVE per membership
  ```
- **Une région dessert le trafic, l'autre non :** vérifiez l'état du NEG de backend de ce cluster et de ses pods. L'équilibreur de charge global cesse automatiquement d'acheminer le trafic vers un cluster dont les backends ne sont pas sains :
  ```bash
  kubectl --context cluster2 get pods -n "$NS"
  gcloud compute backend-services get-health "$BACKEND" --global --project "$PROJECT"
  ```
- **Application accessible mais les opérations de données échouent sur un cluster non primaire :** rappelez-vous que les bases de données résident uniquement sur le cluster primaire (`cluster1`). Vérifiez que les pods de base de données y sont sains et que le cluster primaire ainsi que sa région sont opérationnels :
  ```bash
  kubectl --context cluster1 get statefulset,pods -n "$NS" -l 'app in (accounts-db,ledger-db)'
  ```
- **Avertissements HTTPS / absence de certificat :** le certificat géré est toujours en cours de provisionnement (10 à 60 min). Vérifiez-le avec `gcloud compute ssl-certificates describe bank-of-anthos --global` ; `PROVISIONING` est normal au début.
- **Appartenance à la flotte non `READY` / configuration du mesh en échec :** inspectez l'appartenance et l'état de la fonctionnalité :
  ```bash
  gcloud container fleet memberships list --project "$PROJECT"
  gcloud container fleet features list --project "$PROJECT"
  ```
- **Problèmes d'authentification du mesh inter-clusters :** tous les clusters doivent partager le même domaine de confiance (`<project>.svc.id.goog`) ; confirmez-le via `gcloud container fleet mesh describe`.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Task 6 — Tear down [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). La suppression nettoie tout ce que le module a créé sur l'ensemble des clusters — les charges de travail et les espaces de noms Bank of Anthos, les ressources d'entrée/service multicluster et l'équilibreur de charge global, les appartenances à la flotte et la fonctionnalité mesh, tous les clusters GKE, ainsi que le VPC partagé et sa mise en réseau. La destruction s'effectue dans un ordre précis afin que l'entrée multicluster, le mesh et l'état de la flotte soient supprimés avant les clusters et le VPC, évitant ainsi des ressources Cloud orphelines.

Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cette action supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (elle fait oublier le déploiement à RAD). Après un Purge, les clusters, les appartenances à la flotte, l'équilibreur de charge et le VPC subsistent dans le projet et doivent être nettoyés manuellement.

---

## Summary {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module crée le VPC, plusieurs clusters GKE, la flotte, le mesh multi-primaire, Bank of Anthos et l'équilibreur de charge global |
| 2 — Accéder et vérifier | Manuel | Atteindre l'application via la passerelle multicluster ; confirmer les pods sur chaque cluster, le service MCS et les points de terminaison du mesh à l'échelle de la flotte |
| 3 — Exploiter | Manuel | Inspecter et reconfigurer la plateforme sur plusieurs contextes de clusters |
| 4 — Observer | Manuel | Agrégation des logs Cloud Logging ; consultation du tableau de bord Service Mesh, de Monitoring/Prometheus et de Cloud Trace |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes liés au sidecar, au backend par région, à la couche de données du cluster primaire, au certificat et à la flotte/au mesh |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) supprime toutes les ressources du module sur chaque cluster ; Purge supprime l'enregistrement RAD sans détruire les ressources |
