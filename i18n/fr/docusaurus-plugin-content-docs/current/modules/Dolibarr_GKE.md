---
title: "Dolibarr on GKE Autopilot"
description: "Référence de configuration pour déployer Dolibarr sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Dolibarr_GKE.md @ 2ea88681 sha256:bf8e2b7ae7f5 -->

# Dolibarr on GKE Autopilot {#dolibarr-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Dolibarr_GKE.png" alt="Dolibarr on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Dolibarr est une suite ERP et CRM gratuite et open source couvrant la gestion des tiers, devis, commandes, factures, produits et stocks, RH, projets et comptabilité via une interface web PHP modulaire. Ce module déploie Dolibarr sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Dolibarr et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Dolibarr sur RAD, et comment cela se compare {#what-dolibarr-costs-on-rad-and-how-that-compares}

**Dolibarr sur le module GKE Autopilot de RAD coûte environ 110,13 $ US par mois, sans licence par utilisateur.** À titre de comparaison, cela représente environ 140 € par mois (pour 10 utilisateurs) sur le forfait Basic de DoliCloud, ou 180 € par mois sur son forfait Premium. Un serveur autogéré revient moins cher en espèces, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. Pour un coût minimal, le [guide Cloud Run](Dolibarr_CloudRun.md) exécute le même Dolibarr pour environ 83,61 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin que de manière occasionnelle — pour des études, une démo ou une activité saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ces 110,13 $ US à quelques dollars par mois. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build en échec (jusqu'à 10 builds en échec par jour, UTC). Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **110,13 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **129 crédits par jour**, soit environ 3 870 par mois (environ 387 $ US au prix de la recharge ; estimé à partir des prix publics de Google, frais de cluster inclus) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum de crédits achetés est conservé en réserve |

**Pourquoi les deux colonnes diffèrent.** Le chiffre pour le projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et le socle partagé du projet. Dans votre propre projet, l'offre gratuite de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre relatif au projet personnel. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; par conséquent, la confirmation de déploiement ne l'affiche pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit le montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'un achat unique, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1 vCPU / 2 Go | 39,68 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **environ 110,13 $ US** |

### Comment cela se compare {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| DoliCloud, forfait Basic (10 utilisateurs) | 140 € par mois (14 €/utilisateur) | DoliCloud (l'hébergeur officiel de Dolibarr) |
| DoliCloud, forfait Premium (10 utilisateurs) | 180 € par mois (30 € + 15 €/utilisateur) | DoliCloud |
| **RAD, GKE Autopilot, votre propre projet** | **Environ 110,13 $ US** | L'automatisation de RAD, dans votre projet |
| **RAD, GKE Autopilot, un projet géré par RAD** | **Environ 297 $ US** | RAD |

- DoliCloud étant l'hébergeur officiel de Dolibarr, il s'agit de la comparaison la plus proche d'une équivalence dans ce guide — même logiciel, lieu d'exécution différent. Pour dix utilisateurs, RAD coûte moins des deux tiers du forfait Basic de DoliCloud et moins de la moitié du forfait Premium.
- Le prix de DoliCloud augmente avec chaque utilisateur ajouté ; le coût de RAD correspond à l'infrastructure, qu'une équipe en croissance n'atteint que lorsqu'elle a besoin de plus de capacité.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Dolibarr s'exécute dans **un projet géré par RAD**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour un coût proche de zéro.** Cette solution convient beaucoup mieux à un Dolibarr dont vous n'avez besoin que occasionnellement (études, démo, activité saisonnière) qu'un fonctionnement en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable de récupération d'un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module unique, cela ne détruit pas un à un Cloud SQL, la VM NFS ou le pod GKE — le projet tout entier et tout ce qu'il contient s'arrêtent simplement.
- **La restauration est une vérification, pas un re-build.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un re-build, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 387 $ US par mois nécessaires pour le maintenir en fonctionnement.** Déployez Dolibarr, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et les quelques heures pendant lesquelles Dolibarr a réellement été actif.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est admise de la même manière que la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé les données et souhaitez les conserver, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors projet) avant la suppression, de la même manière que lors du flux de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.


