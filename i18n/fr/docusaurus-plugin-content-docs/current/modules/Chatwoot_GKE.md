---
title: "Chatwoot sur GKE Autopilot"
description: "Guide de configuration pour le déploiement de Chatwoot sur GKE Autopilot avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Chatwoot_GKE.md @ 2ea88681 sha256:3f796ac4431a -->

# Chatwoot sur GKE Autopilot {#chatwoot-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Chatwoot_GKE.png" alt="Chatwoot sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Chatwoot est une plateforme open-source multicanal d'assistance et d'engagement client (e-mails, chat en direct, réseaux sociaux, boîtes de réception de messagerie, suivi des SLA et rapports) qui constitue une alternative conforme au RGPD à Zendesk ou Intercom. Ce module déploie Chatwoot sur **GKE Autopilot** en s'appuyant sur le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Chatwoot ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE (Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement), consultez le [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Chatwoot sur RAD et comment cela se compare {#what-chatwoot-costs-on-rad-and-how-that-compares}

**Chatwoot sur le module GKE Autopilot de RAD coûte environ 150 $ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Chatwoot est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé **141 crédits par jour** (environ 4 230 par mois, soit environ 423 $ au prix des recharges). Vous pouvez également consulter le [guide Cloud Run](Chatwoot_CloudRun.md) pour découvrir l'option la plus économique. Si vous n'avez besoin de Chatwoot que de manière ponctuelle (études, démo, projet éphémère), un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Le suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Chatwoot étant open source, il n'y a pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 300 crédits (30 $ au prix de la recharge) | 270 crédits (10 % de réduction) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien en cas de suppression ou d'échec de build, jusqu'à 10 échecs de build par jour (UTC). Les sessions de lab et les projets clients constituent une exception : leur temps de build est toujours facturé à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, soit environ **150 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé en crédits à l'heure ; RAD affiche **141 crédits par jour**, soit environ 4 230 par mois (environ 423 $ au prix de la recharge ; estimé d'après les prix publics de Google et incluant les frais de cluster) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous bénéficiez d'un accès à la console et un solde minimum de crédits achetés est conservé en réserve |

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (fonctionnalités additionnelles, sauvegardes) | 1 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon ~73 $ |
| **Total (hors frais de cluster GKE partagés)** | **environ 150 $** |

La tarification de Cloud SQL et des pods Cloud Run/GKE est identique dans la région africa-south1 (Johannesburg) ; la petite VM y coûte environ 10 % de plus.

- **GKE Autopilot ne passe pas à zéro.** Au moins un pod tourne en permanence, le coût ci-dessus s'applique donc que l'application soit utilisée ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.

### Comment cela se compare pour une équipe de dix agents {#how-it-compares-for-a-team-of-ten-agents}

L'équipe de Chatwoot vend son offre hébergée **Chatwoot Cloud** par agent :

| Option | Par mois (10 agents) | Remarques |
|---|---|---|
| Chatwoot Cloud, Hacker | 0 $ | Offre gratuite, limitée |
| Chatwoot Cloud, Startups | 190 $ (19 $/agent) | Hébergé par Chatwoot |
| Chatwoot Cloud, Business | 390 $ (39 $/agent) | Hébergé par Chatwoot, le plus populaire |
| Chatwoot Cloud, Enterprise | 990 $ (99 $/agent) | Hébergé par Chatwoot |
| **RAD, Cloud Run, votre propre projet** | **Environ 102 $**, plus 11 $ par déploiement | L'automatisation RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 960 crédits (96 $)** | RAD |

- **Le prix de Chatwoot Cloud augmente avec chaque siège d'agent ; le coût de RAD correspond à l'infrastructure.** Pour dix agents, le coût d'exécution de RAD dans votre propre projet est déjà inférieur au tarif de l'offre payante la moins chère de Chatwoot Cloud.
- **Un serveur bon marché l'est jusqu'à ce qu'un problème survienne.** Sur RAD, la base de données est Cloud SQL avec des sauvegardes automatisées, et les secrets résident dans Secret Manager. Sur votre propre serveur, chacune de ces tâches nécessite une intervention humaine.

### Le suspendre gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Chatwoot s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la suppression de ce seul module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve de manière récupérable pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est facturé pendant cette période d'attente. Contrairement à la suppression d'un module unique, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête tout simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront exploitables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un re-build.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattaché son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu en ordre. Rien n'ayant été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (100 crédits, ce qui convient au palier sandbox utilisé pour la plupart des études et démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Un vrai manque : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (vers Google Drive ou un autre bucket externe) avant la suppression s'il s'y trouve des éléments irremplaçables à conserver ; pour une installation par défaut sans données irremplaçables, cela n'a aucune importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours dépassée, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $) au prix de la recharge. La suppression ne fait réaliser des économies que si Chatwoot devait autrement rester inutilisé pendant environ **4 jours ou plus** — dans votre propre projet, cela représente environ 4,99 $ par jour, et dans un projet géré par RAD, cela équivaut à 141 crédits par jour.
- La majeure partie du coût d'exécution provient généralement de la base de données, du fichier partagé/cache, de la VM ou du cluster. Ces éléments ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que supprimer Chatwoot alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Chatwoot.
- **Conservez vos données d'abord.** Les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde hors du déploiement avant de le supprimer si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée allant de 15 minutes à 24 heures, dans le cadre d'un quota fixé par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance l'ensemble des places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour le conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement ses comptes avec le client. Si le solde du portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment XAF, XOF, NGN, GHS, KES et ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers provenant de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la période de pause/restauration et la mise en garde concernant le bucket de sauvegarde ; [Tarification de Chatwoot Cloud](https://www.chatwoot.com/pricing) ; les prix étant sujets à modification, veuillez vérifier chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Chatwoot s'exécute sous la forme d'une unique charge de travail Ruby on Rails combinant le serveur web et un worker Sidekiq d'arrière-plan dans un seul pod. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Rails + worker Sidekiq colocalisé sur le port 3000, 2 vCPU / 4 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — le moteur est fixé à `POSTGRES_15` ; l'extension `vector` (pgvector) est activée pour les fonctionnalités de recherche et d'IA de Chatwoot |
| Cache et file d'attente | Redis (VM NFS hébergée sur Cloud Filestore ou externe) | Prend en charge la file d'attente de jobs de Sidekiq et la publication/abonnement (pub/sub) d'ActionCable |
| Persistance des fichiers | Cloud Filestore (NFS) | Les fichiers joints persistent sous `/opt/chatwoot/storage`, partagés entre les pods |
| Stockage d'objets | Cloud Storage | Un suffixe de bucket `storage` provisionné automatiquement |
| Secrets | Secret Manager | Clé de session Rails `SECRET_KEY_BASE` auto-générée ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe doté d'une IP statique réservée ; domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** `database_type` utilise par défaut `POSTGRES_15` ; le schéma de Chatwoot et ses fonctionnalités basées sur pgvector l'exigent.
- **Image personnalisée.** `container_image_source = "custom"` — le module Common construit `FROM chatwoot/chatwoot:${APP_VERSION}` et y intègre un point d'entrée cloud qui mappe les variables d'environnement du socle `DB_*`/`REDIS_*` vers la convention de Chatwoot `POSTGRES_*`/`REDIS_URL`, puis lance Sidekiq en arrière-plan avant d'exécuter le serveur Rails via exec. L'image s'exécute **en tant que root** — ce qui correspond à l'image amont, dont `/app`/`/app/tmp` appartiennent à root et ne sont pas accessibles en écriture par le groupe, de sorte que l'étape `create_tmp_directories` de Rails nécessite les privilèges root pour réussir.
- **Cloud SQL est atteint via le proxy Auth Proxy sur la boucle locale (loopback).** `enable_cloudsql_volume
  = true` déploie un sidecar cloud-sql-proxy écoutant sur `127.0.0.1:5432` ; le point d'entrée mappe les variables injectées `DB_HOST`/`DB_IP` vers `POSTGRES_HOST`.
- **Deux jobs d'initialisation s'exécutent en séquence.** `db-init` (crée la base de données, le rôle et les privilèges — incluant un octroi `cloudsqlsuperuser` pour permettre à Chatwoot de créer lui-même des extensions Postgres) s'exécute en premier, suivi de `chatwoot-prepare` (`rails db:chatwoot_prepare`) qui crée/met à jour le schéma et initialise les données par défaut. Il n'y a pas d'étape de migration au sein du conteneur ; la configuration du schéma s'effectue entièrement dans ces deux jobs avant que le conteneur de l'application ne soit sollicité pour traiter du trafic.
- **Redis activé par défaut** (`enable_redis = true`). Laissez `redis_host` vide pour utiliser l'IP Redis hébergée sur le serveur NFS partagé que le socle injecte automatiquement.
- **`SECRET_KEY_BASE` est généré une seule fois et partagé** entre le processus web Rails et le worker Sidekiq (ils s'exécutent ici dans le même conteneur, mais la valeur doit également rester stable entre les redémarrages et les redéploiements — Rails l'utilise pour signer les sessions et chiffrer les colonnes gérées par ActiveRecord).
- **L'affinité de session est réglée sur `ClientIP`** afin que les requêtes d'un client atteignent toujours le même pod.
- **PodDisruptionBudget est activé par défaut** (`enable_pod_disruption_budget = true`, `pdb_min_available = "1"`).
- **`ENABLE_ACCOUNT_SIGNUP` a pour valeur par défaut `"false"`** — l'inscription ouverte en libre-service pour les administrateurs et agents est désactivée sur un helpdesk fraîchement déployé ; modifiez ce paramètre via `environment_variables` si vous souhaitez autoriser les inscriptions publiques.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"` et que `PROJECT`, `REGION` et `NAMESPACE` sont définies. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Chatwoot {#a-gke-autopilot--the-chatwoot-workload}

Les pods Chatwoot sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods. Chaque pod exécute à la fois le serveur web Rails et un processus worker Sidekiq d'arrière-plan, la charge de travail ne doit donc pas être ramenée à zéro — Sidekiq est responsable de l'envoi et de la réception des messages des canaux ainsi que du traitement des tâches de fond.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Chatwoot pour accéder aux pods, aux révisions et aux événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment ou StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Chatwoot stocke l'ensemble des données applicatives (conversations, contacts, boîtes de réception, agents, rapports) dans une instance gérée Cloud SQL pour PostgreSQL 15, incluant l'extension `vector` utilisée par ses fonctionnalités de recherche et d'IA. Les pods y accèdent via le sidecar **Cloud SQL Auth Proxy** sur `127.0.0.1:5432` ; aucune IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données applicative, le rôle et les privilèges (incluant un octroi `cloudsqlsuperuser` pour que les appels de création d'extension émis par Chatwoot réussissent), puis le job `chatwoot-prepare` exécute `rails db:chatwoot_prepare` pour générer le schéma.

