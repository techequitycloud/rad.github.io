---
title: "AWS EKS attached to a Google Cloud Fleet"
description: "Référence de configuration pour déployer EKS sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/EKS_GKE.md @ 2ea88681 sha256:451d762d9b49 -->

# AWS EKS attached to a Google Cloud Fleet {#aws-eks-attached-to-a-google-cloud-fleet}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/EKS_GKE.png" alt="AWS EKS attached to a Google Cloud Fleet" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce module provisionne un cluster Amazon Elastic Kubernetes Service (EKS) complet sur AWS et l'enregistre auprès de Google Cloud en tant que cluster **GKE Attached Cluster** — un membre d'une Fleet Google Cloud. Une fois rattaché, le cluster EKS apparaît dans la console Google Cloud aux côtés des clusters GKE natifs du même projet et peut être administré de manière centralisée : accessible avec `kubectl` via la passerelle Connect (Connect gateway) à l'aide d'une identité Google (sans identifiants AWS), ses logs étant acheminés vers Cloud Logging et ses métriques vers Cloud Monitoring / Managed Service for Prometheus.

Il s'agit d'un **module autonome**. Il ne repose pas sur un socle d'application : il crée son propre réseau AWS, ses rôles IAM, son cluster EKS, ainsi que sa propre inscription à une Fleet Google Cloud. Comme il touche aux deux clouds, son déploiement nécessite des **identifiants AWS** en plus d'un projet Google Cloud.

Ce guide se concentre sur les services cloud utilisés par le module ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud, la console AWS et la ligne de commande.

---

## Coût d'EKS sur RAD et comparaison {#what-eks-costs-on-rad-and-how-that-compares}

**Du côté de Google Cloud, rattacher un cluster EKS à une Fleet coûte environ 24 $ par mois, et
RAD ne facture aucun frais de module pour celui-ci.** L'empreinte GCP propre à ce module se résume à un petit agent Connect (Connect Agent) et au réseau qui l'entoure — le coût du cluster EKS lui-même (le plan de contrôle AWS et ses nœuds de travail) vous est facturé par **AWS, séparément**, et n'est ni couvert ici ni modifié par les éléments ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | Aucun | Aucun |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud (Connect Agent + Fleet) | Facturé par Google sur votre propre compte de facturation, environ **24,04 $ par mois** (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD publie **51 crédits par jour**, soit environ 1 530 par mois (environ 153 $ au tarif des recharges ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Coût de fonctionnement AWS (le cluster EKS lui-même) | Facturé par **Amazon**, sur votre compte AWS, séparément — non couvert par ce tableau | Identique — RAD ne comptabilise ni ne revend la consommation AWS |
| Propriété | Vous êtes propriétaire du projet GCP et de sa facturation ; RAD déploie et met à jour l'enregistrement de la Fleet | RAD est propriétaire du projet GCP, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; il n'est donc pas mentionné dans la confirmation de déploiement.

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur un abonnement mensuel.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google, côté GCP uniquement) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 0,5 vCPU / 0,5 GiB (le Connect Agent) | 18,04 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 |
| **Total (côté GCP)** | **environ 24,04 $** |

Cela ne comprend **pas** le cluster Amazon EKS lui-même — les coûts de son plan de contrôle et de ses nœuds de travail sont déterminés par la grille tarifaire d'AWS et facturés directement sur votre compte AWS.

### Comparaison {#how-it-compares}