### Payez uniquement pendant que vous l'utilisez, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE conserve au moins un pod en cours d'exécution, de sorte qu'il ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la seule façon d'arrêter de payer est de supprimer le déploiement et de le redeployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) et environ une heure, car RAD recrée le projet et les services partagés avant Dolibarr. La suppression permet de faire des économies dès lors que Dolibarr resterait sinon inutilisé pendant **environ 3 jours ou plus** dans votre propre projet (environ 3,67 $ US par jour), ou pendant **environ 1 jour ou plus** dans un projet géré par RAD (129 crédits par jour).
- **Supprimez tout ce que Dolibarr utilise.** La majeure partie du coût de fonctionnement provient de la base de données et de la VM NFS/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer le déploiement alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à Dolibarr.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes de la base de données sont écrites dans un bucket situé à l'intérieur du déploiement, et ce bucket est supprimé avec lui. Avant de procéder à la suppression, copiez la dernière sauvegarde sur Google Drive ou dans un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé à votre place ; vous devez saisir à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur anime une session pour un groupe. Chaque participant obtient Dolibarr dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (pour les cabinets de conseil).** Un partenaire exécute Dolibarr pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais propres de RAD et estimations des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes et la fenêtre de pause/restauration. [Tarification DoliCloud](https://www.dolicloud.com/en-faq-pricing.php) pour les chiffres des forfaits Basic et Premium.


## 1. Vue d'ensemble {#1-overview}