- **Console :** SQL → sélectionnez l'instance pour consulter les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe se trouvent tous dans les [sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour connaître le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Redis (cache, file d'attente et pub/sub) {#c-redis-cache-queue-and-pubsub}

Sidekiq (la file d'attente des tâches de fond de Chatwoot) et ActionCable (les mises à jour de l'interface en temps réel) nécessitent tous deux Redis. `enable_redis = true` par défaut ; lorsque `redis_host` est laissé vide, le socle injecte l'IP Redis hébergée sur le serveur NFS partagé en tant que `REDIS_HOST`, et le point d'entrée du conteneur construit `REDIS_URL` à partir de celle-ci au démarrage. Pointez `redis_host`/`redis_port`/`redis_auth` vers une instance Cloud Memorystore dédiée pour une charge de travail de production plus lourde.

> **Les tâches de fond nécessitent Redis 6.2 ou une version ultérieure.** Le service Redis partagé sur la machine virtuelle NFS passe à la version 7.0 une fois que `Services_GCP` a été mis à jour. Un locataire (tenant) dont `Services_GCP` n'a pas été mis à jour exécute toujours la version 6.0.16 : Sidekiq 7 refuse de démarrer avec cette version, l'interface web continue de répondre, mais aucune tâche de fond ne s'exécute. Mettez d'abord à jour `Services_GCP`, ou pointez `redis_host` vers une autre instance Redis 6.2+.

- **Console :** Memorystore → instances Redis (si vous utilisez une instance dédiée).
- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E '^REDIS_'
  gcloud redis instances list --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_GKE](App_GKE.md) pour comprendre comment le mécanisme de secours Redis hébergé sur NFS et l'intégration de Memorystore sont configurés.

