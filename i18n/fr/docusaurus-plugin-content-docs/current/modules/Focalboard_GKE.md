---
title: "Focalboard on GKE Autopilot"
description: "Configuration reference for deploying Focalboard on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Focalboard_GKE.md @ 2ea88681 sha256:7491a027ff5e -->

# Focalboard on GKE Autopilot {#focalboard-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Focalboard_GKE.png" alt="Focalboard on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Focalboard est un outil open-source d'auto-hébergement de gestion de projet et de tableaux Kanban, créé par Mattermost. C'est une alternative à Trello, Asana et Notion, qui propose plusieurs vues (kanban, tableau, galerie, calendrier) pour organiser les tâches à l'aide de tableaux et de cartes. Ce module déploie Focalboard sur **GKE Autopilot**, par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Focalboard ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE (Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie des déploiements), consultez le [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Focalboard sur RAD, et comment cela se compare {#what-focalboard-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud dont vous êtes propriétaire, Focalboard sur le module GKE Autopilot de RAD coûte environ 150 $ par mois, plus 17,50 $ une seule fois par déploiement, sans licence par utilisateur.** Pour bénéficier du coût le plus bas, le [module Cloud Run](Focalboard_CloudRun.md) exécute le même Focalboard pour environ 102 $ par mois. Focalboard est un outil open-source d'auto-hébergement de tableaux Kanban et de gestion de projet (une alternative à Trello/Asana/Notion) proposé par Mattermost. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD pour vous, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de rester active en permanence. Ainsi, un déploiement à usage occasionnel ne coûte que quelques dollars par mois, au lieu des 423 $ par mois nécessaires pour le maintenir en fonctionnement continu. Consultez la section **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **150 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD affiche **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au prix de la recharge ; estimé d'après les tarifs publics de Google, frais de cluster inclus) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, tarifs publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go, exécution continue | 79 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD de 10 Go | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les sauvegardes | 1 $ |
| **Total** | **environ 150 $** |


Le niveau gratuit (free tier) de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation ; le total ci-dessus suppose donc qu'il s'agit de ce cluster, sinon ajoutez environ 73 $ par mois.

### Comment cela se compare {#how-it-compares}

Nous n'avons pas trouvé d'offre managée/SaaS commerciale spécifique pour Focalboard au 8 octobre 2026. La comparaison honnête consiste donc à l'exécuter vous-même :

| Option | Par mois | Qui l'exécute |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4 Go) | ~24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| DigitalOcean Droplet 2 vCPU/4 Go | 24 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) | ~49 $ | Vous : OS, mises à jour, sauvegardes, correctifs de sécurité |
| **RAD, GKE Autopilot, votre propre projet** | **150 $**, plus 17,50 $ en une fois | L'automatisation de RAD, dans votre projet |
| RAD, Cloud Run | environ 102 $ ; voir le [guide Cloud Run](Focalboard_CloudRun.md) | RAD |



