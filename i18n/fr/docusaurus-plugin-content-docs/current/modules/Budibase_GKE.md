---
title: "Budibase sur GKE Autopilot"
description: "Référence de configuration pour déployer Budibase sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Budibase_GKE.md @ 2ea88681 sha256:2fb8d6fcdb22 -->

# Budibase sur GKE Autopilot {#budibase-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Budibase_GKE.png" alt="Budibase on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Budibase est une plateforme open source low-code pour créer des outils internes, des applications métier et des workflows reposant sur vos données. Ce module déploie Budibase sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Budibase, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, consultez le [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Budibase sur RAD et comment cela se compare {#what-budibase-costs-on-rad-and-how-that-compares}

**Budibase sur le module GKE Autopilot de RAD coûte environ 85 $US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Budibase est open source. Dans un projet géré par RAD, le même déploiement est facturé à hauteur de **91 crédits par jour** (environ 2 730 par mois, soit environ 273 $US au prix des recharges). Vous pouvez aussi consulter le [guide Cloud Run](Budibase_CloudRun.md) pour découvrir l'option la plus économique. Si vous n'avez besoin de Budibase que de temps en temps (études, démo, projet de courte durée), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Faites une pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Budibase est open source, il n'y a donc pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11 $US au prix de la recharge) | 99 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils continuent d'être facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **85 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé en crédits à l'heure ; RAD affiche **91 crédits par jour**, soit environ 2 730 par mois (environ 273 $US au prix des recharges ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

**Pourquoi les deux colonnes diffèrent.** Le montant pour un projet géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $US par mois) et le socle partagé du projet. Dans votre propre projet, le niveau gratuit (free tier) de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que suppose le chiffre estimé pour votre propre projet. Ce montant est estimé à partir des prix publics de Google, car l'historique GKE géré par RAD est encore insuffisant pour le mesurer ; la confirmation de déploiement ne l'indique donc pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Gio | 79,35 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total (hors frais de cluster GKE partagés)** | **environ 85 $US** |

Ces prix sont les mêmes dans la région africa-south1 (Johannesburg).

- **GKE Autopilot ne passe pas à zéro.** Au moins un pod tourne en permanence, le coût ci-dessus s'applique donc que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comment cela se compare {#how-it-compares}

L'équipe de Budibase propose sa propre offre hébergée **Budibase Cloud** :

| Formule | Par mois | Remarques |
|---|---|---|
| Pro | 19 $US | Formule cloud d'entrée de gamme |
| Premium | 49 $US | Plus de créateurs, crédits IA, rétention des logs |
| Business | 299 $US | Limites plus élevées, plus d'espaces de travail |
| Enterprise | Sur mesure | Contactez l'équipe commerciale |

Budibase Cloud facture par palier de formule (créateurs, crédits IA, espaces de travail) et non selon les ressources de calcul réellement consommées par l'application. Ce n'est donc pas une comparaison directe avec le tableau ci-dessus — c'est l'alternative officielle si vous préférez ne gérer aucune infrastructure. Le module de RAD fait tourner le même Budibase open source sur une infrastructure visible qui évolue avec votre propre usage plutôt que selon les limites de sièges ou de créateurs d'une formule.