- Il n'existe pas de produit commercial « rattacher EKS à GKE » comparable — il s'agit d'une fonctionnalité de la console Google Cloud (GKE Attached Clusters / Fleet) permettant de gérer un cluster que vous exécutez déjà sur AWS, et non d'une application hébergée dotée d'un prix SaaS concurrent. L'alternative consiste à accéder au même cluster EKS de la même manière que sans ce module : avec vos propres identifiants AWS et votre configuration `kubectl`, sans vue unifiée dans la console, sans intégration Cloud Logging/Monitoring et sans montant mensuel distinct à citer — le coût correspond ici à du temps d'ingénierie, et non à un poste de dépense.
- Ce que vous obtenez pour environ 24 $ par mois, c'est le Connect Agent, l'adhésion à la Fleet et la vue unifiée dans la console (logs dans Cloud Logging, métriques dans Cloud Monitoring / Managed Service for Prometheus, accès `kubectl` via une identité Google sans nécessiter d'identifiants AWS au quotidien).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si le côté GCP de ce module s'exécute dans **un projet géré par RAD**, la suppression de l'ensemble du projet dissocie d'abord sa facturation, puis demande à Google de le supprimer — récupérable pendant 30 jours, sans aucun frais facturé du côté GCP pendant cette période. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Cela ne touche pas à AWS.** La suppression du projet GCP ne supprime **pas**, n'arrête **pas** et ne met **pas** en pause le cluster EKS lui-même, et n'empêche **pas** AWS de vous le facturer. La seule chose mise en pause est le petit Connect Agent côté GCP et l'enregistrement dans la Fleet. Si vous souhaitez également cesser de payer AWS, vous devez supprimer ou réduire l'échelle du cluster EKS du côté AWS également — ce module ne le fait pas pour vous.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet GCP et le restaurer vous-même dans un délai de 30 jours. Votre solde de crédits achetés doit toujours respecter le plancher du palier bac à sable (100 crédits) lors de la restauration, comme pour tout autre projet géré par RAD.
- **Pas de véritable interruption de sauvegarde ici.** Ce module ne conserve aucune donnée d'application qui lui soit propre du côté GCP — les charges de travail du cluster EKS et leurs données résident sur AWS et ne sont altérées par rien de ce qui est décrit ci-dessus.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Comme il n'y a pas de frais de module, redéployer ce module à partir de zéro ne coûte rien d'autre qu'environ une heure : il n'y a pas de frais de module à payer à nouveau, et les builds sont inclus dans le prix. Cela fait de l'option de mise en pause gratuite ci-dessus principalement une commodité (rien à reconfigurer) plutôt qu'une économie importante du côté GCP en particulier — la véritable somme en jeu est presque toujours le cluster AWS EKS, qu'aucune de ces options ne modifie.

- **Supprimez ce que ce module utilise.** Le Connect Agent et l'enregistrement Fleet côté GCP s'arrêtent immédiatement ; le cluster EKS AWS n'est touché dans aucun des deux cas, et son coût continue de courir sur AWS jusqu'à ce que vous agissiez de ce côté-là séparément.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous, et le rattachement d'un cluster réexécute le provisionnement côté AWS pour le rôle IAM du Connect Agent ; conservez une note du nom et de la région de votre cluster EKS.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de son propre déploiement de ce module dans un projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur. **Les coûts AWS pour le cluster EKS lui-même ne font pas partie de ce quota** et restent à la charge de la personne qui détient le compte AWS sur lequel s'exécute le cluster.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute ce module pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client du côté GCP. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire transmet le projet et le déploiement devient celui du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais propres de RAD et estimations des crédits quotidiens sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme et la fenêtre de pause/restauration. Les coûts d'AWS EKS et du réseau sont fixés par la grille tarifaire d'Amazon et ne sont pas reproduits ici.


## 1. Vue d'ensemble {#1-overview}

Le module crée deux ensembles de ressources — l'un sur Google Cloud, l'autre sur AWS — puis les connecte. Le plan de contrôle EKS continue de s'exécuter entièrement sur AWS ; Google Cloud se dote d'un canal de gestion vers celui-ci via un Connect Agent sortant uniquement, installé à l'intérieur du cluster.

| Capacité | Service | Remarques |
|---|---|---|
| Gestion de cluster multicloud | GKE Attached Clusters (GKE Multi-Cloud) | Enregistre le cluster EKS avec la distribution `eks` ; il apparaît comme un cluster **Attached** dans la console |
| Appartenance à une Fleet | GKE Hub / Fleet | Le cluster s'inscrit dans la Fleet du projet, débloquant Policy Controller, Config Management, les services multiclusters et Cloud Service Mesh |
| Accès `kubectl` | Connect gateway + Connect Agent | Exécutez `kubectl` sur EKS en utilisant votre identité Google — sans VPN, bastion ni clés AWS |
| Journalisation | Cloud Logging | Logs `SYSTEM_COMPONENTS` et `WORKLOADS` acheminés depuis EKS |
| Surveillance | Cloud Monitoring + Managed Service for Prometheus | Collecte Managed Prometheus activée sur le cluster rattaché |
| Calcul | Amazon EKS + groupe de nœuds géré | Plan de contrôle Kubernetes géré par AWS ; 2 à 5 nœuds de travail EC2 |
| Réseau (AWS) | VPC AWS, sous-réseaux, IGW / NAT, tables de routage | VPC dédié réparti sur trois zones de disponibilité |
| Identité (AWS) | Rôles IAM AWS | Un rôle pour le plan de contrôle EKS, un autre pour les nœuds de travail |

**À savoir au préalable :**

- **Des identifiants AWS sont requis.** Vous devez fournir `aws_access_key` et `aws_secret_key` pour un principal IAM AWS disposant des droits nécessaires pour créer des ressources VPC, EKS et IAM. Tous deux sont stockés de manière sécurisée et ne sont jamais affichés dans les logs.
- **Deux clouds, deux factures.** AWS facture le plan de contrôle EKS, les nœuds de travail EC2 et (en mode sous-réseau privé) la passerelle NAT (NAT Gateway). Les frais Google Cloud s'appliquent à la Fleet, à la journalisation et à la surveillance.
- **Le cluster EKS reste sur AWS.** Le rattachement (« attached ») est additif — Google Cloud n'exécute pas le plan de contrôle et ne déplace pas les charges de travail. Il ajoute un plan de gestion par-dessus le cluster EKS existant.
- **Connectivité sortante uniquement.** Le Connect Agent se connecte à Google Cloud sur le port 443 ; aucune règle de pare-feu AWS entrante n'est requise. Cela fonctionne à la fois dans les topologies de sous-réseaux publics et privés.
- **L'élément déployant est toujours administrateur de cluster.** L'identité Google effectuant le déploiement se voit automatiquement accorder le rôle `cluster-admin` Kubernetes, en plus de toute personne listée dans `trusted_users`.
- **Les versions de Kubernetes et de la plateforme doivent correspondre.** `k8s_version` (la version mineure d'EKS) et `platform_version` (la version GKE Attached Clusters) doivent correspondre — Google Cloud valide ce point lors de l'enregistrement.
- **Les noms proviennent directement de `cluster_name_prefix`.** Les ressources AWS, l'enregistrement du cluster rattaché et l'appartenance à la Fleet utilisent tous le préfixe tel quel, sans suffixe aléatoire — par conséquent, deux déploiements partageant un préfixe dans le même projet entreront en collision du côté Google Cloud.
- **Pas de base de données gérée, de stockage ni de secrets.** Contrairement aux modules d'application, ce module ne provisionne que le cluster, son réseau et son enregistrement dans la Fleet.

---

## 2. Services Cloud et comment les explorer {#2-cloud-services--how-to-explore-them}

Les commandes Google Cloud supposent que `PROJECT`, `GCP_REGION` (l'emplacement de la Fleet) et `CLUSTER_NAME` sont définis (`CLUSTER_NAME` étant la valeur de `cluster_name_prefix`). Les commandes AWS supposent que `AWS_REGION` est défini et que la CLI `aws` est configurée avec les identifiants du même compte.

Pour obtenir un contexte `kubectl` via la Connect gateway (aucun identifiant AWS requis) :

```bash
gcloud container attached clusters get-credentials "$CLUSTER_NAME" \
  --location "$GCP_REGION" --project "$PROJECT"
```

### A. GKE Attached Clusters (multi-cloud registration) {#a-gke-attached-clusters-multi-cloud-registration}

L'enregistrement est le cœur du module — il indique à Google Cloud l'émetteur OIDC du cluster EKS, le projet de la Fleet, la configuration de journalisation/surveillance et les utilisateurs administrateurs.

- **Console :** Kubernetes Engine → Clusters. Le cluster EKS apparaît avec le champ **Type = Attached** et la distribution **EKS** ; sa page de détails indique la version de la plateforme, l'appartenance à la Fleet et le statut d'enregistrement.
- **CLI :**
  ```bash
  gcloud container attached clusters list --location=- --project "$PROJECT"
  gcloud container attached clusters describe "$CLUSTER_NAME" \
    --location "$GCP_REGION" --project "$PROJECT"
  # List platform versions valid for a region (use this when upgrading):
  gcloud container attached get-server-config --location "$GCP_REGION" --project "$PROJECT"
  ```

### B. Fleet (GKE Hub) & the Connect gateway {#b-fleet-gke-hub--the-connect-gateway}

Le cluster est inscrit en tant que membre de la Fleet, ce qui constitue la condition préalable aux fonctionnalités à l'échelle de la Fleet et à l'accès `kubectl` via la Connect gateway.

- **Console :** Kubernetes Engine → Fleet pour l'adhésion ; Feature Manager pour activer Policy Controller, Config Management, etc.
- **CLI :**
  ```bash
  gcloud container fleet memberships list --project "$PROJECT"
  gcloud container fleet memberships describe "$CLUSTER_NAME" --project "$PROJECT"
  gcloud container fleet features list --project "$PROJECT"
  # After get-credentials, standard kubectl works through the gateway:
  kubectl get nodes -o wide
  kubectl get pods -A
  ```

### C. Cloud Logging {#c-cloud-logging}

Le cluster rattaché transfère les logs des composants système Kubernetes et des charges de travail (conteneurs) vers Cloud Logging via le Connect Agent — aucun agent de log à opérer sur AWS.

- **Console :** Logging → Explorateur de logs (ressource **Kubernetes Cluster** → votre cluster), ou Kubernetes Engine → Clusters → votre cluster → Logs.
- **CLI :**
  ```bash
  gcloud logging read \
    'resource.type="k8s_cluster" resource.labels.cluster_name="'"$CLUSTER_NAME"'"' \
    --project "$PROJECT" --limit 20
  gcloud logging read \
    'resource.type="k8s_container" resource.labels.cluster_name="'"$CLUSTER_NAME"'"' \
    --project "$PROJECT" --limit 20
  ```

### D. Cloud Monitoring & Managed Service for Prometheus {#d-cloud-monitoring--managed-service-for-prometheus}

La collecte Managed Prometheus est activée sur le cluster rattaché ; les métriques atterrissent dans Cloud Monitoring avec les mêmes tableaux de bord adaptés à Kubernetes que ceux utilisés pour GKE natif.

- **Console :** Monitoring → Dashboards → **GKE** ; Monitoring → Metrics Explorer (mode PromQL).
- **CLI :**
  ```bash
  kubectl top nodes      # via the Connect gateway
  gcloud monitoring metrics list \
    --filter='metric.type:kubernetes.io/node' --project "$PROJECT" | head
  ```

### E. Amazon EKS (control plane & node group) {#e-amazon-eks-control-plane--node-group}

AWS exécute le plan de contrôle Kubernetes géré ; le module ajoute un groupe de nœuds géré de travailleurs EC2 (2 par défaut, 5 max) répartis sur les zones de disponibilité configurées.

- **Console (AWS) :** Amazon EKS → Clusters → votre cluster ; EC2 → Instances pour les nœuds de travail.
- **CLI :**
  ```bash
  aws eks list-clusters --region "$AWS_REGION"
  aws eks describe-cluster --name "$CLUSTER_NAME" --region "$AWS_REGION"
  aws eks describe-nodegroup --cluster-name "$CLUSTER_NAME" \
    --nodegroup-name "${CLUSTER_NAME}-node-group" --region "$AWS_REGION"
  # eksctl is an alternative interface:
  eksctl get cluster --region "$AWS_REGION"
  ```

### F. AWS VPC & networking {#f-aws-vpc--networking}

Un VPC dédié (par défaut `10.0.0.0/16`) est créé avec des sous-réseaux répartis sur trois ZD. Avec `enable_public_subnets = true` (par défaut), les nœuds résident dans des sous-réseaux publics derrière une passerelle Internet (Internet Gateway) ; avec `false`, les nœuds résident dans des sous-réseaux privés et sortent via une passerelle NAT (NAT Gateway).

- **Console (AWS) :** VPC → Vos VPC / Sous-réseaux / Passerelles NAT / Tables de routage.
- **CLI :**
  ```bash
  aws ec2 describe-vpcs \
    --filters "Name=tag:Name,Values=${CLUSTER_NAME}*-vpc" --region "$AWS_REGION"
  aws ec2 describe-subnets \
    --filters "Name=tag:kubernetes.io/cluster/${CLUSTER_NAME},Values=shared" \
    --region "$AWS_REGION"
  ```

### G. AWS IAM roles {#g-aws-iam-roles}

Deux rôles à moindre privilège sont créés : l'un assumé par le service EKS (plan de contrôle), l'autre assumé par les nœuds de travail EC2 (portant les politiques gérées de travail, CNI et ECR en lecture seule).

- **Console (AWS) :** IAM → Rôles → rechercher `${CLUSTER_NAME}`.
- **CLI :**
  ```bash
  aws iam list-attached-role-policies --role-name "${CLUSTER_NAME}-eks-role"
  aws iam list-attached-role-policies --role-name "${CLUSTER_NAME}-node-group-role"
  ```

---

## 3. Comportement {#3-behaviour}

**Lors de l'apply, le module :**

1. Active les API Google Cloud requises sur le projet cible (GKE Multi-Cloud, GKE Connect, Connect Gateway, GKE Hub, Anthos, Cloud Resource Manager, Logging, Monitoring, Ops Config Monitoring, Kubernetes Metadata).
2. Crée le VPC AWS, les sous-réseaux, le routage et — selon la topologie — la passerelle Internet (Internet Gateway) ou la passerelle NAT (NAT Gateway) (avec une adresse IP élastique).
3. Crée les deux rôles IAM AWS et attache les politiques gérées requises par EKS.
4. Crée le cluster EKS et son groupe de nœuds géré, en s'assurant d'abord que les rôles IAM existent.
5. Installe le Connect Agent dans le cluster (livré sous la forme d'un manifeste d'installation géré par Helm récupéré depuis Google Cloud) afin qu'il puisse établir le canal de gestion sortant.
6. Enregistre le cluster en tant que cluster GKE Attached Cluster — en transmettant l'URL de l'émetteur OIDC EKS, le projet de la Fleet, la journalisation système + charge de travail, Managed Prometheus et la liste des utilisateurs administrateurs.

**Modèle d'accès de la Connect gateway.** Les identités Google autorisées (l'élément déployant, ainsi que toutes celles figurant dans `trusted_users`) se voient accorder le rôle `cluster-admin` Kubernetes sur le cluster EKS. Elles y accèdent par l'intermédiaire de la Connect gateway : Google Cloud authentifie l'identité, la vérifie par rapport à la liste des administrateurs du cluster et transmet la requête via le Connect Agent vers le serveur API d'EKS. Aucun identifiant AWS, VPN ou bastion n'intervient. L'octroi d'accès à des personnes supplémentaires comporte deux niveaux : un rôle IAM Google Cloud pour la traversée de la passerelle (par ex. `roles/gkehub.gatewayReader` / `gatewayEditor`) et une liaison RBAC Kubernetes définissant ce qu'elles sont autorisées à faire une fois connectées.

**Confiance OIDC.** Chaque cluster EKS exécute son propre fournisseur OIDC. Le module enregistre cette URL d'émetteur auprès de Google Cloud afin que les jetons émis par EKS puissent être vérifiés par Google Cloud sans que des clés statiques ne transitent entre les clouds — c'est le même modèle de confiance que Workload Identity pour GKE natif.

**Suivi manuel.** Le module enregistre et observe le cluster mais ne déploie pas vos applications, n'installe pas de module de mise à l'échelle automatique de cluster (cluster autoscaler) et n'active pas les fonctionnalités de la Fleet. Après le déploiement, vous devez généralement : configurer `kubectl` via la passerelle, déployer des charges de travail et, en option, activer Policy Controller, Config Management ou Cloud Service Mesh depuis le gestionnaire de fonctionnalités de la Fleet (Fleet Feature Manager). Un assistant Anthos Service Mesh existe en tant que sous-composant distinct et ne fait **pas** partie de l'apply principal.

**Notes d'exécution.**

- Le paramètre `node_group_max_size` du groupe de nœuds constitue uniquement un plafond — une mise à l'échelle effective au-delà du nombre souhaité nécessite un autoscaler de cluster, que ce module n'installe pas.
- La mise à niveau de Kubernetes implique d'augmenter **simultanément** `k8s_version` et `platform_version` vers des versions correspondantes lors du même déploiement.
- La mise à l'échelle des nœuds de travail et les mises à jour d'AMI lors des montées de version sont gérées par le groupe de nœuds géré d'EKS.
- Les API Google Cloud activées volontairement **ne** sont **pas** désactivées lors de la suppression (teardown), afin d'éviter de perturber d'autres charges de travail dans le projet.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud de destination où le cluster est enregistré en tant que membre de la Fleet. Doit déjà exister. |
| `gcp_location` | `us-central1` | Région Google Cloud où le cluster rattaché est enregistré et apparaît dans la console. Doit prendre en charge GKE Attached Clusters. |
| `aws_region` | `us-west-2` | Région AWS pour le cluster EKS, le VPC et les ressources associées. `subnet_availability_zones` doit correspondre à des ZD valides dans cette région. |
| `aws_access_key` | _(requis, sensible)_ | ID de clé d'accès AWS (AWS Access Key ID) pour le principal IAM qui provisionne les ressources EKS. Stocké de manière sécurisée. |
| `aws_secret_key` | _(requis, sensible)_ | Clé d'accès secrète AWS (AWS Secret Access Key) associée à `aws_access_key`. Stockée de manière sécurisée ; obtenez-la lors de la création de la clé (elle ne peut pas être récupérée ultérieurement). |
| `trusted_users` | _(requis)_ | Adresses e-mail de comptes Google se voyant accorder le rôle `cluster-admin` Kubernetes via la Connect gateway. Il n'y a pas de valeur par défaut — fournissez une liste vide `[]` pour accorder les droits d'administrateur de cluster uniquement à l'élément déployant (ce dernier est toujours inclus automatiquement). Les entrées ne doivent pas être vides et doivent être uniques. |

### Groupe 2 — Réseau {#group-2--network}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `vpc_cidr_block` | `10.0.0.0/16` | CIDR IPv4 pour le VPC AWS. Évitez les chevauchements avec les VPC avec lesquels vous pourriez établir un appairage (peering). |
| `public_subnet_cidr_blocks` | `10.0.101.0/24`, `10.0.102.0/24`, `10.0.103.0/24` | CIDRs pour les sous-réseaux publics, un par ZD. Utilisés lorsque `enable_public_subnets = true`. Doivent être des sous-ensembles de `vpc_cidr_block`. |
| `private_subnet_cidr_blocks` | `10.0.1.0/24`, `10.0.2.0/24`, `10.0.3.0/24` | CIDRs pour les sous-réseaux privés, un par ZD. Utilisés lorsque `enable_public_subnets = false`. Doivent être des sous-ensembles de `vpc_cidr_block`. |
| `subnet_availability_zones` | `us-west-2a`, `us-west-2b`, `us-west-2c` | Zones de disponibilité AWS dans lesquelles créer des sous-réseaux. Le nombre doit correspondre aux deux listes de CIDR, et les ZD doivent appartenir à `aws_region`. |
| `enable_public_subnets` | `true` | `true` : nœuds dans des sous-réseaux publics derrière une passerelle Internet (plus simple, moins cher — idéal pour les labs). `false` (sous-réseaux privés avec sortie par passerelle NAT) **n'est actuellement pas utilisable** : la passerelle NAT est placée dans un sous-réseau public, mais aucun sous-réseau public n'est créé lorsque ce drapeau est à `false`, ce qui fait échouer l'apply. Laissez-le à `true`. |

### Group 3 — Platform {#group-3--platform}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cluster_name_prefix` | `aws-eks-cluster` | Préfixe pour les noms générés ; également utilisé tel quel comme nom du cluster rattaché et de l'adhésion à la Fleet. Uniquement des lettres minuscules, des chiffres et des tirets. |
| `platform_version` | `1.35.0-gke.1` | Version de la plateforme GKE Attached Clusters (régit le Connect Agent). Doit correspondre à la version mineure de `k8s_version`. |
| `k8s_version` | `1.35` | Version mineure de Kubernetes sur EKS. Doit être prise en charge par EKS dans `aws_region` ; le niveau de correctif (patch) est géré par EKS. |
| `node_group_desired_size` | `2` | Nœuds de travail au moment du déploiement. Doivent se situer entre le minimum et le maximum. |
| `node_group_max_size` | `5` | Plafond d'autoscaling pour le groupe de nœuds (nécessite un autoscaler de cluster pour une mise à l'échelle effective). |
| `node_group_min_size` | `2` | Plancher pour le groupe de nœuds ; 2 est recommandé pour la haute disponibilité. |

---

## 5. Sorties {#5-outputs}

Les outputs Terraform du module sont `deployment_id` (l'ID de déploiement résolu — la valeur que vous avez fournie ou un identifiant hexadécimal généré automatiquement si aucun n'a été spécifié) et `project_id` (le projet Google Cloud dans lequel le cluster est enregistré). Aucun de ces éléments ne permet de localiser le cluster lui-même ; veillez donc à consigner les identifiants suivants après un déploiement réussi afin de pouvoir le localiser et l'exploiter :

| Identifiant | Comment l'obtenir |
|---|---|
| Nom du cluster rattaché | `gcloud container attached clusters list --location=- --project "$PROJECT"` (équivaut à `cluster_name_prefix`) |
| Nom de l'appartenance à la Fleet | `gcloud container fleet memberships list --project "$PROJECT"` |
| Fichier kubeconfig de la Connect gateway | `gcloud container attached clusters get-credentials <name> --location "$GCP_REGION" --project "$PROJECT"` |
| URL de l'émetteur OIDC | `gcloud container attached clusters describe <name> --location "$GCP_REGION" --format="value(oidcConfig.issuerUrl)"` |
| Point de terminaison / statut du cluster EKS | `aws eks describe-cluster --name <name> --region "$AWS_REGION"` |
| IDs du VPC / des sous-réseaux | `aws ec2 describe-vpcs` / `describe-subnets` filtrés par les tags `${CLUSTER_NAME}` |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `aws_access_key` / `aws_secret_key` | clés valides disposant des droits EKS + VPC + IAM | Critique | Des identifiants manquants ou insuffisamment privilégiés font échouer l'apply en cours de route, laissant potentiellement des ressources AWS partielles à nettoyer à la main. |
| `k8s_version` + `platform_version` | versions mineures correspondantes (`1.35` / `1.35.0-gke.1`) | Critique | Une non-concordance est rejetée lors de l'enregistrement ; le cluster EKS est créé sur AWS mais ne se rattache jamais à la Fleet. |
| `cluster_name_prefix` (unicité) | unique par projet | Critique | L'appartenance à la Fleet utilise le préfixe tel quel — deux déploiements partageant un préfixe dans le même projet entreront en collision du côté Google Cloud. |
| `deployment_id` / `cluster_name_prefix` | défini une seule fois | Critique | Une modification après le premier déploiement force la recréation des ressources nommées — le cluster est détruit et reconstruit. |
| `trusted_users` | adresses e-mail Google réelles | Élevé | Une liste erronée ou vide signifie que seul l'élément déployant peut atteindre le cluster via la passerelle ; les autres sont bloqués tant que le RBAC n'est pas ajouté manuellement. |
| `subnet_availability_zones` vs listes CIDR | longueurs égales, ZD comprises dans `aws_region` | Élevé | Des comptes non concordants ou des ZD hors région font échouer la création des sous-réseaux et bloquent le cluster EKS. |
| `enable_public_subnets` | `true` (seule valeur prise en charge actuellement) | Élevé | Les sous-réseaux publics attribuent des IP publiques aux nœuds de travail — surface d'attaque élargie. `false` constitue la topologie la plus sûre mais est actuellement défectueuse : la passerelle NAT est placée dans un sous-réseau public qui n'est pas créé dans ce mode, ce qui fait échouer l'apply. |
| `vpc_cidr_block` | `/16` sans chevauchement | Élevé | Un chevauchement avec un VPC appairé perturbe le routage si un appairage (peering) est introduit ultérieurement. |
| Chemin réseau de suppression (teardown) | même chemin que pour le déploiement | Élevé | La suppression (destroy) doit joindre le serveur API d'EKS pour désinstaller le Connect Agent ; si le cluster est injoignable, la suppression se bloque. |
| `node_group_min_size` | `2`+ | Moyen | Un seul nœud supprime la haute disponibilité (HA) ; la maintenance des nœuds peut rendre toute la capacité du cluster indisponible. |
| `node_group_max_size` | dimensionné pour les pics | Moyen | Le plafond n'a aucun sens si aucun autoscaler de cluster n'est installé ; l'augmenter seul ne produit aucun effet. |
| Passerelle NAT (mode privé) | prévoir le budget correspondant | Moyen | Le mode sous-réseau privé ajoute les coûts horaires de la passerelle NAT + les frais de transfert de données sur AWS. |

---

Pour une présentation conceptuelle plus approfondie — fédération OIDC, fonctionnalités de la Fleet (Policy Controller, Config Management, services multiclusters), Managed Prometheus et module complémentaire optionnel Anthos Service Mesh —, consultez la [documentation GKE Attached Clusters](https://cloud.google.com/kubernetes-engine/multi-cloud/docs/attached/eks/create-cluster).
