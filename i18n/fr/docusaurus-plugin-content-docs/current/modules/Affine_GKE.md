---
title: "AFFiNE sur GKE Autopilot"
description: "Guide de configuration pour le déploiement d'AFFiNE sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Affine_GKE.md @ 2ea88681 sha256:148e20a320c7 -->

# AFFiNE sur GKE Autopilot {#affine-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Affine_GKE.png" alt="AFFiNE on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

AFFiNE est une base de connaissances open source axée sur la confidentialité qui unifie les documents, les tableaux blancs et les bases de données dans un espace de travail unique — une alternative auto-hébergeable à Notion et Miro. Ce module déploie AFFiNE sur **GKE Autopilot** en tant que surcouche légère reposant sur le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par AFFiNE et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce qu'AFFiNE coûte sur RAD et comment cela se compare {#what-affine-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot d'AFFiNE sur RAD coûte environ 150 $ par mois dans un projet dont vous êtes propriétaire, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 300 crédits (30 $ au prix de la recharge) dans un projet dont vous êtes propriétaire, et de 270 crédits (10 % de moins) dans un projet géré par RAD. GKE convient à AFFiNE lorsqu'il doit rester opérationnel en continu ou s'étendre sur plusieurs pods ; pour un coût minimal, le [module Cloud Run](Affine_CloudRun.md) exécute le même AFFiNE pour environ 181 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de manière ponctuelle (préparation d'une certification, démo, besoin saisonnier), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, de sorte que les quelque 150 $ par mois se réduisent presque à néant. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 150 $ par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données et le serveur de fichiers/cache sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'en ajoute pas une seconde.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Gio | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS / cache (petite VM) | 13,43 $ |
| Cloud NAT et mise en réseau | 5 $ |
| Cloud Storage (compléments, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | 0 $ s'il s'agit de votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ (partagé entre toutes les applications GKE du projet) |
| **Total** | **environ 150 $** |

### Comment cela se compare {#how-it-compares}

- Notion, le concurrent qu'AFFiNE est conçu pour remplacer, facture **8,50 £/membre/mois** sur son forfait Plus et **16,50 £/membre/mois** sur Business — une licence par utilisateur qui augmente avec l'effectif, face au coût d'infrastructure fixe d'AFFiNE ici.
- **RAD exécute le projet open source lui-même, et non l'environnement hébergé d'un éditeur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou par utilisation qui augmente indépendamment de ce que vous consommez réellement.
- **Par rapport à un serveur nu autogéré :** En exécutant vous-même le même logiciel open source, un serveur Hetzner CPX22 (2 vCPU/4 Go, environ 24 $/mois) ou un Droplet DigitalOcean 2 vCPU/4 Go (également 24 $/mois) offre un format similaire ; une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher en termes monétaires purs — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu de nécessiter votre propre travail.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AFFiNE s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà d'un passage à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage ponctuel (préparation d'une certification, démo, besoin saisonnier) que de faire tourner AFFiNE en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen sûr de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet de manière récupérable pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne démonte pas la base de données, les machines virtuelles ou les ressources de calcul une par une — tout le projet s'arrête simplement, et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans les seul délai de 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'AFFiNE écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Toute personne ayant personnalisé le déploiement et souhaitant conserver ce travail doit copier une sauvegarde en dehors (sur Google Drive, ou un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, autrement : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet dont vous êtes propriétaire, ou une fois la période de restauration de 30 jours dépassée : **supprimer le déploiement et le déployer à nouveau lorsque vous en aurez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $) dans votre propre projet, ou 270 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent dès lors qu'AFFiNE resterait par ailleurs inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement — environ 6 jours ou plus dans votre propre projet (4,99 $/jour) ou 2 jours ou plus dans un projet géré par RAD (141 crédits/jour).
- **La majeure partie du coût de fonctionnement provient généralement de l'infrastructure partagée.** La base de données et la machine virtuelle de fichiers ou de cache ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression d'AFFiNE alors qu'une autre application partage le projet n'économise que la partie de calcul propre à AFFiNE.
- **Conservez vos données d'abord.** Tout ce qu'AFFiNE écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde à l'extérieur (sur Google Drive, ou un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient AFFiNE dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute AFFiNE pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarifs de Notion](https://www.notion.com/pricing). Les prix sont susceptibles d'échanger ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

AFFiNE s'exécute sous la forme d'un serveur unique Node.js auto-hébergé. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod de serveur Node.js sur le port 3010, 2 vCPU / 4 Gio par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — le moteur est figé à `POSTGRES_15` |
| Collaboration en temps réel | Redis (co-hébergé sur la machine virtuelle NFS partagée) | Pub/sub pour la synchronisation de documents Yjs et file d'attente de jobs en arrière-plan |
| Persistance des fichiers | Cloud Filestore (NFS) | Les blobs importés persistent sous `/root/.affine/storage`, partagés entre les pods |
| Stockage objets | Cloud Storage | Un bucket `storage` provisionné automatiquement (sauvegardes / stockage auxiliaire) |
| Secrets | Secret Manager | Le mot de passe de base de données généré automatiquement et le mot de passe généré du premier administrateur — la clé de signature propre à AFFiNE réside dans PostgreSQL |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une adresse IP statique réservée ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître au préalable :**

- **PostgreSQL 15 est obligatoire.** `database_type` utilise par défaut `POSTGRES_15` et `Affine_Common` fige le moteur sans exception — aucun autre moteur n'est pris en charge.
- **Cloud SQL est atteint via le sidecar Auth Proxy en boucle locale (loopback), et non par socket.** `enable_cloudsql_volume = true` exécute un sidecar cloud-sql-proxy écoutant sur `127.0.0.1:5432` (le modèle GKE) — c'est différent de la variante Cloud Run, qui monte un socket Unix. Le point d'entrée cloud résout l'hôte de boucle locale et définit `sslmode=disable` pour celui-ci ; une IP privée réelle (Cloud Run) obtient `sslmode=require` à la place.
- **Redis est requis, et non optionnel.** `enable_redis = true` par défaut ; la machine virtuelle NFS partagée co-héberge également Redis, de sorte que la description indique explicitement de conserver `enable_nfs = true` à moins qu'un `redis_host` externe ne soit fourni. Sans Redis, la synchronisation de documents en temps réel et la file d'attente de jobs ne fonctionnent pas.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/root/.affine/storage`) afin que les blobs importés persistent et puissent être partagés entre les pods — et parce qu'il héberge l'instance Redis dont dépend l'application.
- **L'affinité de session est fixée à `ClientIP`** afin que les requêtes d'un client atteignent le même pod.
- **L'administrateur est créé pour vous.** Sur un nouveau site, le job `affine-prepare` crée l'administrateur avec l'adresse e-mail provenant de `admin_email` et un mot de passe généré. Le mot de passe se trouve dans Secret Manager (sortie `admin_password_secret`).
- **La clé de signature réside dans la base de données, et non dans Secret Manager.** AFFiNE génère sa clé de signature / privée pendant l'étape `self-host-predeploy` du job `affine-migrate` et la persiste dans PostgreSQL. Secret Manager conserve deux secrets pour cette application : le mot de passe de la base de données et le mot de passe généré du premier administrateur.
- **La création du schéma s'effectue dans un job d'initialisation, et non au démarrage.** Le job `affine-migrate` exécute `node ./scripts/self-host-predeploy` (migration idempotente + génération de clé) avant le démarrage du conteneur du serveur, de sorte qu'il n'y a pas d'étape d'installation au premier démarrage à attendre lors de l'exécution.

---

**Petites bases de données Redis, partagées.** AFFiNE n'accepte que de petits numéros de base de données Redis, il ne peut donc pas utiliser le bloc propre au site sur le Redis partagé du tenant. Il utilise les premières bases de données, comptées à partir de 0 : cache, données de session, édition en direct et jobs en file d'attente. Deux sites AFFiNE dans un même tenant partagent tous ces éléments. Attribuez au second un Redis qui lui est propre avec `redis_host`.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail AFFiNE {#a-gke-autopilot--the-affine-workload}

Les pods AFFiNE sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Le type de charge de travail se résout via la logique partagée `workload_type`/`stateful_pvc_enabled` (voir [App_GKE](App_GKE.md)) ; par défaut, AFFiNE s'exécute en tant que `Deployment`.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail AFFiNE pour les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Voir [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

AFFiNE stocke toutes les données de l'espace de travail (documents, tableaux blancs, bases de données, utilisateurs) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods l'atteignent par l'intermédiaire du sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée le rôle applicatif et la base de données et accorde les privilèges (ainsi qu'une attribution `cloudsqlsuperuser` au mieux afin que les migrations puissent `CREATE EXTENSION`) ; le job `affine-migrate` exécute ensuite la migration de schéma propre à AFFiNE.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Redis — collaboration en temps réel {#c-redis--real-time-collaboration}

Le pub/sub de synchronisation de documents Yjs d'AFFiNE et la file d'attente de jobs en arrière-plan nécessitent Redis. `enable_redis = true` par défaut ; lorsque `redis_host` est laissé vide, le socle injecte l'adresse IP du serveur NFS partagé (la machine virtuelle NFS co-héberge Redis). Le point d'entrée cloud mappe les variables `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` injectées sur les variables `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASSWORD` d'AFFiNE.

- **Console :** Compute Engine → VM instances (Instances de VM, la machine virtuelle NFS/Redis partagée).
- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i REDIS
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

Voir [App_GKE](App_GKE.md) pour savoir comment la machine virtuelle NFS/Redis partagée est découverte et provisionnée.

### D. Cloud Storage et persistance des fichiers {#d-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (suffixe `storage`) est provisionné automatiquement et le compte de service de la charge de travail se voit accorder l'accès ; il dessert les sauvegardes et le stockage auxiliaire. Parallèlement, les blobs importés par AFFiNE résident sur **NFS (Cloud Filestore)** à `/root/.affine/storage`, partagés entre les pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~affine"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Voir [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés automatiquement pour AFFiNE : le mot de passe de la base de données et le mot de passe du premier administrateur (sortie `admin_password_secret`). Il n'y a pas de secret de signature car AFFiNE persiste sa propre clé de signature dans PostgreSQL. Sur GKE, les secrets sont projetés dans les pods via le pilote Secret Store CSI.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~affine"
  gcloud secrets versions access latest --secret=<database-password-secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée par l'intermédiaire d'une adresse IP Cloud Load Balancing externe (`service_type = LoadBalancer`, `reserve_static_ip = true` pour que l'adresse survive aux redéploiements). Un domaine personnalisé avec un certificat géré par Google peut être activé.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques de GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte facultatifs sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards / Alerting (Tableaux de bord / Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application AFFiNE {#3-affine-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` (`postgres:15-alpine`, délai d'attente de 600 s) crée de manière idempotente le rôle applicatif et la base de données, accorde les privilèges sur la base de données et le schéma `public`, et accorde au mieux les privilèges `cloudsqlsuperuser` afin que les migrations ultérieures puissent `CREATE EXTENSION`. Il signale ensuite le sidecar Cloud SQL Auth Proxy (`POST /quitquitquit`) pour que le pod de job se termine proprement.
- **Migration de schéma dans un job d'initialisation dédié, et non au démarrage.** Le job `affine-migrate` (l'image de l'application AFFiNE construite, 2 Gio de mémoire, délai d'attente de 1 200 s, `max_retries = 3`) s'exécute après `db-init` et exécute la commande `node ./scripts/self-host-predeploy` propre à AFFiNE, qui réalise une migration de schéma idempotente **et génère la clé de signature / privée**, en la persistant dans PostgreSQL. Le conteneur d'exécution ne migre jamais en mode intégré (inline) — au moment où le serveur démarre, le schéma et la clé existent déjà.
- **Premier administrateur.** Un nouveau site AFFiNE ne comporte aucun utilisateur. Avant que le site ne soit public, le job `affine-prepare` (l'image de l'application AFFiNE construite, s'exécute après `affine-migrate`) crée l'administrateur avec l'adresse e-mail provenant de `admin_email` et un mot de passe généré. Le mot de passe se trouve dans Secret Manager (sortie `admin_password_secret`). Connectez-vous avec les deux, puis modifiez le mot de passe. Sur un site qui comporte déjà des utilisateurs, le job ne modifie rien.
- **Pas de démarrage sans utilisateurs.** À chaque démarrage, le site refuse de s'exécuter tant qu'il n'a pas d'utilisateurs ; redéployez pour que `affine-prepare` crée l'administrateur. Si la base de données contient des espaces de travail mais aucun utilisateur, rien n'est modifié et le site ne démarre pas : restaurez la base de données à partir d'une sauvegarde.
- **La connexion à la base de données s'effectue en TCP sur boucle locale (loopback) via le sidecar Auth Proxy, et non par socket.** Le point d'entrée cloud (`cloud-entrypoint.sh`) assemble `DATABASE_URL` à partir des variables `DB_*` injectées ; sur GKE, l'hôte résolu est `127.0.0.1` (le sidecar proxy) de sorte qu'il utilise `sslmode=disable`. Il mappe également `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` sur `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASSWORD` d'AFFiNE, et définit par défaut `AFFINE_SERVER_EXTERNAL_URL` sur l'URL de service injectée par la plateforme afin que les liens d'invitation et de partage se résolvent correctement.
- **Chemin de santé.** La sonde de démarrage (startup probe) est **HTTP** `GET /` ; les sondes de vivacité (liveness) et de disponibilité (readiness) utilisent `GET /info`, l'end point d'informations du serveur AFFiNE. Le chemin de vivacité doit renvoyer un code 200 littéral car App_GKE le répercute dans la vérification de santé de la Gateway — les redirections (302) `/` sont acceptées par kubelet mais traitées comme non saines par l'équilibreur de charge, ce qui ferait renvoyer une erreur 503 par la Gateway. Sonde de démarrage : délai initial de 60 s, période de 15 s, seuil d'échec de 30 (jusqu'à environ 510 s à compter du démarrage du conteneur). Vivacité : délai initial de 60 s, période de 30 s, seuil d'échec de 3. Étant donné que la migration s'exécute dans le job `affine-migrate` séparé, la fenêtre de démarrage couvre principalement le chargement du bundle Node.js et l'établissement de la connexion Redis/PostgreSQL, et non la création du schéma.
- **L'indexeur de texte intégral est désactivé.** `AFFINE_INDEXER_ENABLED = "false"` car l'indexeur requiert un backend de recherche basé sur pgvector qui n'est pas provisionné par ce module ; le serveur démarre sur un ensemble PostgreSQL + Redis standard.
- **Inspecter les jobs d'initialisation et la configuration en cours d'exécution :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<affine-migrate-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DATABASE_URL|REDIS_SERVER|AFFINE_SERVER'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour AFFiNE sont répertoriés ; tous les autres paramètres d'entrée sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `affine` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `0.27.5` | Version exacte d'AFFiNE ; `latest` désigne la version testée `0.27.5`. Pour passer à une version plus récente, définissez son numéro exact et testez-la d'abord sur une copie. Modifiez cette valeur pour déclencher un nouveau build d'image. |
| `admin_email` | `admin@example.com` | Adresse e-mail de connexion du premier administrateur, qui est créé avec un mot de passe généré (sortie `admin_password_secret`). Définissez-la sur votre propre adresse. Utilisé uniquement sur un nouveau site. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | AFFiNE est toujours une image personnalisée légère construite au-dessus de l'image amont afin que le point d'entrée cloud puisse s'exécuter. |
| `container_port` | `3010` | Port du serveur auto-hébergé d'AFFiNE. |
| `container_resources.cpu_limit` | `2000m` | 2 vCPU par défaut. |
| `container_resources.memory_limit` | `4Gi` | 4 Gio par défaut. |
| `min_instance_count` | `1` | Nombre minimal de réplicas de pod. |
| `max_instance_count` | `5` | Nombre maximal de réplicas de pod. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy en boucle locale (`127.0.0.1:5432`) — requis sur GKE. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Chemin du socket Unix Auth Proxy (utilisé pour l'end point metadata/quitquitquit, et non pour la connexion à la base de données elle-même). |
| `enable_image_mirroring` | `true` | Toujours vrai — l'image de base est mise en miroir depuis Docker Hub / GHCR vers Artifact Registry. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Adresse IP externe pour l'interface utilisateur d'AFFiNE. |
| `workload_type` | `null` → `Deployment` | Deployment par défaut. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky routing) pour qu'un client atteigne le même pod. |
| `network_tags` | `["nfsserver"]` | Appliqué aux nœuds/pods ; correspond au tag de pare-feu de la machine virtuelle NFS/Redis partagée. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Conserver à vrai — la machine virtuelle NFS partagée co-héberge également l'instance Redis requise par AFFiNE ; la désactiver supprime à la fois la persistance des blobs et Redis, à moins qu'un `redis_host` externe ne soit fourni. |
| `nfs_mount_path` | `/root/.affine/storage` | Emplacement où AFFiNE stocke les blobs importés. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis pour la production — la synchronisation en temps réel Yjs et la file d'attente de jobs s'exécutent via Redis. |
| `redis_host` | `""` | Laisser vide pour utiliser l'adresse IP du serveur NFS partagé. |
| `redis_port` | `6379` | Port TCP Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis, si requis. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | AFFiNE nécessite PostgreSQL 15+ ; les autres moteurs sont rejetés par la couche commune (Common). |
| `application_database_name` | `affine` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `affine` | Utilisateur de base de données applicatif ; mot de passe généré automatiquement dans Secret Manager. |

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Adresse IP externe stable d'un redéploiement à l'autre. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Toutes les autres entrées suivent le comportement standard de [App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à AFFiNE. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur. |
| `database_host` / `database_port` | End point de base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `affine-migrate`, `affine-prepare`) et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | État de la journalisation d'audit et de CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — un paramètre `StatefulSet` imposé en même temps qu'un paramètre sans état, IAP sans identités autorisées, `quota_memory_*` indiqué sous forme d'entiers bruts, des valeurs hors limites `container_port`/`backup_retention_days`. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | La sélection d'un moteur autre que PostgreSQL rompt `self-host-predeploy` et toutes les requêtes. |
| `application_database_name` / `application_database_user` | Défini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et isole toutes les données. |
| `enable_redis` | `true` | Critique | La synchronisation de documents en temps réel et la file d'attente de jobs d'AFFiNE dépendent de Redis ; la désactiver sans alternative interrompt la collaboration et les jobs en arrière-plan. |
| `enable_nfs` | `true` (à moins qu'un `redis_host` externe ne soit fourni) | Critique | La machine virtuelle NFS partagée co-héberge également Redis — désactiver NFS sans Redis externe supprime silencieusement la connexion Redis d'AFFiNE également, et pas seulement la persistance des blobs. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:5432` est requis pour la connectivité à la base de données sur GKE. |
| `container_resources.memory_limit` | `4Gi` | Élevé | Le job d'initialisation `affine-migrate` à lui seul demande 2 Gio ; sous-dimensionner le conteneur du serveur expose à un risque d'OOM sous la charge de collaboration en temps réel. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les requêtes rebondissent entre les pods et perturbent les sessions en temps réel basées sur WebSocket. |
| `AFFINE_SERVER_EXTERNAL_URL` (défini automatiquement) | URL de service de la plateforme | Moyen | En cas de modification incorrecte via `environment_variables`, les liens d'invitation et de partage se résolvent vers le mauvais hôte. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `AFFINE_INDEXER_ENABLED` (fixé à `false`) | Laisser tel quel à moins qu'une base de données vectorielle ne soit connectée | Faible | L'activer sans backend adossé à pgvector perturbe l'indexeur de texte intégral. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'adresse IP externe peut changer d'un redéploiement à l'autre, rompant le DNS et `AFFINE_SERVER_EXTERNAL_URL`. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |
| `admin_email` | votre propre adresse | Faible | La valeur par défaut est une adresse de substitution. Le premier administrateur se connecte avec cette adresse et le mot de passe généré ; modifiez le mot de passe après la première connexion. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à AFFiNE partagée avec la variante Cloud Run est décrite dans **[Affine_Common](Affine_Common.md)**.

<!-- related-guides -->

<!-- translated-from: docs/modules/Affine_GKE.md @ 613df1ea7ef2aa645f7c320d912f20539c29012f sha256:776e01a8848a60965c717fb117b44585c57b7f14b62dbdcaae5460a8c2fbebe0 -->

## Related guides {#related-guides}

- [Lab pratique : AFFiNE sur GKE Autopilot](../labs/Affine_GKE.md) — déployez-le pas à pas, avec les écrans de la console et les commandes à chaque étape.
- [AFFiNE sur Google Cloud Run](Affine_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [AFFiNE Common — Shared Application Configuration](Affine_Common.md) — la configuration partagée par les deux cibles de déploiement.