- **RAD n'est généralement pas moins cher en valeur absolue qu'un VPS nu — la différence réside dans ce qui est géré pour vous.** Le prix d'un VPS n'inclut pas le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau du système d'exploitation ; le service Cloud SQL managé de RAD (où cette application utilise une base de données), Secret Manager et la surveillance prennent le relais.
- **Focalboard est un outil open-source d'auto-hébergement de tableaux Kanban et de gestion de projet (une alternative à Trello/Asana/Notion) proposé par Mattermost.** Cela détermine quelle colonne importe le plus : pour la plupart des équipes exécutant ce type d'outil, un fonctionnement prévisible et sans intervention vaut bien plus que d'économiser quelques dollars sur la facture mensuelle.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Focalboard s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une autre option que la réduction de voilure : **supprimer l'intégralité du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que de manière occasionnelle (préparation d'une certification, démonstration, besoin saisonnier) que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; vous ne pouvez donc pas compter sur cette fonctionnalité pour récupérer à coup sûr un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module individuel, cela ne détruit pas Cloud SQL, la VM ou GKE Autopilot un par un : l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et réassocie son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Rien n'ayant été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle ne coûte donc que quelques dollars, au lieu des 423 $ par mois nécessaires pour le maintenir actif.** Déployez Focalboard, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module uniques et les heures où il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins où RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours (passé ce délai, Google supprime définitivement le projet). La restauration est soumise aux mêmes règles que la création d'un nouveau projet : votre solde de crédits achetés doit toujours respecter le seuil du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une limite importante : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression logique Cloud Storage, telle que configurée par le module). N'y comptez donc pas une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet). Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE maintient au moins un pod en cours d'exécution, de sorte que Focalboard ne descend jamais à zéro de lui-même. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la période de 30 jours écoulée, la solution pour stopper les frais consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $). La suppression permet de faire des économies si Focalboard devait autrement rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 5 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (141 crédits par jour).
- **Supprimez tout ce que Focalboard utilise.** La majeure partie du coût d'exécution provient généralement de la base de données et de toute machine virtuelle partagée de fichiers ou de cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise. Par conséquent, supprimer cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Copiez donc la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Focalboard dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements managés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud provenant de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Focalboard s'exécute sous la forme d'un unique workload web Go/React. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Par défaut, utilise un **StatefulSet** (voir ci-dessous), serveur Focalboard sur le port `8000`, 2 vCPU / 4 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — moteur verrouillé sur PostgreSQL 13/14/15 (ou `NONE`) ; MySQL est rejeté lors de l'établissement du plan |
| Stockage blocs | Persistent Disk (PVC par pod) | `10Gi` `standard-rwo` (SSD) PVC monté à `/data`, hébergeant le stockage des pièces jointes de Focalboard (`FOCALBOARD_FILESPATH`) |
| Persistance des fichiers | Cloud Filestore (NFS) | Provisionné par défaut (`enable_nfs = true`) à `/opt/focalboard/storage`, mais ce n'est pas le chemin où Focalboard écrit réellement ses pièces jointes — voir les pièges |
| Stockage objet | Cloud Storage | Un bucket dont le suffixe est `storage` est toujours provisionné ; il n'est monté via gcsfuse sur le répertoire de données que lorsque le PVC de type bloc est désactivé |
| Secrets | Secret Manager | `FOCALBOARD_ADMIN_PASSWORD` généré automatiquement ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une adresse IP statique réservée ; routage par domaine personnalisé activé par défaut |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL uniquement.** `database_type` utilise `POSTGRES_15` par défaut ; une précondition d'établissement du plan dans `validation.tf` rejette tout ce qui n'est pas `POSTGRES_13`, `POSTGRES_14`, `POSTGRES_15` ou `NONE` — MySQL n'est pas pris en charge.
- **Cloud SQL est atteint via le sidecar Auth Proxy sur l'adresse de boucle locale (loopback).** Sur GKE, `DB_HOST` se résout en `127.0.0.1` (le sidecar cloud-sql-proxy), et le point d'entrée construit un DSN libpq en texte clair (`sslmode=disable`) pour ce cas de figure.
- **Le workload utilise par défaut un StatefulSet et non un Deployment.** `stateful_pvc_enabled
  = true` par défaut, ce qui résout automatiquement `workload_type` en `StatefulSet` (conformément à la convention du dépôt — voir [App_GKE](App_GKE.md), groupe 7). Chaque réplica de pod obtient son **propre** PVC `10Gi` `standard-rwo` **isolé** monté à `/data` — les pièces jointes ne sont **pas** partagées entre les réplicas.
- **`min_instance_count = 1`, `max_instance_count = 5` par défaut** — mais le stockage étant un PVC par pod (et non un système de fichiers partagé), l'augmentation du nombre de réplicas répartit les pièces jointes importées sur des volumes isolés ; consultez le tableau des pièges avant d'augmenter `max_instance_count`.
- **NFS est provisionné par défaut mais n'est pas utilisé par le chemin de stockage propre à Focalboard.** `enable_nfs = true` monte Filestore à `nfs_mount_path` (`/opt/focalboard/storage`), un chemin différent du stockage par bloc PVC `FOCALBOARD_FILESPATH` (`/data`) que le point d'entrée configure réellement.
- **L'affinité de session est fixée à `ClientIP`** afin que les requêtes d'un client atteignent le même pod.
- **Pas de job de migration séparé.** Focalboard exécute ses propres migrations de schéma au démarrage en tant qu'utilisateur de la base de données de l'application (voir `Focalboard_Common/main.tf`) ; le job `db-init` se contente de créer la base de données, le rôle et les privilèges.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée le compte `admin_username` (par défaut `siteadmin`) avec le mot de passe généré dans le secret Secret Manager se terminant par `-admin-password`. Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne démarre pas. Ensuite, Focalboard n'accepte de nouvelles personnes qu'au moyen d'un lien d'invitation.
- **L'URL du service est renseignée automatiquement.** La variable `serverRoot` du point d'entrée effectue une recherche de repli via `FOCALBOARD_SERVER_ROOT` → `CLOUDRUN_SERVICE_URL` → `GKE_SERVICE_URL` → `http://localhost:8000` ; App_GKE injecte `GKE_SERVICE_URL` pour chaque workload GKE, de sorte qu'aucune étape manuelle d'URL post-déploiement n'est requise.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Focalboard {#a-gke-autopilot--the-focalboard-workload}

