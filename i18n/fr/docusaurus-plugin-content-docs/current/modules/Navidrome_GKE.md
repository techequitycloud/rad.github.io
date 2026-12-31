---
title: "Navidrome sur GKE Autopilot"
description: "Référence de configuration pour déployer Navidrome sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Navidrome_GKE.md @ 2ea88681 sha256:d926db521e10 -->

# Navidrome sur GKE Autopilot {#navidrome-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Navidrome_GKE.png" alt="Navidrome sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Navidrome est un serveur de streaming musical open source gratuit, auto-hébergé et écrit en Go.
Il expose une API compatible Subsonic/OpenSubsonic (permettant à n'importe quel client Subsonic — DSub,
Symfonium, Sublime Music, play:Sub, etc. — de parcourir et de diffuser votre bibliothèque) ainsi
qu'à sa propre interface web, et stocke son état dans une base de données **SQLite** intégrée plutôt que
sur un backend SQL managé. Ce module déploie Navidrome sur **GKE Autopilot** par-dessus
la fondation [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure Google
Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par Navidrome et sur la manière de les explorer et
de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement — reportez-vous au [guide de la fondation App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Ce que coûte Navidrome sur RAD, et comment cela se compare {#what-navidrome-costs-on-rad-and-how-that-compares}

**Navidrome sur le module GKE Autopilot de RAD coûte environ 42 à 115 $ US par mois, les frais de module étant prélevés une seule fois en crédits RAD.** GKE Autopilot convient à Navidrome lorsqu'il doit rester actif, s'adapter à plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, le [module Cloud Run](Navidrome_CloudRun.md) exécute le même Navidrome pour environ 33 $ US par mois. Si vous n'en avez besoin que de temps en temps — une démo, un projet saisonnier, un outil que vous évaluez — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de payer pour le laisser inactif. Voir **Le suspendre gratuitement**, ci-dessous. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Navidrome**, qui est open source, il n'y a donc pas de frais de licence par utilisateur. Vous payez pour
trois choses :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (8 $ US au prix de recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un échec de build, jusqu'à 10 échecs de build par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **42 $ US par mois** pour la configuration par défaut (tableau ci-dessous) — davantage si ce n'est pas votre seul cluster Autopilot | Comptabilisé à l'heure en crédits ; RAD publie **75 crédits par jour**, soit environ 2 250 par mois (environ 225 $ US au prix de recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous obtenez l'accès à la console et un solde acheté minimal est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre pour un projet personnel. Il est estimé à partir des prix publics de Google, car il n'y a pas encore assez d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas un deuxième jeu de ceux-ci.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 1 Go | 36,08 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 42 $ US** (environ 115 $ US si ce n'est pas votre seul cluster Autopilot) |

### Comment cela se compare {#how-it-compares}

- **Aucun SaaS managé clé en main n'a été vérifié pour Navidrome lui-même**, la comparaison honnête est donc un serveur auto-géré : un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ 24 $/mois, un DigitalOcean 2 vCPU / 4 Go Droplet environ 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU / 8 Go) environ 49 $/mois.
- Il s'agit d'une charge de travail légère — une classe de VPS moins chère et plus petite que les boîtes de référence ci-dessous ferait également l'affaire ; les chiffres sont présentés pour une comparaison comparable.
- Il s'agit d'un serveur de musique personnel, pas d'un produit d'équipe avec un concurrent SaaS sous licence — la comparaison qui compte est l'auto-hébergement par vous-même versus la gestion du projet par RAD, et non RAD par rapport à un abonnement de streaming (un service de streaming n'héberge pas *votre propre* bibliothèque).
- **Le prix du VPS ne représente pas le coût total.** Sur un VPS nu, c'est également vous qui appliquez les correctifs au système d'exploitation, effectuez les rotations de sauvegardes et maintenez la base de données (le cas échéant) en bonne santé. Le Cloud SQL managé, Secret Manager et la surveillance de RAD s'en chargent pour vous, ce qui constitue le véritable argument en faveur de RAD par rapport à une machine moins chère — et non le prix affiché.

### Le suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Navidrome s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien
au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque
rien.** Cela convient beaucoup mieux à un Navidrome dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation, un projet
saisonnier — que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de
  supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable,
  pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement
  à la suppression d'un seul module, cela ne détruit pas le cluster ou la ressource de calcul
  un par un — c'est tout le projet, et tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le
  restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
  détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un
  rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 225 $ US par mois nécessaires pour le maintenir en marche.** Déployez Navidrome, utilisez-le
  pendant un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous le souhaitez, confirmez avec Update, et
  supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que pour les frais de module une seule fois et pour le
  temps où Navidrome a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement
  la facturation), et vous le restaurez vous-même dans les 30 jours — après quoi, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir
  le plan minimal (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart
  des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une vraie lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par
  le module), alors ne comptez pas dessus une fois que vous avez supprimé le projet — même si le projet
  lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Navidrome et que vous souhaitez conserver ce travail, copiez
  une sauvegarde hors du projet (sur Google Drive ou dans un bucket externe) avant de procéder à la suppression. Pour une
  installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours
écoulée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en
avez besoin.**

- **Ce que coûte un redéployer.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 $ US) dans votre propre projet, ou 67,5
  crédits dans un projet géré par RAD. La suppression permet d'économiser de l'argent dès lors que Navidrome serait resté inutilisé
  pendant environ 6 jours ou plus dans votre propre projet (environ 1,40 $ US par
  jour), ou environ 1 jour ou plus dans un projet géré par RAD (75 crédits par
  jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle de fichiers/cache partagée.** Elles ne s'arrêtent
  que lorsque rien d'autre dans le projet ne les utilise ; par conséquent, supprimer Navidrome alors que d'autres éléments partagent le
  projet n'économise que la partie de calcul propre à cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées
  avec lui ; veillez donc à copier la sauvegarde la plus récente avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements managés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  Navidrome dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par
  le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements managés, pour les cabinets de conseil.** Un partenaire exécute Navidrome pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation
  se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet
  le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud provenant de l'API Cloud Billing Catalog ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression douce (soft delete) ; frais RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Navidrome s'exécute sous la forme d'un unique binaire Go servant du HTTP sur un seul port. Comme il ne dispose d'aucune
base de données externe, le déploiement relie un ensemble plus restreint de services Google
Cloud qu'une application classique basée sur une base de données :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Un pod `StatefulSet` sur le port `4533`, 1 vCPU / 1 Go par défaut |
| Données d'application | PVC de stockage par blocs (Persistent Disk, via `stateful_pvc_enabled`) | Prend en charge la base de données SQLite intégrée, le cache d'illustrations et l'index de recherche sur `/data` — **et non** Cloud SQL |
| Bibliothèque musicale | Volume GCS FUSE fourni par l'opérateur ou Cloud Filestore (NFS) sur `/music` | Fichiers audio source en lecture seule ; non provisionné automatiquement |
| Stockage d'objets | Cloud Storage | Un bucket `storage` est toujours créé mais reste **non monté** tant que le PVC de blocs par défaut gère `/data` |
| Secrets | Secret Manager | Un mot de passe administrateur généré automatiquement (`ND_DEVAUTOCREATEADMINPASSWORD`), injecté en tant que Secret Kubernetes natif |
| Ingress | Kubernetes Gateway API / ClusterIP | Public par défaut via une passerelle avec HTTPS sur `<reserved-ip>.nip.io` ; domaine personnalisé facultatif |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **Pas de base de données SQL.** `database_type` est fixé à `NONE` par `Navidrome_Common` ;
  chaque variable `db_*`/`database_*`/`sql_instance_*` de ce module est transmise
  à la fondation uniquement pour des raisons de compatibilité structurelle et n'a aucun effet.
- **SQLite a besoin d'un vrai PVC de blocs, et non de `gcsfuse`.** Conformément à la convention
  de stockage de ce dépôt, `gcsfuse` ne peut pas prendre en charge de manière sécurisée le modèle de verrouillage en écriture de SQLite. GKE offre
  ici un réel avantage à Navidrome par rapport à la variante Cloud Run : `stateful_pvc_enabled`
  vaut par défaut **`true`**, provisionnant un Persistent Disk par pod monté sur `/data`
  (`ND_DATAFOLDER`) qui héberge la base de données SQLite, le cache d'illustrations et l'index de recherche.
  Cela résout automatiquement la charge de travail en un `StatefulSet`.
- **La classe de stockage PVC est définie par défaut sur `standard-rwo` (SSD Balanced PD).** Cela consomme
  le quota régional strict `SSD_TOTAL_GB` documenté dans les conventions
  de stockage de ce dépôt. Le répertoire de données de Navidrome a la taille de métadonnées/d'un index, et non
  celle de médias en masse, le SSD est donc raisonnable ici — mais sur un projet aux quotas limités,
  envisagez `-var stateful_pvc_storage_class=rad-hdd-rwo` (HDD `pd-standard`) si vous atteignez
  `Quota 'SSD_TOTAL_GB' exceeded` lors d'une campagne plus large d'applications avec état.
- **La bibliothèque musicale n'est pas montée automatiquement.** `ND_MUSICFOLDER=/music` est défini
  en tant que variable d'environnement, mais aucun volume n'est attaché à `/music` par défaut — vous devez ajouter
  un volume GCS FUSE en lecture seule (`gcs_volumes`) ou un montage NFS (`enable_nfs = true`,
  `nfs_mount_path = "/music"`) pointant vers vos fichiers audio source. Contrairement à `/data`,
  `/music` est en lecture seule et ne contient aucun état SQLite, de sorte que `gcsfuse` lui convient parfaitement.
- **Réplica unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`.
  Navidrome dessert une bibliothèque SQLite partagée unique à partir d'un seul PVC ; il n'y a pas de
  mode multi-écrivain ou de clustering, ne pas mettre à l'échelle au-delà de 1.
- **Public par défaut.** `enable_custom_domain = true` crée une passerelle publique avec HTTPS. Sans
  `application_domains`, il utilise l'adresse `<reserved-ip>.nip.io`. Pour garder le site interne, configurez
  `enable_custom_domain = false` et `service_type = "ClusterIP"` ; `ClusterIP` seul ne suffit pas.
- **Le compte administrateur est créé automatiquement.** `enable_admin_password = true` génère un
  mot de passe aléatoire, le stocke dans Secret Manager et l'injecte en tant que
  `ND_DEVAUTOCREATEADMINPASSWORD` pour que Navidrome crée l'utilisateur `admin` au premier
  démarrage. Définissez-le sur `false` pour utiliser l'assistant de configuration web du premier lancement à la place.
- **Les sondes de santé ciblent l'endpoint public `GET /ping`** (renvoie
  `{"status":"ok"}`, aucune authentification requise).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et d'autres
identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — the Navidrome StatefulSet {#a-gke-autopilot--the-navidrome-statefulset}

Avec le `stateful_pvc_enabled = true` par défaut, Navidrome se déploie en tant que
`StatefulSet` (et non en tant que `Deployment`) afin que son pod unique conserve une identité stable et un
PVC qui survit aux replanifications. Autopilot facture le processeur et la mémoire que le pod
demande réellement.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Navidrome pour
  les pods, les révisions et les événements. Confirmez que le type de charge de travail indique `StatefulSet`.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment fonctionnent la planification Autopilot et
l'auto-résolution `StatefulSet` par rapport à `Deployment` en général.

### B. Block-storage PVC — the SQLite data volume {#b-block-storage-pvc--the-sqlite-data-volume}

Le PersistentVolumeClaim par pod situé à `/data` est la source de vérité unique pour
Navidrome : la base de données SQLite, le cache de métadonnées/illustrations, les fichiers temporaires de transcodage
(si activés) et l'index de recherche y résident tous. La perte de ce PVC entraîne la perte des métadonnées de votre
bibliothèque, de vos playlists, de vos notes et de vos utilisateurs (l'audio source lui-même n'est
pas affecté, puisque `/music` est un montage séparé fourni par l'opérateur).

- **Console :** Kubernetes Engine → Storage (Stockage) → PersistentVolumeClaims et
  PersistentVolumes ; Compute Engine → Disks pour afficher le Persistent Disk sous-jacent.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" -l app=<application-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~<service-name>"
  ```

Consultez le groupe 7 de [App_GKE](App_GKE.md) pour connaître l'ensemble des mécanismes du `stateful_pvc_*`
(classe de stockage, politique de gestion des pods, stratégie de mise à jour).

### C. Music library storage (GCS FUSE or NFS) {#c-music-library-storage-gcs-fuse-or-nfs}

`/music` est l'endroit où Navidrome recherche les fichiers audio. Rien n'y est monté par
défaut — connectez soit un **volume GCS FUSE en lecture seule** (`gcs_volumes`, pris en charge
par le pilote CSI, ce qui convient ici puisque `/music` ne détient aucun état SQLite) pointant vers un bucket
de fichiers audio téléchargés, soit un partage **Cloud Filestore (NFS)** (`enable_nfs = true`,
`nfs_mount_path = "/music"`) si vous avez besoin d'un accès en écriture depuis un autre hôte pour ajouter
des fichiers. Un bucket GCS séparé et toujours créé `storage` existe pour la compatibilité
avec la variante Cloud Run, mais reste non monté tandis que le PVC de blocs dessert `/data`.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~<service-name>"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls /music
  ```

Consultez les groupes 13 et 14 de [App_GKE](App_GKE.md) pour les mécanismes des volumes NFS et GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret est généré automatiquement : le mot de passe administrateur, stocké sous
`ND_DEVAUTOCREATEADMINPASSWORD` et injecté dans le pod en tant que Secret Kubernetes
natif (et non via le pilote CSI Secret Store) pour la variable d'environnement
`secret-<prefix>-navidrome-admin-password`, que Navidrome lit au premier démarrage pour créer le
compte `admin`.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~navidrome-admin-password"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration générale Secret Manager / Secret Store CSI
utilisée par les secrets d'autres applications.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, une passerelle publique avec HTTPS sur `<reserved-ip>.nip.io` mène au site
(`enable_custom_domain = true`) ; le Service sous-jacent est `ClusterIP`. Définissez `application_domains`
pour votre propre domaine. Pour garder le site interne, configurez `enable_custom_domain = false` et `service_type = "ClusterIP"`.

- **Console :** Kubernetes Engine → Services & Ingress ; Network services (Services réseau) → Load
  balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez le groupe 19 de [App_GKE](App_GKE.md) pour les mécanismes de l'API Gateway, de l'IP statique et du nom d'hôte par défaut
`nip.io`.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et l'erreur standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques GKE sont acheminées vers Cloud Monitoring.
Des tests de disponibilité (uptime checks) et des règles d'alerte facultatifs sont disponibles (`uptime_check_config`
vaut par défaut `false`).

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Navidrome {#3-navidrome-application-behaviour}

- **Pas de job d'initialisation/de migration.** Navidrome ne possède pas de base de données externe, il n'y a donc pas de
  job d'initialisation ou de migration `db-init` — le schéma SQLite est créé par le binaire lui-même lors
  du premier démarrage sur le PVC `/data` vide. `initialization_jobs` a pour valeur par défaut `[]`
  et est réservé exclusivement aux tâches personnalisées fournies par l'opérateur.
- **Amorçage de l'administrateur.** Avec `enable_admin_password = true` (par défaut), le conteneur
  démarre avec `ND_DEVAUTOCREATEADMINPASSWORD` configuré à partir du secret généré, et
  Navidrome crée automatiquement l'utilisateur `admin` avec ce mot de passe au premier démarrage. Avec
  `enable_admin_password = false`, la première personne à ouvrir l'interface web complète
  l'assistant de configuration et choisit ses propres identifiants d'administrateur — recommandé uniquement pour
  les déploiements internes au cluster à accès de confiance.
- **Identité PVC quasi-immuable.** Le pod étant un `StatefulSet`, le PVC est
  lié à l'identité stable du pod (`<service-name>-0`) et survit aux replanifications/redémarrages
  du pod. L'augmentation de `max_instance_count` au-delà de 1 n'est pas prise en charge —
  Navidrome ne dispose pas de mode SQLite multi-écrivain.
- **Chemin de santé.** La sonde de démarrage (startup probe) et la sonde de vivacité (liveness probe) sont toutes deux des requêtes **HTTP**
  sur `GET /ping`, un endpoint non authentifié renvoyant `{"status":"ok"}`. Prévoyez quelques
  minutes au premier démarrage pendant que l'analyse de la bibliothèque s'exécute (les bibliothèques volumineuses prennent plus de temps).
- **Analyse de la bibliothèque.** Navidrome analyse `/music` au démarrage et selon un calendrier périodique
  par la suite ; la progression et les résultats de l'analyse sont visibles dans les journaux (logs) du pod et dans l'interface web.
- **Vérifier la configuration en cours d'exécution et le montage de la bibliothèque :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep ^ND_
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls /music
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=50 | grep -i scan
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls
les paramètres spécifiques ou notables pour Navidrome sont répertoriés ; toutes les autres entrées sont
héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `navidrome` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `deluan/navidrome` utilisé comme base de build personnalisée ; `latest` est épinglé à un tag connu pour fonctionner (`0.54.5`) au moment du build. |
| `application_display_name` | `Navidrome Music Server` | Nom lisible par l'homme affiché dans l'interface utilisateur de la plateforme. |
| `enable_admin_password` | `true` | Génère automatiquement le mot de passe administrateur et crée l'utilisateur `admin` au premier démarrage via `ND_DEVAUTOCREATEADMINPASSWORD`. Définissez `false` pour utiliser l'assistant web du premier lancement à la place. |

> **Avant la mise à jour vers 0.54.5.** Avec `application_version = "latest"`, un site effectue cette étape lors de sa prochaine
> mise à jour. Effectuez d'abord une sauvegarde : la nouvelle version modifie les données du site, et la version 0.54.3 pourrait ne pas être en mesure
> de les lire par la suite. Pour revenir en arrière, installez un nouveau site avec `application_version = "0.54.3"` et restaurez
> cette sauvegarde dedans. Cette méthode de retour en arrière n'a pas été testée.
> La mise à jour d'un ancien site a été testée sur Cloud Run, et non sur GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU ; à augmenter pour le transcodage à la volée, qui sollicite fortement le processeur. |
| `memory_limit` | `1Gi` | Navidrome maintient son index de recherche en mémoire ; à dimensionner selon la taille de la bibliothèque. |
| `min_instance_count` | `1` | À maintenir à 1 — évite les démarrages à froid (cold starts) lors du chargement de l'index/de la bibliothèque. |
| `max_instance_count` | `1` | **À maintenir à 1.** Pas de prise en charge de SQLite multi-écrivain. |
| `enable_cloudsql_volume` | `false` | Navidrome n'a pas de base de données Cloud SQL — conservez `false`. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `workload_type` | `null` → `StatefulSet` | S'auto-résout en `StatefulSet` parce que `stateful_pvc_enabled = true`. |
| `service_type` | `LoadBalancer` | Accessible de l'extérieur par défaut — une IP externe est provisionnée. Pour un accès strictement interne, définissez `ClusterIP` et `enable_custom_domain = false`, et utilisez `kubectl port-forward`. |
| `session_affinity` | `None` | Aucun routage persistant (sticky) n'est nécessaire avec un réplica unique. |

### Group 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisionne un véritable PVC de blocs sur `/data` — requis pour que `gcsfuse` ne prenne jamais en charge la base de données SQLite intégrée. |
| `stateful_pvc_size` | `20Gi` | Dimensionné pour la base de données SQLite, le cache de métadonnées et l'index de recherche (et non la bibliothèque musicale, qui se monte séparément). |
| `stateful_pvc_mount_path` | `/data` | Doit correspondre au `ND_DATAFOLDER` de Navidrome. |
| `stateful_pvc_storage_class` | `standard-rwo` | SSD Balanced PD par défaut ; passez à `rad-hdd-rwo` (HDD) si le quota `SSD_TOTAL_GB` est restreint. |
| `stateful_fs_group` | `3000` | Correspond à la convention UID 1000/GID 2000 du graphique Helm de Navidrome, garantissant que le PVC dispose des droits d'écriture pour le groupe. |

### Groupe 13 — Stockage NFS {#group-13--nfs-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Activez et définissez `nfs_mount_path = "/music"` pour monter une bibliothèque musicale partagée et inscriptible via Cloud Filestore. |
| `nfs_mount_path` | `/mnt/nfs` | Non `/music` par défaut — doit être surchargé si vous utilisez NFS pour la bibliothèque. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée toujours le bucket `storage` ; il reste non monté tandis que le PVC de blocs par défaut dessert `/data`. |
| `gcs_volumes` | `[]` | Ajoutez une entrée en lecture seule avec `mount_path = "/music"` pour sourcer votre bibliothèque à partir de GCS au lieu de NFS. |

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixé par `Navidrome_Common` — Navidrome n'a pas de base de données SQL ; chaque autre variable `database_*`/`sql_*` est inactive. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne la ressource Gateway, mais n'a aucun effet tant que `application_domains` n'est pas renseigné. |
| `application_domains` | `[]` | À définir pour exposer Navidrome de l'extérieur via une passerelle (Gateway) + un certificat géré. |
| `reserve_static_ip` | `true` | IP stable une fois que l'ingress externe (LoadBalancer ou Gateway) est configuré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de
localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances (map) des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsque `service_type = LoadBalancer` et une IP statique sont réservés). |
| `service_url` | URL pour accéder à Navidrome. |
| `navidrome_admin_password_secret_id` | ID du secret Secret Manager pour le mot de passe administrateur généré (vide lorsque `enable_admin_password = false`). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `initialization_jobs` | Noms de tous les jobs d'initialisation fournis par l'opérateur. |
| `statefulset_name` | Nom du StatefulSet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut des journaux d'audit et CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au moment du plan héritée.** Ce module transmet sa configuration au moteur de la fondation [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, un `container_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | Le désactiver (ou faire reposer `/data` sur `gcsfuse`) risque de corrompre le modèle de verrouillage en écriture de SQLite — corruption de la base de données, perte des métadonnées de la bibliothèque. |
| `stateful_pvc_storage_class` | `standard-rwo` (ou `rad-hdd-rwo` en cas de contrainte de quota) | Élevé | Le SSD consomme le quota régional strict `SSD_TOTAL_GB` ; une campagne importante d'applications avec état peut l'épuiser — passez au HDD `rad-hdd-rwo` si c'est le cas. |
| `max_instance_count` | `1` | Critique | Navidrome ne dispose pas de mode SQLite multi-écrivain ; dépasser 1 réplica risque des écritures concurrentes sur le même PVC et la corruption de la base de données. |
| Volume `/music` (`gcs_volumes` ou `enable_nfs`) | Configurer explicitement | Élevé | Rien n'est monté sur `/music` par défaut — l'analyse de la bibliothèque ne trouve aucun fichier et Navidrome sert un catalogue vide tant qu'un volume n'est pas ajouté. |
| `enable_admin_password` | `true` pour tout déploiement accessible de l'extérieur | Élevé | `false` laisse l'assistant du premier lancement exposé à quiconque accède à l'URL — cette personne devient administrateur. |
| `enable_custom_domain` | `false`, avec `service_type = "ClusterIP"`, pour un site interne | Moyen | Avec les valeurs par défaut, le site est public. Le mot de passe administrateur généré le protège. |
| `stateful_pvc_size` | `20Gi` (à augmenter pour les très grandes bibliothèques) | Moyen | Un sous-dimensionnement risque de faire saturer le PVC par la base de données SQLite/le cache/l'index sur les grandes bibliothèques ; le pod n'augmente pas automatiquement son stockage. |
| `quota_cpu_requests` / `quota_memory_requests` / etc. | N/A | Faible | Ces variables `quota_*` sont déclarées mais **ne sont pas transmises** à la fondation par ce module — les configurer n'a aucun effet ; seul `enable_resource_quota` est raccordé (en se repliant sur les valeurs par défaut des quotas d'App_GKE). |
| `memory_limit` | `1Gi` | Moyen | En dessous d'environ 512 Mio, le pod risque une erreur OOM (Out Of Memory) lorsqu'il maintient l'index de recherche en mémoire lors d'une analyse de grande bibliothèque. |
| `stateful_fs_group` | `3000` | Moyen | Un `fsGroup` non concordant peut laisser le PVC inscriptible par l'UID non-root de Navidrome, bloquant les écritures en base de données au démarrage. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Faible | Trop court pour la conservation réglementaire des sauvegardes `/data`. |

---

Pour le comportement de la fondation mentionné tout au long de ce document — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images — voir **[App_GKE](App_GKE.md)**.
La configuration d'application spécifique à Navidrome partagée avec la variante Cloud Run est
décrite dans **[Navidrome_Common](Navidrome_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Navidrome sur GKE Autopilot](../labs/Navidrome_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Navidrome sur Google Cloud Run](Navidrome_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Navidrome Common — Configuration d'application partagée](Navidrome_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Calibre-Web sur GKE Autopilot](CalibreWeb_GKE.md), [Komga sur GKE Autopilot](Komga_GKE.md), [Kavita sur GKE Autopilot](Kavita_GKE.md), [Audiobookshelf sur GKE Autopilot](Audiobookshelf_GKE.md) dans la solution **Digital Library**.