Dolibarr s'exécute en tant que charge de travail web unique PHP/Apache. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixé à `MYSQL_8_0` |
| Persistance des fichiers | Cloud Filestore (NFS) | Les documents/PDFs importés persistent sous `/var/www/documents`, partagés entre les pods |
| Stockage d'objets | Cloud Storage | Un bucket `dolibarr-documents` provisionné automatiquement |
| Secrets | Secret Manager | `DOLI_ADMIN_PASSWORD` et `DOLI_INSTANCE_UNIQUE_ID` générés automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec IP statique réservée ; domaine personnalisé en option + certificat géré |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée (la variante transmet `database_type = null`, ce qui conserve la valeur par défaut commune `MYSQL_8_0`) ; aucun autre moteur n'est pris en charge.
- **Cloud SQL est atteint via le proxy Auth Proxy sur le canal de boucle locale (loopback).** La variante définit `DB_HOST = 127.0.0.1` ; un sidecar cloud-sql-proxy (`enable_cloudsql_volume = true`) écoute sur `127.0.0.1:3306`, et le point d'entrée (wrapper) fait correspondre (alias) les valeurs injectées `DB_*` vers `DOLI_DB_*`.
- **Réplica unique par défaut.** `min_instance_count = 1`, `max_instance_count = 1`. Dolibarr gère son état de session et de verrouillage ; la charge de travail basée sur NFS se déploie avec la stratégie `Recreate`, ne procédez donc pas à une mise à l'échelle au-delà de 1 sans avoir vérifié le comportement du stockage partagé.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/var/www/documents`) afin que les documents importés et les PDF générés persistent et puissent être partagés entre les pods.
- **L'affinité de session est fixée à `ClientIP`** pour que les requêtes d'un client atteignent le même pod.
- **Le job d'installation `dolibarr-install`** crée le schéma et le met à jour lorsque `application_version` passe à une version plus récente.
- **`DOLI_ADMIN_PASSWORD` et `DOLI_INSTANCE_UNIQUE_ID` sont générés automatiquement** et stockés dans Secret Manager. Le mot de passe administrateur crée le premier compte super-administrateur (nom d'utilisateur `DOLI_ADMIN_LOGIN`, valeur par défaut `admin`).
- **`DOLI_URL_ROOT` n'est pas prédéfini sur GKE.** Définissez-le via `environment_variables` sur l'URL du LoadBalancer externe ou du domaine personnalisé une fois l'adresse IP attribuée, afin que les liens absolus et les redirections de connexion se résolvent correctement.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Dolibarr {#a-gke-autopilot--the-dolibarr-workload}

Les pods Dolibarr sont planifiés sur Autopilot, qui facture le CPU et la mémoire que les pods demandent effectivement. La charge de travail reposant sur NFS, le déploiement utilise la stratégie `Recreate` (une mise à jour propagée (rolling update) exécuterait deux pods sur le même volume NFS et la même base de données partagée, provoquant un interblocage (deadlock)).

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Dolibarr pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Dolibarr stocke toutes ses données applicatives (tiers, factures, produits, utilisateurs, comptabilité) dans une instance gérée Cloud SQL pour MySQL 8.0. Les pods y accèdent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:3306` ; aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données de l'application, l'utilisateur et les privilèges associés ; l'installateur Dolibarr crée ensuite le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (suffixe `dolibarr-documents`) est provisionné automatiquement et le compte de service de la charge de travail se voit accorder l'accès. Parallèlement, l'arborescence des documents de Dolibarr réside sur **NFS (Cloud Filestore)** à l'emplacement `/var/www/documents`, partagé entre les pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~dolibarr-documents"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Deux secrets Dolibarr sont générés automatiquement et stockés dans Secret Manager : `DOLI_ADMIN_PASSWORD` (le mot de passe du premier super-administrateur) et `DOLI_INSTANCE_UNIQUE_ID` (un sel de sécurité par instance). Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~dolibarr"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation avec Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse persiste lors des redéploiements). Un domaine personnalisé avec un certificat géré par Google peut être activé.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

La sortie standard et les erreurs (stdout/stderr) des pods sont acheminées vers Cloud Logging ; les métriques de GKE et Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Dolibarr {#3-dolibarr-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il se connecte à Cloud SQL (socket Unix sous `/cloudsql` via le sidecar Auth Proxy), crée de manière idempotente la base de données de l'application, l'utilisateur et les privilèges, vérifie que l'utilisateur de l'application peut se connecter, puis arrête le sidecar du proxy. Ce job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Job d'installation et de mise à niveau.** Le job `dolibarr-install` s'exécute après `db-init` à chaque apply, avant que le site ne soit remplacé. Il installe une base de données vide, ne fait rien lorsque la version est inchangée et met à niveau une base de données plus ancienne. Avant une mise à niveau, il sauvegarde une copie sous le nom `backup-before-upgrade.sql` avec les documents ; si une étape échoue, il restaure la base de données et l'ancien site continue de fonctionner. Il refuse de revenir à une version antérieure. Planifiez les mises à niveau pour un moment calme : les modifications apportées pendant l'exécution du job peuvent être perdues.
- **Ajout de modules Dolibarr.** `/var/www/html/custom` est en lecture seule ici, les pages d'administration ne peuvent donc pas installer de modules supplémentaires. Ajoutez-les à une image personnalisée.
- **Compte administrateur.** L'installateur crée un super-administrateur dont le nom d'utilisateur est `DOLI_ADMIN_LOGIN` (par défaut `admin`) et dont le mot de passe est le secret généré `DOLI_ADMIN_PASSWORD`. Récupérez-le avant la première connexion.
- **Alias des variables d'environnement de la base de données en boucle locale (loopback).** La plateforme injecte `DB_HOST = 127.0.0.1` (le sidecar proxy) et les autres valeurs `DB_*` ; Dolibarr lit `DOLI_DB_*`. Le point d'entrée (wrapper) fait correspondre ces variables et privilégie les valeurs injectées aux valeurs par défaut `mysql`/`dolidb` intégrées à l'image.
- **Les déploiements basés sur NFS utilisent `Recreate`.** Les mises mettent fin à l'ancien pod avant de démarrer le nouveau, évitant ainsi que deux pods ne se bloquent mutuellement (interblocage) sur le volume NFS partagé et les verrous de la base de données.
- **Définissez `DOLI_URL_ROOT` une fois l'IP connue.** Ce paramètre n'est pas prédéfini sur GKE — modifiez le déploiement ou définissez `environment_variables` sur l'URL externe une fois l'IP du LoadBalancer attribuée :
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"dolibarr","env":[
      {"name":"DOLI_URL_ROOT","value":"https://dolibarr.example.com"}]}]}}}}'
  ```
- **Chemin de santé (Health path).** La sonde de démarrage (startup probe) est de type **TCP** sur le port 80 ; la sonde de vivacité (liveness probe) est de type **HTTP** sur `GET /` (la page de connexion renvoie un code 200 sans authentification).
- **Inspecter le job d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep DOLI_DB
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Dolibarr sont listés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dolibarr` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `dolibarr/dolibarr` utilisé comme base pour le build personnalisé ; `latest` est épinglé à un tag de référence valide (`23.0.3`) au moment du build. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP ; à augmenter pour les modules lourds ou les grandes bibliothèques de documents. |
| `upload_max_filesize` / `post_max_size` | `64M` | Taille maximale d'upload / de requête POST ; conservez `post_max_size ≥ upload_max_filesize`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU minimum pour Dolibarr + MySQL. |
| `memory_limit` | `2Gi` | Minimum de 512 Mio ; 2 Gio recommandés pour la production. |
| `min_instance_count` | `1` | Conserver à 1 pour maintenir la charge de travail accessible. |
| `max_instance_count` | `1` | **Conserver à 1** sauf si le partage multi-pod est vérifié. |
| `container_port` | `80` | Dolibarr s'exécute sur Apache, port 80. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale) — requis sur GKE. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur de Dolibarr. |
| `workload_type` | `null` → `Deployment` | Déploiement (basé sur NFS, stratégie `Recreate`). |
| `session_affinity` | `ClientIP` | Routage avec affinité pour qu'un client atteigne le même pod. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que les documents importés persistent et soient partagés. |
| `nfs_mount_path` | `/var/www/documents` | Emplacement où Dolibarr stocke les documents/PDFs. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` | Conserve la valeur par défaut commune MySQL 8.0. |
| `application_database_name` | `dolibarr` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `dolibarr` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | IP externe stable lors des redéploiements. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Tous les autres paramètres suivent le comportement standard de [App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que conserve cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `DOLI_INSTANCE_UNIQUE_ID` : les valeurs que Dolibarr stocke de manière chiffrée (mots de passe et clés dans ses paramètres). Cette clé ne se trouve pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration dans un site possédant une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { DOLI_INSTANCE_UNIQUE_ID = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stages). |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Dolibarr. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison (endpoint) de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration (`db-init`) et (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur (trigger), registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un paramètre `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` fourni sous forme d'entiers bruts, ou `container_port`/`backup_retention_days` hors plage. Une configuration non valide provoque l'échec du **plan** avec un message d'erreur clair et nommé avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide**, effectuez donc la restauration dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critique | Sélectionner un moteur autre que MySQL perturbe l'installateur et chaque requête. |
| `application_database_name` / `application_database_user` | Défini une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et isole (orpline) toutes les données. |
| `DOLI_INSTANCE_UNIQUE_ID` (généré automatiquement) | Ne jamais modifier | Critique | Modifier le sel après le premier démarrage invalide les jetons signés et les URL cron. |
| `enable_nfs` | `true` | Élevé | La désactivation rend les documents/PDFs importés éphémères — perdus lors de la recréation d'un pod. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:3306` est requis pour la connectivité à la base de données sur GKE. |
| `max_instance_count` | `1` | Élevé | Dépasser une mise à l'échelle à 1 sans comportement de stockage partagé/verrouillage vérifié expose à des sessions divisées et à des conflits de verrous NFS/BDD. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité, les requêtes basculent d'un pod à l'autre et perturbent les sessions authentifiées. |
| `DOLI_URL_ROOT` (défini une fois l'IP connue) | LoadBalancer externe / URL du domaine | Élevé | Une URL racine erronée ou manquante rompt les liens absolus et la redirection de connexion. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 512 Mio, le pod PHP/Apache subit une erreur OOM sous charge. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `DOLI_ADMIN_PASSWORD` (généré automatiquement) | À récupérer avant la première connexion | Moyen | L'ignorer vous bloque l'accès au premier compte super-administrateur jusqu'à une réinitialisation via la base de données. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors des redéploiements, ce qui rompt le DNS et `DOLI_URL_ROOT`. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Dolibarr partagée avec la variante Cloud Run est décrite dans **[Dolibarr_Common](Dolibarr_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Dolibarr sur GKE Autopilot](../labs/Dolibarr_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Dolibarr sur Google Cloud Run](Dolibarr_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Dolibarr Common — Configuration d'application partagée](Dolibarr_Common.md) — la configuration partagée par les deux cibles de déploiement.