Par défaut, Focalboard s'exécute sous la forme d'un **StatefulSet** (car `stateful_pvc_enabled =
true` est la valeur par défaut du module), ce qui confère au pod unique une identité stable et son propre PVC. Si vous désactivez le PVC de bloc, le workload se résout en un `Deployment` à la place.

- **Console :** Kubernetes Engine → Workloads → sélectionnez le workload Focalboard pour accéder aux pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" -l app=focalboard --tail=100
  ```

Consultez [App_GKE](App_GKE.md), groupe 6 (Backend Config) et groupe 7 (StatefulSet/PVC) pour savoir comment le type de workload et la mise à l'échelle Autopilot sont résolus.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Focalboard stocke toutes les données de l'application (tableaux, cartes, blocs, utilisateurs) dans une instance Cloud SQL pour PostgreSQL 15 managée. Les pods y accèdent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` (`postgres:15-alpine`) crée de manière idempotente la base de données de l'application, le rôle et les privilèges — le binaire de Focalboard exécute ensuite les migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags), les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Block storage (PVC) & Cloud Storage {#c-block-storage-pvc--cloud-storage}

Les pièces jointes de tableaux importées persistent sous `FOCALBOARD_FILESPATH` (par défaut `/data`), hébergées par un PVC `10Gi` `standard-rwo` (Persistent Disk équilibré de classe SSD) créé par pod via le StatefulSet. Un bucket Cloud Storage séparé est toujours provisionné, mais n'est monté via gcsfuse sur le répertoire de données que lorsque le PVC de bloc est désactivé (évitant ainsi un double montage, car gcsfuse peut corrompre les fichiers d'index et de médias de Focalboard).

- **Console :** Kubernetes Engine → Storage → PersistentVolumeClaims ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  gcloud storage buckets list --project "$PROJECT" --filter="name~focalboard"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_GKE](App_GKE.md), groupe 7 (StatefulSet/PVC), groupe 13 (NFS) et groupe 14 (Cloud Storage/GCS Fuse) pour les mécanismes généraux et les options CMEK.

**Le PVC est inclus dans la sauvegarde planifiée.** Auparavant, la sauvegarde comprenait la base de données, le partage NFS et le bucket, mais pas le PVC situé à `/data`, où résident les pièces jointes des tableaux. Il existe un planning unique, le CronJob `SERVICE-files-export`. Il exécute d'abord la sauvegarde de la base de données (un job `SERVICE-files-database`), puis prend un instantané (snapshot) du disque et l'archive. Une exécution écrit une paire d'archives portant le même nom : `backups/backup-TIME.tar.gz` (la base de données et le partage NFS, que Focalboard n'utilise pas) et `disk-backups/backup-TIME.tar.gz` (le PVC : les pièces jointes). Le CronJob `SERVICE-db-export` reste présent mais suspendu (`kubectl get cronjob` affiche `SUSPEND True`) ; un job créé manuellement à partir de celui-ci ne sauvegarde que la base de données. Pour effectuer une sauvegarde immédiate : `kubectl create job
NAME --from=cronjob/SERVICE-files-export`. Les anciennes archives sont supprimées par paires. Une restauration dans un nouveau site nécessite les deux archives dans son bucket de sauvegardes : la première étape du pod `files-import` restaure le disque à partir de l'archive du même nom, et le pod ne démarre pas si cette archive est manquante. Le bucket `storage` est copié vers `files/` du bucket de sauvegardes lors de la même exécution. Voir [App_GKE](App_GKE.md), groupe 17. Éprouvé en production sur Vaultwarden ; non exécuté sur Focalboard.

