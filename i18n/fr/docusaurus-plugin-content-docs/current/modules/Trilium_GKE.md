---
title: "Trilium sur GKE Autopilot"
description: "Référence de configuration pour déployer Trilium sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Trilium_GKE.md @ 2ea88681 sha256:1635367867a0 -->

# Trilium sur GKE Autopilot {#trilium-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Trilium_GKE.png" alt="Trilium on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Trilium Notes (le fork activement maintenu **TriliumNext** — et non la version archivée `zadam/trilium`) est une application de prise de notes open source, hiérarchique et autohébergée dotée d'une base de données SQLite intégrée. Ce module déploie Trilium sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Trilium et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Trilium sur RAD et comment cela se compare {#what-trilium-costs-on-rad-and-how-that-compares}

**Exécuter Trilium sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 42,08 $/mois en frais Google Cloud** (environ 115,08 $ s'il ne s'agit pas de votre seul cluster Autopilot), en plus d'une redevance de module RAD unique de 75 crédits (7,50 $) facturée une seule fois au moment du déploiement — un montant supérieur à celui du module Cloud Run car cette variante n'exécute aucun volume NFS partagé et s'appuie à la place sur le stockage propre au pod. GKE Autopilot convient à Trilium lorsqu'il doit rester actif ou tourner aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, consultez plutôt le [guide Cloud Run](Trilium_CloudRun.md). Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) — voir la section [Suspendre gratuitement : supprimer un projet géré par RAD et le restaurer en cas de besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | 42,08 $/mois, facturé par Google au tarif public | ~75 crédits/jour (environ 2 250/mois, 225 $ au prix de la recharge), facturés au tarif public majoré de la marge de RAD |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour le propre projet. Il est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer, de sorte que la confirmation du déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 1 Gio | 36,08 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| **Total** | **42,08 $** |


*Les frais de gestion du cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ s'il s'agit de la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Trilium (le fork TriliumNext) n'a pas de version cloud hébergée officielle — il est uniquement distribué sous forme de logiciel autohébergé, il n'y a donc pas d'offre SaaS d'éditeur à comparer.
- Une comparaison autogérée, dimensionnée sur la configuration par défaut de Trilium (1 vCPU / 1 Gio) : un droplet Hetzner CPX11 ou DigitalOcean 1 vCPU / 2 Go coûte environ 6 à 12 $/mois, ce qui est moins cher en valeur absolue que les deux options RAD présentées ici — auxquels s'ajoute votre propre temps pour les sauvegardes, les correctifs du système d'exploitation et le renouvellement des certificats TLS.
- La plus grande partie du coût de ce module provient du pod GKE Autopilot lui-même et de sa part des frais de gestion du cluster ; la variante plus légère [Cloud Run](Trilium_CloudRun.md) évite ces deux coûts.

### Suspendre gratuitement : supprimer un projet géré par RAD et le restaurer en cas de besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage phare d'un projet géré par RAD, et cela ne coûte rien pendant la suspension.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant ainsi de la suppression réversible (soft delete) de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne supprime **pas** un à un Cloud SQL, une machine virtuelle ou une ressource de calcul : l'ensemble du projet s'arrête simplement, et aucun frais n'est facturé pendant son inactivité, la facturation étant déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google de réactiver le projet et de rattacher son compte de facturation, puis vous invite à exécuter Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucune ressource n'a été individuellement détruite, cette commande Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une limite réelle : les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Trilium et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'inestimable, cela n'a pas d'importance.

### Ne payer que lorsque vous l'utilisez, autrement : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois les 30 jours écoulés sur un projet géré par RAD, il n'y a pas de suspension gratuite — la suppression retire définitivement les ressources, et ramener Trilium implique un redéploiement à partir de zéro. Cela coûte environ 78 à 81 crédits dans votre propre projet, ou environ 70,5 à 73,5 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies que si Trilium devait autrement rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 6 jours ou plus dans votre propre projet (environ 1,40 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour sa propre utilisation.
Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.

Environnements gérés, pour les cabinets de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les tarifs propres de RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations concernant la suspension et la restauration.

## 1. Vue d'ensemble {#1-overview}

Trilium s'exécute sous la forme d'un pod Node.js/Express unique sur GKE Autopilot. Le déploiement connecte un ensemble délibérément restreint de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod Node.js, 1 vCPU / 1 Gio par défaut — mais voir les notes sur l'autoscaling ci-dessous |
| Base de données | Aucun (SQLite intégré) | L'intégralité du magasin de documents de Trilium est un fichier SQLite unique, `document.db`, sur le volume persistant |
| Stockage persistant | PVC bloc (par défaut) | PVC de StatefulSet sur `/home/node/trilium-data` ; configurez `stateful_pvc_enabled = false` pour basculer vers un volume GCS FUSE |
| Secrets | Secret Manager | Un seul secret : le mot de passe Trilium généré (sortie `admin_password_secret`) |
| Ingress | Cloud Load Balancing | LoadBalancer externe par défaut (Trilium est une interface web accessible par navigateur) |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Aucun moteur de base de données à gérer.** `database_type = "NONE"` — il n'y a pas d'instance Cloud SQL, pas de chaîne de connexion et rien à sauvegarder séparément du volume de données.
- **Réplica unique uniquement.** `min_instance_count = max_instance_count = 1`. La base de données SQLite intégrée de Trilium ne gère pas l'écriture concurrente — exécuter plus d'un pod risque de corrompre la base de données en cas d'écritures simultanées.
- **`service_type = "LoadBalancer"` par défaut.** Trilium est une interface web pour navigateur, elle est donc exposée à l'extérieur dès le départ (contrairement aux charges de travail de type base de données, qui s'appuient par défaut sur `ClusterIP`).
- **Le mot de passe est généré.** Le module génère un mot de passe et le conserve dans Secret Manager (sortie `admin_password_secret`). Sur un nouveau site, il est défini avant que le site ne soit accessible. Connectez-vous avec, puis modifiez-le dans Trilium sous Options → Password.
- **La sonde de santé est `/api/health-check`, et non `/`.** Le chemin racine (`/`) renvoie une redirection 302 vers l'écran de connexion. Seul `/api/health-check` renvoie un code `200 {"status":"ok"}` sans authentification — confirmé en direct par des tests de conteneur local.
- **PVC bloc par défaut.** `stateful_pvc_enabled = true` (valeur par défaut) maintient le fichier SQLite intégré, qui s'exécute en mode WAL, hors de GCS FUSE — SQLite ne prend pas en charge le mode WAL sur un système de fichiers réseau. La valeur par défaut pour `stateful_pvc_storage_class` est `"rad-hdd-rwo"` (HDD `pd-standard`) — Trilium n'a pas besoin d'IOPS SSD, et le HDD utilise le quota `DISKS_TOTAL_GB`, beaucoup plus large, au lieu du quota strict `SSD_TOTAL_GB`.
- **Pourquoi `rad-hdd-rwo` et non `standard`.** La propre classe GKE `standard` n'est pas utilisée : elle appartient à l'ancien pilote de disque intégré (in-tree), et un disque créé avec cette classe ne peut pas faire l'objet d'un instantané (snapshot), de sorte que la sauvegarde des fichiers ne peut pas fonctionner. `rad-hdd-rwo` est une classe créée par le socle : toujours un disque dur (`pd-standard`), un par cluster, partagé par tous les sites, et qui persiste lorsqu'un site est supprimé. Un site créé avant ce changement conserve son disque `standard` : la classe d'un disque ne peut pas être modifiée, et le module ignore une modification de ce paramètre sur un site existant. Son job de sauvegarde échoue en une demi-minute environ avec un message indiquant la cause et le remède, se terminant par « THIS SITE HAS NO BACKUP ». Le remède consiste à créer un nouveau site, les données étant migrées via les fonctions d'exportation et d'importation de l'application. (Testé sur Radicale ; non exécuté sur Trilium.)
- **`fsGroup`/`mount_options` défini sur 1000.** Le conteneur de Trilium s'exécute en tant qu'utilisateur `node`, uid/gid 1000 (confirmé via `docker run ... id node`) ; sans correspondance des propriétaires, le volume est monté avec root comme propriétaire et l'application ne parvient pas à démarrer.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté 
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Trilium {#a-gke-autopilot--the-trilium-workload}

Trilium s'exécute sous la forme d'un pod unique (un StatefulSet par défaut, car `stateful_pvc_enabled = true` ; un Deployment si vous désactivez le PVC). Étant donné qu'il doit impérativement rester à exactement un réplica, il n'y a pas d'autoscaling horizontal pertinent à observer.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Trilium pour consulter les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour l'autoscaling d'Autopilot et le type de charge de travail (Deployment ou StatefulSet).

### B. Cloud Storage / PVC bloc — le répertoire de données de Trilium {#b-cloud-storage--block-pvc--the-trilium-data-directory}

L'ensemble de l'état de l'application (SQLite `document.db`, pièces jointes, historique des révisions, paramètres) réside sous `/home/node/trilium-data`, sur un PVC bloc de StatefulSet par défaut (`stateful_pvc_enabled = true`), ou sur un volume GCS FUSE si le PVC est désactivé.

- **Console :** Cloud Storage → Buckets (en mode GCS FUSE) ; Kubernetes Engine → Storage (Stockage, en mode PVC).
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"          # GCS FUSE mode
  kubectl get pvc -n "$NAMESPACE"                             # PVC mode
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### C. Réseau et ingress {#c-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services (Services réseau) → Load balancing ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés et les détails des adresses IP statiques.

### D. Cloud Logging et Monitoring {#d-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE sont envoyées vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Trilium {#3-trilium-application-behaviour}

- **Pas de job de configuration de base de données au premier déploiement.** Au premier démarrage d'un nouveau site, le script de démarrage du conteneur crée le document Trilium — il n'y a pas de job `db-init` géré par Terraform à inspecter.
- **Le mot de passe est défini au premier démarrage.** Trilium possède un seul utilisateur et aucun nom d'utilisateur. Sur un nouveau site, le script de démarrage configure le mot de passe généré sur l'adresse interne du conteneur, avant que le site ne soit accessible. Un site qui possède déjà un mot de passe n'est jamais modifié. Un site dont le document ne peut pas être lu ne démarre pas, et le site ne démarre pas sans mot de passe.
- **Chemin de santé.** Les sondes de démarrage (startup) et de vivacité ciblent `/api/health-check`, qui renvoie `200 {"status":"ok"}` une fois que le serveur HTTP est à l'écoute. Sur un nouveau site, cela intervient après la définition du mot de passe.
- **Contrainte d'écriture unique.** N'augmentez jamais `max_instance_count` au-dessus de `1` — la base de données SQLite intégrée ne gère pas en toute sécurité les écritures concurrentes provenant de plusieurs pods.
- **Compromis PVC vs GCS FUSE.** Le PVC bloc (par défaut) offre un véritable verrouillage de fichiers POSIX et le mappage en mémoire partagée dont le mode WAL de SQLite a besoin, au prix de la consommation du quota de disque régional (atténué ici par l'utilisation par défaut du HDD, et non du SSD). GCS FUSE ne requiert aucun quota de disque mais ne constitue pas un système de fichiers pris en charge pour le mode WAL de SQLite.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Trilium sont répertoriés ; toutes les autres entrées sont héritées d'[App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standards.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `trilium` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de version de l'image Docker ; associé en interne à un argument de build épinglé (ARG `TRILIUM_VERSION`). `latest` déploie la version v0.108.1. Une mise à jour modifie définitivement le document : retour en arrière possible uniquement via une sauvegarde. Mettez à jour les applications de bureau et mobiles qui se synchronisent avec le site vers la même version. |
| `enable_password` | `false` | Réservé pour assurer la parité avec les autres modules d'éditeur mono-utilisateur. **Aucun effet** — le module génère toujours le mot de passe et le définit avant qu'un nouveau site ne soit public. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod. |
| `memory_limit` | `1Gi` | Mémoire par pod ; Trilium est léger, à augmenter uniquement pour de très grandes collections de notes. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | **Conservez la valeur 1 pour les deux** — pas de prise en charge multi-écrivain sur la base de données SQLite intégrée. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Trilium dans Artifact Registry avant le déploiement. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Trilium est une interface web pour navigateur, exposée à l'extérieur par défaut. |
| `workload_type` | `null` | Résolution automatique vers `StatefulSet` lorsque `stateful_pvc_enabled = true`, sinon `Deployment`. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Conservez `true` — véritable verrouillage de fichiers POSIX et prise en charge du mode WAL pour document.db (SQLite). |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod. |
| `stateful_pvc_mount_path` | `/home/node/trilium-data` | Chemin de montage du conteneur. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | Disque dur (HDD) par défaut — aucun besoin d'IOPS SSD ; évite d'engorger le quota strict `SSD_TOTAL_GB`. |
| `stateful_fs_group` | `1000` | Correspond à l'uid/gid de Trilium (l'utilisateur `node`). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Non référencé — Trilium n'a pas de base de données SQL (uniquement du SQLite intégré). |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health-check`, délai de 15s | Sonde de démarrage (startup probe). |
| `liveness_probe` | HTTP `/api/health-check`, délai de 30s | Sonde de vivacité (liveness probe). |
| `uptime_check_config` | désactivé | Test de disponibilité (uptime check) Cloud Monitoring facultatif sur `/api/health-check`. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à Trilium. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `admin_password_secret` | Secret Secret Manager qui contient le mot de passe Trilium généré. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | L'augmenter risque d'entraîner des écritures concurrentes qui corrompraient la base de données SQLite intégrée. |
| `stateful_fs_group` / mount_options GCS | `1000` | Critique | Un uid/gid incorrect monte le répertoire de données avec root comme propriétaire ; le processus non-root de Trilium ne parvient pas à démarrer. |
| Mot de passe généré | Le modifier après la première connexion | Faible | Le mot de passe généré reste lisible dans Secret Manager pour toute personne pouvant lire les secrets du projet. Modifiez-le dans Trilium sous Options → Password ; le module ne le redéfinit plus jamais. |
| Chemin `startup_probe` / `liveness_probe` | `/api/health-check` | Élevé | Pointer les sondes sur `/` renvoie une redirection 302, que la plupart des bilans de santé HTTP considèrent comme un échec, empêchant le pod de devenir prêt (Ready). |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) | Moyen | Utiliser `standard-rwo` (SSD) consomme inutilement le quota strict `SSD_TOTAL_GB` pour une charge de travail qui n'a pas besoin d'IOPS. |
| `service_type` | `LoadBalancer` pour un usage normal | Moyen | Définir `ClusterIP` rend l'interface de prise de notes inaccessible depuis un navigateur sans redirection de port (port-forward). |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Trilium partagée avec la variante Cloud Run est décrite dans **[Trilium_Common](Trilium_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Trilium sur GKE Autopilot](../labs/Trilium_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Trilium sur Google Cloud Run](Trilium_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Trilium Common — Configuration d'application partagée](Trilium_Common.md) — la configuration partagée par les deux cibles de déploiement.