### D. Cloud Storage et persistance des fichiers (NFS) {#d-cloud-storage--file-persistence-nfs}

Un bucket **Cloud Storage** dédié (portant le suffixe `storage`) est provisionné automatiquement et le compte de service de la charge de travail se voit accorder les accès nécessaires. Par ailleurs, les fichiers joints de Chatwoot résident sur **NFS (Cloud Filestore)** à l'emplacement `/opt/chatwoot/storage`, partagé entre les pods.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à Chatwoot est généré automatiquement et stocké dans Secret Manager : `SECRET_KEY_BASE` (la clé de signature de session Rails et de chiffrement ActiveRecord, partagée à l'identique entre les processus web et Sidekiq). Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont injectés dans les pods via le pilote Secret Store CSI.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~chatwoot"
  gcloud secrets versions access latest --secret=secret-<resource-prefix>-chatwoot-secret-key-base --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration de Secret Store CSI et la rotation des secrets.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing (`service_type = LoadBalancer`, `reserve_static_ip = true` afin que l'adresse persiste lors des redéploiements). Un domaine personnalisé doté d'un certificat géré par Google peut être activé.

- **Console :** Services réseau (Network services) → Load balancing (Équilibrage de charge) ; Réseau VPC (VPC network) → Adresses IP (IP addresses).
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails relatifs aux adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux standard de sortie et d'erreur (stdout/stderr) des pods (à la fois pour les processus Rails et Sidekiq, puisqu'ils partagent un même conteneur) sont acheminés vers Cloud Logging ; les métriques GKE et Cloud SQL sont transmises à Cloud Monitoring. Des tests de disponibilité et des règles d'alerte optionnels sont disponibles.