### Faites une pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Budibase s'exécute dans **un projet géré par RAD**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — commence par dissocier sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette période. Contrairement à la suppression d'un seul module, cela ne supprime pas un à un Cloud SQL, les machines virtuelles ou les ressources de calcul : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après restauration. Il ne faut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Une restauration est une vérification, pas un re-build.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis d'exécuter **Update** (Mettre à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cette mise à jour retrouve les mêmes ressources déjà présentes, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Les prérequis.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans un délai de 30 jours (passé ce délai, Google le supprime définitivement) et respecter à nouveau le seuil d'admission du palier (les 100 crédits du palier sandbox suffisent pour la plupart des usages d'étude ou de démo). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logicielle Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression s'il s'y trouve des éléments à conserver ; pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payez uniquement lorsque vous l'utilisez, autrement : supprimez et redéployez {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une période de 30 jours de restauration dépassée, la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $US) au prix des recharges. La suppression ne fait faire des économies que si Budibase doit rester inutilisé pendant **3 jours ou plus** — dans votre propre projet, cela représente environ 2,84 $US par jour, et dans un projet géré par RAD, cela représente 91 crédits par jour.
- La majeure partie du coût d'exécution provient généralement de la base de données et/ou de la machine virtuelle ou du cluster de fichiers/cache partagés. Ceux-ci ne s'arrêtent que lorsque plus aucune autre application du projet ne les utilise. Supprimer Budibase alors qu'une autre application partage le projet ne permet donc d'économiser que la partie calcul propre à Budibase.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui. Copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation).** Un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour son compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (pour les sociétés de conseil).** Un partenaire exécute l'application pour un client à partir d'un portefeuille (wallet) cloisonné qu'il alimente, et règle ses comptes directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde concernant le bucket de sauvegarde ; [Tarifs de Budibase Cloud](https://budibase.com/pricing/) ; les prix sont sujets à modification, veuillez vérifier chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

