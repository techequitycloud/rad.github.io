---
title: "ClassicPress on GKE Autopilot"
description: "Configuration reference for deploying ClassicPress on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/ClassicPress_GKE.md @ 3ab7d334 sha256:5dc6b68e9e69 -->

# ClassicPress on GKE Autopilot {#classicpress-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ClassicPress_GKE.png" alt="ClassicPress on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

ClassicPress est un CMS libre, open-source et orienté entreprise — un fork léger de WordPress 4.9.x qui conserve l'expérience d'édition classique (d'avant Gutenberg), avec des plugins, des thèmes, une bibliothèque multimédia et une API REST. Ce module déploie ClassicPress sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par ClassicPress et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte ClassicPress sur RAD et comment cela se compare {#what-classicpress-costs-on-rad-and-how-that-compares}

**ClassicPress sur le module GKE Autopilot de RAD coûte environ 110,13 $ par mois dans un projet Google Cloud qui vous appartient, plus des frais de module uniques de 175 crédits (17,50 $).** ClassicPress est un fork léger de WordPress d'avant Gutenberg pour les sites d'entreprise. Pour un coût minimal, le [guide Cloud Run](ClassicPress_CloudRun.md) exécute le même ClassicPress pour environ 83,61 $ par mois ; ne choisissez GKE ici que si ClassicPress doit rester disponible en continu, s'étendre sur plusieurs pods ou tourner aux côtés d'autres charges de travail Kubernetes.

Si ClassicPress n'est nécessaire que de temps en temps — pour une démo, un essai, une charge de travail saisonnière ou d'étude —, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui fait tomber ces 110,13 $ à quelques dollars par mois. Consultez la section **Suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build en échec, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110,13 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé heure par heure en crédits ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console, et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur abonnement. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (add-ons, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les appli GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total** | **environ 110,13 $** |

### Comment cela se compare {#how-it-compares}

- Hébergez-le vous-même et un VPS exécutant PHP, MySQL et ClassicPress par vos propres moyens coûte moins cher en argent : une machine Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go coûte environ 24 $ par mois, ou une instance GCP `e2-standard-2` environ 49 $ par mois — auxquels s'ajoute votre propre temps pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance prennent en charge pour vous.
- RAD ne prétend jamais être moins cher que l'infrastructure nue en termes financiers — ce n'est généralement pas le cas. La différence réside dans ce que RAD gère pour vous : les correctifs, les sauvegardes, les secrets et la surveillance, ainsi que la possibilité de suspendre ClassicPress gratuitement au lieu de payer pour de la capacité inactive (voir ci-dessous).
- La majeure partie du coût de fonctionnement ci-dessus correspond à la base de données MySQL gérée (et, le cas échéant, au serveur de fichiers partagé) — la partie qu'une comparaison avec un VPS nu oblige à exécuter et à sauvegarder manuellement.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si ClassicPress s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la réduction à zéro : **supprimer le projet entier et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un ClassicPress dont vous n'avez besoin qu'occasionnellement qu'une exécution en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et son contenu à partir de ces sauvegardes.

- **Comment ça fonctionne.** Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas immédiatement le projet : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas Cloud SQL, la VM ou les ressources GKE Autopilot une par une : le projet entier, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — c'est une vérification, pas un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 387 $ par mois nécessaires pour le maintenir en marche.** Déployez ClassicPress, utilisez-le, supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier sandbox utilisé par la plupart des sessions d'étude et de démo). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : le compartiment de sauvegarde ne survit pas.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ClassicPress et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket hors du projet). Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour ne plus payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (builds compris) : 175 crédits (17,50 $ US) dans votre propre projet. La suppression ne fait faire des économies que si ClassicPress devait sinon rester inutilisé pendant environ 5 jours ou plus dans votre propre projet (3,67 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (129 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et du serveur de fichiers partagés ou de cache.** Ils ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, de sorte que supprimer ClassicPress alors que quelque autre élément partage le projet ne permet d'économiser que la part de calcul propre à cette application.
- **Conservez vos données en premier.** Les sauvegardes nocturnes sont écrites dans un bucket au sein du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas pour vous un déploiement supprimé ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un forfait défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés reviennent au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné (wallet) qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de débit inattendu. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** Prix catalogués de Google Cloud issus de l'API Cloud Billing Catalog ; frais propres à RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'elle indique concernant les objets Cloud Storage sans suppression douce (soft delete). Les prix changent ; vérifiez chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

ClassicPress s'exécute sous la forme d'une unique charge de travail Web PHP/Apache construite à partir d'une image personnalisée légère
`FROM classicpress/classicpress`. Le déploiement relie un ensemble ciblé de
services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut |
| Forme de la charge de travail | Kubernetes **StatefulSet** + PVC de bloc | `stateful_pvc_enabled = true` résout automatiquement `workload_type` en `StatefulSet` ; un PVC `standard-rwo` (SSD) de 10 Go est monté sur `/var/www/html` — l'ensemble de l'installation ClassicPress (code, plugins, thèmes, `wp-content`/uploads) réside sur ce volume propre au pod |
| Base de données | Cloud SQL for MySQL 8.0 | Fixe — `ClassicPress_Common` intègre en dur `database_type = "MYSQL_8_0"` |
| Persistance des fichiers (secondaire) | Cloud Filestore (NFS) | Monté sur `/var/www/html/wp-content` par défaut (`enable_nfs = true`) — un sous-chemin du PVC du StatefulSet ci-dessous ; c'est le mécanisme confirmé pour la persistance des uploads, plugins et thèmes (voir la [Section 3](#3-classicpress-application-behaviour)) |
| Stockage d'objets | Cloud Storage | Un bucket `classicpress-uploads` est provisionné automatiquement mais n'est **pas** monté dans le pod par défaut |
| Secrets | Secret Manager | `CLASSICPRESS_SALT_SEED` généré automatiquement (dérive les 8 clés/sels d'authentification de style WordPress) ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une adresse IP statique réservée ; domaine personnalisé + certificat géré activés par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire et codé en dur.** Le paramètre `config` de `ClassicPress_Common` définit
  directement `database_type = "MYSQL_8_0"` ; la variable `database_type`
  de la variante (par défaut `null`) ne prend effet que si elle est explicitement modifiée, et le faire rompt le job et le point d'entrée
  spécifiques à MySQL `db-init`. Laissez-le `null`.
- **Build personnalisé, et non préconstruit.** `container_image_source` prend par défaut `"custom"` —
  Cloud Build produit une image légère `FROM classicpress/classicpress` qui greffe un
  shim de point d'entrée associant les variables `DB_*` injectées du module socle au
  `CLASSICPRESS_DB_*` de ClassicPress et dérivant des sels d'authentification stables. L'image amont standard n'est
  jamais déployée directement.
- **Cloud SQL est joint via le sidecar Auth Proxy sur le bouclage (loopback).** La variante définit
  `DB_HOST = 127.0.0.1` ; un sidecar cloud-sql-proxy (`enable_cloudsql_volume = true`)
  écoute sur `127.0.0.1:3306`, et le point d'entrée associe les valeurs injectées `DB_*`
  sur `CLASSICPRESS_DB_*` (TCP, aucun SSL nécessaire pour MySQL).
- **Un seul réplica, StatefulSet par défaut.** `min_instance_count = 1`,
  `max_instance_count = 1`. Chaque pod obtient son propre PVC via `stateful_pvc_enabled = true`
  (par défaut), de sorte qu'un passage à plus d'un réplica donnerait à chaque pod une copie *distincte* et non synchronisée de l'installation plutôt qu'une copie partagée.
- **Le NFS est également activé par défaut** (`enable_nfs = true`, monté sur
  `/var/www/html/wp-content` — un sous-répertoire du point de montage PVC du StatefulSet ci-dessous).
  ClassicPress lit/écrit les médias téléversés, les plugins et les thèmes sous `wp-content`,
  et la logique de copie du premier démarrage du point d'entrée amont ignore explicitement un répertoire `wp-content` existant, ce qui fait de ce montage un chemin de persistance authentique et confirmé pour ces données — et non un stockage inutilisé ou de rechange. Voir le tableau des pièges.
- **Pas d'installation automatique — la première connexion est manuelle.** `ClassicPress_Common` ne génère aucun
  secret de mot de passe administrateur et ne définit aucun indicateur d'installation automatique. Un mot de passe de configuration (voir *Setting up a new site*)
  protège la page de configuration. ClassicPress crée son
  schéma et son compte administrateur via sa propre interface d'installation Web au premier lancement une fois que `db-init`
  a provisionné la base de données vide.
- **`CLASSICPRESS_SALT_SEED` est généré automatiquement** et stocké dans Secret
  Manager ; le point d'entrée en dérive de manière déterministe les 8 valeurs de style WordPress `AUTH_KEY`/`SALT`, de sorte que les cookies et les sessions persistent lors des redémarrages de pods.
- **La sonde de vivacité (Startup probe) est généreuse (TCP, 20 tentatives)** pour laisser le temps au point d'entrée de l'image amont de peupler le PVC `/var/www/html` vide lors du premier démarrage.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont indiqués dans les [Sorties (Outputs) du déploiement](#5-outputs).

### A. GKE Autopilot — la charge de travail ClassicPress {#a-gke-autopilot--the-classicpress-workload}

ClassicPress s'exécute sous la forme d'un **StatefulSet** (sélectionné automatiquement car `stateful_pvc_enabled`
vaut par défaut `true`), planifié sur Autopilot, qui facture le processeur et la mémoire que le pod
demande effectivement. Le réplica unique possède un PVC `standard-rwo` (SSD) dédié.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail ClassicPress pour
  les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche
  l'IP externe.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de
charge de travail (Deployment ou StatefulSet) sont gérés, ainsi que le Groupe 7 pour la mécanique des StatefulSet et PVC.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

ClassicPress stocke toutes les données applicatives (articles, pages, utilisateurs, options, paramètres de plugins/thèmes)
dans une instance gérée Cloud SQL for MySQL 8.0. Les pods l'atteignent par l'intermédiaire du sidecar
**Cloud SQL Auth Proxy** sur `127.0.0.1:3306` ; aucune IP publique n'est exposée. Lors du
premier déploiement, le job `db-init` crée la base de données de l'application, l'utilisateur et les droits,
vérifie que l'utilisateur de l'application peut se connecter, puis arrête le sidecar.

- **Console :** SQL → sélectionnez l'instance pour les connexions, sauvegardes, indicateurs (flags) et métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe se trouvent tous dans les [Sorties (Outputs)](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le
modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Storage — StatefulSet PVC, NFS, and Cloud Storage {#c-storage--statefulset-pvc-nfs-and-cloud-storage}

Trois mécanismes de stockage distincts sont présents. Le **PVC StatefulSet** (10 Gio,
`standard-rwo`, monté sur `/var/www/html`) héberge l'ensemble de l'installation ClassicPress,
y compris les médias téléversés — la persistance de toute la racine Web est assurée tant que le pod
conserve son PVC. **Le stockage NFS (Cloud Filestore)** est monté séparément sur
`/var/www/html/wp-content` (`enable_nfs = true`), un sous-répertoire du point de montage du PVC ci-dessus ;
la logique de copie du point d'entrée amont ignore explicitement un répertoire `wp-content` existant,
il s'agit donc d'un chemin de persistance authentique et confirmé, spécifiquement destiné
aux téléversements, plugins et thèmes, et non d'un montage inutilisé (voir le tableau des écueils).
Un bucket **Cloud Storage** (suffixe `classicpress-uploads`) est également provisionné, mais il n'est pas rattaché au pod
en tant que montage `gcs_volumes` par défaut ; ajoutez une entrée dans `gcs_volumes` pour l'utiliser.

- **Console :** Kubernetes Engine → Storage → PersistentVolumeClaims ; Filestore →
  Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT" --filter="name~classicpress-uploads"
  ```

Voir [App_GKE](App_GKE.md), Groupes 7, 13 et 14 pour le cycle de vie des PVC, la découverte NFS
et les mécanismes de montage GCS Fuse.

**Le PVC est inclus dans la sauvegarde planifiée.** Auparavant, la sauvegarde comprenait la base de données, le partage NFS
et le bucket, mais pas le PVC situé sur `/var/www/html`. Il existe un unique planning, le
CronJob `SERVICE-files-export`. Celui-ci exécute d'abord la sauvegarde de la base de données (un job
`SERVICE-files-database`), puis prend un instantané du disque et l'archive. Une exécution
écrit une paire d'archives portant le même nom : `backups/backup-TIME.tar.gz` (la base de données
et le partage NFS, soit `wp-content` : téléversements, plugins, thèmes) et
`disk-backups/backup-TIME.tar.gz` (le PVC : le reste de l'installation, avec
`wp-config.php`). Le CronJob `SERVICE-db-export` est conservé, suspendu (`kubectl get
cronjob` affiche `SUSPEND True`) ; un job créé manuellement à partir de celui-ci sauvegarde uniquement la base de données.
Pour lancer une sauvegarde immédiate : `kubectl create job NAME --from=cronjob/SERVICE-files-export`. Les anciennes
archives sont supprimées par paire. Une restauration sur un nouveau site nécessite les deux archives dans son
bucket de sauvegardes : la première étape du pod `files-import` restaure le disque à partir de l'archive
portant le même nom, et le pod ne démarre pas si cette archive est manquante. Le
bucket `classicpress-uploads` est copié vers `files/` du bucket de sauvegardes lors de la même
exécution. Voir [App_GKE](App_GKE.md), Groupe 17. Validé en production sur Vaultwarden ; non exécuté sur
ClassicPress.

### D. Secret Manager {#d-secret-manager}

Un secret spécifique à ClassicPress est généré automatiquement et stocké dans Secret
Manager : `CLASSICPRESS_SALT_SEED`, une clé aléatoire de 64 caractères à partir de laquelle
le point d'entrée dérive l'ensemble des 8 valeurs de type WordPress `AUTH_KEY`/`SECURE_AUTH_KEY`/
`LOGGED_IN_KEY`/`NONCE_KEY` ainsi que leurs valeurs `SALT` correspondantes (SHA-256 de la clé
suivi d'un suffixe fixe par clé). Le mot de passe de la base de données est géré séparément par le
socle. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI Secret Store.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~classicpress"
  gcloud secrets versions access latest --secret=<db-password-secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing
(`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse persiste
en cas de redéploiement), et `enable_custom_domain = true` provisionne une ressource Ingress prête
pour un certificat géré par Google dès que `application_domains` est renseigné.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et la sortie d'erreur standard (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud
Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application ClassicPress {#3-classicpress-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant
  `mysql:8.0-debian`. Il attend la connectivité TCP (ou un socket Cloud SQL),
  crée de manière idempotente la base de données de l'application, l'utilisateur et les privilèges, vérifie que l'utilisateur
  de l'application peut se connecter, puis arrête proprement le conteneur secondaire (sidecar) Cloud SQL Auth Proxy
  (`POST /quitquitquit`, avec un repli sur `SIGKILL`). Le job peut être relancé en toute sécurité
  (`execute_on_apply = true`, `max_retries = 3`).
- **Pas de job de migration distinct — installation manuelle au premier lancement.** Il n'y a pas
  d'indicateur d'installation automatique pour ClassicPress. Une fois que `db-init` a provisionné la
  base de données vide, ClassicPress crée son propre schéma et son compte administrateur via
  l'assistant d'installation Web du premier lancement (`/wp-admin/install.php` dans l'image amont). Visitez
  l'URL du service après le premier déploiement et terminez l'installation pour définir le nom d'utilisateur,
  le mot de passe et l'e-mail de l'administrateur — aucun secret de mot de passe administrateur généré n'est utilisé.
- **Aliasing des variables d'environnement de base de données sur le bouclage (loopback).** Le socle injecte `DB_HOST = 127.0.0.1`
  (le proxy secondaire), `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; ClassicPress
  lit `CLASSICPRESS_DB_*`. L'élément greffé `entrypoint.sh` construit
  `CLASSICPRESS_DB_HOST` sous la forme `host:port` (ou un format `localhost:<socket>` si un répertoire
  de sockets Cloud SQL est trouvé) et crée un alias pour le reste, avant de passer la main
  au point d'entrée amont `docker-entrypoint.sh`.
- **Les clés d'authentification et sels sont dérivés, et non stockés individuellement.** `CLASSICPRESS_SALT_SEED`
  est le seul secret généré ; le point d'entrée calcule l'ensemble des 8
  valeurs `CLASSICPRESS_AUTH_KEY` / `..._SALT` sous forme de
  `sha256(seed-<key-name>)`, de sorte que chaque redémarrage et chaque pod (si vous effectuez une mise à l'échelle)
  partagent les mêmes valeurs sans persister d'état `wp-config.php`.
- **L'installation elle-même réside sur le PVC StatefulSet.** Le composant amont
  `docker-entrypoint.sh` écrit `wp-config.php` et copie l'application
  ClassicPress dans `/var/www/html` au premier démarrage — ce qui correspond sur ce module à un PVC en mode bloc
  de 10 Gio `standard-rwo`, et non à un stockage éphémère de conteneur, si bien que l'installation (plugins,
  thèmes et `wp-content/uploads`) survit aux redémarrages de pods et au replanifiages.
- **Le chemin de montage NFS est le mécanisme de persistance confirmé pour `wp-content`.**
  `enable_nfs = true` monte Filestore sur `/var/www/html/wp-content` par défaut — un
  sous-répertoire du PVC StatefulSet monté sur `/var/www/html`. ClassicPress (un
  fork de WordPress) lit et écrit les médias téléversés, les plugins et les thèmes sous
  `wp-content`, et la logique de copie au premier démarrage du point d'entrée amont ignore explicitement
  un répertoire `wp-content` existant, ce qui rend le montage NFS sûr et efficace.
  Sur ce module, le PVC assure déjà la persistance de toute la racine Web par pod ; le montage
  NFS s'avère donc particulièrement utile si `stateful_pvc_enabled` est désactivé ou si une future
  mise à l'échelle multi-réplica nécessite que `wp-content` soit partagé entre les pods (le PVC étant
  propre à chaque pod, contrairement au partage NFS).
- **Redis est optionnel et désactivé par défaut.** Lorsque `enable_redis = true`, laisser
  `redis_host` vide permet d'appliquer l'injection `REDIS_HOST` propre au socle (l'adresse IP Redis
  partagée de la machine virtuelle NFS lorsque `enable_nfs = true`) ; configurer explicitement
  `redis_host` pointe ClassicPress vers une instance Redis/Memorystore externe à la place.
- **Chemins de santé.** La sonde de démarrage (startup probe) est de type **TCP** sur le port 80 avec un délai
  généreux `failure_threshold = 20` (le premier démarrage copie l'application entière sur le
  PVC vide, ce qui peut prendre du temps) ; la sonde de vivacité (liveness probe) est de type **HTTP** `GET /` avec un délai initial de 300 secondes — un code 200 (site installé) ou une redirection 302 vers l'assistant d'installation (site vierge)
  sont tous deux considérés comme valides.
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep CLASSICPRESS_DB
  ```

### Après une restauration sur un nouveau site : images et liens dans les anciens posts {#after-a-restore-into-a-new-site-pictures-and-links-in-old-posts}

En l'absence de domaine personnel, un nouveau site possède une nouvelle adresse. Le site restauré lui-même l'utilise, mais
ClassicPress stocke des adresses complètes au sein des publications (posts) ; par conséquent, les images et les liens figurant dans les posts rédigés avant la
restauration pointent toujours vers l'**ancien** site. Tout s'affiche correctement tant que l'ancien site fonctionne. Le jour où il
est supprimé, ces images disparaissent, bien que les fichiers soient également présents sur le nouveau site. Si vous utilisez votre propre domaine configuré
sur le nouveau site, aucune action n'est requise.

Avant de supprimer l'ancien site :

1. Effectuez une sauvegarde du nouveau site.
2. Dans ses pages d'administration, ajoutez le plugin **Better Search Replace** et activez-le.
3. Ouvrez **Tools → Better Search Replace**. Recherchez l'ancienne adresse, par exemple
   `https://OLD-ADDRESS`, et remplacez-la par la nouvelle, toutes deux sans barre oblique (slash) finale. Sélectionnez toutes les tables.
4. Lancez une première exécution en cochant **Run as dry run** (mode simulation), observez le nombre d'occurrences trouvées, puis exécutez l'opération sans le mode simulation.
5. Ouvrez quelques anciens posts et vérifiez l'origine de leurs images.

Ne remplacez pas l'adresse par du SQL brut : ClassicPress conserve certains paramètres sous forme de listes qui contiennent la longueur de
chaque texte, et une telle liste est altérée lorsque la longueur change. Le plugin les réécrit correctement.

### Configurer un nouveau site : le mot de passe de configuration {#setting-up-a-new-site-the-setup-password}

ClassicPress n'a pas d'administrateur tant que quelqu'un n'a pas terminé sa page d'installation, et la première personne à le faire devient propriétaire du site. Ce module demande donc d'abord un **mot de passe d'installation** (**setup password**). Vous n'en avez besoin qu'une seule fois :

1. Lisez le secret nommé par la sortie `setup_password_secret` (il se termine par `-setup-password`), par exemple dans la console Google Cloud sous **Secret Manager**.
2. Ouvrez `/wp-admin/install.php` sur votre site, saisissez le mot de passe d'installation, puis choisissez votre propre nom d'administrateur et votre mot de passe.

Les sites déjà installés n'ont besoin de rien et ne remarquent rien. La page demande également le mot de passe si la base de données est vide pendant un moment, par exemple lors d'une restauration. Cette protection fait partie de l'image que ce module build ; une image qui vous est propre ne l'a pas.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement (par leur balise `{{UIMeta group=N}}`, et non par les commentaires de section du fichier `.tf`, qui sont parfois désynchronisés avec les balises). Seuls les paramètres spécifiques ou notables pour ClassicPress sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `classicpress` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Correspond à la balise d'image `classicpress/classicpress`. Les balises sont qualifiées par PHP (`php8.3-apache`, `php8.4-apache`) et non par version ; `latest` résout une balise qualifiée PHP épinglée au moment du build via l'argument de build `CLASSICPRESS_VERSION` spécifique à l'application (l'argument de build générique `APP_VERSION` injecté par le socle l'écraserait sinon silencieusement avec la balise littérale inexistante `"latest"`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Build l'image légère `FROM classicpress/classicpress` avec le shim de point d'entrée greffé ; requis — l'image standard ne peut pas faire office d'alias pour `DB_*` par elle-même. |
| `cpu_limit` | `1000m` | Limite de CPU pour le conteneur ClassicPress. À augmenter pour les sites à fort trafic ou les plugins gourmands. |
| `memory_limit` | `2Gi` | Limite de mémoire. Les applications de la famille WordPress nécessitent généralement ≥ 512 Mi ; davantage pour les grandes bibliothèques de médias. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Conservez les deux à 1 — le PVC du StatefulSet est par pod et n'est pas partagé. |
| `container_port` | `80` | ClassicPress s'exécute sur Apache, sur le port 80. |
| `php_memory_limit` | `512M` | Mémoire maximale qu'une requête de page ClassicPress peut utiliser. Doit être inférieure à la mémoire du conteneur (memory_limit). (ex. : '256M', '512M', '1G') |
| `upload_max_filesize` / `post_max_size` | `64M` | Fichier unique le plus volumineux et requête de téléchargement la plus volumineuse ; le premier ne doit pas dépasser la seconde. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale / loopback) — requis sur GKE. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface ClassicPress. |
| `workload_type` | `null` → `StatefulSet` | Résolu automatiquement car `stateful_pvc_enabled = true`. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour qu'un client atteigne le même pod. |

### Group 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | ClassicPress stocke l'intégralité de son installation sous `/var/www/html` ; l'activation de cette option résout automatiquement `workload_type` en `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille du PVC par pod. À augmenter pour les grandes bibliothèques de médias. |
| `stateful_pvc_mount_path` | `/var/www/html` | Emplacement de l'installation ClassicPress (code + `wp-content`/uploads). |
| `stateful_pvc_storage_class` | `standard-rwo` | Disque persistant équilibré (Balanced PD) sur SSD ; consomme le quota régional `SSD_TOTAL_GB`. Remplacez par `rad-hdd-rwo` (HDD) en cas de contrainte de quota. Pas `standard` : un disque de cette catégorie ne peut pas prendre de snapshot et ne fait donc l'objet d'aucune sauvegarde. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `{ type: TCP, path: "/", failure_threshold: 20, period_seconds: 15 }` | Seuil généreux — le premier démarrage remplit le PVC vide avec l'application complète. |
| `liveness_probe` | `{ type: HTTP, path: "/", initial_delay_seconds: 300 }` | Un code 200 ou une redirection 302 vers l'installateur comptent tous deux comme un état sain. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne un stockage partagé basé sur Filestore monté à `nfs_mount_path` — le mécanisme de persistance confirmé pour les uploads, plugins et thèmes ; voir la [Section 3](#3-classicpress-application-behaviour). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Chemin de montage du conteneur pour le partage NFS, un sous-dossier du PVC du StatefulSet. La logique de copie du point d'entrée amont ignore un répertoire `wp-content` existant, le montage à cet endroit est donc sans risque. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Active le backend de cache d'objets de style WordPress de ClassicPress. |
| `redis_host` | `""` | Laissez vide pour utiliser par défaut le propre `REDIS_HOST` du socle (l'adresse IP Redis de la machine virtuelle NFS lorsque `enable_nfs = true`) ; définissez explicitement pour utiliser une instance Redis/Memorystore externe. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | Codé en dur dans `ClassicPress_Common` ; laissez `null`. Le modifier perturbe le job et le point d'entrée spécifiques à MySQL `db-init`. |
| `application_database_name` | `classicpress` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `classicpress` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionne un Ingress prêt pour un certificat géré une fois que `application_domains` est défini. |
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés — vides par défaut ; ajoutez-en un pour activer le certificat géré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `service_url` | URL pour accéder à ClassicPress. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `setup_password_secret` | Secret contenant le mot de passe d'installation, requis une seule fois pour configurer un nouveau site. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Endpoint de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (y compris `classicpress-uploads`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job d'installation (`db-init`) et du job d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fournis sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration invalide échoue au moment du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution. ClassicPress exécute également ses propres préconditions (`validation.tf`) pour `upload_max_filesize ≤ post_max_size`, `min_instance_count ≤ max_instance_count`, Redis sans source d'hôte, IAP sans identifiants OAuth, et `enable_cloudsql_volume` avec `database_type = "NONE"`.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Restauration uniquement dans une base de données vide**, restaurez donc sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation ponctuelle qui remplace les données intentionnellement. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Le job d'`ClassicPress_Common` `db-init` et le point d'entrée sont spécifiques à MySQL ; remplacer par un moteur Postgres/SQL Server rompt les deux. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et isole toutes les données. |
| `CLASSICPRESS_SALT_SEED` (généré automatiquement) | Ne jamais modifier | Critique | Modifier la clé de hachage (seed) après le premier démarrage invalide tous les cookies signés et les sessions connectées. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` | `10Gi` / `/var/www/html` | Critique | Ce PVC contient l'intégralité de l'installation (code + uploads) — une réduction de taille ou la perte du PVC détruit le site ; le chemin de montage doit correspondre à l'endroit où le point d'entrée de ClassicPress écrit. |
| `max_instance_count` | `1` | Élevé | Chaque pod StatefulSet obtient son propre PVC ; un passage à une échelle supérieure à 1 donne à chaque réplica une copie distincte et divergente du site au lieu d'une copie partagée. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE. |
| `enable_nfs` | `true` | Faible | Provisionne et facture une instance Filestore montée sur `/var/www/html/wp-content` — le mécanisme confirmé pour la persistance des uploads, plugins et thèmes (voir la [section 3](#3-classicpress-application-behaviour)), en plus de la persistance par pod du PVC du StatefulSet pour le reste de la racine web. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Moyen | Consomme le quota régional strict de `SSD_TOTAL_GB`. Remplacez par `rad-hdd-rwo` (HDD `pd-standard`) sur les projets dont le quota est restreint — convient parfaitement pour une charge de travail PHP/MySQL à faible IOPS. Pas `standard` : un disque de cette catégorie ne peut pas prendre de snapshot, il n'est donc inclus dans aucune sauvegarde. |
| Configuration admin au premier lancement | Renseigner `/wp-admin/install.php` avec le mot de passe de configuration | Moyen | Jusqu'à ce moment-là, le site n'a pas d'administrateur. La page demande le mot de passe de configuration pour empêcher des tiers de finaliser l'installation. |
| `memory_limit` | `2Gi` | Moyen | En dessous d'environ 512Mi, le pod PHP/Apache risque une erreur OOM sous charge ou avec des plugins plus lourds. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors de redéploiements, ce qui rompt le DNS et toute URL de site en dur. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à ClassicPress partagée avec la variante Cloud Run est décrite dans le module `ClassicPress_Common` (aucun guide `ClassicPress_Common.md` autonome n'existe encore dans cette documentation).

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : ClassicPress sur GKE Autopilot](../labs/ClassicPress_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [ClassicPress sur Google Cloud Run](ClassicPress_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [ClassicPress Common — Configuration d'application partagée](ClassicPress_Common.md) — la configuration partagée par les deux cibles de déploiement.