- **Console :** Logging → Explorateur de journaux (Logs Explorer) ; Monitoring → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

Consultez [App_GKE](App_GKE.md) pour l'activation des tests de disponibilité et la configuration des règles d'alerte.

---

## 3. Comportement de l'application Chatwoot {#3-chatwoot-application-behaviour}

- **La configuration de la base de données au premier déploiement s'exécute sous la forme de deux jobs chaînés.** `db-init` (image `postgres:15-alpine`) se connecte à Cloud SQL, crée de manière idempotente le rôle et la base de données, accorde les privilèges, octroie `cloudsqlsuperuser` au rôle applicatif (nécessaire car l'utilisateur applicatif Cloud SQL n'est pas un véritable superutilisateur Postgres et les appels `schema.rb` de `db:chatwoot_prepare` invoquent `enable_extension` pour plusieurs extensions), et pré-crée défensivement `vector`, `pg_stat_statements`, `pg_trgm` et `pgcrypto`. `chatwoot-prepare` dépend ensuite de `db-init` et exécute `bundle exec rails db:chatwoot_prepare` en utilisant **l'image de l'application Chatwoot construite** (et non une image client générique) de sorte que l'ensemble de la chaîne d'outils et de la configuration Rails soit présent. Les deux jobs s'exécutent sur `execute_on_apply = true`.
- **Pas de migrations au sein du conteneur.** La création et la mise à jour du schéma sont entièrement prises en charge par le job d'initialisation `chatwoot-prepare` avant que le conteneur de l'application ne soit censé traiter du trafic — le point d'entrée du runtime n'exécute pas `rails db:migrate`.
- **Alias des variables d'environnement de la base de données.** La plateforme injecte `DB_HOST` (le sidecar proxy, `127.0.0.1` sur GKE), `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` ; le point d'entrée cloud (`cloud-entrypoint.sh`, intégré à l'image) mappe ces valeurs sur la convention de Chatwoot `POSTGRES_HOST`/`POSTGRES_PORT`/`POSTGRES_DATABASE`/`POSTGRES_USERNAME`/`POSTGRES_PASSWORD`.
  {/* TODO: could not confirm whether App_GKE also forwards db_host_env_var_name / db_user_env_var_name aliasing vars for Chatwoot; the entrypoint does its own mapping regardless, so these Foundation-mirror variables in Group 16 are effectively unused for this app. */}
- **L'URL Redis est auto-réparatrice.** Si `REDIS_URL` n'est pas déjà défini, le point d'entrée la construit à partir des variables injectées `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` — cela couvre à la fois le cas explicite `redis_host` et le cas de secours NFS par défaut, de sorte que laisser `redis_host` vide produit tout de même une variable `REDIS_URL` fonctionnelle au démarrage du conteneur.
- **Sidekiq s'exécute en colocation, en arrière-plan.** `cloud-entrypoint.sh` lance `bundle exec sidekiq -C config/sidekiq.yml &` avant d'exécuter le serveur Rails via exec ; un mécanisme `trap` sur `TERM`/`INT` arrête Sidekiq en même temps que le conteneur. Étant donné que Sidekiq traite les tâches de fond (livraison des canaux, notifications, rapports) uniquement lorsqu'un pod est actif, maintenez `min_instance_count >= 1` en production.
- **Premier administrateur.** Pour la connexion, le premier superadministrateur est créé lors du déploiement, avec `admin_email` et un mot de passe généré (Secret Manager, sortie `admin_password_secret`), et la page de configuration publique `/installation/onboarding` est fermée. Un site disposant déjà d'un superadministrateur conserve ses utilisateurs et mots de passe.
- **Chemin de santé.** La sonde de démarrage (startup probe) est **HTTP** `GET /` ; la sonde de vivacité (liveness probe) est réglée sur `GET /health`, car elle est répercutée dans la vérification de santé de la Gateway, laquelle requiert un code HTTP 200 littéral et gère les redirections `/`. La sonde de disponibilité (readiness) définie par le module Common (`initial_delay_seconds = 30`) cible `/`. Prévoyez du temps lors du premier démarrage — `chatwoot-prepare` doit s'achever avant même que le conteneur de l'application ne démarre.
- **Signal d'arrêt du proxy Cloud SQL.** Les deux jobs d'initialisation `wget`/`curl` envoient une requête POST au point de terminaison `--quitquitquit` du sidecar proxy (`127.0.0.1:9091/quitquitquit`) lors de leur arrêt, permettant ainsi au pod de job de se terminer correctement au lieu de rester bloqué sur un sidecar actif.
- **Les mises à jour recréent le pod au lieu d'effectuer un rolling update.** Puisque `enable_nfs = true` par défaut, `App_GKE` déploie la charge de travail avec la stratégie `Recreate` plutôt que `RollingUpdate` — deux pods se disputant le même volume de stockage NFS attaché et la base de données partagée se retrouveraient en interblocage (deadlock) sur le pod supplémentaire (surge) lors d'un déploiement progressif (vérifié en conditions réelles lors d'un déploiement NFS sur Chatwoot). Une modification de version ou de configuration touchant le modèle de pod entraîne donc une brève interruption de service pendant que l'ancien pod se termine avant que le nouveau ne démarre, plutôt qu'une bascule sans interruption.
- **Inspecter les jobs d'initialisation et la configuration en cours :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl logs -n "$NAMESPACE" job/<chatwoot-prepare-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'POSTGRES_|REDIS_'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Chatwoot sont listés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `chatwoot` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `v4.21.0` | Tag d'image `chatwoot/chatwoot` utilisé comme base de la construction personnalisée. Incrémentez-le pour déclencher un nouveau build. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site ne possède aucun superadministrateur. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_resources.cpu_limit` | `2000m` | 2 vCPU — Rails + worker Sidekiq colocalisé. |
| `container_resources.memory_limit` | `4Gi` | 4 Go minimum recommandés ; les deux processus partagent le conteneur. |
| `min_instance_count` | `1` | Maintenir à 1 pour que le worker Sidekiq (et ActionCable) restent actifs. |
| `max_instance_count` | `5` | Plafond standard de mise à l'échelle horizontale. |
| `container_port` | `3000` | Port du serveur Rails de Chatwoot. |
| `container_image_source` | `custom` | Construit sur mesure à partir de `chatwoot/chatwoot` ; ne pas définir sur `prebuilt`. |
| `enable_cloudsql_volume` | `true` | Sidecar Auth Proxy (boucle locale/loophead) — requis sur GKE. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface utilisateur de Chatwoot. |
| `workload_type` | `null` → `Deployment` | Déploiement standard (aucun PVC nécessaire par défaut). |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) afin qu'un client atteigne toujours le même pod. |

### Groupe 9 — Fiabilité {#group-9--reliability}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Limite les évictions volontaires et simultanées de pods. |
| `pdb_min_available` | `"1"` | Maintient au moins un pod (et son worker Sidekiq) disponible en cas de perturbation. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que les fichiers joints persistent et soient partagés. |
| `nfs_mount_path` | `/opt/chatwoot/storage` | Emplacement de montage du disque partagé. Les fichiers sont stockés sur le disque partagé ; `entrypoint.sh` relie le dossier propre de Chatwoot `/app/storage` à ce chemin. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis pour la file d'attente Sidekiq et la publication/abonnement ActionCable ; transmis au socle de manière inconditionnelle. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP Redis hébergée sur le serveur NFS partagé injectée par le socle. |
| `redis_port` | `6379` | Port TCP Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification (AUTH) Redis, si l'instance cible en exige un. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixé par la sortie de configuration du module Common (également codé en dur dans `config.database_type` du module Common) ; Chatwoot requiert PostgreSQL 15+ avec pgvector. |
| `application_database_name` | `chatwoot` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `chatwoot` | Utilisateur de la base de données applicative ; mot de passe généré automatiquement dans Secret Manager. |
| `enable_postgres_extensions` | `true` (Valeur par défaut du module Common) | Active `vector` après le provisionnement ; `db-init.sh` le pré-crée également de manière préventive. |

### Group 1 — Search & Optional Integrations {#group-1--search--optional-integrations}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `elasticsearch_url` | `""` | Point de terminaison Elasticsearch optionnel (par ex. depuis `Elasticsearch_GKE`) pour la recherche textuelle de Chatwoot. Laisser vide pour désactiver. |
| `elasticsearch_username` | `""` | Nom d'utilisateur Elasticsearch ; laisser vide lorsque `xpack.security.enabled` est faux. |
| `elasticsearch_password_secret` | `""` | ID de secret Secret Manager contenant le mot de passe Elasticsearch ; lorsqu'il est défini, injecté sous la forme de `ELASTICSEARCH_PASSWORD` et doté de l'accès `secretAccessor`. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `reserve_static_ip` | `true` | IP externe stable d'un redéploiement à l'autre. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |

Tous les autres paramètres suivent le comportement standard de [App_GKE](App_GKE.md).

---

### Groupe 17 — Sauvegarde et restauration {#group-17--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `SECRET_KEY_BASE` : les adresses des images dans les articles du centre d'aide sont signées avec cette clé, de sorte que ces images ne s'affichent pas sous une autre clé. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde l'indique dans son journal. Une restauration ne s'interrompt pas à cause d'elle : avec une autre clé, tout le reste est présent, seule cette partie ne l'est pas. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { SECRET_KEY_BASE = "..." }`. Une clé n'est créée que lorsque le secret du site est généré ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_GKE, section « Clés après une restauration ».

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à chaque étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL d'accès à Chatwoot. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `chatwoot-prepare`) et d'importation (le cas échéant). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (admin_email) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — paramètres de type de charge de travail/PVC incompatibles, IAP activé sans identités autorisées, `quota_memory_*` fournis sous forme d'entiers bruts, `container_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (corrigé par Common) | Critique | Le schéma de Chatwoot et la recherche basée sur pgvector nécessitent Postgres 15+ ; tout autre moteur rompt `chatwoot-prepare`. |
| `application_database_name` / `application_database_user` | Définis une fois | Critique | Immuables après le premier déploiement ; un renommage recrée la base de données/l'utilisateur et isole (orphelins) toutes les données. |
| `SECRET_KEY_BASE` (généré automatiquement) | Ne jamais modifier | Critique | Sa rotation invalide chaque session/cookie signé et rend les colonnes chiffrées par ActiveRecord définitivement illisibles ; Sidekiq ne pourra pas non plus déchiffrer les jobs en cours. |
| `enable_redis` | `true` (transmis inconditionnellement) | Critique | Sidekiq (jobs d'arrière-plan, livraison de canaux) et ActionCable (UI en temps réel) requièrent tous deux Redis ; le désactiver interrompt silencieusement la livraison des messages bien que l'interface Web se charge. |
| `min_instance_count` | `1` | Élevé | En dessous de 1, le worker Sidekiq colocalisé ne s'exécute pas entre les requêtes, ce qui fait que les jobs d'arrière-plan (interrogation de canaux, notifications, rapports) se bloquent entre les démarrages à froid. |
| `enable_nfs` | `true` | Élevé | Le désactiver rend les pièces jointes téléchargées éphémères — perdues lors de la recréation du pod. Le laisser activé bascule également la stratégie de déploiement sur `Recreate` (brève indisponibilité par mise à jour) au lieu de `RollingUpdate` — c'est attendu, pas un bug. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy sur `127.0.0.1:5432` est requis pour la connectivité à la base de données sur GKE. |
| Ordre des jobs `chatwoot-prepare` | S'exécute après `db-init` (`depends_on_jobs = ["db-init"]`) | Élevé | Exécuter la préparation du schéma avant l'existence des attributions de base de données/rôle/extension fait échouer le job (`must be superuser` sur `CREATE EXTENSION`, ou la base de données/le rôle manquant entièrement). |
| `container_image_source` | `custom` | Élevé | Chatwoot est une image pré-construite Docker Hub enveloppée dans un point d'entrée personnalisé (mappage des variables d'environnement + lancement de Sidekiq) ; basculer vers `prebuilt` ignore ce wrapper et le conteneur ne mappera pas correctement `DB_*`/`REDIS_*`. |
| `pdb_min_available` | `"1"` | Moyen | La maintenance/les mises à niveau volontaires des nœuds pourraient sinon expulser le seul pod exécutant Sidekiq, suspendant le traitement en arrière-plan. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pod dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer d'un redéploiement à l'autre, rompant le DNS et toute URL de callback de webhook/canal configurée. |
| `ENABLE_ACCOUNT_SIGNUP` | `"false"` (par défaut) | Moyen | Laisser l'inscription publique en libre-service activée sur un centre d'assistance accessible sur Internet permet à n'importe qui de créer un compte d'agent/administrateur. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la conservation de la conformité des données de conversation/client. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Chatwoot partagée avec la variante Cloud Run est décrite dans le module Chatwoot_Common (`modules/Chatwoot_Common`) ; consultez **[Chatwoot_Common](Chatwoot_Common.md)** pour les secrets, l'amorçage de la base de données, l'image/le point d'entrée du conteneur, les sondes de santé et le stockage d'objets.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Chatwoot sur GKE Autopilot](../labs/Chatwoot_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Chatwoot Common — Configuration d'application partagée](Chatwoot_Common.md) — la configuration partagée par les deux cibles de déploiement.
