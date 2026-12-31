---
title: "AnythingLLM sur GKE Autopilot"
description: "Référence de configuration pour le déploiement d'AnythingLLM sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/AnythingLLM_GKE.md @ 3ab7d334 sha256:fb5f3ac9fdef -->

# AnythingLLM sur GKE Autopilot {#anythingllm-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/AnythingLLM_GKE.png" alt="AnythingLLM on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

AnythingLLM est un espace de travail d'IA privé et une plateforme de génération augmentée par récupération (RAG) qui permet aux équipes de dialoguer avec des documents, de se connecter à n'importe quel fournisseur de LLM (OpenAI, Anthropic, Ollama, etc.) et de créer des assistants de connaissances dopés à l'IA, sans envoyer de données à des services tiers. Ce module déploie AnythingLLM sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par AnythingLLM et sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte AnythingLLM sur RAD, et comment cela se compare {#what-anythingllm-costs-on-rad-and-how-that-compares}

**Le module GKE Autopilot d'AnythingLLM sur RAD coûte environ 150 $ US par mois dans un projet que vous possédez, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 175 crédits (17,50 $ US au prix de la recharge) dans un projet que vous possédez, et 157,5 crédits (10 % de moins) dans un projet géré par RAD. GKE convient à AnythingLLM qui doit rester opérationnel en continu ou s'adapter à plusieurs pods ; pour le coût le plus bas, le [module Cloud Run](AnythingLLM_CloudRun.md) exécute le même AnythingLLM pour environ 102 $ US par mois. Les chiffres sont ceux du 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, un besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que les quelque 150 $ US par mois deviennent presque rien. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ 150 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **142 crédits par jour**, environ 4 260 par mois (environ 426 $ US au prix de la recharge ; estimé à partir des prix catalogue de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge unique, et moins avec un plan mensuel. Dans un projet géré par RAD, la base de données et le serveur de fichiers/cache sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'en ajoute pas une deuxième.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 Gio | 79,35 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | 0 $ US si c'est votre seul cluster Autopilot/zonal sur le compte de facturation, sinon environ 73 $ US (partagés entre toutes les applications GKE du projet) |
| **Total** | **environ 150 $ US** |

### Comment cela se compare {#how-it-compares}

- L'offre Cloud hébergée d'AnythingLLM — le même logiciel, géré par son créateur — coûte **50 $/mois** (Basic, une instance privée) ou **99 $/mois** (Pro, ressources prioritaires et SLA de support). RAD exécute l'application open source identique sur une infrastructure que vous ou RAD contrôlez, plutôt que sur une location partagée d'un tiers.
- **RAD exécute le projet open source lui-même, et non une location hébergée par un fournisseur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par siège ou par utilisation qui augmente indépendamment de ce que vous utilisez réellement.
- **Par rapport à un serveur auto-géré nu :** Exécuter le même logiciel open source vous-même, un Hetzner CPX22 (2 vCPU/4 Go, environ 24 $/mois) ou un DigitalOcean 2 vCPU/4 Go Droplet (également 24 $/mois) est à peu près la même chose ; un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher que cela en termes monétaires — la différence est la base de données gérée, Secret Manager et la surveillance qui viennent avec le module au lieu d'être votre propre travail.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AnythingLLM s'exécute dans **un projet géré par RAD**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'intégralité du projet et le restaurer dans un délai de 30 jours pour un coût proche de zéro.** Cela convient beaucoup mieux à un usage occasionnel — révision d'une certification, démonstration, besoin saisonnier — que de faire tourner AnythingLLM en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer le projet, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : le projet est conservé, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette période. Contrairement à la suppression d'un seul module, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une — tout le projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattachera son compte de facturation, puis vous invite à lancer un **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet pour lequel RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est admise de la même manière que la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox, que la plupart des utilisateurs utilisent pour leurs études et leurs démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune importante : les sauvegardes ne survivent pas.** Tout ce qu'AnythingLLM écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme acquis une fois que vous supprimez le projet, même si le projet lui-même peut être récupéré pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

C'est la solution de repli pour un projet que vous possédez, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée : **supprimez le déploiement, et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 175 crédits (17,50 $ US) dans votre propre projet, ou 157,5 crédits dans un projet géré par RAD, car RAD reconstruit les ressources à partir de zéro. La suppression permet d'économiser de l'argent une fois qu'AnythingLLM resterait inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 4 jours ou plus dans votre propre projet (4,99 $ US/jour) ou 2 jours ou plus dans un projet géré par RAD (142 crédits/jour).
- **La majeure partie du coût d'exécution est généralement l'infrastructure partagée.** La base de données et la VM de fichier ou de cache ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression d'AnythingLLM alors qu'une autre application partage le projet n'économise que la partie calcul d'AnythingLLM.
- **Conservez vos données en premier.** Tout ce qu'AnythingLLM écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous.** Vous saisissez à nouveau les paramètres lorsque vous redéployez.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose d'AnythingLLM dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute AnythingLLM pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [Tarification AnythingLLM Cloud](https://anythingllm.com/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

AnythingLLM s'exécute comme une charge de travail d'IA Node.js. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Node.js, 2 vCPU / 4 Gio par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — AnythingLLM utilise Prisma ORM et ne prend pas en charge MySQL |
| Stockage d'objets | Cloud Storage | Bucket de documents `anythingllm-docs` auto-provisionné ; buckets supplémentaires facultatifs |
| Volumes persistants | PVC Kubernetes (StatefulSet) | Facultatif — PVC de 20 Gio par pod à `/app/server/storage` lorsque `stateful_pvc_enabled = true` |
| Fichiers partagés | Filestore (NFS) | Activé par défaut (`enable_nfs = true`) — `STORAGE_DIR` pointe vers le montage NFS afin que l'index vectoriel LanceDB survive aux redémarrages/redéploiements de pods |
| Secrets | Secret Manager | Quatre secrets d'application auto-générés (`JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY`, `SIG_SALT`) plus le mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |
| Cache | Redis | Désactivé par défaut ; facultatif pour les charges de travail de session ou de cache |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** L'ORM Prisma d'AnythingLLM nécessite PostgreSQL. Ne définissez pas `database_type` sur une variante MySQL ou SQL Server.
- **Quatre secrets d'application sont auto-générés.** `JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY` et `SIG_SALT` sont créés dans Secret Manager lors du premier déploiement ; vous ne les définissez jamais en texte clair.
- **`min_instance_count = 1` est recommandé** pour maintenir AnythingLLM actif et éviter les démarrages à froid lors des opérations de chat et d'intégration de documents IA.
- **Le stockage doit être persistant.** Tous les documents de l'espace de travail, les index vectoriels et les données de conversation sont écrits sous `STORAGE_DIR`. AnythingLLM y conserve son index vectoriel LanceDB, qui réside sur le disque éphémère du pod sans NFS — la base de connaissances est donc silencieusement effacée à chaque redémarrage/redéploiement de pod. `enable_nfs = true` par défaut pointe `STORAGE_DIR` vers le montage NFS afin que les vecteurs survivent ; `stateful_pvc_enabled = true` (désactivé par défaut) est un chemin de persistance alternatif pour un seul pod à `/app/server/storage`.
- **Redis est désactivé par défaut.** Il n'est pas requis pour les fonctionnalités principales d'AnythingLLM. Activez-le uniquement si votre déploiement nécessite une couche de cache partagée.
- **`stateful_pvc_enabled = true` sélectionne automatiquement `StatefulSet`** et monte un PVC de 20 Gio à `/app/server/storage` avec `fsGroup = 1000` pour correspondre à l'utilisateur du conteneur AnythingLLM.
- **La variable d'environnement `GOOGLE_CLOUD_STORAGE_BUCKET_NAME` est définie automatiquement** à partir du bucket GCS `anythingllm-docs` provisionné.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail AnythingLLM {#a-gke-autopilot--the-anythingllm-workload}

Les pods AnythingLLM sont planifiés sur Autopilot, qui facture le CPU/la mémoire que les pods demandent réellement. L'autoscaling horizontal des pods dimensionne le déploiement entre le nombre minimum et maximum de réplicas. Les opérations d'intégration et d'inférence d'IA nécessitent au moins 2 vCPU et 4 Gio de RAM.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge de travail AnythingLLM pour voir les pods, les révisions et les événements. Kubernetes Engine → Services et Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot, de la mise à l'échelle et du type de charge de travail (Deployment vs StatefulSet).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

AnythingLLM stocke toutes les métadonnées d'espace de travail, les comptes d'utilisateurs et l'historique des conversations dans une instance Cloud SQL for PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** par l'intermédiaire d'un socket Unix, de sorte qu'aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur.

La chaîne de connexion Prisma `DATABASE_URL` est assemblée par le script de point d'entrée d'AnythingLLM à partir des variables d'environnement `DB_*` injectées par le socle au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage — bucket de documents {#c-cloud-storage--document-bucket}

`AnythingLLM_Common` provisionne automatiquement un bucket **Cloud Storage** dédié (`anythingllm-docs`) pour le stockage de documents et de vecteurs. Le compte de service de la charge de travail se voit accorder l'accès automatiquement et le nom du bucket est injecté en tant que `GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Des buckets supplémentaires peuvent être déclarés dans `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<docs-bucket>/          # bucket name is in the Outputs
  ```

Voir [App_GKE](App_GKE.md) pour les montages GCS Fuse et les options CMEK.

### D. Volumes persistants (PVC StatefulSet) {#d-persistent-volumes-statefulset-pvcs}

Pour les déploiements à pod unique ou à données persistantes, l'activation de `stateful_pvc_enabled = true` crée un **PersistentVolumeClaim Kubernetes** par pod monté à `/app/server/storage` (répertoire de stockage d'AnythingLLM). Le contexte de sécurité `fsGroup = 1000` garantit que l'utilisateur du conteneur peut écrire sur le volume.

- **Console :** Kubernetes Engine → Stockage → PersistentVolumeClaims.
- **CLI :**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE"
  # Confirm the volume is mounted correctly:
  kubectl exec -n "$NAMESPACE" <pod-name> -- ls /app/server/storage
  ```

### E. Filestore (NFS) — default persistent storage {#e-filestore-nfs--default-persistent-storage}

`enable_nfs = true` par défaut. L'index vectoriel LanceDB d'AnythingLLM réside sous
`STORAGE_DIR`, qui pointe par défaut sur le disque éphémère du pod — sans NFS, la base de connaissances
est effacée silencieusement à chaque redémarrage ou redéploiement de pod (les métadonnées des documents persistent dans Postgres, mais les vecteurs sont perdus). Lorsque NFS est activé, `STORAGE_DIR` pointe vers
`nfs_mount_path` afin que les vecteurs survivent, et les déploiements multi-pods partagent la même vue des documents et des vecteurs. `stateful_pvc_enabled = true` (désactivé par défaut) est une alternative pour
la persistance sur un seul pod uniquement au niveau de `/app/server/storage`.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur le provisionnement NFS.

### F. Secret Manager {#f-secret-manager}

Quatre secrets d'application AnythingLLM sont auto-générés et stockés dans Secret Manager — `JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY` et `SIG_SALT` — plus le mot de passe de la base de données. Aucun de ceux-ci n'apparaît en texte clair nulle part dans le déploiement.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### G. Réseau et entrée {#g-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Un test de disponibilité ciblant `/api/ping` est activé par défaut.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application AnythingLLM {#3-anythingllm-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation (`db-init`) utilise l'image `postgres:15-alpine` pour créer la base de données et l'utilisateur AnythingLLM avant que la charge de travail ne démarre. Il est idempotent et peut être relancé en toute sécurité.
- **Migrations au démarrage.** Le point d'entrée construit le `DATABASE_URL` à partir des variables `DB_*` de la plateforme et applique les migrations fournies par AnythingLLM avec cette version. Un site créé par une version antérieure de ce module est pris en charge une seule fois : les tables et colonnes manquantes sont ajoutées en une seule transaction, et en cas de problème, rien n'est modifié et le démarrage s'arrête avec un message. Sauvegardez d'abord : il n'y a pas de retour arrière possible vers une version antérieure, et AnythingLLM 1.21 supprime l'ancienne table `welcome_messages`.
- **Mise à jour d'un site créé par une version antérieure de ce module :** ces versions perdaient les paramètres configurés dans la page Web à chaque redémarrage. Après la mise à jour, choisissez à nouveau le fournisseur d'IA sous *Settings* ; d'ici là, le chat et la recherche répondent par une erreur. À partir de ce moment, les paramètres sont conservés.
- **Magasin de vecteurs.** LanceDB sur le disque partagé est la valeur par défaut. Pour conserver les vecteurs dans PostgreSQL à la place, définissez `VECTOR_DB = "pgvector"` dans `environment_variables` ; les documents déjà vectorisés doivent alors l'être à nouveau. Un choix fait dans la page Web est également conservé.
- **Les paramètres configurés dans la page Web** (fournisseur d'IA, clés, modèles) sont conservés dans `.env` dans le dossier de stockage sur le disque partagé. La même variable définie sur le déploiement l'emporte toujours, de sorte qu'un mot de passe de connexion modifié dans la page Web revient à la valeur de Secret Manager au redémarrage suivant. Ce fichier est inclus dans la sauvegarde, avec les clés des fournisseurs d'IA en texte clair : limitez l'accès au bucket des sauvegardes et à chaque copie d'une sauvegarde.
- **Chargement du modèle d'IA.** AnythingLLM charge les modèles d'embedding en mémoire au premier démarrage. La sonde de démarrage utilise un délai initial de 60 secondes et 30 périodes d'échec (×10 secondes = 5 minutes au total) pour tenir compte de ce comportement.
- **Chemin de santé.** Les sondes de disponibilité (readiness) et de vivacité ciblent toutes deux `/api/ping`, qui renvoie HTTP 200 uniquement lorsque l'application est entièrement initialisée. Cet endpoint fonctionne tout aussi bien dans GKE où le trafic des sondes atteint directement le conteneur sans aucune redirection.
- **Configuration du fournisseur LLM.** Utilisez `environment_variables` pour les paramètres non sensibles du fournisseur (`LLM_PROVIDER`, `EMBEDDING_ENGINE`, `VECTOR_DB`) et `secret_environment_variables` pour associer les noms de variables d'environnement aux secrets de Secret Manager pour les clés d'API (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, etc.).
- **Cohérence du moteur d'embedding.** Modifier `EMBEDDING_ENGINE` après l'ingestion de documents rend les index vectoriels existants incompatibles. Tous les documents doivent être réingérés après toute modification du moteur d'embedding.
- **Variables d'environnement fixes.** `SERVER_PORT=3001`, `UID=1000` et `GID=1000` sont définies automatiquement par `AnythingLLM_Common`. Ne les remplacez pas. `AnythingLLM_Common` définit également `STORAGE_DIR=/app/server/storage` comme sa propre valeur par défaut ; `AnythingLLM_GKE` la définit sur le chemin de montage NFS (`nfs_mount_path`, par défaut `/app/server/storage`) chaque fois que `enable_nfs = true` — la valeur par défaut — est utilisé, afin que l'index vectoriel et les documents persistent sur le partage NFS au niveau du chemin de stockage propre à l'image (voir la section E).

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour AnythingLLM sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec son comportement standard et ses valeurs par défaut.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources pour le suivi des coûts/de la propriété. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `anythingllm` | Nom de base des ressources. Ne modifiez pas cette valeur après le premier déploiement. |
| `application_display_name` | `AnythingLLM` | Nom convivial affiché dans la Console. |
| `application_description` | `AnythingLLM Private AI Workspace on GKE` | Annotation de description de la charge de travail. |
| `application_version` | `1.21.0` | Version d'AnythingLLM, 1.21.0 ou ultérieure. `latest` installe la version avec laquelle ce module a été testé. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit="2000m", memory_limit="4Gi" }` | Limites CPU/Mémoire. Minimum 2 vCPU / 4 Gio pour les charges de travail IA. |
| `min_instance_count` | `1` | Réplicas minimum. Garder ≥ 1 pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Réplicas maximum (plafond de l'autoscaler). |
| `container_port` | `3001` | Port HTTP natif d'AnythingLLM. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions socket. |
| `timeout_seconds` | `300` | Délai d'expiration du backend de l'équilibreur de charge. Augmenter pour l'ingestion de documents longs. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets, par exemple `LLM_PROVIDER`, `EMBEDDING_ENGINE`, `VECTOR_DB`. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager pour les clés API. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service. |
| `session_affinity` | `ClientIP` | Mode d'affinité de session. |
| `workload_type` | `null` | Se résout automatiquement en `StatefulSet` lorsque `stateful_pvc_enabled = true`. |
| `network_tags` | `['nfsserver']` | Balises de nœuds/pods pour les règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |

### Groupe 7 — Configuration StatefulSet {#group-7--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Définir `true` pour activer le PVC par pod et sélectionner automatiquement `StatefulSet`. |
| `stateful_pvc_size` | `20Gi` | Taille du PVC par pod. Minimum 20 Gio recommandé pour les données du magasin de vecteurs. |
| `stateful_pvc_mount_path` | `/app/server/storage` | Chemin de montage — répertoire de stockage d'AnythingLLM. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass Kubernetes pour les PVC. |
| `stateful_fs_group` | `1000` | GID `fsGroup` au niveau du pod ; correspond à l'utilisateur du conteneur AnythingLLM. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`8Gi`, `16Gi`)** — les entiers nus sont lus comme des octets et bloquent la planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimum de pods disponibles pendant les perturbations volontaires. |
| `enable_topology_spread` | `false` | Répartir les pods sur plusieurs zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | `/api/ping`, délai initial de 60 s, 30 échecs | Fenêtre de démarrage étendue pour le chargement du modèle d'IA. |
| `health_check_config` / `liveness_probe` | `/api/ping`, délai initial de 30 s | Sonde de vivacité vers le point de terminaison de santé d'AnythingLLM. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés (par exemple, tâches de maintenance). |
| `additional_services` | `[]` | Services GKE sidecar ou auxiliaires aux côtés d'AnythingLLM. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Filestore (NFS) est monté par défaut — requis pour que l'index vectoriel LanceDB d'AnythingLLM (sous `STORAGE_DIR`) survive aux redémarrages/redéploiements de pods au lieu de résider sur un disque éphémère. |
| `nfs_mount_path` | `/app/server/storage` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket de données supplémentaire. Le bucket `anythingllm-docs` est toujours créé. |
| `storage_buckets` | `[{ name_suffix="data" }]` | Buckets GCS supplémentaires. |
| `gcs_volumes` | `[]` | Montages GCS Fuse via CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non requis pour la fonctionnalité principale d'AnythingLLM. Activer pour les charges de travail de cache facultatives. |
| `redis_host` | `null` | Point de terminaison Redis. **Requis** lorsque `enable_redis = true`. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe pour AnythingLLM — ne pas modifier. |
| `application_database_name` | `anythingllmdb` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `anythingllmuser` | Utilisateur de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_postgres_extensions` | `false` | Activer l'installation de l'extension PostgreSQL. |
| `postgres_extensions` | `[]` | Extensions à installer (par exemple, `['uuid-ossp', 'vector']`). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez à 30–90 pour la production / conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous restaurez : les clés du site qui a fait la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend de deux clés que ce module génère et conserve dans les secrets du site (l'output `data_key_secrets` les nomme) — `SIG_KEY` et `SIG_SALT` : le jeton du bot Telegram. Il n'est pas dans une sauvegarde. Chaque sauvegarde le nomme dans son journal. Une restauration ne s'arrête pas pour cela : avec une autre clé, tout le reste est présent, seule celle-ci ne l'est pas. Conservez la valeur là où vous gardez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SIG_KEY = "...", SIG_SALT = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après une restauration ».

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant AnythingLLM. **Recommandé en production.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut y accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une politique Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques aux environnements (stage). |
| `service_external_ip` | IP LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à AnythingLLM. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `anythingllm-docs`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration et du job (optionnel) d'importation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails du dépôt GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du site (il n'y a pas de nom d'utilisateur). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au moment du plan héritée.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — une réplique de lecture sans sa base principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. La plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | AnythingLLM nécessite PostgreSQL ; tout autre moteur perturbe Prisma ORM et provoque un plantage au démarrage. |
| `STORAGE_DIR` persistence | `stateful_pvc_enabled=true` ou NFS | Critique | Sans volume persistant, tous les documents d'espace de travail, les index vectoriels et les données de conversation sont perdus lors de l'éviction d'un pod. |
| `secret_environment_variables` (clés API) | Utiliser des références Secret Manager | Critique | Les clés API des fournisseurs sous forme de texte en clair `environment_variables` sont visibles dans les spécifications des pods Kubernetes. Utilisez `secret_environment_variables` pour tous les secrets. |
| `application_database_name` / `_user` | définir une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans `backup_file` valide fait échouer le job d'importation. |
| `quota_memory_requests` / `_limits` | unités binaires (`8Gi`) | Critique | Des nombres entiers bruts représentent des octets et bloquent toute planification. |
| `enable_cloudsql_volume` | `true` | Critique | La désactivation entraîne l'échec de toutes les connexions à la base de données au démarrage. |
| `container_resources.memory_limit` | `4Gi` | Élevé | Le pipeline d'intégration d'AnythingLLM nécessite 3 à 4 Gio de RAM ; les arrêts dus au manque de mémoire (OOM kills) corrompent l'ingestion en cours. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) provoque des démarrages à froid de 30 à 60 s ; les opérations d'IA en cours lors de la réduction sont perdues. |
| `timeout_seconds` | `300` (à augmenter pour les charges de travail lourdes) | Élevé | Une ingestion de documents longue ou des compléments LLM lents dépassent le délai d'attente du backend, renvoyant l'erreur 504. |
| `EMBEDDING_ENGINE` | définir une seule fois | Élevé | Modifier le moteur d'embedding après l'ingestion rend les vecteurs existants incompatibles ; tous les documents doivent être ré-ingérés. |
| `enable_iap` / `enable_cloud_armor` | activer pour la production | Élevé | Sans IAP, l'accès est contrôlé uniquement par l'écran de connexion de l'application. |
| `enable_redis` | `false` (ou définir `redis_host`) | Moyen | Si `enable_redis = true` et `redis_host` ne sont pas résolvables, le conteneur ne parvient pas à démarrer. |
| `enable_nfs` | `true` (par défaut) | Moyen | Activé par défaut pour que l'index vectoriel LanceDB survive aux redémarrages de pods ; le désactiver isole également les pods multi-réplicas sur un stockage éphémère isolé, ce qui empêche l'accès inter-pods aux documents. |
| `application_version` | une version à partir de 1.21.0 | Élevé | Une nouvelle version modifie la base de données lors de son démarrage ; sans sauvegarde, il n'y a pas de retour arrière possible. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à AnythingLLM partagée avec la variante Cloud Run est décrite dans **[AnythingLLM_Common](AnythingLLM_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : AnythingLLM sur GKE Autopilot](../labs/AnythingLLM_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [AnythingLLM sur Google Cloud Run](AnythingLLM_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [AnythingLLM Common — Configuration d'application partagée](AnythingLLM_Common.md) — la configuration partagée par les deux cibles de déploiement.
