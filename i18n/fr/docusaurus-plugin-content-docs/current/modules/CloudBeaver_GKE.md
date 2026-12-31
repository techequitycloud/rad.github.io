---
title: "CloudBeaver on GKE Autopilot"
description: "Configuration reference for deploying CloudBeaver on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/CloudBeaver_GKE.md @ 2ea88681 sha256:d75c7410e90d -->

# CloudBeaver on GKE Autopilot {#cloudbeaver-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/CloudBeaver_GKE.png" alt="CloudBeaver on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

CloudBeaver est un gestionnaire de bases de données web accessible par navigateur du projet
DBeaver : une console d'administration unique pour se connecter et effectuer des requêtes sur
PostgreSQL, MySQL, SQL Server, Oracle, SQLite et de nombreux autres moteurs. Ce module déploie
CloudBeaver sur **GKE Autopilot** en s'appuyant sur le socle [App_GKE](App_GKE.md),
qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par CloudBeaver et sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à toutes les applications GKE — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie
du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte CloudBeaver sur RAD, et comment cela se compare {#what-cloudbeaver-costs-on-rad-and-how-that-compares}

**CloudBeaver sur le module GKE Autopilot de RAD coûte environ 42,08 $ par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 75 crédits (7,50 $).** CloudBeaver est un gestionnaire de bases de données basé sur un navigateur pour PostgreSQL, MySQL, SQL Server, Oracle, SQLite et plus encore. Pour un coût minimal, le [guide Cloud Run](CloudBeaver_CloudRun.md) exécute le même CloudBeaver pour environ 19,14 $ par mois ; ne choisissez GKE ici que si CloudBeaver doit rester opérationnel en continu, s'étendre sur plusieurs réplicas de pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes.

Si CloudBeaver n'est nécessaire qu'occasionnellement — pour une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ramenant ainsi les 42,08 $ à quelques dollars par mois. Voir **Pausez-le gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier mensuel UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42,08 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **64 crédits par jour**, soit environ 1 920 par mois (environ 192 $ au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre du projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; par conséquent, la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, moins sur une formule. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 $ |
| **Total** | **environ 42,08 $** |

### Comment cela se compare {#how-it-compares}

- Exécutez-le vous-même et un petit VPS exécutant le conteneur propre de CloudBeaver coûte moins cher en espèces : une machine Hetzner CPX22 ou DigitalOcean 2 vCPU / 4 Go coûte environ 24 $ par mois, ou une machine GCP `e2-standard-2` environ 49 par mois — auxquels s'ajoute votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL, Secret Manager et la surveillance gérés par RAD prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de suspendre CloudBeaver gratuitement plutôt que de payer pour de la capacité inactive (voir ci-dessous).

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si CloudBeaver s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entité du projet et la restaurer dans un délai de 30 jours pour presque rien.** Cette approche convient bien mieux à CloudBeaver dont vous n'avez besoin qu'occasionnellement qu'un fonctionnement en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. Étant donné que la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas les ressources GKE Autopilot une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cet Update constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 192 $ par mois nécessaires pour le maintenir en fonctionnement.** Déployez CloudBeaver, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et pour les heures où il a réellement été actif.
- **Ce dont cela a besoin.** Vous devez être propriétaire du projet (et non d'un projet personnel dont RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi Google supprime définitivement le projet. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier sandbox que la plupart des études et des démos utilisent conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Un véritable manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé CloudBeaver et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot maintient au moins un pod en cours d'exécution, il ne passe donc jamais à zéro de lui-même. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 $) dans votre propre projet. La suppression ne permet de faire des économies que si CloudBeaver devait autrement rester inutilisé pendant environ 6 jours ou plus dans votre propre projet (1,40 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (64 crédits par jour).
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; par conséquent, copiez la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; propres frais de RAD et estimations des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression logique. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

CloudBeaver s'exécute en tant que charge de travail web JVM unique. Étant donné que CloudBeaver
conserve l'ensemble de son propre état dans un espace de travail persistant et ne provisionne aucune base
de données applicative, le déploiement relie un ensemble volontairement restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod JVM unique, 1 vCPU / 1 Go par défaut, port 8978 |
| Espace de travail persistant | Persistent Disk (PVC de type bloc) via StatefulSet | **Recommandé :** un PVC de type bloc par pod monté sur `/opt/cloudbeaver/workspace` prend en charge le magasin H2 intégré |
| Base de données | **Aucune provisionnée** | `database_type = "NONE"` — CloudBeaver stocke son propre état ; il *se connecte* à des bases de données que vous configurez dans l'interface |
| Cache et file d'attente | **Aucun** | CloudBeaver n'utilise pas Redis ; `enable_redis` est désactivé de force |
| Secrets | Secret Manager | Mot de passe généré du premier administrateur, `cbadmin` |
| Ingress | Cloud Load Balancing | **`ClusterIP` par défaut** (intra-cluster) ; utilisez `LoadBalancer` / un domaine personnalisé pour un accès externe |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **Aucune base de données applicative n'est provisionnée.** `database_type = "NONE"`. CloudBeaver
  conserve ses métadonnées dans un magasin H2 intégré au sein du volume de l'espace de travail. Les
  bases de données qu'il *gère* sont ajoutées par un opérateur dans l'interface utilisateur après le déploiement.
- **Utilisez un PVC de type bloc pour l'espace de travail, et non GCS FUSE.** `stateful_pvc_enabled = true`
  est la valeur par défaut et doit rester activée : un Persistent Disk de type bloc — et non GCS FUSE — est le
  stockage sous-jacent correct pour la base de données H2 intégrée de CloudBeaver. Lorsque le PVC est activé,
  le module ignore automatiquement le volume GCS FUSE au même chemin pour éviter un double montage.
- **StatefulSet est sélectionné automatiquement.** Définir `stateful_pvc_enabled = true` sans
  spécifier explicitement `workload_type` résout la charge de travail en un `StatefulSet` pour
  une identité de pod stable et des redémarrages ordonnés.
- **Instance unique par conception.** `min_instance_count = 1` (évite les démarrages à froid lents de la JVM,
  et GKE ne prend pas en charge la mise à l'échelle à zéro) et `max_instance_count = 1` (l'espace de travail est un
  magasin à écriture unique). Ne **pas** augmenter `max_instance_count`.
- **Le service est `ClusterIP` par défaut.** Intra-cluster uniquement — ce qui convient à une
  console d'administration de base de données. Pour un accès par navigateur depuis l'extérieur du cluster,
  utilisez `service_type = "LoadBalancer"` ou un Ingress avec un domaine personnalisé (et IAP).
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec
  l'administrateur `cbadmin` et un mot de passe généré dans Secret Manager (sortie
  `admin_password_secret`), de sorte qu'aucun visiteur ne peut se l'approprier. Un site configuré
  auparavant conserve ses comptes et mots de passe ; pour celui-ci, ce secret n'est pas utilisé.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail CloudBeaver {#a-gke-autopilot--the-cloudbeaver-workload}

Les pods CloudBeaver sont planifiés sur Autopilot, qui facture le processeur et la mémoire
effectivement demandés par les pods. Lorsqu'un PVC de type bloc est activé, la charge de travail s'exécute en tant
que **StatefulSet** (port 8978) pour une identité de pod stable. L'espace de travail étant à écriture unique,
maintenez la charge de travail à un seul réplica.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail CloudBeaver pour afficher les pods et les événements. Kubernetes Engine → Services & Ingress montre comment elle est exposée.
- **CLI :**
  ```bash
  kubectl get pods,svc,statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe statefulset -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type
de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Persistent Disk — the workspace volume (block PVC) {#b-persistent-disk--the-workspace-volume-block-pvc}

L'ensemble de l'état de CloudBeaver — sa base de données de métadonnées H2 intégrée, ses connexions
enregistrées, ses utilisateurs et sa configuration — persiste sous `/opt/cloudbeaver/workspace`. Le stockage
sous-jacent recommandé est un **Persistent Disk de type bloc** provisionné par pod par le modèle PVC du
StatefulSet et monté sur ce chemin. C'est le cœur durable du déploiement et le stockage adapté pour la base
de données H2 intégrée.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims (Réclamations de volume persistant).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE"
  # Inspect the workspace contents inside the pod:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /opt/cloudbeaver/workspace
  ```

Lorsque `stateful_pvc_enabled = true`, le module définit `enable_gcs_storage_volume = false`
afin que le volume GCS FUSE ne soit pas également monté au même chemin. Un bucket Cloud Storage
`storage` est toujours déclaré par CloudBeaver_Common pour assurer la parité avec la variante Cloud Run.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** `storage` est déclaré pour le déploiement. Avec la
configuration recommandée à base de PVC de type bloc, l'espace de travail réside sur le Persistent Disk plutôt que sur
le bucket, mais ce dernier reste provisionné et disponible pour un stockage auxiliaire.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Database connectivity (no managed instance) {#d-database-connectivity-no-managed-instance}

Ce module ne provisionne **aucune instance Cloud SQL** — `gcloud sql instances list` ne
montrera pas d'instance créée par CloudBeaver. À la place, CloudBeaver se connecte aux bases de
données que vous enregistrez dans son interface utilisateur. Pour atteindre le Cloud SQL partagé du déploiement (ou
toute base de données privée), la cible doit être accessible sur le VPC depuis le pod.

- **CLI (tester l'accessibilité depuis l'intérieur du pod) :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- sh -c 'nc -zv <db-private-ip> 5432'
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe généré du premier administrateur (`cbadmin`) est stocké dans Secret Manager ; la
sortie `admin_password_secret` nomme le secret. CloudBeaver le lit uniquement lorsqu'un nouvel espace de travail
vide démarre pour la première fois : un mot de passe modifié ultérieurement dans l'interface n'est pas réécrit. Il
n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe de base de données à gérer, et tout l'état réside dans
l'espace de travail.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée sous forme de service **`ClusterIP`** — accessible
uniquement depuis l'intérieur du cluster, ce qui convient à une console d'administration de base de données. Pour un
accès par navigateur depuis l'extérieur du cluster, utilisez `service_type = "LoadBalancer"` ou activez un Ingress
avec un domaine personnalisé et un certificat géré par Google (éventuellement avec IAP, Cloud Armor
et une adresse IP statique réservée).

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux de sortie standard/erreur (stdout/stderr) des pods vont vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles (les tests de disponibilité nécessitent un point de terminaison accessible publiquement, par exemple un service LoadBalancer).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application CloudBeaver {#3-cloudbeaver-application-behaviour}

- **Aucune configuration de base de données au premier déploiement.** Il n'y a pas de job db-init et pas de base de données applicative. CloudBeaver initialise son propre magasin de métadonnées intégré au sein de l'espace de travail lors du premier démarrage.
- **L'état réside entièrement dans le volume de l'espace de travail.** La base de données H2 intégrée, les connexions enregistrées, les utilisateurs gérés et la configuration résident tous sous `/opt/cloudbeaver/workspace`, pris en charge par le PVC de type bloc. Le PVC survit aux redémarrages et au replanification des pods, c'est pourquoi un StatefulSet associé à un PVC de type bloc est fortement recommandé par rapport à GCS FUSE pour le magasin H2 intégré.
- **Première connexion.** Il n'y a pas d'assistant de configuration à compléter. Connectez-vous en tant que `cbadmin` avec le mot de passe provenant du secret nommé par la sortie `admin_password_secret`, puis modifiez le mot de passe dans l'interface utilisateur. Les visiteurs qui ne sont pas connectés voient toujours l'interface mais aucune connexion, ce qui correspond au comportement par défaut de CloudBeaver ; désactivez l'accès anonyme dans la page d'administration si vous ne le souhaitez pas.
- **Ajout de bases de données à gérer.** Après vous être connecté en tant qu'administrateur, ajoutez des connexions dans l'interface utilisateur (New Connection → choisissez le pilote → fournissez l'hôte/le port/les identifiants). Pour atteindre les bases de données privées, assurez-vous qu'elles sont accessibles sur le VPC depuis le pod.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/` (l'interface web CloudBeaver), qui renvoie le code HTTP 200 une fois que la JVM a terminé son démarrage.
- **Mise à l'échelle à instance unique.** Conservez `max_instance_count = 1`. Le magasin de l'espace de travail ne peut pas être partagé en toute sécurité par des pods simultanés.
- **Inspecter la configuration en cours d'exécution :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | sort
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour CloudBeaver sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `cloudbeaver` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `CloudBeaver` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Version de CloudBeaver à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `26.3.1`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `min_instance_count` | `1` | Conserver 1 réplica chaud (GKE ne prend pas en charge la mise à l'échelle à zéro ; évite les démarrages à froid lents de la JVM). |
| `max_instance_count` | `1` | **Conserver à 1.** L'espace de travail est un magasin à écriture unique ; des pods simultanés le corrompent. |
| `cpu_limit` | `1000m` | Processeur (CPU) par pod. |
| `memory_limit` | `1Gi` | Mémoire par pod. CloudBeaver s'exécute sur la JVM — dimensionnez en conséquence. |
| `container_port` | `8978` | Fixé par CloudBeaver_Common ; non transmis à App_GKE et sans effet ici. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `ClusterIP` | Intra-cluster par défaut (recommandé pour une console de base de données). Utilisez `LoadBalancer` pour un accès externe. |
| `workload_type` | `null` | Laisser non défini — avec `stateful_pvc_enabled = true`, il se résout automatiquement en `StatefulSet`. |
| `session_affinity` | _(défini)_ | Routage persistant pour les sessions de l'interface utilisateur. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Conserver `true`** — un PVC de type bloc (et non GCS FUSE) est le stockage adapté pour la base de données H2 intégrée de CloudBeaver. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod ; doit contenir l'espace de travail ainsi que la marge opérationnelle. |
| `stateful_pvc_mount_path` | `/opt/cloudbeaver/workspace` | Doit correspondre au répertoire de l'espace de travail de CloudBeaver. |
| `stateful_pvc_storage_class` | _(défini)_ | StorageClass Kubernetes pour le PVC. |
| `stateful_headless_service` | _(défini)_ | Service sans tête (Headless Service) pour des noms DNS de pods stables. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 15 s | Sonde de démarrage ciblant l'interface utilisateur de CloudBeaver. |
| `liveness_probe` | HTTP `/` délai de 30 s | Sonde de vivacité ciblant l'interface utilisateur de CloudBeaver. |
| `uptime_check_config` | _(défini)_ | Test de disponibilité Cloud Monitoring — nécessite un point de terminaison accessible publiquement (par exemple un service LoadBalancer). |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Le NFS est désactivé — l'espace de travail de CloudBeaver se trouve sur le PVC de type bloc, et non sur NFS. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner les buckets GCS déclarés. |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image CloudBeaver dans Artifact Registry avant le déploiement. |

Toutes les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md). Notez que
`enable_redis` est forcé à `false` et qu'aucune base de données applicative n'est provisionnée
(`database_type = NONE`) par ce module.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée / que `LoadBalancer` est utilisé). |
| `service_url` | URL pour accéder à CloudBeaver. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` | Noms des éventuels jobs d'initialisation (vides par défaut). |
| `statefulset_name` | Nom du StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`cbadmin`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — `workload_type = "Deployment"` associé à `stateful_pvc_enabled = true`, `quota_memory_requests`/`_limits` sans suffixes d'unités binaires, IAP sans identités autorisées. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` (PVC de type bloc) | Critique | Sans PVC de type bloc persistant, l'espace de travail (base de données H2 intégrée, connexions, utilisateurs, configuration) est perdu lors du redémarrage du pod. GCS FUSE n'est pas un stockage sûr pour la base de données H2 intégrée. |
| Workspace PVC | Conserver entre les redéploiements | Critique | Le PVC contient tout l'état de CloudBeaver ; le supprimer efface chaque connexion et paramètre enregistré. |
| `max_instance_count` | `1` | Critique | L'espace de travail est à écriture unique ; deux pods écrivant simultanément dans le magasin H2 intégré le corrompent. |
| `stateful_pvc_mount_path` | `/opt/cloudbeaver/workspace` | Élevé | Le chemin de l'espace de travail de CloudBeaver est intégré à l'image ; un montage ailleurs laisse l'état sur un stockage éphémère. |
| Premier administrateur | Se connecter en tant que `cbadmin` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet jusqu'à ce qu'il soit modifié dans l'interface utilisateur. |
| `service_type` | `ClusterIP` (ou LB+IAP) | Élevé | `LoadBalancer` sans IAP/Cloud Armor expose une console d'administration de base de données à l'Internet public. |
| `memory_limit` | `1Gi` | Élevé | CloudBeaver est basé sur la JVM ; une mémoire insuffisante provoque des arrêts brutaux dus au gestionnaire de mémoire (OOM kills). |
| `min_instance_count` | `1` | Moyen | GKE nécessite un minimum ≥ 1 ; un réplica chaud évite les démarrages à froid lents de la JVM. |
| `application_version` | `latest` (`26.3.1`) ou un tag exact | Moyen | Version de CloudBeaver à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `26.3.1`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_redis` / `database_type` | Laisser tel quel (désactivé / `NONE`) | Faible | CloudBeaver n'utilise ni l'un ni l'autre ; la modification de ces valeurs n'apporte aucun avantage et n'est pas prise en charge ici. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**.
La configuration applicative spécifique à CloudBeaver partagée avec la variante Cloud Run est
décrite dans **[CloudBeaver_Common](CloudBeaver_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : CloudBeaver sur GKE Autopilot](../labs/CloudBeaver_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [CloudBeaver sur Google Cloud Run](CloudBeaver_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [CloudBeaver Commun — Configuration d'application partagée](CloudBeaver_Common.md) — la configuration partagée par les deux cibles de déploiement.
