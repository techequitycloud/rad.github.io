---
title: "ActualBudget sur GKE Autopilot"
description: "Référence de configuration pour le déploiement d'ActualBudget sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/ActualBudget_GKE.md @ 2ea88681 sha256:40e9508e171d -->

# ActualBudget sur GKE Autopilot {#actualbudget-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ActualBudget_GKE.png" alt="ActualBudget sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Actual Budget est une application de finances personnelles axée sur la confidentialité et le mode local d'abord, construite autour de la budgétisation par enveloppes à base zéro. Le composant `actual-server` est un serveur de synchronisation Node.js léger qui stocke chaque budget sous forme de fichier SQLite et le synchronise sur l'interface Web, le bureau et les clients mobiles. Ce module déploie ActualBudget sur **GKE Autopilot** en tant que **StatefulSet** doté d'une PVC de bloc par pod, par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par ActualBudget et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — identité de charge de travail (Workload Identity), Ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'ActualBudget coûte sur RAD, et comparaison {#what-actualbudget-costs-on-rad-and-how-that-compares}

**ActualBudget sur le module GKE Autopilot de RAD coûte environ 42 $ US par mois dans un projet qui vous appartient, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 75 crédits (7,50 $ US au prix de la recharge) dans un projet qui vous appartient, et de 67,5 crédits (10 % de moins) dans un projet géré par RAD. GKE convient à ActualBudget lorsqu'il doit rester opérationnel en continu ou s'étendre sur plusieurs pods ; pour un coût minimal, le [module Cloud Run](ActualBudget_CloudRun.md) exécute le même ActualBudget pour environ 19 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — préparation d'une certification, démo, besoin saisonnier —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, de sorte que les 42 $ US par mois se réduisent presque à néant. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par vos soins via RAD |
|---|---|---|
| Frais de module, uniques par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 42 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ US au prix de la recharge ; estimé à partir des prix publics de Google, incluant les frais de cluster) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous bénéficiez d'un accès à la console et un solde minimal acheté est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet propre. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer exactement ; la confirmation du déploiement ne l'affiche donc pas. Une seconde application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Gio | 36,08 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | 0 $ US s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ US (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 42 $ US** |

### Comparaison {#how-it-compares}

- YNAB (You Need A Budget), l'application de budgétisation payante la plus connue dans la même catégorie, facture **14,99 $/mois** (ou 109 $/an, soit environ 9,08 $/mois) par personne — et il ne s'agit que d'une licence logicielle, sans aucune infrastructure sous-jacente qui vous appartienne.
- **RAD exécute le projet open source lui-même, et non l'environnement hébergé d'un fournisseur.** Vous obtenez le même logiciel, hébergé sur votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou basé sur l'utilisation qui augmente indépendamment de votre consommation réelle.
- **Par rapport à un serveur nu autogéré :** C'est une charge de travail plus légère qu'un VPS standard à 2 vCPU ; l'exécuter vous-même sur une catégorie moins chère et plus petite qu'un Hetzner CPX22 ou qu'un droplet DigitalOcean 2 vCPU / 4 Go (tous deux à environ 24 $/mois) conviendrait parfaitement, pour un coût sensiblement inférieur. RAD n'est pas moins cher en termes monétaires bruts — la différence réside dans la base de données gérée, Secret Manager et la surveillance (monitoring) inclus dans le module au lieu d'être à votre charge.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si ActualBudget s'exécute dans **un projet géré par RAD**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entiereté du projet et le restaurer dans les 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un usage occasionnel — préparation d'une certification, démonstration, besoin saisonnier — que l'exécution en continu d'ActualBudget.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; on ne peut donc pas compter sur cette méthode pour récupérer un projet supprimé. Avant toute suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : le projet est conservé et récupérable pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est engendré pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, non un reconstruction.** Dans un délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous invite à lancer un **Update** (Mise à jour) sur chaque déploiement pour confirmer que tout est revenu en place. Rien n'ayant été détruit individuellement, cette mise à jour retrouve les ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte généralement aucun crédit.
- **Prérequis.** Vous devez posséder le projet (et non un simple projet dont RAD gère la facturation), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (les 100 crédits du palier bac à sable utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'ActualBudget écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme sûr une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique de Cloud Storage, telle que configurée par le module). Quiconque a personnalisé son déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune incidence.

### Ne payer que pendant l'utilisation, autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet qui vous appartient, ou une fois la période de restauration de 30 jours dépassée : **supprimer le déploiement et le redéployer lorsque vous en avez à nouveau besoin.**

- **Coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $ US) dans votre propre projet, ou 67,5 crédits dans un projet géré par RAD, car RAD reconstruit les ressources de zéro. La suppression permet de faire des économies dès lors qu'ActualBudget resterait inactif assez longtemps pour amortir ce coût de redéploiement par rapport à ses propres frais de fonctionnement — soit environ 6 jours ou plus dans votre propre projet (1,40 $ US/jour) ou 1 jour ou plus dans un projet géré par RAD (75 crédits/jour).
- **Le cluster GKE lui-même est une infrastructure partagée.** Si une autre application utilise le même cluster Autopilot, la suppression d'ActualBudget seul n'économise que son propre pod ; les frais de gestion du cluster ne diminuent que lorsque plus rien d'autre dans le projet n'en a besoin.
- **Conservez vos données au préalable.** Tout ce qu'ActualBudget écrit dans un bucket de sauvegarde au sein du déploiement est supprimé avec lui — copiez la dernière sauvegarde à l'extérieur (sur Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez la garder.
- **RAD ne recrée pas pour vous un déploiement supprimé.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur anime une session pour un groupe. Chaque participant dispose d'ActualBudget dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil).** Un partenaire exécute ActualBudget pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété exclusive du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs de RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarifs YNAB](https://www.ynab.com/pricing). Les prix sont susceptibles de changer ; vérifiez chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

ActualBudget s'exécutant sous la forme d'une unique charge de travail Node.js `actual-server`. Comme il gère son propre stockage SQLite, le déploiement associe un ensemble volontairement restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods `actual-server`, 1 vCPU / 1 Gio par défaut, réplica unique (`min = max = 1`) exécuté en tant que **StatefulSet** |
| Base de données | Aucune | Les budgets sont des fichiers SQLite sous `/data` — `database_type = "NONE"` est figé par `ActualBudget_Common` ; aucune instance Cloud SQL n'est créée |
| Stockage persistant | Kubernetes PVC (volume de bloc par pod) | `stateful_pvc_enabled = true` par défaut — une PVC de 20 Gio `standard-rwo` montée sur `/data` (SQLite nécessite un stockage de blocs, et non GCS FUSE) |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est toujours déclaré par `ActualBudget_Common` ; il ne se monte sur `/data` (via GCS FUSE) que lorsque la PVC de bloc est désactivée |
| Secrets | Secret Manager | Le mot de passe du serveur généré, et un jeton API optionnel de 32 caractères (`enable_api_key`, par défaut `false`) injecté en tant que `ACTUAL_TOKEN` via un Secret Kubernetes natif |
| Ingress | Service Kubernetes / API Gateway | Public par défaut via une Gateway avec HTTPS sur `<reserved-ip>.nip.io` ; nom de domaine propre optionnel |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **StatefulSet + PVC de bloc par défaut.** `stateful_pvc_enabled = true` résout automatiquement
  `workload_type` en `StatefulSet` (inutile de configurer les deux) et monte une PVC
  de 20 Gio `standard-rwo` sur `/data` avec `fsGroup = 3000`, respectant la convention du chart Helm d'ActualBudget pour que le conteneur (UID 1000/GID 2000) puisse écrire sur le volume. Ce choix est délibérément privilégié par rapport à GCS FUSE, car SQLite tolère mal un répertoire monté via FUSE.
- **Aucune base de données.** `database_type` est figé sur `NONE` par `ActualBudget_Common` ;
  il n'y a pas d'instance Cloud SQL, pas de job `db-init`, et `enable_cloudsql_volume` a pour valeur par défaut `false` (aucun sidecar Cloud SQL Auth Proxy).
- **Redis est désactivé au niveau matériel, et pas seulement par défaut.** Le variant passe `main.tf`
  à `enable_redis = false` vers le socle App_GKE de manière inconditionnelle — il ne transmet **pas**
  `var.enable_redis` —, de sorte qu'ActualBudget ne reçoit jamais de `REDIS_HOST` sur GKE, quelle que soit la configuration de cette variable.
- **Réplica unique par conception.** `min_instance_count = 1` et `max_instance_count = 1` — le serveur suppose un accès exclusif à ses fichiers SQLite sur la PVC partagée.
- **`container_port` est figé à `5006`** par `ActualBudget_Common`, indépendamment de la valeur propre de la variable `container_port` — cette variable est inerte (son texte de description/validation fait référence à un ancien `6333`, un artéfact de copier-coller inoffensif provenant d'un autre module).
- **Le mot de passe du serveur existe avant que le site ne soit accessible.** Un nouveau site démarre avec un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse se l'approprier. Un site possédant déjà un mot de passe conserve le sien ; pour celui-ci, ce secret n'est pas utilisé.
- **Les sondes de santé ciblent `/`** — HTTP `GET /` renvoie 200 dès que le serveur Node est à l'écoute, sans authentification requise.
- **Public par défaut.** `enable_custom_domain = true` crée une Gateway publique avec HTTPS. Sans `application_domains`, il utilise l'adresse `<reserved-ip>.nip.io`. Pour garder le site interne, configurez `enable_custom_domain = false` et `service_type = "ClusterIP"` ; `ClusterIP` seul ne suffit pas.
- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail ActualBudget pour accéder aux pods, révisions et événements.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Persistent Volumes — la PVC de bloc `/data` {#b-persistent-volumes--the-data-block-pvc}

Avec `stateful_pvc_enabled = true` (valeur par défaut), un PersistentVolumeClaim par pod est provisionné et monté sur `/data`, où `actual-server` écrit ses bases de données SQLite de budget, ses fichiers de serveur et ses fichiers utilisateur. Le StorageClass par défaut `standard-rwo` s'appuie sur des SSD (Balanced PD) et consomme le quota régional (souvent restreint) `SSD_TOTAL_GB`.

- **Console :** Kubernetes Engine → Storage (Stockage) → PersistentVolumeClaims.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- df -h /data
  ```

### C. Cloud Storage — le bucket `storage` (solution de repli GCS FUSE) {#c-cloud-storage--the-storage-bucket-gcs-fuse-fallback}

`ActualBudget_Common` déclare toujours un bucket Cloud Storage (`storage`), mais celui-ci n'est monté sur `/data` via GCS FUSE que lorsque la PVC de bloc est désactivée (`stateful_pvc_enabled = false`). Lorsque la PVC StatefulSet par défaut est en place, ce bucket existe mais n'est pas monté.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~actualbudget"
  ```

Consultez [App_GKE](App_GKE.md) pour connaître le comportement des points de montage GCS Fuse et les options CMEK.

### D. Secret Manager — mot de passe du serveur et jeton API optionnel {#d-secret-manager--server-password-and-optional-api-token}

Le mot de passe du serveur généré est stocké sous la forme `secret-<prefix>-<app>-admin-password` ; la sortie `admin_password_secret` indique le nom du secret. Il n'est lu que tant que le serveur n'a pas de mot de passe : un mot de passe modifié ultérieurement dans Actual n'est pas réécrit, et modifier le secret ne modifie pas Actual.

Lorsque `enable_api_key = true`, un jeton aléatoire de 32 caractères est également généré, stocké dans Secret Manager sous la forme `secret-<prefix>-<app>-api-key`, et injecté dans le pod en tant que variable d'environnement `ACTUAL_TOKEN` via un Secret Kubernetes natif — destiné aux automatisations.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~actualbudget"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation des secrets.

### E. Réseau et Ingress {#e-networking--ingress}

Par défaut, une Gateway publique avec HTTPS sur `<reserved-ip>.nip.io` mène au site (`enable_custom_domain = true`) ; le Service sous-jacent est `ClusterIP`. Définissez `application_domains` pour utiliser votre propre domaine. Pour garder le site interne, configurez `enable_custom_domain = false` et `service_type = "ClusterIP"`.

- **Console :** Kubernetes Engine → Services & Ingress ; Network services (Services réseau) → Load balancing (Équilibrage de charge).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Un test de disponibilité optionnel (`uptime_check_config`, désactivé par défaut) nécessite un point de terminaison accessible publiquement, ce que fournit la Gateway par défaut.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application ActualBudget {#3-actualbudget-application-behaviour}

- **Aucun job d'initialisation.** Il n'y a pas de base de données à amorcer ; le serveur crée ses fichiers SQLite sous `/data` lors du premier démarrage. Des `initialization_jobs` personnalisés sont acceptés pour le chargement de données ou les tâches de migration, mais aucun n'est fourni par défaut.
- **Première connexion.** Aucun écran de configuration initiale (onboarding) à compléter. Actual demande uniquement le **mot de passe du serveur**, sans nom d'utilisateur : récupérez-le dans le secret désigné par la sortie `admin_password_secret`, connectez-vous, puis modifiez-le dans Actual.
- **Pas de réponse claire, pas de démarrage.** Si le conteneur ne parvient pas à déterminer si le serveur possède un mot de passe, il s'arrête et redémarre au lieu d'ouvrir le site ; les lignes de journal commencent par `[admin-first]`.
- **Agencement des données.** `ACTUAL_SERVER_FILES = /data/server-files` (métadonnées du serveur et base de données des comptes) et `ACTUAL_USER_FILES = /data/user-files` (données de synchronisation par budget), toutes deux situées sur le point de montage persistant `/data` (PVC par défaut).
- **Modèle de synchronisation local d'abord (local-first).** Les clients (Web, bureau, mobile) conservent une copie locale complète du budget et n'utilisent le serveur que pour synchroniser les modifications chiffrées entre les appareils — une brève indisponibilité du serveur ne bloque pas le travail sur un client.
- **Contrainte d'écriture unique (single-writer) et mises à jour sécurisées du StatefulSet.** Le serveur suppose un accès exclusif à ses fichiers SQLite ; conservez `max_instance_count = 1`. Comme la charge de travail est un StatefulSet doté d'une identité stable par pod liée à la même PVC, la stratégie par défaut `RollingUpdate` remplace le réplica unique sur place plutôt que de lancer un second pod en parallèle sur le volume partagé — contrairement aux combinaisons Deployment + NFS utilisées par d'autres modules de ce dépôt, il n'y a ici aucun risque de blocage par double montage.
- **Priorité des sondes.** `startup_probe_config` et `health_check_config` (les variables génériques de sonde du niveau supérieur d'App_GKE) sont **inertes** pour ActualBudget — la configuration effective des sondes provient toujours des variables propres d'ActualBudget `startup_probe` / `liveness_probe` (transmises via la sortie `config` de `ActualBudget_Common`), qui ciblent toutes deux une URL HTTP non authentifiée `GET /`.
- **Mises à jour de version.** Modifiez `application_version` et appliquez à nouveau — Cloud Build produit une nouvelle image et le StatefulSet déploie la nouvelle révision. `latest` compile la version épinglée `26.12.0` via l'argument de build spécifique à l'application `ACTUALBUDGET_VERSION` (et non l'argument générique `APP_VERSION` injecté par le socle).
- **Chemin de santé.** Sonde de démarrage (startup probe) : HTTP `GET /`, délai initial de 15 s, délai d'expiration (timeout) de 10 s, période de 10 s, 55 échecs autorisés. Sonde de vivacité (liveness probe) : HTTP `GET /`, délai initial de 30 s, délai d'expiration de 5 s, période de 30 s, 3 échecs autorisés. Toutes deux renvoient 200 sans authentification dès que le serveur HTTP est à l'écoute.
- **Vérification :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  POD=$(kubectl get pods -n "$NAMESPACE" -l app=<application-name> -o jsonpath='{.items[0].metadata.name}')
  kubectl port-forward -n "$NAMESPACE" "$POD" 5006:5006 &
  curl -s -o /dev/null -w "%{http_code}\n" http://localhost:5006/   # expect 200
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour ActualBudget sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `actualbudget` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de version de l'image ; `latest` compile la version épinglée `26.12.0`. |
| `enable_api_key` | `false` | Génère un jeton API de 32 caractères dans Secret Manager et l'injecte en tant que `ACTUAL_TOKEN`. Recommandé pour tout déploiement accessible en dehors du pod ou de l'espace de noms. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | `actual-server` est un processus Node.js léger ; 1 vCPU suffit. |
| `memory_limit` | `1Gi` | Une mémoire modeste suffit pour des fichiers de budget classiques. |
| `min_instance_count` | `1` | Maintient l'instance unique active et évite les démarrages à froid. |
| `max_instance_count` | `1` | **Conserver à 1** — un seul volume SQLite partagé, un seul rédacteur. |
| `container_port` | `5006` | Inerte — `ActualBudget_Common` définit toujours le port du conteneur sur `5006`. |
| `enable_cloudsql_volume` | `false` | Pas de Cloud SQL — laisser `false`. |
| `enable_image_mirroring` | `true` | Met en miroir `actualbudget/actual-server` dans Artifact Registry pour éviter les limites de taux (rate limits) de Docker Hub. |

### Groupe 6 — Back-end GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Accessible de l'extérieur par défaut, conformément à tous les autres modules d'application GKE exposés au navigateur. Pour le garder interne, configurez `ClusterIP` et `enable_custom_domain = false`. |
| `workload_type` | `null` → `StatefulSet` | Résolution automatique car `stateful_pvc_enabled = true` par défaut. |
| `session_affinity` | `None` | Aucun routage persistant (sticky sessions) configuré (le réplica unique rend cette option largement superflue). |

### Groupe 7 — Configuration du StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Activé par défaut — la base de données de budget SQLite de `actual-server` et les fichiers utilisateur nécessitent un stockage de blocs, et non GCS FUSE. |
| `stateful_pvc_size` | `20Gi` | Taille de la PVC par pod ; dimensionnez pour les bases de données de budget et les fichiers ainsi que la marge de sécurité. |
| `stateful_pvc_mount_path` | `/data` | Emplacement où `actual-server` conserve sa base de données SQLite, ses fichiers de serveur et ses fichiers utilisateur. |
| `stateful_pvc_storage_class` | `standard-rwo` | Balanced PD sur SSD ; consomme le quota `SSD_TOTAL_GB` — remplacez par `rad-hdd-rwo` (HDD) si ce quota est restreint. |
| `stateful_fs_group` | `3000` | Correspond à la convention `fsGroup` du chart Helm d'ActualBudget pour que le conteneur (UID 1000/GID 2000) puisse écrire sur la PVC. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Activé par défaut (contrairement à la plupart des modules) — protège le réplica unique du StatefulSet lors d'une interruption volontaire de nœud. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles lors des interruptions volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai initial de 15 s, 55 échecs | La sonde de démarrage **effective** (voir la section 3 « Priorité des sondes »). |
| `liveness_probe` | HTTP `/`, délai initial de 30 s, 3 échecs | La sonde de vivacité **effective**. |
| `startup_probe_config` / `health_check_config` | HTTP `/` | Déclarées pour la mise en miroir des variables du socle, mais **inertes** pour ActualBudget — utilisez plutôt `startup_probe` / `liveness_probe` ci-dessus. |
| `uptime_check_config` | désactivé | À activer uniquement une fois que le point de terminaison est accessible publiquement (`LoadBalancer` ou domaine personnalisé). |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée toujours le bucket `storage` déclaré par `ActualBudget_Common`. |
| `gcs_volumes` | `[]` | Points de montage GCS FUSE supplémentaires ; le bucket `storage` ne se monte automatiquement sur `/data` que lorsque `stateful_pvc_enabled = false`. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` (valeur par défaut de la variable) | **N'a aucun effet** — `main.tf` force en dur `enable_redis = false` au niveau du socle, indépendamment de la valeur de cette variable. |
| `redis_host` / `redis_port` / `redis_auth` | inerte | Non applicable — ActualBudget n'a pas d'intégration Redis sur GKE. |

### Groupe 16 — Back-end de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` (fixé) | `ActualBudget_Common` fixe cette valeur à `NONE` ; aucune instance Cloud SQL n'est créée, quelle que soit cette variable. |
| `application_database_name` / `application_database_user` | `actualbudgetdb` / `actualbudgetuser` | Transmises uniquement pour la compatibilité avec le socle — non référencées (aucune base de données n'existe). |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut, mais sans `application_domains = []`, la Gateway n'a aucun nom d'hôte à router tant que vous n'en fournissez pas un. |
| `application_domains` | `[]` | À renseigner pour exposer ActualBudget via un domaine personnalisé + un certificat géré. |
| `reserve_static_ip` | `true` | Réserve une IP externe statique. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances (map) des adresses ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsque `service_type = LoadBalancer` et qu'une IP statique est réservée). |
| `service_url` | URL pour accéder à ActualBudget. |
| `actualbudget_api_key_secret_id` | ID du secret Secret Manager pour la clé API. Vide lorsque `enable_api_key = false`. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du serveur. |
| `statefulset_name` | Nom du StatefulSet. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` | Noms de tous les jobs de configuration personnalisés (vide par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification (plan-time).** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment de la planification — par exemple un `StatefulSet` imposé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, ou une valeur `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; la plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | L'écriture simultanée par plusieurs pods des mêmes fichiers SQLite sur un volume partagé expose à des corruptions ou des conflits d'écriture. |
| Mot de passe serveur généré | se connecter et le modifier | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'a pas été modifié dans Actual. |
| Contenu de la PVC `/data` | ne jamais supprimer manuellement | Critique | La PVC de bloc contient les bases de données de budget actives ; la supprimer efface tous les budgets, et seule la dernière sauvegarde planifiée pourra être restaurée (dans un nouveau site). |
| `stateful_pvc_enabled` | `true` | Critique | La désactiver bascule sur GCS FUSE à l'emplacement `/data`, ce qui ne tolère pas SQLite en cas d'écritures concurrentes intenses. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods. |
| `enable_custom_domain` | `false`, avec `service_type = "ClusterIP"`, pour un site interne | Élevé | Avec les valeurs par défaut, le site est public. Le mot de passe du serveur assure sa protection. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Moyen | Consomme le quota restreint `SSD_TOTAL_GB` ; remplacez par `rad-hdd-rwo` (HDD) sur un projet soumis à des quotas stricts — SQLite n'a pas besoin des IOPS des SSD. |
| `enable_redis` | toute valeur — **inerte** | Faible | Tenter d'activer Redis via cette variable n'a aucun effet sur GKE ; `main.tf` le force toujours à l'arrêt. |
| `container_port` | `5006` (fixé) | Faible | La variable est inerte ; son texte de description/validation fait référence à un numéro de port obsolète et sans rapport. |
| `startup_probe_config` / `health_check_config` | toute valeur — **inerte** | Faible | Utilisez plutôt `startup_probe` / `liveness_probe` pour modifier le minutage des sondes ; ces deux-là sont ignorées pour ActualBudget. |
| `enable_api_key` | `true` pour l'automatisation sur un point de terminaison accessible | Moyen | Sans `ACTUAL_TOKEN`, l'accès programmatique par API repose uniquement sur le mot de passe du serveur. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour répondre aux exigences de rétention de conformité. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, Ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à ActualBudget et partagée avec le variant Cloud Run est décrite dans **[ActualBudget_Common](ActualBudget_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : ActualBudget sur GKE Autopilot](../labs/ActualBudget_GKE.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [ActualBudget Common — Configuration d'application partagée](ActualBudget_Common.md) — la configuration partagée par les deux cibles de déploiement.
