---
title: "OpenProject sur GKE Autopilot"
description: "Référence de configuration pour déployer OpenProject sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/OpenProject_GKE.md @ cd6b5825 sha256:d9f3062cd4a7 -->

# OpenProject sur GKE Autopilot {#openproject-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/OpenProject_GKE.png" alt="OpenProject on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

OpenProject est une suite open-source de gestion de projets et de collaboration d'équipe sous licence GPLv3 — packages de travail, chronologies de type Gantt, tableaux agiles, wikis, suivi du temps et
budgets. Ce module déploie OpenProject sur **GKE Autopilot** au-dessus du
socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google
Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par OpenProject ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes
communs à toutes les applications GKE — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et
cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md)
plutôt que de les répéter ici.

---

## Ce que coûte OpenProject sur RAD, et comment cela se compare {#what-openproject-costs-on-rad-and-how-that-compares}

**Pour une équipe de dix personnes, OpenProject sur le module GKE Autopilot de RAD coûte environ 150 $ par mois, sans licence par utilisateur.** GKE convient aux instances d'OpenProject qui doivent rester disponibles, passer à l'échelle sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes. Pour un coût minimal, le [module Cloud Run](OpenProject_CloudRun.md) exécute le même OpenProject pour environ 181 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour étudier en vue d'une certification, une démo, une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 150 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation (tableau ci-dessous) | Comptabilisé en crédits par heure ; RAD publie **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au prix de la recharge ; estimé d'après les prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 150 $ US**, ou environ 223 $ US sans le niveau gratuit |

- Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation, il ne s'applique donc que si c'est votre seul cluster de ce type. Cloud SQL coûte le même prix en africa-south1 (Johannesburg) ; le pod et la VM coûtent environ 10 % de plus là-bas.
- **GKE Autopilot ne passe pas à l'échelle zéro.** Au moins un pod OpenProject s'exécute en permanence, le coût ci-dessus reste donc le même, que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- **L'édition Cloud hébergée d'OpenProject n'a pas de prix clair pour dix utilisateurs.** Chaque plan payant (à partir de 5,95 €/utilisateur/mois) nécessite un minimum de 25 utilisateurs (openproject.org/pricing, 8 octobre 2026) ; le seul plan qui convient réellement à une équipe de dix personnes est le plan communautaire gratuit — la même édition que RAD déploie.
- Un VPS nu dimensionné près de l'empreinte 2 vCPU / 4 Gio d'OpenProject — Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU/4 Go, tous deux à environ 24 $ US/mois, ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) à environ 49 $ US/mois — est moins cher en espèces que les chiffres RAD ci-dessus.
- La différence est le temps d'administration : les sauvegardes Cloud SQL et la récupération ponctuelle, Secret Manager et la surveillance Google Cloud sont inclus sur RAD. Sur un VPS nu, PostgreSQL, les sauvegardes, les correctifs et les mises à niveau sont votre travail.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si OpenProject s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à une utilisation occasionnelle — préparation d'une certification, environnement de démonstration, activité saisonnière — que l'exécution continue d'OpenProject.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le
  projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation
  étant déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la
  suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou le cluster GKE
  un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Par conséquent, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non pas les 423 $ par mois nécessaires pour le maintenir en fonctionnement.**
  Déployez OpenProject, utilisez-le un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous
  en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que la durée pendant laquelle OpenProject a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes d'OpenProject sont écrites dans
  un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud
  Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le
  projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez apporté
  des modifications à OpenProject que vous souhaitez conserver, extrayez une sauvegarde (vers Google Drive ou un bucket
  extérieur au projet) avant la suppression, selon la même méthode que le workflow de redéploiement ci-dessous. Pour une
  installation par défaut sans élément irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot ne s'adapte pas à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Coût d'un nouveau déploiement.** De nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $), car RAD recrée le projet et les services
  partagés avant OpenProject. La suppression ne fait réaliser des économies qu'à partir du moment où OpenProject serait resté
  inutilisé pendant environ 4 jours ou plus, que ce soit dans votre propre projet (environ
  4,99 $ par jour) ou dans un projet géré par RAD (141 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et la VM de fichier/cache partagée.** Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression d'OpenProject alors que quelque chose d'autre partage le projet n'économise que la partie calcul d'OpenProject.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle ; [Tarification OpenProject](https://www.openproject.org/pricing/).

---

## 1. Vue d'ensemble {#1-overview}

OpenProject s'exécute en tant que charge de travail web Ruby on Rails (Puma). Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Rails/Puma, 2 vCPU / 4 GiB par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — OpenProject ne prend pas en charge MySQL ou d'autres moteurs |
| Stockage des pièces jointes | Cloud Filestore (NFS) | Stockage durable des pièces jointes des paquets de travail, monté à `/opt/openproject/storage` |
| Secrets | Secret Manager | `SECRET_KEY_BASE` généré automatiquement ; mot de passe de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |
| Jobs d'arrière-plan | worker good_job (même conteneur, sur PostgreSQL) | Pas de Redis — la file d'attente des jobs réside dans PostgreSQL |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la
  couche d'application partagée ; la sélection de tout autre moteur interrompt le
  démarrage.
- **Sidecar Cloud SQL Auth Proxy.** `enable_cloudsql_volume = true` sur GKE. Le proxy
  écoute sur `127.0.0.1` et la branche de boucle de rétroaction (loopback) du point d'entrée compose `DATABASE_URL`
  sans SSL (le proxy termine le TLS).
- **Pas de Redis.** Les jobs d'arrière-plan s'exécutent via `good_job` avec la file d'attente dans PostgreSQL
 ; `enable_redis` est transmis en tant que `false`.
- **`SECRET_KEY_BASE` est généré automatiquement** et stocké dans Secret Manager. Il ne doit jamais être modifié après le premier démarrage — le modifier rendrait illisibles toutes les sessions existantes et toutes les colonnes de base de données chiffrées.
- **Les migrations s'exécutent dans un job `db-migrate`, et non au démarrage.** La charge de travail s'exécute en mode web uniquement
  (`./docker/prod/web`) ; un job dédié appliqué au moment du déploiement exécute `rake db:migrate db:seed`
  en premier, de sorte que les pods démarrent rapidement face à un schéma migré.
- **Les deux sondes de santé sont en TCP.** L'autorisation d'hôte Rails 8 (Host Authorization) `400` rejette toute sonde HTTP
  dont l'en-tête `Host` est l'IP du pod, une sonde TCP (sur le port d'écoute de Puma) est donc utilisée pour
  le démarrage et la vivacité. GKE prend en charge la sonde de vivacité TCP, elle reste donc activée (contrairement à Cloud Run).
- **L'affinité de session est `ClientIP`** et un minimum de 1 réplica est maintenu (GKE ne gère
  pas la mise à l'échelle à zéro) ; un objet PodDisruptionBudget permet aux pods de continuer à servir les requêtes lors des mises à niveau des nœuds.
- **Les déploiements s'appuyant sur NFS utilisent la stratégie `Recreate`** pour éviter que deux pods n'écrivent sur le
  même volume de pièces jointes lors d'une mise à jour.
- **La première connexion s'effectue avec `admin`** et un mot de passe généré, conservé dans le secret nommé par la
  sortie `admin_password_secret`. OpenProject demande d'en définir un nouveau lors de la première connexion.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail OpenProject {#a-gke-autopilot--the-openproject-workload}

Les pods OpenProject sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement demandés par les pods. Le composant Horizontal Pod Autoscaling ajuste la taille du déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail OpenProject pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail
(Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

OpenProject stocke toutes les données applicatives (projets, lots de travaux, wikis, utilisateurs) dans une instance gérée Cloud SQL for PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur la boucle locale `127.0.0.1` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données et l'utilisateur, et le job `db-migrate` exécute `rake db:migrate db:seed`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les
  sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le
mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour le modèle de connexion,
les sauvegardes automatisées et la rotation des mots de passe, voir [App_GKE](App_GKE.md).

### C. Cloud Filestore (stockage de pièces jointes NFS) {#c-cloud-filestore-nfs-attachment-storage}

Les pièces jointes des lots de travaux sont stockées sur un partage NFS **Cloud Filestore** monté sur `/opt/openproject/storage` (`enable_nfs = true` par défaut) ; le module configure OpenProject pour qu'il l'utilise en définissant `OPENPROJECT_ATTACHMENTS__STORAGE__PATH` sur `nfs_mount_path` dès que NFS est activé. Cela garantit la durabilité des pièces jointes et leur partage entre les pods.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc,pv -n "$NAMESPACE"
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager : `SECRET_KEY_BASE` (signature de session/cookie Rails et dérivation de clé de colonne chiffrée). Le mot de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~secret-key-base"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements. OpenProject construit des URL absolues à partir de `OPENPROJECT_HOST__NAME` et `OPENPROJECT_HTTPS`, où `OPENPROJECT_HTTPS` n'est **pas** codé en dur sur GKE — `main.tf` définit `https_enabled = var.enable_custom_domain`, de sorte qu'il n'est `true` qu'une fois qu'un domaine personnalisé et un certificat géré sont configurés. En l'absence de domaine personnalisé, l'IP LoadBalancer brute ne supporte que le HTTP classique ; forcer le HTTPS dans cet état redirigerait de force chaque requête vers une adresse `https://` qui ne répond jamais (une panne silencieuse et totale). C'est le contraire de `OpenProject_CloudRun`, qui transmet toujours `https_enabled = true` car une URL Cloud Run `*.run.app` est toujours en HTTPS.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application OpenProject {#3-openproject-application-behaviour}

- **Configuration de la base de données du premier déploiement en deux phases.** Le job `db-init` (`postgres:15-alpine`) crée le rôle et la base de données ; le job `db-migrate` exécute ensuite l'image de l'application avec `rake db:migrate db:seed`. Le job de migration supprime toute table partielle provenant d'une tentative précédente interrompue (`DROP OWNED BY CURRENT_USER CASCADE`) avant d'effectuer la migration, et crée l'extension `pg_trgm` nécessaire aux index trigrammes d'OpenProject.
- **Les migrations ne s'exécutent pas au démarrage.** La charge de travail s'exécute uniquement en mode web (`./docker/prod/web`), ce qui ignore le seeder tout-en-un. Rails (production) refuse de démarrer Puma tant que des migrations sont en attente. Par conséquent, si `db-migrate` échoue, l'apply échoue de manière explicite sur la protection contre les migrations en attente — il n'y a pas de mise en service silencieuse sur une base de données vide.
- **`SECRET_KEY_BASE` est immuable après le premier démarrage.** Il est généré une seule fois et stocké dans Secret Manager. Le modifier rend illisibles les sessions existantes et toutes les colonnes chiffrées. Ne procédez à une rotation qu'au cours d'une fenêtre de maintenance planifiée.
- **Les jobs d'arrière-plan s'exécutent aux côtés du serveur web.** Le propre worker d'OpenProject s'exécute dans chaque pod avec la file d'attente sur PostgreSQL — pas de Redis.
- **L'autorisation d'hôte contrôle les sondes de santé.** Rails 8 renvoie `400 Invalid host_name` à toute requête dont l'en-tête `Host` n'est pas `OPENPROJECT_HOST__NAME`, y compris les sondes de santé HTTP du kubelet (qui utilisent l'IP du pod). Les sondes de démarrage et de vivacité sont par conséquent TCP ; la sonde de disponibilité (readiness) cible `/health_checks/default`.
- **Premier administrateur.** `rake db:seed` crée `admin` avec le mot de passe généré issu de
  Secret Manager. Sur un site existant, le job `db-migrate` ne remplace le mot de passe que si le
  `admin` / `admin` connu publiquement fonctionne toujours.
- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour OpenProject sont listés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standards.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `openproject` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `OpenProject` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Version (release) d'OpenProject à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `16.6.10`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez (apply). Un tag mobile tel que `16` suit chaque nouvelle version sans test et n'est pas recommandé. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Réplicas minimum (GKE n'a pas de mise à l'échelle à zéro). |
| `max_instance_count` | `5` | Réplicas maximum (limite supérieure HPA). |
| `container_port` | `8080` | Port de liaison par défaut de Puma ; le module exécute `./docker/prod/web` (Puma directement), contournant le proxy Apache de l'image tout-en-un sur le port 80. |
| `container_resources` | `2000m` / `4Gi` | Limites et requêtes de CPU/mémoire. Rails a besoin d'une marge de manœuvre pour les migrations et les workers. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (connexion en boucle). |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image OpenProject dans Artifact Registry avant le déploiement. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (surcharges `OPENPROJECT_*`). Ne définissez pas `SECRET_KEY_BASE` ou `DATABASE_URL` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` (Deployment) | `Deployment` (par défaut) ou `StatefulSet`. |
| `session_affinity` | `ClientIP` | Routage persistant pour les sessions de l'interface utilisateur. |
| `network_tags` | `["nfsserver"]` | Tags réseau des nœuds/pods ; `nfsserver` est requis lorsque `enable_nfs = true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activer les modèles de PVC. Non requis — les pièces jointes utilisent NFS. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage du PVC par pod. |
| `stateful_pvc_mount_path` | `/data` | Chemin de montage du conteneur pour le PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |
| `enable_resource_quota` | `false` | Appliquer un ResourceQuota d'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | _(défini)_ | Quota de mémoire de l'espace de noms — doit utiliser des unités binaires (`4Gi`, `8192Mi`). |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | **TCP**, délai de 30s, fenêtre de 30 × 15s | TCP car Rails Host Authorization `400` les sondes HTTP ; vérifie que Puma écoute. |
| `liveness_probe` | **TCP**, délai de 90 s | TCP pour qu'un Puma sain reste actif (GKE prend en charge la vivacité TCP). |
| `startup_probe_config` | _(défini)_ | Sonde d'infrastructure au niveau d'App_GKE. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser les jobs `db-init` + `db-migrate` intégrés. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Sidecars ou services d'assistance déployés aux côtés d'OpenProject. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Cloud Filestore pour le stockage durable des pièces jointes. |
| `nfs_mount_path` | `/opt/openproject/storage` | Chemin des pièces jointes OpenProject à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Un seau `data` est déclaré par défaut ; étendez la liste si vous en avez besoin de plus. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |
| `delete_untagged_images` | `true` | Supprimer automatiquement les images non taguées. |
| `image_retention_days` | `30` | Jours après lesquels les images sont éligibles à la suppression. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_database_name` | `openproject` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `openproject` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que conserve cette application dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `SECRET_KEY_BASE` : une valeur de contrôle pour les jetons d'API, les liens de calendrier et les codes de secours d'authentification à deux facteurs, de sorte que ceux créés avant cessent de fonctionner avec une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'arrête pas à cause d'elle : avec une autre clé, tout le reste est présent, seule cette partie ne l'est pas. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + un certificat géré (une passerelle [Gateway] dotée d'une IP statique est provisionnée automatiquement). |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google devant OpenProject. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à OpenProject. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `db-migrate`) et du job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica en lecture seule sans son primaire, IAP sans identités autorisées, une charge de travail `Deployment` avec `stateful_pvc_enabled = true`, un entier brut `quota_memory_*`, une valeur hors limites `backup_retention_days`. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `SECRET_KEY_BASE` (auto-généré) | Ne jamais modifier après le premier démarrage | Critique | Le modifier rend toutes les sessions existantes et toutes les colonnes de base de données chiffrées illisibles. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_nfs` | `true` | Critique | La désactivation place les attachements sur le stockage éphémère du pod — ils sont perdus lorsqu'un pod est replanifié. |
| `enable_backup_import` | `false` sauf restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. |
| `startup_probe.type` / `liveness_probe.type` | `TCP` | Élevé | Une sonde HTTP atteint l'autorisation d'hôte Rails (`400 Invalid host_name`, Host = IP du pod) et ne réussit jamais — un pod sain ne devient jamais Ready, ou un pod sain en TCP boucle sur les redémarrages. |
| `enable_cloudsql_volume` | `true` sur GKE | Élevé | Le sidecar Auth Proxy fournit la connexion PostgreSQL de bouclage (loopback) ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `memory_limit` (via `container_resources`) | `4Gi` | Élevé | Migrations et OOM du worker en dessous d'environ 2 GiB. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité de session (stickiness), les sessions de l'interface utilisateur peuvent être routées vers différents pods entre les requêtes. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évacuer tous les pods simultanément pendant la maintenance — avec le système de fichiers réseau `Recreate`, cela entraîne l'interruption du service. |
| `application_version` | `latest` (`16.6.10`) ou un tag exact | Moyen | Version d'OpenProject à exécuter, sous la forme d'un tag exact de son image. `latest` désigne la version testée `16.6.10`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `16` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique d'OpenProject partagée avec la variante Cloud Run est décrite dans **[OpenProject_Common](OpenProject_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : OpenProject sur GKE Autopilot](../labs/OpenProject_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [OpenProject sur Google Cloud Run](OpenProject_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [OpenProject Common — Configuration d'application partagée](OpenProject_Common.md) — la configuration partagée par les deux cibles de déploiement.