Budibase s'exécute sous la forme d'un pod unique **tout-en-un** (all-in-one). L'image officielle `budibase/budibase` regroupe **CouchDB + MinIO + Redis** ainsi que les applications, le worker et le proxy de Budibase, et sert le trafic HTTP sur le **port 80** — il n'y a pas de base de données externe gérée. Tout l'état résidant sur `/data`, la variante GKE s'exécute en tant que **StatefulSet** avec un PVC de type block monté sur `/data`. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Pod unique tout-en-un, 2 vCPU / 4 Gio par défaut ; s'exécute avec **un seul** réplica (min = max = 1) |
| État persistant | Persistent Disk (PVC de type block) | `stateful_pvc_enabled = true` → StatefulSet avec un PVC de 20 Gio monté sur `/data` |
| Base de données | Aucune (CouchDB intégré) | `database_type = "NONE"` — CouchDB, MinIO et Redis s'exécutent tous à l'intérieur du pod |
| Stockage d'objets | Cloud Storage | Un bucket de données provisionné automatiquement ; le magasin d'assets propre à Budibase est le MinIO intégré |
| Cache & file d'attente | Redis intégré | S'exécute à l'intérieur du pod sur l'interface de boucle locale (loopback) ; `enable_redis` est désactivé par défaut |
| Secrets | Secret Manager | Sept identifiants internes générés automatiquement et le mot de passe généré du premier administrateur, injectés en tant que variables d'environnement de secrets de service |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe par défaut ; nom de domaine personnalisé optionnel + certificat managé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **StatefulSet avec un PVC de type block sur `/data`.** `stateful_pvc_enabled = true` (par défaut), qui résout automatiquement `workload_type` en `StatefulSet`. Tous les documents CouchDB et objets MinIO sont persistés sur un PVC de 20 Gio `standard-rwo` monté sur `/data`, de sorte que les données survivent aux redémarrages de pods et aux redéploiements.
- **S'exécute avec un réplica unique.** `min_instance_count = 1` et `max_instance_count = 1`. Le pod tout-en-un conserve tout son état sur son propre PVC, de sorte que plusieurs répliques ne pourraient pas partager les données (problème de « split-brain »).
- **Sept identifiants internes sont générés automatiquement** et stockés dans Secret Manager (`INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD`). Ils ne doivent jamais être pivotés après le premier démarrage — les données sur `/data` sont chiffrées avec ces clés et deviendraient illisibles en cas de modification.
- **L'administrateur existe avant que le site ne soit ouvert.** Un nouveau site démarre avec l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`), afin qu'aucun visiteur ne puisse s'en emparer. Un site configuré au préalable conserve ses comptes ; pour celui-ci, ce secret n'est pas utilisé.
- **Le port 80 est fixe.** Le proxy nginx de l'image tout-en-un dessert l'ensemble de l'application sur le port 80, de sorte que `container_port` et les sondes du pod sont épinglés sur le port 80.
- **Pas de base de données externe ni de job `db-init`.** Budibase s'autoprovisionne sur CouchDB et MinIO lors du premier démarrage ; `database_type` a pour valeur par défaut `NONE`.
- **LoadBalancer externe par défaut.** `service_type = "LoadBalancer"` expose une IP externe ; une IP statique et un domaine personnalisé peuvent être ajoutés par-dessus.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [sorties du déploiement](#5-outputs).

### A. GKE Autopilot — la charge de travail Budibase {#a-gke-autopilot--the-budibase-workload}

Budibase s'exécute sous la forme d'un pod **StatefulSet** sur Autopilot, qui facture le processeur (CPU) et la mémoire demandés par le pod. Comme il conserve tout son état sur son PVC, il s'exécute avec un réplica unique.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Budibase pour afficher le pod, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get statefulset,pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Persistent state (block PVC on `/data`) {#b-persistent-state-block-pvc-on-data}

Tout l'état de Budibase — le magasin de documents CouchDB intégré et le magasin d'objets MinIO — est persisté sur un **Persistent Disk de type block** provisionné via le modèle de PVC du StatefulSet (`stateful_pvc_size = 20Gi`, `stateful_pvc_storage_class = standard-rwo`) et monté sur `/data`. C'est ce qui fait de GKE la plateforme durable pour Budibase.

- **Console :** Kubernetes Engine → Storage (Stockage) → Persistent Volume Claims ; Compute Engine → Disks (Disques).
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  # Confirm the /data mount inside the pod:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- df -h /data
  ```

### C. Data store (bundled CouchDB + MinIO) {#c-data-store-bundled-couchdb--minio}

Il n'y a **pas d'instance Cloud SQL** — `database_type = "NONE"`. CouchDB et MinIO s'exécutent **à l'intérieur du pod** et persistent sur le PVC `/data`. Inspectez-les via le pod plutôt que via une console de base de données gérée :

- **CLI :**
  ```bash
  # Confirm database_type=NONE and the bundled-service env in the running pod:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -Ei 'couch|minio|redis'
  ```

### D. Cloud Storage {#d-cloud-storage}

Un bucket **Cloud Storage** dédié (avec le suffixe de nom `storage`) est provisionné automatiquement. Le propre magasin d'assets/pièces jointes de Budibase est le MinIO intégré sur `/data` ; ce bucket GCS est disponible pour une intégration de stockage au niveau du socle.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Redis (bundled) {#e-redis-bundled}

Redis s'exécute **à l'intérieur du pod** sur l'interface de boucle locale (loopback), authentifié par le mot de passe `REDIS_PASSWORD` généré automatiquement. `enable_redis` est **désactivé par défaut** — n'activez pas de Redis externe à moins de vouloir externaliser délibérément le cache.

- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -i redis
  ```

### F. Secret Manager {#f-secret-manager}

Sept identifiants internes sont générés automatiquement et stockés dans Secret Manager, puis injectés en tant que variables d'environnement de secrets de service : `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` et `COUCH_DB_PASSWORD`. Ils ne doivent jamais être pivotés après le premier démarrage. Un huitième secret, nommé par la sortie `admin_password_secret`, contient le mot de passe du premier administrateur ; Budibase ne l'utilise que tant qu'il n'a aucun utilisateur.

- **Console :** Security (Sécurité) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~budibase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration Secret Store CSI et [Budibase_Common](Budibase_Common.md) pour savoir ce que protège chaque secret.

### G. Réseau et entrée {#g-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe de Cloud Load Balancing (`service_type = "LoadBalancer"`). Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse survive aux redéploiements.

- **Console :** Network services (Services réseau) → Load balancing (Équilibrage de charge) ; VPC network (Réseau VPC) → IP addresses (Adresses IP).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

La sortie standard (stdout/stderr) du pod est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer (Explorateur de journaux) ; Monitoring → Dashboards (Tableaux de bord) / Alerting (Alertes).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Budibase {#3-budibase-application-behaviour}

- **Pas d'amorçage de base de données externe.** Avec `database_type = "NONE"`, il n'y a pas de job `db-init`. Budibase s'autoprovisionne sur ses instances intégrées CouchDB et MinIO lors du premier démarrage à l'intérieur du pod. Seules les valeurs `initialization_jobs` fournies par l'utilisateur sont prises en compte.
- **L'état persiste sur le PVC `/data`.** Les documents CouchDB et les objets MinIO sont écrits sur le PVC de type block monté sur `/data`, de sorte que les données survivent aux redémarrages de pods, aux replanifications et aux mises à niveau de version. Dimensionnez généreusement le PVC (valeur par défaut `stateful_pvc_size = 20Gi`) — il grandit au rythme des données de l'application et des pièces jointes.
- **Les identifiants internes sont immuables après le premier démarrage.** Les sept secrets générés chiffrent les données sur `/data`. Modifier `API_ENCRYPTION_KEY` corrompt toutes les données stockées chiffrées ; modifier `JWT_SECRET` invalide toutes les sessions ; modifier les identifiants MinIO ou CouchDB rompt l'accès aux magasins d'objets/de documents sur le PVC. Ne procédez au pivotement que lors d'une réinitialisation planifiée.
- **Première connexion.** Il n'y a pas d'écran de configuration à compléter. Ouvrez l'URL du service, connectez-vous avec `admin_email` et le mot de passe du secret nommé par la sortie `admin_password_secret`, puis modifiez le mot de passe. Un mot de passe modifié dans Budibase n'est pas réécrit dans Secret Manager.
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) cible `/` ; la sonde de vivacité (liveness probe) — qui est également répercutée dans la vérification de santé de la Gateway — cible `/builder`, car `/` répond par une redirection et la vérification de backend du répartiteur de charge (load balancer) nécessite un littéral `200`. `/builder` est servi par le même amont (upstream) que le trafic des vrais utilisateurs (contrairement à `/health`, qui répond depuis le processus worker même lorsque le serveur d'application est hors service). Prévoyez jusqu'à environ 8 à 9 minutes lors du premier démarrage (la sonde de démarrage utilise un délai initial de 60 secondes suivi d'une fenêtre de 30 tentatives espacées d'une période de 15 secondes) — le pod doit lancer CouchDB, MinIO, Redis et la couche application.
- **StatefulSet à réplica unique.** Conservez `min_instance_count = max_instance_count = 1` ; le magasin de données est lié à un seul PVC et ne peut pas être partagé entre plusieurs répliques.
- **Vérifier la charge de travail en cours d'exécution :**
  ```bash
  kubectl get statefulset,pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- curl -s -o /dev/null -w '%{http_code}' localhost:80/
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Budibase sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `budibase` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `3.39.29` | Version de Budibase à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v4.6.0`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site n'a pas d'utilisateur. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_port` | `80` | Le proxy nginx de l'image tout-en-un dessert l'ensemble de l'application sur le port 80 — le port conteneur (container_port) et les sondes doivent être sur le port 80. |
| `container_resources` | `2000m` / `4Gi` | CPU et mémoire par pod ; le trio CouchDB/MinIO/Redis intégré + la couche application nécessitent une mémoire généreuse. |
| `min_instance_count` | `1` | Maintenir à 1 — le magasin de données est lié à un PVC unique. |
| `max_instance_count` | `1` | Maintenir à 1 — les répliques ne partageraient pas `/data`. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Expose une adresse IP externe pour l'interface utilisateur. |
| `workload_type` | `null` → `StatefulSet` | Résout automatiquement en `StatefulSet` car `stateful_pvc_enabled = true`. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Doit rester à true.** Budibase conserve tout son état sur `/data` ; un PVC de type block y est monté. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod ; augmente avec les données de l'application et les pièces jointes — dimensionnez généreusement. |
| `stateful_pvc_mount_path` | `/data` | Emplacement où le PVC est monté — répertoire de données CouchDB + MinIO de Budibase. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass de type block pour le PVC. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache et file d'attente Redis {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Redis s'exécute à l'intérieur du pod ; laissez désactivé sauf si vous externalisez le cache. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Utilisé uniquement si un Redis externe est activé. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Budibase intègre son propre CouchDB ; aucune base de données externe gérée n'est provisionnée. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

**Clés après une restauration.** Une partie de ce que conserve cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `API_ENCRYPTION_KEY` : les clés API des utilisateurs et les autres valeurs que Budibase stocke sous forme chiffrée. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte (fingerprint) de celle-ci, et une restauration dans un site possédant une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez cette valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { API_ENCRYPTION_KEY = "..." }`. Une clé est créée uniquement lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | Adresse ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Correspondance des adresses ClusterIP pour les services spécifiques à un stage. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Budibase. |
| `database_instance_name` / `database_name` / `database_user` | Renseigné uniquement si une base de données gérée est utilisée ; vide pour Budibase (`database_type = NONE`). |
| `database_password_secret` / `database_host` / `database_port` | Secret / point de terminaison / port de la base de données (inutilisé pour Budibase). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de surveillance (monitoring) et canaux. |
| `initialization_jobs` / `db_import_job` | Noms de tout job de configuration fourni par l'utilisateur et de tout job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit (audit logging) et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au plan de déploiement (plan-time).** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* lors de la phase de plan — un paramètre `workload_type = "Deployment"` associé à `stateful_pvc_enabled = true`, `quota_memory_*` sans suffixe d'unité binaire, une valeur hors limites pour `container_port`, un paramètre `database_type` qui ne correspond pas à une extension activée, un paramètre hors limites `redis_port`/`backup_retention_days`. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont ainsi détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critique | S'il est désactivé, Budibase n'a pas de stockage persistant `/data` — tout l'état CouchDB + MinIO est perdu lors de tout redémarrage ou replanification de pod. |
| `API_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Le pivoter corrompt toutes les données stockées chiffrées — elles ne peuvent plus être déchiffrées. |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `COUCH_DB_PASSWORD` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Le pivoter rompt l'accès aux magasins d'objets/de documents intégrés sur le PVC `/data`. |
| `max_instance_count` | `1` | Critique | Plusieurs répliques ne peuvent pas partager l'unique PVC `/data` — risque de « split-brain » et de perte de données. |
| `JWT_SECRET` (généré automatiquement) | Uniquement pivoter lors d'une fenêtre de maintenance | Élevé | Le pivoter invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate. |
| `workload_type` | `null` (auto → StatefulSet) | Élevé | Forcer `Deployment` avec `stateful_pvc_enabled = true` fait échouer le plan ; un Deployment ne peut pas modéliser de PVCs par pod. |
| `container_port` | `80` | Élevé | Le proxy nginx dessert l'application sur le port 80 ; tout autre port fait échouer les sondes et le pod ne devient jamais Ready. |
| `database_type` | `NONE` | Élevé | Sélectionner un moteur externe provisionne une instance Cloud SQL inutilisée ; Budibase ne s'y connecte jamais. |
| `memory_limit` | `4Gi` | Élevé | Exécuter CouchDB + MinIO + Redis + la couche application avec moins de ~2 Gio entraîne des arrêts dus à un manque de mémoire (OOM kills) au démarrage. |
| `stateful_pvc_size` | `20Gi`+ | Moyen | Sous-dimensionner risque de saturer le PVC à mesure que les données applicatives et les pièces jointes augmentent, bloquant les écritures CouchDB/MinIO. |
| Premier administrateur | Se connecter en tant que `admin_email` et modifier le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Budibase. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pods dans l'espace de noms. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Budibase partagée avec la variante Cloud Run est décrite dans **[Budibase_Common](Budibase_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : Budibase sur GKE Autopilot](../labs/Budibase_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Budibase sur Google Cloud Run](Budibase_CloudRun.md) — n'est plus proposé pour les nouveaux sites, car Cloud Run efface les données de Budibase. La page explique comment migrer un site existant vers cette cible.
- [Budibase Common — Shared Application Configuration](Budibase_Common.md) — la configuration partagée par les deux cibles de déploiement.
