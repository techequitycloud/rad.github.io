---
title: "Wallos sur GKE Autopilot"
description: "Référence de configuration pour le déploiement de Wallos sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Wallos_GKE.md @ 2ea88681 sha256:9dab864b0e2a -->

# Wallos sur GKE Autopilot {#wallos-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wallos_GKE.png" alt="Wallos sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Wallos est un outil open-source auto-hébergé de suivi des abonnements et des dépenses récurrentes, développé en PHP 8.3 brut + php-fpm (sans framework MVC). Il suit les abonnements récurrents, convertit les prix d'une devise à l'autre, envoie des notifications de renouvellement et prend en charge un mode multi-utilisateur pour les foyers. Ce module déploie Wallos sur **GKE Autopilot** au-dessus du module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Wallos et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Wallos sur RAD, et comparaison {#what-wallos-costs-on-rad-and-how-that-compares}

**Exécuter Wallos sur des pods GKE Autopilot dans votre propre projet Google Cloud coûte environ 42,08 $/mois en frais Google Cloud**, en plus d'une redevance de module RAD unique de 40 crédits prélevée une seule fois au moment du déploiement. Wallos ne nécessite pas de base de données gérée — tout réside dans un fichier SQLite intégré à l'intérieur du pod — et cette variante ne requiert pas non plus de VM de serveur de fichiers partagé, ce qui explique qu'elle soit à la fois moins coûteuse à exécuter et assortie d'une redevance de module inférieure à celle de la variante Cloud Run. Dans un projet géré par RAD, la redevance de module descend à 36 crédits (10 % de moins) et le coût d'exécution est facturé à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement : supprimez un projet géré par RAD et restaurez-le lorsque vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou consultez le [guide Cloud Run](Wallos_CloudRun.md) pour l'option la plus économique.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 40 crédits | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) offertes puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | 42,08 $/mois, facturé par Google au tarif public | ~75 crédits/jour, facturés au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Go | 36,08 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (compléments, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les apps GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **42,08 $** |

*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comparaison {#how-it-compares}

- Wallos ne dispose pas de version SaaS hébergée officielle — comme la plupart des outils de suivi d'abonnements auto-hébergés, il n'est fourni que sous forme de logiciel à exécuter vous-même, le choix se résumant donc à « gérer vous-même un petit VPS » ou « laisser RAD gérer la même stack », plutôt qu'à un choix entre RAD et un abonnement.
- Avec 1 vCPU / 1 Go, une base de données SQLite intégrée et aucune instance Cloud SQL séparée, Wallos est suffisamment léger pour qu'une machine plus petite et moins chère que les exemples ci-dessous puisse convenir — mais pour une comparaison à prestations égales : un Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean de 2 vCPU/4 Go revient au même montant de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois.
- Ce que ce prix n'inclut pas : les sauvegardes, les correctifs de sécurité, le renouvellement des certificats TLS et l'alerte disque plein à 2 heures du matin — Secret Manager géré par RAD, les sauvegardes Cloud Storage et la surveillance absorbent ces aspects pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD et restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien lorsqu'il est en pause.
La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant ainsi de la suppression logique récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module individuel, cela ne supprime **pas** Cloud SQL, une VM ou une ressource de calcul une par une : l'ensemble du projet s'arrête simplement et rien n'est facturé pendant son inactivité, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode principale pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études/démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une limite concrète : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Wallos et souhaitez conserver ce travail, copiez une sauvegarde hors du projet (sur Google Drive, ou dans un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, autrement : supprimez et redéployez {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime définitivement les ressources, et ramener Wallos implique un redéploiement complet à partir de zéro. Cela coûte 40 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet de faire des économies que si Wallos devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution — pour Wallos, cela représente environ 4 jours ou plus.
La majeure partie de ce coût d'exécution provient ici du calcul lui-même plutôt que d'une ressource partagée, de sorte que sa suppression permet d'économiser un montant proche du chiffre total ci-dessus, à moins qu'une autre ressource du projet ne partage le même cluster ou le même serveur de fichiers.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde hors du déploiement avant de le supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Tarifs de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les tarifs propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations relatives à la pause et à la restauration.

## 1. Vue d'ensemble {#1-overview}

Wallos s'exécute en tant que charge de travail web PHP/php-fpm unique. Elle est délibérément minimale — pas de base de données SQL, pas de cache, pas de file d'attente —, mais elle EXÉCUTE un véritable daemon cron permanent, qui pilote plusieurs des comportements par défaut ci-dessous :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod PHP unique, 1 vCPU / 1 Go par défaut ; `min = max = 1` (toujours actif, jamais de passage à zéro) |
| État persistant (base de données) | PVC de bloc HDD (par défaut) ou Cloud Storage (GCS FUSE) | Monté sur `/var/www/html/db` ; héberge le fichier de base de données SQLite |
| État persistent (imports/uploads) | Cloud Storage (GCS FUSE), toujours | Monté sur `/var/www/html/images/uploads/logos` ; un PVC StatefulSet ne prend en charge qu'un seul mount_path, attribué à la base de données |
| Base de données | Aucune (SQLite intégré) | `database_type = NONE` ; aucun Cloud SQL n'est provisionné ; confirmation qu'aucun support MySQL/Postgres n'existe nulle part dans l'application |
| Cache et file d'attente | Aucun | Wallos n'utilise pas Redis |
| Secrets | Secret Manager | Le mot de passe du premier administrateur ; les utilisateurs résident dans la base de données SQLite |
| Ingress | Cloud Load Balancing | `LoadBalancer` Service par défaut (Wallos est une interface web pilotée par navigateur) ; domaine personnalisé + certificat géré disponibles |
| Jobs d'arrière-plan | Daemon cron intégré au conteneur | 8 tâches planifiées intégrées (rafraîchissement des taux de change, notifications de renouvellement, scrutation de vérification d'e-mail toutes les 2 minutes, etc.) — s'exécute en continu à l'intérieur du pod principal, et non en tant que CronJob séparé |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Deux chemins persistants indépendants, aucune variable d'environnement de relocalisation pour l'un ou l'autre.** Wallos n'a pas de base de données Cloud SQL. Sa base de données SQLite réside sur `/var/www/html/db/wallos.db` ; les logos de fournisseurs personnalisés téléchargés par les utilisateurs résident séparément sur `/var/www/html/images/uploads/logos`. Aucun des deux chemins ne peut être déplacé via une variable d'environnement.
- **PVC de bloc HDD par défaut pour la base de données.** `stateful_pvc_enabled = true` (par défaut) exécute la charge de travail sous forme de **StatefulSet** avec un PVC par pod (par défaut `10Gi`, StorageClass **`rad-hdd-rwo`** — HDD `pd-standard`, et non SSD) monté sur `/var/www/html/db` ; le volume GCS FUSE pour ce même chemin est automatiquement désactivé pour éviter un double montage. Le choix du HDD est délibéré : SQLite a besoin de la rigueur du verrouillage en écriture (write-locking) plutôt que d'IOPS élevées, et le HDD puise dans le quota beaucoup plus large `DISKS_TOTAL_GB` au lieu du quota restrictif `SSD_TOTAL_GB`. Le chemin des imports utilise toujours GCS FUSE indépendamment de ce choix, puisqu'un seul mount_path de PVC est disponible.
- **Pourquoi `rad-hdd-rwo` et non `standard`.** La classe propre à GKE `standard` n'est pas utilisée : elle appartient à l'ancien pilote de disque in-tree, et un disque créé avec celle-ci ne peut pas prendre de snapshot, ce qui empêcherait la sauvegarde des fichiers de fonctionner. `rad-hdd-rwo` est une classe créée par le socle : il s'agit toujours d'un disque dur (`pd-standard`), un par cluster, partagé par tous les sites, et il subsiste lorsqu'un site est supprimé. Un site créé avant ce changement conserve son disque `standard` : la classe d'un disque ne peut pas être modifiée, et le module ignore une modification de ce paramètre sur un site existant. Son job de sauvegarde échoue en une demi-minute environ avec un message qui nomme la cause et le remède et se termine par « THIS SITE HAS NO BACKUP ». Le remède consiste à créer un nouveau site, les données étant migrées via l'exportation et l'importation propres à l'application. (Validé sur Radicale ; non exécuté sur Wallos.)
- **CRITIQUE — un seul réplica toujours actif, pas seulement un réglage de démarrage à froid.** `min_instance_count = max_instance_count = 1`. La base de données SQLite de Wallos ne prend pas en charge les écritures concurrentes (c'est pourquoi `max = 1` est requis), et son daemon cron intégré ne déclenche les tâches planifiées que lorsqu'un pod est réellement en cours d'exécution (c'est pourquoi `min = 1` est requis). Réduire à zéro arrête silencieusement chaque tâche planifiée sans générer d'erreur.
- **Mot de passe administrateur généré.** Le conteneur crée le compte à son démarrage, avant que le site ne soit public. La sortie `admin_password_secret` indique le secret Secret Manager qui détient le mot de passe de `admin`.
- **Pas de Redis, pas de job d'initialisation.** `enable_redis = false` et aucun job `db-init` ne s'exécute ; le pod est prêt dès que le conteneur démarre.
- **Port de conteneur 80.** Wallos sert du HTTP/1.1 en clair sur le port 80.
- **Accessible au public par défaut.** `service_type = "LoadBalancer"` — Wallos est une interface web pilotée par navigateur, et non un service interne. `enable_custom_domain = true` et `reserve_static_ip = true` vous permettent de servir un nom d'hôte personnalisé avec un certificat géré par Google.
- **Image pré-construite.** `bellamy/wallos` est une véritable image taggée "latest" maintenue par un tiers (il n'existe pas d'image officielle du projet Wallos) ; aucun Dockerfile ni aucune étape Cloud Build n'est utilisé. `container_image_source = "prebuilt"` est explicitement transmis au socle.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Wallos {#a-gke-autopilot--the-wallos-workload}

Wallos s'exécute en tant que StatefulSet à réplica unique (par défaut, depuis `stateful_pvc_enabled = true`) ou en tant que Deployment (si le PVC est désactivé) planifié sur Autopilot, qui facture le CPU et la mémoire que le pod demande réellement.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Wallos pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche le Service et toute adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud Storage & PVC de bloc — état persistant {#b-cloud-storage--block-pvc--persistent-state}

Wallos n'a pas de base de données Cloud SQL. Ses deux chemins persistants ont des sauvegardes différentes :

- **Base de données (`/var/www/html/db/wallos.db`) :** par défaut, un **PersistentVolumeClaim** de bloc (`stateful_pvc_enabled = true`, `10Gi`, StorageClass `rad-hdd-rwo` / HDD) ; si le PVC est désactivé, un bucket **Cloud Storage** dédié monté via GCS FUSE par l'intermédiaire du pilote CSI à la place.
- **Imports (`/var/www/html/images/uploads/logos`) :** toujours un bucket **Cloud Storage** dédié monté via GCS FUSE, quel que soit le paramètre du PVC.

- **Console :** Cloud Storage → Buckets ; ou Kubernetes Engine → Storage → PVCs.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~wallos"
  kubectl get pvc -n "$NAMESPACE"                              # database PVC (default layout)
  gcloud storage ls gs://<uploads-bucket>/                      # uploaded logo files
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK, GCS FUSE et les PVC StatefulSet.

### C. Secret Manager {#c-secret-manager}

Wallos possède un secret d'application, le **mot de passe du premier administrateur** (nommé par la sortie `admin_password_secret`). Il n'y a pas de clé de cryptage ou de secret JWT à gérer, car tout l'état d'identité réside dans la base de données SQLite. Secret Manager détient également les secrets gérés par la plateforme (par exemple, les jetons CI/CD s'ils sont configurés).

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~wallos"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, le Service est `LoadBalancer`, avec `enable_custom_domain = true` et `reserve_static_ip = true` afin qu'un Ingress doté d'un certificat géré par Google puisse desservir un nom d'hôte fourni sur une adresse IP stable.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles. Le daemon cron de Wallos s'exécute au sein du processus, de sorte que son activité de tâches planifiées (ou ses échecs) n'est visible que dans les journaux du pod lui-même — il n'y a pas de CronJob séparé à inspecter.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Wallos {#3-wallos-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` ni d'instance Cloud SQL. Au premier démarrage, Wallos crée sa base de données SQLite sur `/var/www/html/db/wallos.db` si elle n'existe pas déjà.
- **Persistance de l'état.** Les abonnements, catégories, paramètres et utilisateurs résident entièrement dans `/var/www/html/db/wallos.db` sur le point de montage de la base de données (PVC par défaut, ou bucket GCS FUSE), survivant aux redémarrages et aux redéploiements. Les logos de fournisseurs personnalisés persistent séparément sur le point de montage des imports, toujours basé sur GCS FUSE.
- **Premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le conteneur crée le compte à son démarrage, avant que le site ne soit public. Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour identifier les comptes que vous ne connaissez pas.
- **Contrainte d'écriture unique.** La base de données SQLite intégrée ne prend pas en charge les écritures concurrentes. Conservez `min_instance_count = max_instance_count = 1` ; le PVC de bloc StatefulSet offre un verrouillage de fichier correct mais reste à réplica unique.
- **Daemon cron permanent — et non déclenché par des requêtes.** Les 8 tâches planifiées intégrées de Wallos (rafraîchissement des taux de change, notifications de renouvellement, scrutation de vérification d'e-mail toutes les 2 minutes, etc.) s'exécutent en continu à l'intérieur du même pod. C'est pourquoi `min_instance_count = 1` est requis — un passage à zéro arrêterait complètement ces tâches.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité ciblent **`/`** — la page de connexion non authentifiée de Wallos. `bellamy/wallos` ne documente aucun point de terminaison `/health` dédié, il s'agit donc d'un signal de disponibilité brut (à vérifier lors du premier déploiement) :
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- wget -qO- -S http://localhost:80/ 2>&1 | head -1
  ```
- **Pas de Redis.** `enable_redis = false` ; Wallos est une application autonome sans file d'attente ni cache en dehors de son propre daemon cron. La valeur par défaut App_GKE de `enable_redis = true` est explicitement remplacée.
- **`stateful_fs_group` peut nécessiter un ajustement.** L'UID/GID d'exécution exact de bellamy/wallos n'a pas été confirmé lors des recherches ; la valeur par défaut laisse `fsGroup` non défini (`0`). Si le pod rencontre une erreur de permission lors de l'écriture sur le PVC de la base de données, inspectez le conteneur en cours d'exécution pour trouver l'UID/GID réel.
- **L'image pré-construite nécessite `imagePullPolicy = Always` uniquement en cas de mise en miroir.** Étant donné que `enable_image_mirroring = true` réhéberge le même condensé (digest) amont dans Artifact Registry, App_GKE définit toujours `imagePullPolicy = Always` pour les images mises en miroir afin qu'un changement de version ne soit jamais servi obsolète depuis le cache des nœuds.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Wallos sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `wallos` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image Wallos — `bellamy/wallos:latest` est une véritable version « latest ». |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod. |
| `memory_limit` | `1Gi` | Mémoire par pod ; couvre les processus ouvriers php-fpm ainsi que le daemon cron permanent. |
| `min_instance_count` | `1` | **CRITIQUE — doit rester `1`.** Le daemon cron ne se déclenche que lorsqu'un pod est en cours d'exécution. |
| `max_instance_count` | `1` | **CRITIQUE — doit rester `1`.** SQLite ne prend pas en charge les écritures concurrentes. |
| `container_port` | `80` | Écouteur HTTP/1.1 de Wallos. |
| `enable_cloudsql_volume` | `false` | Wallos n'a pas de Cloud SQL ; laissez `false`. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Wallos dans Artifact Registry. |
| `container_image_source` | `prebuilt` | **Transmis au socle** — la valeur par défaut propre à App_GKE (`custom`) l'emporterait sinon silencieusement et déclencherait un build à partir des sources sans Dockerfile. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Wallos est une interface web pilotée par navigateur, cette valeur est donc définie par défaut sur un accès externe. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true` (par défaut), sinon `Deployment`. |
| `session_affinity` | `None` | Réplica unique, le routage persistant (sticky) n'est donc pas nécessaire. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Valeur par défaut recommandée — stocke la base de données sur un PVC de bloc au lieu de GCS FUSE (garantit la correction du verrouillage de fichier SQLite). |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod — la base de données SQLite de Wallos est de petite taille. |
| `stateful_pvc_mount_path` | `/var/www/html/db` | Fixe — le répertoire hébergeant le fichier de base de données SQLite de Wallos. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD `pd-standard` — SQLite a besoin de la rigueur du verrouillage en écriture, pas des IOPS d'un SSD ; évite le quota strict `SSD_TOTAL_GB`. |
| `stateful_fs_group` | `0` (non défini) | L'UID/GID d'exécution de bellamy/wallos n'a pas été confirmé lors des recherches ; à ajuster si le pod rencontre une erreur de permission sur le PVC. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles lors de perturbations volontaires. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/` délai de 15s | Sonde de démarrage (startup) ; aucun point de terminaison `/health` dédié n'est documenté pour cette image. |
| `liveness_probe` | HTTP `/` délai de 30s | Sonde de vivacité sur la page de connexion non authentifiée. |
| `uptime_check_config` | `{enabled=false, path="/health"}` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte sur métriques optionnelles. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Le NFS est désactivé par défaut ; non requis pour Wallos. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les buckets Wallos `db` et `uploads` (ainsi que tout `storage_buckets` supplémentaire). |
| `storage_buckets` | `[]` | Buckets supplémentaires à provisionner. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires. Les volumes `db` (uniquement lorsque le PVC est désactivé) et `uploads` (toujours) sont ajoutés automatiquement. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis et file d'attente {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Hérité de App_GKE et **non** remplacé par ce module. Wallos n'utilise pas Redis, définissez-le donc sur `false` lors du déploiement — le laisser actif câblerait une dépendance inutilisée. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

Sans objet — Wallos n'a pas de base de données SQL. `database_password_length` et `db_name` / `db_user` sont transmis au socle uniquement par compatibilité ; `database_type` est fixé à `NONE` par `Wallos_Common`.

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + un certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à desservir. |
| `reserve_static_ip` | `true` | Adresse IP externe stable d'un redéploiement à l'autre. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Wallos. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |

> Une personne autorisée à accéder à une application via IAP franchit également l'authentification Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Wallos. |
| `storage_buckets` | Buckets Cloud Storage créés (`db` et `uploads`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation (vide par défaut). |
| `statefulset_name` | Nom du StatefulSet (agencement par défaut). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur `admin`. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — IAP sans identifiants OAuth, `min_instance_count > max_instance_count`, `workload_type = Deployment` aux côtés de `stateful_pvc_enabled = true`, valeurs de mémoire ResourceQuota sans suffixes d'unités binaires. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `min_instance_count` | `1` | Critique | Réduire à zéro arrête silencieusement le daemon cron de Wallos — les notifications de renouvellement et toutes les autres tâches planifiées cessent de s'exécuter, sans aucune erreur nulle part. |
| `max_instance_count` | `1` | Critique | >1 soumet la base de données SQLite unique à des écritures concurrentes, ce qui la corrompt. |
| Volumes `db` / `uploads` (PVC/bucket) | Ne jamais supprimer | Critique | La base de données SQLite intégrée et les logos personnalisés y résident ; supprimer l'un ou l'autre détruit définitivement cet état. |
| Mot de passe du premier administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Le secret conserve uniquement le premier mot de passe ; il ne suit pas un mot de passe que vous choisissez dans Wallos. |
| `stateful_pvc_mount_path` | `/var/www/html/db` | Élevé | Doit correspondre au répertoire fixe du fichier SQLite ; une non-concordance stocke la base de données sur un disque éphémère et entraîne la perte de l'état au redémarrage. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) | Moyen | `standard-rwo` (SSD) puise dans le pool restreint et soumis à quota `SSD_TOTAL_GB` sans apporter les avantages en termes d'IOPS dont SQLite a réellement besoin. |
| `stateful_pvc_enabled` + GCS FUSE pour la base de données | Laisser Common désactiver GCS FUSE | Élevé | Tous deux montés sur le même chemin de base de données provoquent un double montage ; Common définit automatiquement `enable_gcs_db_volume = false` lorsque le PVC est actif — ne forcez pas les deux. |
| `container_port` | `80` | Élevé | Wallos écoute sur le port 80 ; un port différent fait échouer la sonde de démarrage et le pod ne devient jamais Ready. |
| Chemin `startup_probe` / `liveness_probe` | `/` | Moyen | Aucun point de terminaison `/health` dédié n'est documenté pour `bellamy/wallos` — si l'application protège un jour son chemin racine par une authentification, le chemin de la sonde devra être ajusté. |
| `container_image_source` | `prebuilt` (transmis) | Élevé | S'il n'est pas transmis, la valeur par défaut propre à App_GKE (`custom`) l'emporte silencieusement et déclenche un build Kaniko à partir des sources sur une image sans Dockerfile — le build échoue. |
| `enable_cloudsql_volume` | `false` | Moyen | Wallos n'a pas de Cloud SQL ; l'activer ajoute un sidecar Auth Proxy inutile. |
| `enable_redis` | `true` | Moyen | Wallos n'a pas de Redis, mais la valeur par défaut App_GKE de `true` est héritée telle quelle — définissez-la explicitement sur `false`, sinon une dépendance inutilisée sera câblée. |
| `enable_iap` | identifiants requis | Élevé | Activer l'IAP sans `iap_oauth_client_id`/`secret` expose silencieusement le service sans authentification (bloqué par une vérification au moment du plan). |
| `stateful_fs_group` | À vérifier au premier déploiement | Moyen | L'UID/GID d'exécution pour `bellamy/wallos` n'a pas été confirmé lors des recherches ; une erreur de permission en écriture sur le PVC de la base de données indique que ce paramètre doit être défini explicitement. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Wallos et partagée avec la variante Cloud Run est décrite dans **[Wallos_Common](Wallos_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Wallos sur GKE Autopilot](../labs/Wallos_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Wallos sur Google Cloud Run](Wallos_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Wallos Common — Configuration d'application partagée](Wallos_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Grocy sur GKE Autopilot](Grocy_GKE.md), [Mealie sur GKE Autopilot](Mealie_GKE.md), [Homebox sur GKE Autopilot](Homebox_GKE.md), [LubeLogger sur GKE Autopilot](LubeLogger_GKE.md) dans la solution **Home & Life Management**.