### D. Secret Manager {#d-secret-manager}

Un secret spécifique à Focalboard est généré automatiquement et stocké dans Secret Manager : `FOCALBOARD_ADMIN_PASSWORD` (un mot de passe aléatoire de 24 caractères). Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~focalboard"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, le workload est exposé via une adresse IP Cloud Load Balancing externe (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse persiste lors des redéploiements) avec un Ingress Kubernetes pour le routage de domaine personnalisé activé (`enable_custom_domain = true`).

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux de sortie standard (stdout/stderr) des pods sont envoyés vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles (`uptime_check_config.enabled` par défaut à `false`).

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Focalboard {#3-focalboard-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `postgres:15-alpine`. Il attend que Cloud SQL accepte les connexions, crée de manière idempotente le rôle de l'application (privilège `CREATEDB`) et la base de données, accorde tous les privilèges sur la base de données, accorde/réassigne le schéma `public` à l'utilisateur de l'application (la réassignation du propriétaire du schéma est non fatale en cas d'échec), puis signale au sidecar Cloud SQL Auth Proxy de s'arrêter (`quitquitquit`) afin que le pod du job se termine. Le job peut être relancé en toute sécurité (`execute_on_apply = true`).
- **Pas de job de migration séparé — Focalboard migre lui-même au démarrage.** Le commentaire du module `Focalboard_Common` l'indique explicitement : "Focalboard runs its own schema migrations on boot; no Postgres extensions are required." (Focalboard exécute ses propres migrations de schéma au démarrage ; aucune extension Postgres n'est requise.) L'utilisateur de l'application a besoin d'une propriété complète du schéma `public` pour que cela fonctionne, ce que `db-init.sh` accorde.
- **Câblage des variables d'environnement de la base de données.** `entrypoint.sh` construit un DSN à mots-clés libpq unique (`dbconfig` dans `config.json`) à partir des éléments `DB_HOST`/`DB_IP`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` injectés par le socle, en se ramifiant selon l'hôte *résolu* : un répertoire de sockets Unix Cloud Run privilégie `DB_IP` avec `sslmode=require` ; un hôte de boucle locale (le sidecar proxy GKE, `127.0.0.1`) utilise `sslmode=disable` ; toute autre adresse IP réelle utilise `sslmode=require`. Sur GKE, cela se résout toujours au cas de la boucle locale, en texte clair vers le sidecar.
- **Le secret `DB_PASSWORD` transporté par ce DSN est un secret dédié composé uniquement de caractères alphanumériques, et non `database_password_secret`.** Le mot de passe de base de données standard à l'échelle de la flotte du socle (jeu de caractères `_%@`) peut contenir un caractère `%` qui fait planter le pilote Go Postgres de Focalboard — sa règle de validation de DSN basée sur `url.Parse` et son connecteur `lib/pq` réel sont en désaccord sur le décodage des pourcentages, de sorte qu'aucun encodage unique de ce mot de passe ne satisfait les deux. `Focalboard_Common` génère un mot de passe séparé (`secret-<resource_prefix>-focalboard-safe-db-password`), remplace la variable `DB_PASSWORD` du SERVICE par celui-ci et le transmet à `db-init` en tant que `FOCALBOARD_SAFE_DB_PASSWORD`, ce qui correspond effectivement au mot de passe défini pour le rôle Postgres. C'est identique au comportement de Cloud Run puisque `db-init.sh` est partagé via `Focalboard_Common`. La sortie `database_password_secret` (§5) indique le nom du secret à l'échelle de la flotte, qui ne s'authentifie pas auprès de ce rôle.
- **Chemin de stockage des pièces jointes.** `FOCALBOARD_FILESPATH` est défini sur `data_dir`, que la variante GKE relie à `stateful_pvc_mount_path` (par défaut `/data`) — le même chemin que celui où est monté le PVC de bloc par pod. Le Dockerfile pré-crée `/data` avec `chmod 0777` de sorte qu'un montage PVC neuf soit inscriptible au démarrage, quel que soit l'UID non-root sous lequel le pod s'exécute.
- **Sondes de santé.** Sonde de démarrage (startup probe) : **HTTP** `GET /`, `initial_delay_seconds=60`, `timeout_seconds=10`, `period_seconds=15`, `failure_threshold=30` (jusqu'à ~8,5 minutes de délai de grâce au démarrage). Sonde de vivacité (liveness probe) : **HTTP** `GET /`, `initial_delay_seconds=60`, `timeout_seconds=5`, `period_seconds=30`, `failure_threshold=3`. Une sonde de disponibilité (readiness) (**HTTP** `GET /`, `initial_delay=30s`, `period=10s`, `failure_threshold=3`) est également codée en dur dans `Focalboard_Common` et n'est pas exposée en tant que variable.
- **L'URL du service se résout automatiquement.** `serverRoot` dans `config.json` recourt à `GKE_SERVICE_URL`, qu'App_GKE injecte pour chaque workload GKE — contrairement à d'autres modules, aucun correctif manuel `environment_variables` n'est requis après le déploiement, à moins de souhaiter une URL de domaine personnalisé spécifique.
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- cat /opt/focalboard/config.json
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la seule et même manière qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Focalboard sont listés ; tous les autres paramètres d'entrée sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `focalboard` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `7.11.4` | Tag d'image `mattermost/focalboard` utilisé comme base de build personnalisé. Incrémentez pour déclencher un nouveau build ; `latest` est épinglé à `7.11.4` au moment du build (il ne s'agit pas d'un tag amont publié). |
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisé une seule fois ; définissez la vôtre. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_port` | `8000` | Port d'écoute natif de Focalboard. |
| `container_resources` | `2000m` CPU / `4Gi` memory | Limites par défaut ; aucune requête explicite définie. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale `127.0.0.1:5432`) — requis sur GKE. |
| `container_image_source` | `custom` | Construit `FROM mattermost/focalboard` comme un wrapper léger ajoutant le point d'entrée cloud. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface de Focalboard. |
| `workload_type` | `null` → `StatefulSet` | Se résout automatiquement en `StatefulSet` car `stateful_pvc_enabled = true` par défaut. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) pour qu'un client atteigne le même pod. |

### Group 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Attribue à chaque pod son propre PVC de bloc pour `/data` (pièces jointes), évitant la corruption par gcsfuse des fichiers d'index/médias. Résout automatiquement `workload_type` en `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Taille du PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Doit correspondre à `filespath` de Focalboard ; également transmis en tant que `data_dir` à `Focalboard_Common`, ce qui définit `FOCALBOARD_FILESPATH`. |
| `stateful_pvc_storage_class` | `standard-rwo` | Persistent Disk équilibré basé sur SSD ; sollicite le quota plus strict `SSD_TOTAL_GB` (voir [App_GKE](App_GKE.md) / conventions du dépôt concernant le passage aux HDD). |

### Groupe 10 — Observabilité {#group-10--observability}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 60s, 30 essais @ 15s | Régit la sonde de démarrage réelle du conteneur (câblée via `Focalboard_Common`, et non la sonde générique `startup_probe_config`). |
| `liveness_probe` | HTTP `/`, délai de 60s, 3 essais @ 30s | Régit la sonde de vivacité réelle du conteneur. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne Filestore, mais le chemin de stockage des pièces jointes propre à Focalboard (`FOCALBOARD_FILESPATH`) est le PVC de bloc situé à `stateful_pvc_mount_path`, et non le montage NFS — voir la [section 1](#1-overview). |
| `nfs_mount_path` | `/opt/focalboard/storage` | Emplacement où le volume NFS (actuellement inutilisé par Focalboard) est monté. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Verrouillé sur PostgreSQL 13/14/15 (ou `NONE`) par une précondition d'établissement du plan — MySQL est rejeté. |
| `application_database_name` | `focalboard` | Nom de la base de données. Quasiment immuable après le premier déploiement (le renommage isole les données existantes). |
| `application_database_user` | `focalboard` | Utilisateur de la base de données de l'application ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | L'Ingress pour le routage de domaine personnalisé est activé par défaut (contrairement à de nombreux autres modules où il est désactivé par défaut). |
| `reserve_static_ip` | `true` | Adresse IP externe stable lors des redéploiements. |

Tous les autres paramètres d'entrée suivent le comportement standard d'[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute le workload. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIPs pour les services spécifiques à un stage. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à Focalboard. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de base de données standard à l'échelle de la flotte — et **non** les identifiants avec lesquels le rôle Postgres de Focalboard s'authentifie (voir la [section 3](#3-focalboard-application-behaviour)) ; utilisez plutôt `secret-<resource_prefix>-focalboard-safe-db-password`. |
| `database_host` / `database_port` | Point de terminaison (endpoint) de la base de données (`127.0.0.1` via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration (`db-init`) et du job d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster/workload est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit (audit logging) et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, valeur par défaut : siteadmin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `StatefulSet` forcé en même temps qu'un paramètre sans état, IAP sans identité autorisée, `quota_memory_*` fournis sous forme de nombres entiers bruts, un `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant la création de toute ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (ou `13`/`14`) | Critique | Une précondition `validation.tf` rejette MySQL et les autres moteurs non-Postgres au moment du plan. |
| `application_database_name` / `application_database_user` | À définir une seule fois | Critique | Pratiquement immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et isole tous les tableaux et cartes. |
| `max_instance_count` | `1` sauf réarchitecture du stockage | Critique | Avec le paramètre par défaut `stateful_pvc_enabled = true`, chaque réplica obtient son **propre** PVC **isolé** — les pièces jointes importées sur un pod sont invisibles depuis un autre. Un passage à une mise à l'échelle supérieure à 1 sépare silencieusement les données, sans déclencher d'erreur. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:5432` est requis pour la connectivité à la base de données sur GKE. |
| `stateful_pvc_enabled` | `true` | Élevé | Le désactiver (et s'en remettre à gcsfuse à la place) risque de corrompre les fichiers d'index et de médias de Focalboard lors d'écritures concurrentes — c'est précisément la raison pour laquelle le module Common ignore le montage gcsfuse lorsque le PVC bloc est activé. |
| `stateful_pvc_mount_path` | `/data` (doit être égal au `filespath` de Focalboard) | Élevé | Le modifier sans mettre également à jour le câblage de `FOCALBOARD_FILESPATH` monte le PVC dans un emplacement où Focalboard n'écrit jamais, ce qui le rend de fait éphémère. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les requêtes rebondissent entre les pods, ce qui importe davantage une fois que plusieurs réplicas existent. |
| `enable_nfs` | `true` (mais envisagez `false`) | Moyen | Provisionne une instance Filestore que le chemin de pièces jointes propre à Focalboard n'utilise pas — un coût évitable à moins qu'un autre élément de votre déploiement n'en ait besoin. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Moyen | Utilise le quota strict `SSD_TOTAL_GB` (Qwiklabs ≈ 500 Go) ; une campagne de modules avec état peut l'épuiser. Remplacez par `rad-hdd-rwo` (HDD `pd-standard`) si les IOPS ne sont pas nécessaires. Pas `standard` : un disque de cette classe ne peut pas prendre de snapshot, il n'est donc inclus dans aucune sauvegarde. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `FOCALBOARD_ADMIN_PASSWORD` (généré automatiquement) | À récupérer avant la première connexion | Moyen | Non confirmé pour amorcer une connexion de manière autonome (voir la [Section 3](#3-focalboard-application-behaviour)) — l'étape pratique de premier lancement peut consister plutôt à enregistrer le premier utilisateur via l'interface utilisateur. |
| Sortie `database_password_secret` | Ne pas l'utiliser pour se connecter | Élevé | Renvoie le secret `DB_PASSWORD` à l'échelle de la flotte, qui ne s'authentifie pas auprès du rôle Postgres de Focalboard. Récupérez `secret-<resource_prefix>-focalboard-safe-db-password` pour obtenir un identifiant fonctionnel. |
| `reserve_static_ip` | `true` | Moyen | Sans lui, l'IP externe peut changer lors de redéploiements, ce qui perturbe le DNS et toute URL mise en signet. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Focalboard, partagée avec la variante Cloud Run, est décrite dans **[Focalboard_Common](Focalboard_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Focalboard sur GKE Autopilot](../labs/Focalboard_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Focalboard sur Google Cloud Run](Focalboard_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Focalboard Common — Configuration d'application partagée](Focalboard_Common.md) — la configuration partagée par les deux cibles de déploiement.
