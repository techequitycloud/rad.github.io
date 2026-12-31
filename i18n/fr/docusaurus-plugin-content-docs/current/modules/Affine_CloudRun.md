---
title: "AFFiNE sur Google Cloud Run"
description: "Référence de configuration pour déployer AFFiNE sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Affine_CloudRun.md @ 3ab7d334 sha256:190264a4dab3 -->

# AFFiNE sur Google Cloud Run {#affine-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Affine_CloudRun.png" alt="AFFiNE on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

AFFiNE est une base de connaissances open source axée sur la confidentialité qui unifie les documents, les tableaux blancs et les bases de données dans un espace de travail unique — une alternative autohébergeable à Notion et Miro. Ce module déploie AFFiNE sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par AFFiNE et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'AFFiNE coûte sur RAD et comment cela se compare {#what-affine-costs-on-rad-and-how-that-compares}

**AFFiNE sur le module Cloud Run de RAD coûte environ 181 $ US par mois dans un projet dont vous êtes propriétaire, sans frais de licence pour le logiciel lui-même.** RAD facture des frais de module uniques de 300 crédits (30 $ US au prix de recharge) dans un projet dont vous êtes propriétaire, et de 270 crédits (10 % de moins) dans un projet géré par RAD. Si AFFiNE doit s'exécuter en continu sur des pods ou à côté d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](Affine_GKE.md). Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin que de temps en temps — préparation d'une certification, démo, besoin saisonnier — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 181 $ US par mois environ se réduisent presque à néant. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ US au prix de recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés pour le temps de build à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ 181 $ US par mois pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **113 crédits par jour**, soit environ 3 390 par mois (environ 339 $ US au prix de recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez l'accès à la console et un solde minimum acheté est maintenu en réserve |

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins sur un abonnement mensuel. Dans un projet géré par RAD, la base de données et le serveur de fichiers/cache sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'en ajoute pas un second.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | 110,42 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1 $ US |
| **Total** | **environ 181 $ US** |

### Comment cela se compare {#how-it-compares}

- Notion, le produit en place qu'AFFiNE est conçu pour remplacer, facture **8,50 £/membre/mois** sur sa formule Plus et **16,50 £/membre/mois** sur la formule Business — une licence par utilisateur qui continue d'augmenter avec les effectifs, contrairement au coût d'infrastructure fixe d'AFFiNE présenté ici.
- **RAD exécute le projet open source lui-même, et non l'environnement hébergé d'un fournisseur.** Vous obtenez le même logiciel, sous votre propre infrastructure (ou celle de RAD), au lieu d'un abonnement par utilisateur ou par utilisation qui augmente indépendamment de ce que vous consommez réellement.
- **Par rapport à un serveur auto-géré nu :** En exécutant vous-même le même logiciel open source, un Hetzner CPX22 (2 vCPU/4 Go, environ 24 $/mois) ou un DigitalOcean 2 vCPU/4 Go Droplet (également 24 $/mois) a des caractéristiques similaires ; une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois. RAD n'est pas moins cher en termes monétaires purs — la différence réside dans la base de données gérée, Secret Manager et la surveillance qui accompagnent le module au lieu d'être à votre charge.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si AFFiNE s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'entität du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, démo, besoin saisonnier — que de faire tourner AFFiNE en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de recours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google ne le supprime pas immédiatement : il conserve le projet dans un état récupérable pendant 30 jours, et comme la facturation est déjà dissociée, aucun frais n'est facturé pendant cette période. Contrairement à la suppression d'un module unique, cela ne détruit pas un par un la base de données, les machines virtuelles ou les ressources de calcul — tout le projet s'arrête simplement et rien n'est facturé entre-temps.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, seul le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cet Update retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet où RAD gère uniquement la facturation), vous devez le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement — et la restauration est admise de la même manière que la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et des démos). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes ne survivent pas.** Tout ce qu'AFFiNE écrit dans un bucket de sauvegarde à l'intérieur du projet ne doit pas être considéré comme garanti une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours — ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Quiconque a personnalisé le déploiement et souhaite conserver ce travail doit copier une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant la suppression. Pour une installation par défaut ne contenant rien d'inestimable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Il s'agit de la solution de secours pour un projet dont vous êtes propriétaire, ou une fois la période de restauration de 30 jours ci-dessus écoulée : **supprimez le déploiement et redéployez-le lorsque vous en aurez à nouveau besoin.**

- **Coût d'un nouveau déploiement.** De nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $ US) sur votre propre projet, ou 270 crédits sur un projet géré par RAD, car RAD recrée les ressources de zéro. La suppression permet de réaliser des économies dès lors qu'AFFiNE resterait sinon inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement — environ 5 jours ou plus sur votre propre projet (6,03 $ US/jour) ou 3 jours ou plus sur un projet géré par RAD (113 crédits/jour).
- **La majeure partie du coût de fonctionnement correspond généralement à de l'infrastructure partagée.** La base de données et la VM de fichiers ou de cache ne s'arrêtent que lorsque plus rien dans le projet ne les utilise. Par conséquent, supprimer AFFiNE alors qu'une autre application partage le projet permet uniquement d'économiser la partie calcul propre à AFFiNE.
- **Sauvegardez vos données en premier.** Tout ce qu'AFFiNE écrit dans un bucket de sauvegarde à l'intérieur du déploiement est supprimé avec lui — extrayez la dernière sauvegarde (vers Google Drive ou un bucket que vous conservez) avant la suppression si vous souhaitez la conserver.
- **RAD ne recrée pas un déploiement supprimé à votre place.** Vous devez saisir à nouveau les paramètres lors du redéploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions), pour la formation.** Un formateur lance une session pour une classe. Chaque participant obtient AFFiNE dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire exécute AFFiNE pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire transfère le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud issus de l'API Cloud Billing Catalog ; frais de RAD et estimation des crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension et de restauration ; [Tarifs Notion](https://www.notion.com/pricing). Les prix changent ; consultez chaque source avant de vous baser sur un chiffre.

## 1. Vue d'ensemble {#1-overview}

Le serveur auto-hébergé d'AFFiNE s'exécute sous la forme d'un conteneur Node.js unique sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 4 Go par défaut, une seule instance toujours active (always-on) |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — AFFiNE ne prend pas en charge MySQL (vérifié lors de l'apply) |
| Collaboration en temps réel | Redis | **Mandatif** — publication/abonnement pour la synchronisation de documents Yjs et file d'attente de jobs ; l'hôte NFS héberge également le Redis par défaut |
| Stockage de blobs | Filestore / NFS | Pièces jointes importées conservées sur `/root/.affine/storage` (gen2 requis) |
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié provisionné automatiquement |
| Secrets | Secret Manager | Mot de passe de la base de données et mot de passe du premier administrateur, tous deux générés automatiquement |
| Image de conteneur | Cloud Build + Artifact Registry | Build personnalisé léger par-dessus `ghcr.io/toeverything/affine` |
| Ingrédess (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe (LB) en option + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Une validation lors de l'apply restreint `database_type` aux versions PostgreSQL ; MySQL est rejeté.
- **Redis est obligatoire.** Une validation lors de l'apply fait échouer le déploiement si `enable_redis = false`. En l'absence d'`redis_host` explicite, l'adresse IP du serveur NFS est utilisée comme point de terminaison Redis.
- **Instance unique par conception.** `min_instance_count = 1`, `max_instance_count = 1`, `cpu_always_allocated = true` — les WebSockets de collaboration en temps réel doivent rester joignables et alimentés en CPU, et l'état de collaboration propre à chaque processus ainsi que les blobs du système de fichiers rendent la mise à l'échelle horizontale (horizontal scaling) risquée.
- **Pas de socket Cloud SQL.** `enable_cloudsql_volume = false` : AFFiNE consomme une authority-URL `DATABASE_URL` qui ne peut pas inclure les deux-points du chemin du socket, de sorte que le point d'entrée se connecte via l'IP privée de l'instance avec `sslmode=require`.
- **Trois jobs d'initialisation lors de l'apply.** `db-init` crée de manière idempotente la base de données et l'utilisateur ; `affine-migrate` exécute le job `self-host-predeploy` d'AFFiNE (migration de schéma + génération de clé de signature) avant le démarrage du serveur ; `affine-prepare` crée l'administrateur sur un nouveau site avant qu'il ne soit public.
- **Mot de passe administrateur généré.** Le module génère le mot de passe du premier administrateur et le stocke dans Secret Manager (sortie `admin_password_secret`). AFFiNE conserve sa propre clé de signature dans PostgreSQL pendant la migration, de sorte que le seul autre secret est le **mot de passe de base de données** généré automatiquement.
- **Les sondes de santé ciblent `/`** — AFFiNE renvoie un code HTTP 200 sur sa racine une fois prêt.
- **`application_version` correspond à une version exacte (`0.27.5`)** — `latest` désigne cette même version testée. Le tag évolutif `stable` d'AFFiNE a par le passé introduit une version qui ne démarrait pas avec ce module, c'est pourquoi le module ne le suit plus. Pour passer à une version plus récente : effectuez une sauvegarde, définissez `application_version` sur son numéro exact et lancez l'apply ; le job `affine-migrate` met d'abord à jour la base de données et échoue si les tables d'AFFiNE sont manquantes par la suite. Testez d'abord une nouvelle version sur une copie du site, et ne revenez jamais à une version antérieure.
- **La recherche en texte intégral / vectorielle est désactivée** (`AFFINE_INDEXER_ENABLED = "false"`) — l'indexeur nécessite un backend vectoriel non provisionné ici.

---

**Bases de données Redis de numéros bas, partagées.** AFFiNE n'accepte que les petits numéros de base de données Redis, il ne peut donc pas utiliser le bloc propre au site sur le Redis partagé du tenant. Il utilise les premières bases de données, en partant de 0 : cache, données de session, édition en direct et jobs en file d'attente. Deux sites AFFiNE d'un même tenant partagent l'ensemble de ces éléments. Attribuez au second un Redis qui lui est propre avec `redis_host`.

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service AFFiNE {#a-cloud-run--the-affine-service}

AFFiNE s'exécute en tant que service Cloud Run v2 épinglé à une seule instance toujours active (always-on). Chaque déploiement crée une révision immuable ; le trafic bascule vers la révision saine la plus récente.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour tout ce qui concerne la mise à l'échelle (scaling), la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

AFFiNE stocke les espaces de travail, les documents, les utilisateurs et sa propre clé de signature dans une instance gérée Cloud SQL for PostgreSQL 15. Étant donné que le paramètre `DATABASE_URL` d'AFFiNE est un DSN de type authority-URL, le service se connecte via **l'IP privée avec TLS** (`sslmode=require`) plutôt que via le socket Auth Proxy. Lors du premier déploiement, le job `db-init` crée la base de données et l'utilisateur de l'application, puis `affine-migrate` crée le schéma.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe figurent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour connaître le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis — real-time collaboration {#c-redis--real-time-collaboration}

Redis gère la synchronisation de documents Yjs en temps réel d'AFFiNE ainsi que sa file d'attente de jobs en arrière-plan ; le déploiement refuse de faire son plan sans lui. Lorsqu'aucun `redis_host` externe n'est configuré, le Redis co-hébergé du serveur NFS partagé est utilisé automatiquement.

- **Console :** Memorystore → Redis (en cas d'utilisation d'une instance gérée) ; Compute Engine → VM instances (l'hôte NFS/Redis).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info clients
  ```

### D. Filestore (NFS) et Cloud Storage {#d-filestore-nfs-and-cloud-storage}

Les fichiers binaires importés (images, pièces jointes, fichiers intégrés) sont écrits sur un partage **NFS** monté sur `/root/.affine/storage`, afin qu'ils persistent malgré les révisions et les redémarrages. Un bucket **Cloud Storage** dédié (avec le suffixe `storage`) est également provisionné automatiquement. L'environnement d'exécution gen2 est requis pour les montages NFS.

- **Console :** Filestore → Instances (ou Compute Engine → VM instances pour la VM NFS autogérée) ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### E. Secret Manager {#e-secret-manager}

Deux secrets sont générés : le mot de passe de la base de données et le mot de passe du premier administrateur (sortie `admin_password_secret`). AFFiNE génère et stocke sa clé de signature dans PostgreSQL pendant le job `affine-migrate`, de sorte qu'il n'y a pas de secret de signature à gérer ou à faire pivoter.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et trafic entrant (ingress) {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'ingress et la sortie VPC contrôlent la connectivité. Le point d'entrée cloud définit par défaut `AFFINE_SERVER_EXTERNAL_URL` sur l'URL de service injectée afin que les invitations et les liens de partage se résolvent correctement.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs de conteneur affluent vers Cloud Logging ; les métriques Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application AFFiNE {#3-affine-application-behaviour}

- **Configuration de la base de données en deux étapes.** Lors du apply, `db-init` (image `postgres:15-alpine`) crée de manière idempotente le rôle et la base de données AFFiNE, octroie les privilèges et accorde au mieux `cloudsqlsuperuser` pour que les migrations puissent `CREATE EXTENSION`. Ensuite, `affine-migrate` exécute le `node ./scripts/self-host-predeploy` d'AFFiNE en utilisant l'image d'application compilée — migration de schéma idempotente **plus génération de la clé de signature**. Les deux peuvent être relancés en toute sécurité ; `affine-migrate` réessaye jusqu'à 3 fois.
- **La clé de signature réside dans la base de données.** Contrairement à la plupart des applications, il n'y a pas de variable d'environnement de style `APP_SECRET` : la clé générée par `self-host-predeploy` est persistée dans PostgreSQL, de sorte que le déploiement ne transporte aucun secret de signature à désynchroniser ou faire pivoter.
- **Assemblage du DSN au démarrage.** Le point d'entrée cloud construit `DATABASE_URL` à partir des variables injectées par le socle `DB_*` (en encodant les identifiants pour les URL) et mappe `REDIS_HOST/PORT/AUTH` au `REDIS_SERVER_*` d'AFFiNE. Sur Cloud Run, il se connecte à l'IP privée de Cloud SQL avec `sslmode=require` ; une variable d'environnement prédéfinie `DATABASE_URL` a priorité.
- **URL externe.** `AFFINE_SERVER_EXTERNAL_URL` prend par défaut l'URL du service Cloud Run. Définissez-la explicitement (via `environment_variables`) une fois qu'un domaine personnalisé est actif afin que les liens de partage et les e-mails d'invitation utilisent le bon hôte.
- **Premier administrateur.** Un nouveau site AFFiNE n'a aucun utilisateur. Avant que le site ne soit public, le job `affine-prepare` crée l'administrateur avec l'e-mail issu de `admin_email` et un mot de passe généré. Le mot de passe se trouve dans Secret Manager (sortie `admin_password_secret`). Connectez-vous avec les deux, puis changez le mot de passe ; le panneau d'administration se trouve à l'adresse `<url>/admin`. Sur un site qui possède déjà des utilisateurs, le job ne modifie rien.
- **Pas de démarrage sans utilisateurs.** À chaque démarrage, le site refuse de s'exécuter tant qu'il n'a pas d'utilisateurs ; redéployez pour que `affine-prepare` crée l'administrateur. Si la base de données contient des espaces de travail (workspaces) mais aucun utilisateur, rien n'est modifié et le site ne démarre pas : restaurez la base de données à partir d'une sauvegarde.
- **Chemin de santé.** Les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent `/`, qui renvoie un code HTTP 200 une fois que le serveur est prêt (fenêtre de démarrage : délai initial de 60 s + jusqu'à 30 × 15 s).
- **Contrainte de mise à l'échelle.** Le service est épinglé à exactement une instance toujours active (always-on). Les fichiers binaires sur le système de fichiers NFS et l'état Yjs par processus rendent plusieurs instances dangereuses ; privilégiez une mise à l'échelle verticale (`cpu_limit` / `memory_limit`).
- **Vérification :**
  ```bash
  SERVICE=$(gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~affine" --format="value(metadata.name)" --limit=1)
  SERVICE_URL=$(gcloud run services describe "$SERVICE" --project "$PROJECT" \
    --region "$REGION" --format="value(status.url)")
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"    # expect 200
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour AFFiNE sont listés ; chaque autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails disposant d'un accès IAM et recevant les alertes de surveillance. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `affine` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `0.27.5` | Version exacte d'AFFiNE ; `latest` désigne la version testée `0.27.5`. Pour passer à une version plus récente, définissez son numéro exact et testez-la d'abord sur une copie. Modifiez-le pour déclencher un build et une nouvelle révision. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur, qui est créé avec un mot de passe généré (sortie `admin_password_secret`). Définissez-le sur votre propre adresse. Utilisé uniquement sur un nouveau site. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` / `memory_limit` | `2000m` / `4Gi` | AFFiNE a besoin d'au moins 2Gi pour un fonctionnement fiable. |
| `container_port` | `3010` | Port du serveur natif autohébergé d'AFFiNE. |
| `min_instance_count` | `1` | Maintient le serveur WebSocket de collaboration toujours accessible — la mise à l'échelle à zéro (scale-to-zero) interrompt les sessions d'édition en direct. |
| `max_instance_count` | `1` | **Épinglé (Pinned).** Les fichiers binaires sur le système de fichiers + l'état de collaboration par processus rendent la mise à l'échelle horizontale dangereuse. |
| `cpu_always_allocated` | `true` | La synchronisation WebSocket Yjs est étouffée en cas de limitation (throttling) du CPU basée sur les requêtes — maintenez la valeur à true pour un éditeur collaboratif en direct. |
| `enable_cloudsql_volume` | `false` | L'autorité d'URL `DATABASE_URL` d'AFFiNE ne peut pas transporter le chemin du socket Cloud SQL ; le point d'entrée utilise l'IP privée avec `sslmode=require`. |
| `container_image_source` | `custom` | Le build à enveloppe mince (thin-wrapper) fournit le point d'entrée cloud — requis. |
| `execution_environment` | `gen2` | Requis pour le montage NFS. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Fusionné par-dessus les valeurs par défaut de `Affine_Common` (`NODE_ENV`, `AFFINE_SERVER_HOST/PORT`, `AFFINE_CONFIG_PATH`, `AFFINE_INDEXER_ENABLED=false`). Ne définissez jamais `PORT` — c'est un nom réservé par Cloud Run qui provoque l'échec de la création de job. |
| `secret_environment_variables` | `{}` | AFFiNE ne nécessite aucun secret applicatif par défaut. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Stockage blob **et** hôte Redis par défaut. Conservez à true sauf si un `redis_host` externe est fourni. |
| `nfs_mount_path` | `/root/.affine/storage` | Emplacement où AFFiNE persiste les blobs téléchargés. |

Tous les autres inputs suivent le comportement standard de App_CloudRun. Le bucket GCS `storage` est toujours provisionné par `Affine_Common`.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | AFFiNE requiert PostgreSQL — MySQL est rejeté lors du plan. |
| `db_name` / `db_user` | `affine` / `affine` | Immuable après le premier déploiement. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init` (`postgres:15-alpine`) + `affine-migrate` + `affine-prepare` (tous deux intégrés à l'image applicative). |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 60 s, 30 échecs | Fenêtre généreuse au premier démarrage. |
| `liveness_probe` | HTTP `/`, délai de 60 s | Le chemin racine renvoie 200 une fois prêt. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité Cloud Monitoring. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 21 — Redis {#group-21--redis}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | **Obligatoire** — la validation au moment du plan rejette `false`. Pub/sub Yjs + file d'attente de jobs. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP de l'hôte NFS. |

Tous les autres inputs suivent le comportement standard de App_CloudRun.

### Groupe 22 — VPC Service Controls {#group-22--vpc-service-controls}

Tous les inputs suivent le comportement standard de App_CloudRun (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`, `enable_audit_logging`).

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données (l'hôte est sensible). |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `storage` d'AFFiNE). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`, `affine-migrate`, `affine-prepare`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

La validation croisée des variables s'exécute au moment du plan (`validation.tf`) : elle impose PostgreSQL, un Redis obligatoire avec un hôte résoluble, des nombres d'instances `min ≤ max`, et rejette un volume Cloud SQL avec `database_type = "NONE"` — les erreurs de configuration échouent rapidement au lieu de produire un déploiement cassé.

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | AFFiNE requiert PostgreSQL ; MySQL est rejeté au moment du plan. |
| `db_name` / `db_user` | Never | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_redis` | `true` | Critique | Obligatoire — la collaboration en temps réel et la file d'attente de jobs nécessitent Redis ; `false` fait échouer le plan. |
| `redis_host` | `""` (NFS) ou explicite | Critique | Redis activé avec NFS désactivé et aucun hôte défini fait échouer la validation ; un mauvais hôte rompt la synchronisation des documents à l'exécution. |
| `enable_nfs` | `true` | Critique | Sans NFS, les blobs téléchargés atterrissent sur un disque éphémère et disparaissent à chaque révision/redémarrage — et l'hôte Redis par défaut disparaît. |
| `container_port` | `3010` | Critique | Port natif d'AFFiNE ; une incohérence fait échouer toutes les sondes de santé. |
| `max_instance_count` | `1` | Critique | Plus d'une instance fragmente l'état de collaboration par processus et les blobs du système de fichiers — divergence de données silencieuse. |
| `container_image_source` | `custom` | Élevé | L'image amont manque du point d'entrée qui assemble `DATABASE_URL` / `REDIS_SERVER_*` — le serveur ne peut pas joindre sa base de données. |
| `enable_cloudsql_volume` | `false` | Élevé | Les deux-points du chemin du socket corrompent l'analyseur d'URL d'AFFiNE (`invalid port`) ; conservez IP privée + `sslmode=require`. |
| `cpu_always_allocated` | `true` | Élevé | La limitation (throttling) basée sur les requêtes affame la synchronisation WebSocket Yjs entre les requêtes — l'édition en direct se bloque. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro (scale-to-zero) interrompt les sessions de collaboration actives et ajoute des délais de démarrage à froid. |
| `memory_limit` | `4Gi` (≥ `2Gi`) | Élevé | OOM de Node.js pendant la synchronisation de documents ou la migration en dessous de 2 Gio. |
| `environment_variables` `PORT` | never set | Élevé | `PORT` est réservé par Cloud Run ; le définir fait échouer chaque création de Job avec une erreur HTTP 400. |
| `application_version` | une version exacte (défaut `0.27.5`) | Moyen | Un tag mobile tel que `stable` apporte une version d'AFFiNE non testée lors du build d'image suivant ; une version qui n'existe pas fait échouer le build. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS nécessitent gen2. |
| `AFFINE_SERVER_EXTERNAL_URL` | URL du service / domaine personnalisé | Moyen | Un mauvais hôte rompt les liens d'invitation et les URLs de partage. |
| `admin_email` | votre propre adresse | Faible | La valeur par défaut est une adresse fictive. Le premier administrateur se connecte avec cette adresse et le mot de passe généré ; changez le mot de passe après la première connexion. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, dimensionnement et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à AFFiNE partagée avec la variante GKE est décrite dans **[Affine_Common](Affine_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : AFFiNE sur Cloud Run](../labs/Affine_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [AFFiNE sur GKE Autopilot](Affine_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [AFFiNE Common — Shared Application Configuration](Affine_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Penpot sur Google Cloud Run](Penpot_CloudRun.md), [Excalidraw sur Google Cloud Run](Excalidraw_CloudRun.md) dans la solution **Design & Visual Collaboration**.
