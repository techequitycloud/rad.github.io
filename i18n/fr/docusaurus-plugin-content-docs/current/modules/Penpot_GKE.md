---
title: "Guide de configuration du module Penpot GKE"
description: "Référence de configuration pour déployer Penpot sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Penpot_GKE.md @ cd6b5825 sha256:5d44d1ebe225 -->

# Guide de configuration du module Penpot GKE {#penpot-gke-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Penpot_GKE.png" alt="Penpot GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit chaque variable de configuration disponible dans le module `Penpot_GKE`. `Penpot_GKE` est un **module wrapper** qui associe le module d'infrastructure générique [`App_GKE`](./App_GKE.md) à la configuration d'application partagée [`Penpot_Common`](./Penpot_Common) pour déployer [Penpot](https://penpot.app/) — un outil de conception et de prototypage open source — sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration de `Penpot GKE` correspondent directement aux mêmes options dans `App GKE`. Lorsqu'une variable a un comportement identique, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et valeurs par défaut **propres à Penpot** sont décrites en détail ici.

> **Note :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

---

## Coût de Penpot sur RAD et comparaison {#what-penpot-costs-on-rad-and-how-that-compares}

**Pour une équipe de design de dix personnes, Penpot sur le module GKE Autopilot de RAD coûte environ 143 $ US par mois, sans licence par utilisateur.** GKE convient à un Penpot qui doit rester en ligne, passer à l'échelle sur plusieurs pods ou s'exécuter aux côtés d'autres charges de travail Kubernetes. Pour un coût minimal, le [module Cloud Run](Penpot_CloudRun.md) exécute le même Penpot pour environ 99 $ US par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour étudier en vue d'une certification, pour une démo, pour une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 143 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Google Cloud running cost | Facturé par Google sur votre propre compte de facturation (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **191 crédits par jour**, soit environ 5 730 par mois (environ 573 $ US au prix de la recharge ; estimé à partir des prix publics de Google, et incluant les frais de cluster) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 2 Gio | 72,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **environ 143 $ US**, ou environ 216 $ US sans le niveau gratuit |

- Le niveau gratuit de GKE couvre les frais de gestion d'un cluster Autopilot ou zonal par compte de facturation, il ne s'applique donc que si c'est votre seul cluster de ce type. Cloud SQL coûte le même prix en africa-south1 (Johannesburg) ; le pod et la VM coûtent environ 10 % de plus là-bas.
- **GKE Autopilot ne s'adapte pas à zéro.** Au moins un pod Penpot s'exécute en permanence, le coût ci-dessus est donc le même que quelqu'un l'utilise ou non ; des pods supplémentaires ne sont ajoutés qu'en cas de charge.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- **Penpot vend sa propre formule hébergée Unlimited** : **7 $ US par éditeur et par mois**, plafonnée à **175 $ US/mois** quelle que soit la taille de l'équipe (penpot.app/pricing, 8 octobre 2026) — environ 70 $ US/mois pour dix éditeurs. Il existe également une formule Professional gratuite, plafonnée à 8 membres d'équipe pour la collaboration en temps réel.
- Le chiffre RAD relatif au projet géré par vos soins est plus élevé en termes financiers car il s'agit d'une infrastructure dédiée — une instance Cloud SQL dédiée et des services Cloud Run, ainsi que le bus d'événements Redis obligatoire pour la collaboration en temps réel — plutôt que d'une tranche du cloud multi-locataire de Penpot.
- Un VPS nu — un Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU / 4 Go, tous deux à environ 24 $ US/mois — surclasse les deux chiffres RAD, au prix d'avoir à exécuter vous-même PostgreSQL, Redis, les sauvegardes et les correctifs.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Penpot s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro : **supprimer l'ensemble du projet et le restaurer dans les 30 jours pour presque rien.** Cela convient beaucoup mieux à un usage occasionnel — préparation d'une certification, environnement de démo, activité saisonnière — que l'exécution continue de Penpot.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le
  projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation
  étant déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la
  suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou le cluster GKE
  un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 429 $ par mois que coûterait un fonctionnement en continu.**
  Déployez Penpot, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois, ainsi que le temps pendant lequel Penpot a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Un vrai manque : le bucket de sauvegarde ne survit pas.** Les sauvegardes de Penpot sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez apporté des modifications à Penpot que vous souhaitez conserver, extrayez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant de procéder à la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot ne s'adapte pas à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Le coût d'un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 175 crédits (17,50 $), car RAD recrée le projet et les services partagés avant Penpot. La suppression ne fait faire des économies que si Penpot devait par ailleurs rester inutilisé pendant environ 4 jours ou plus dans votre propre projet (environ 4,75 $ par jour), ou environ 1 jour ou plus dans un projet géré par RAD (191 crédits par jour).
- **La majeure partie du coût d'exécution provient généralement de la base de données et de la machine virtuelle partagée de fichiers/cache.**
  Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise.
  Par conséquent, supprimer Penpot alors qu'un autre service partage le
  projet ne permet d'économiser que la partie calcul propre à Penpot.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Tarifs publics de Google Cloud issus de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits journaliers ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de suspension/restauration et les précisions concernant les objets Cloud Storage sans suppression différée ; [Tarifs de Penpot](https://penpot.app/pricing).

---

## Référence de configuration standard {#standard-configuration-reference}

Les zones de configuration suivantes sont fournies par le module sous-jacent `App_GKE`. Consultez les sections liées du [Guide de configuration App_GKE](./App_GKE.md) pour une documentation complète.

| Configuration Area | App GKE.md Section | Penpot-Specific Notes |
|---|---|---|
| Projet et identité | §2 IAM et contrôle d'accès | Identique. |
| Application Identity | §3.A Compute (GKE Autopilot) | Valeurs par défaut spécifiques à Penpot ; voir [Group 2: Application Identity](#group-2-application-identity). |
| Runtime & Scaling | §3.A Compute (GKE Autopilot) | Valeurs par défaut spécifiques à Penpot pour `container_port`, `cpu_limit`, `memory_limit` et `timeout_seconds` ; voir [Group 3: Runtime & Scaling](#group-3-runtime--scaling). |
| Penpot Application Config | *(Penpot-specific)* | `penpot_flags`, `jvm_max_heap`, `jvm_min_heap`, `public_uri` ; voir [Group 5: Penpot Application Configuration](#group-5-penpot-application-configuration). |
| SMTP Configuration | *(Penpot-specific)* | Variables SMTP de premier niveau pour les e-mails d'invitation ; voir [Group 8: SMTP Configuration](#group-8-smtp-configuration). |
| Environment Variables & Secrets | §3 Core Service Configuration | Un secret généré automatiquement (`PENPOT_SECRET_KEY`) ; voir [Group 7: Environment Variables & Secrets](#group-7-environment-variables--secrets). |
| Réseau et politiques réseau | §3.D Réseau et politiques réseau | Identique. |
| Initialization Jobs & CronJobs | §3.E Initialization Jobs & CronJobs | Un job `db-init` par défaut (provenant de `Penpot Common`) crée la base de données et l'utilisateur ; Penpot exécute ensuite ses propres migrations de schéma au démarrage ; voir [Group 9: Jobs & Scheduled Tasks](#group-9-jobs--scheduled-tasks). |
| Additional Services | §3.F Additional Services | Le frontend et l'exportateur sont provisionnés automatiquement en tant que services additionnels ; voir [How Penpot GKE Relates to App GKE](#how-penpot-gke-relates-to-app-gke). |
| Storage — NFS | §3.C Storage (NFS / GCS / GCS Fuse) | `enable_nfs` a pour valeur par défaut `true` ; requis lorsqu'aucun `redis_host` explicite n'est fourni ; voir [Group 10: Storage & Filesystem — NFS](#group-10-storage--filesystem--nfs). |
| Storage — GCS | §3.C Storage (NFS / GCS / GCS Fuse) | Bucket GCS `assets` (`gcs-<service-name>-assets`) provisionné automatiquement ; accessible via Workload Identity ADC ; voir [Group 11: Storage & Filesystem — GCS](#group-11-storage--filesystem--gcs). |
| Database Configuration | §3.B Database (Cloud SQL) | **PostgreSQL 15 requis** ; voir [Group 12: Database Configuration](#group-12-database-configuration). |
| Planification et rétention des sauvegardes | §3.B Base de données (Cloud SQL) | Identique. |
| Scripts SQL personnalisés | §3.E Jobs d'initialisation et CronJobs | Identique. |
| Observability & Health Checks | §3.A Compute (GKE Autopilot) | Les sondes de santé ciblent `/api/health` ; voir [Group 14: Observability & Health](#group-14-observability--health). |
| Cloud Armor WAF | §4.A Cloud Armor WAF | Place une politique Cloud Armor en amont des pages et de l'API. Active la Gateway. L'ancienne adresse http ne fait que rediriger. |
| Identity-Aware Proxy | §4.B Identity-Aware Proxy (IAP) | Demande une authentification Google en amont des pages et de l'API. Nécessite `enable_custom_domain = true` et un client OAuth ; la formule le refuse sans la Gateway. L'ancienne adresse http ne fait que rediriger. |
| Autorisation binaire | §4.C Autorisation binaire | Identique. |
| Contrôles de service VPC | §4.D Contrôles de service VPC | Identique. |
| Pilote CSI du magasin de secrets | §4.E Pilote CSI du magasin de secrets | Toujours activé — aucune configuration requise. |
| Trafic et Ingress | §5 Trafic et Ingress | Identique. |
| CDN | §5.B CDN | Identique. |
| Custom Domain & Static IP | §5.C Static IP Reservation | `public_uri` doit être mis à jour pour correspondre au domaine personnalisé ; voir [Group 15: Custom Domain & Static IP](#group-15-custom-domain--static-ip). |
| Déclencheurs Cloud Build | §6.A Déclencheurs Cloud Build | Identique. |
| Pipeline Cloud Deploy | §6.B Pipeline Cloud Deploy | Identique. |
| Image Mirroring | §6.C Image Mirroring | `enable_image_mirroring` a pour valeur par défaut `true` ; les images Penpot sont hébergées sur Docker Hub. |
| Pod Disruption Budgets | §7.A Pod Disruption Budgets | `enable_pod_disruption_budget` a pour valeur par défaut `false` ; voir [Group 15: Reliability Policies](#group-15-reliability-policies). |
| Contraintes de répartition de topologie | §7.B Contraintes de répartition de topologie | Identique. |
| Quotas de ressources | §7.C Quotas de ressources | Identique. |
| Auto Password Rotation | §7.D Auto Password Rotation | Voir [Group 12: Database Configuration](#group-12-database-configuration). |
| Redis Cache | §8.A Redis / Memorystore | `enable_redis` a pour valeur par défaut `true` — Redis est **obligatoire** pour le pub/sub WebSocket ; voir [Group 16: Redis (WebSocket Pub/Sub)](#group-16-redis-websocket-pubsub). |
| Import de sauvegarde | §8.B Backup Import | Voir [Group 6: Backup & Maintenance](#group-6-backup--maintenance). |
| Maillage de services (ASM) | §8.C Maillage de services (ASM via Fleet) | Identique. |
| Multi-Cluster Services | §8.D Multi-Cluster Services (MCS) | `enable_multi_cluster_service` existe sur `App_GKE` mais n'est **pas** mis en miroir sur `Penpot_GKE` — le MCS n'est pas configurable pour ce module. |

---

## Lien entre Penpot GKE et App GKE {#how-penpot-gke-relates-to-app-gke}

`Penpot GKE` transmet toutes les variables à `App GKE` et ajoute un sous-module `Penpot Common` qui fournit les valeurs par défaut et la configuration d'application spécifiques à Penpot. Les principaux effets sont les suivants :

1. **PostgreSQL 15 est requis.** Le backend Clojure de Penpot ne prend en charge que PostgreSQL. `Penpot Common` code en dur `database_type = "POSTGRES_15"` dans le `config` qu'il assemble — cela n'est pas piloté par une variable. `Penpot GKE` déclare bien sa propre variable `database_type` (par défaut `"POSTGRES"`, selon la convention de `App_GKE`), mais celle-ci n'est jamais transmise à `Penpot Common` ni à la configuration appliquée de `App_GKE`, de sorte que sa définition n'a aucun effet.
2. **Trois services coordonnés sont déployés.** Penpot GKE déploie trois services Kubernetes distincts fonctionnant de concert :
   - **Backend** (charge de travail principale, port 6060) : l'API HTTP Clojure, le serveur WebSocket et le planificateur de jobs. Géré par App GKE en tant que déploiement principal.
   - **Frontend** (service additionnel, port du service `80` → port du conteneur `8080`, le serveur nginx du frontend Penpot n'écoutant pas sur le port 80) : un conteneur nginx servant la SPA ClojureScript/React. Il transmet les requêtes `/api` et `/ws` au backend via son adresse de service interne au cluster.
   - **Exporter** (service additionnel, port 6061) : un navigateur sans interface graphique (headless) Node.js + Puppeteer/Chromium qui restitue les pages de design pour l'export en PDF, PNG et SVG. Chromium navigue vers le service frontend pour rendre les pages avant la capture.
3. **L'URI de l'exporter est injectée automatiquement.** `PENPOT_EXPORTER_URI` est défini sur l'URL interne au cluster du service exporter (`http://<service-name>-exporter.<namespace>.svc.cluster.local:6061`) lors du déploiement. Vous n'avez pas besoin de configurer cela manuellement.
4. **Redis est obligatoire.** Tous les réplicas du backend Penpot partagent l'état des événements WebSocket via le mécanisme pub/sub de Redis (base de données 0). Sans Redis, la collaboration en temps réel sur les designs multi-utilisateurs est immédiatement interrompue dès qu'il y a plus d'un réplica de backend en cours d'exécution — les utilisateurs situés sur des réplicas différents ne peuvent pas voir les modifications des autres.
5. **Un bucket GCS `assets` est provisionné automatiquement.** `Penpot Common` fournit un bucket (`name_suffix = "assets"`, nom complet `gcs-<service-name>-assets`) pour les ressources de design (polices, images, miniatures, fichiers importés). Le backend lit et écrit dans ce bucket à l'aide de Workload Identity ADC — aucun identifiant explicite n'est requis.
6. **`public_uri` est automatiquement défini sur l'URL de service prédite.** L'URL prédite est transmise à `Penpot Common` en tant que `public_uri`. Pour les déploiements avec domaine personnalisé, vous devez remplacer `public_uri` via `environment_variables` pour correspondre à l'URL utilisée par les utilisateurs, afin que la SPA frontend, les liens du backend et la navigation de l'exporter utilisent tous la bonne URL de base.
7. **Un secret au niveau de l'application est généré automatiquement.** `Penpot Common` crée `PENPOT_SECRET_KEY` — une valeur aléatoire de 64 caractères stockée dans Secret Manager sous le nom de `secret-<prefix>-penpot-key` — qui correspond à la clé de signature JWT partagée utilisée à la fois par le backend et par l'exporter. Il est injecté en tant que variable d'environnement secrète via `module_secret_env_vars = module.penpot_app.secret_ids`, et l'exporter y fait également référence directement (`secret_env_vars = { PENPOT_SECRET_KEY = "PENPOT_SECRET_KEY" }`) puisque son schéma de configuration exige `:secret-key`, sous peine de voir le conteneur s'arrêter au démarrage. Le secret `DB_PASSWORD` est provisionné automatiquement par `App GKE`.
8. **Dimensionnement du tas JVM.** Le backend Clojure s'exécute sur la JVM. `jvm_max_heap` et `jvm_min_heap` contrôlent l'allocation du tas JVM et doivent être dimensionnés par rapport à `memory_limit`.
9. **`timeout_seconds` est défini par défaut à 3600 secondes.** Les opérations d'export importantes (PDF/PNG de designs complexes) peuvent prendre plusieurs minutes. Le délai d'attente maximal de 3600 secondes permet de gérer même les jobs d'export très volumineux.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-1--project--identity).

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | *(requis)* | ID du projet GCP. |
| `region` | `"us-central1"` | Région GCP pour le déploiement des ressources. Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. Également utilisée comme emplacement pour le bucket GCS `assets`. |

---

## Groupe 2 : Identité de l'application {#group-2-application-identity}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-3--application-identity) pour les descriptions.

**Valeurs par défaut spécifiques à Penpot :**

| Variable | Valeur par défaut Penpot GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `application_name` | `"penpot"` | `"gkeapp"` | Utilisé comme nom de base pour toutes les ressources GCP et Kubernetes. Le service frontend est nommé `<application_name>-frontend` et l'exporter `<application_name>-exporter`. **Ne pas modifier après le déploiement.** |
| `display_name` | `"Penpot - Open Source Design Tool"` | `"App GKE Application"` | Affiché dans l'interface utilisateur de la plate-forme et les tableaux de bord. Modifiable à loisir. |
| `description` | `"Penpot - Open-source design and prototyping tool for teams"` | `"App GKE Custom Application…"` | Libellé descriptif. Modifiable à loisir. |
| `application_version` | `"latest"` | `"1.0.0"` | Tag de version appliqué aux **trois** images de conteneurs Penpot (backend, frontend, exporter). Ces trois images doivent utiliser le même tag de version pour garantir la compatibilité des API — ne mélangez pas les versions entre les services. Éinglez une version spécifique (par exemple `"2.3.0"`) pour la production. `latest` installe la version 2.20.0, la version avec laquelle ce module a été testé. |

---

## Groupe 3 : Exécution et mise à l'échelle {#group-3-runtime--scaling}

La plupart des variables se comportent de manière identique à `App_GKE`. Voir [App_GKE Groupe 4](./App_GKE.md#group-4--runtime--scaling).

**Valeurs par défaut et comportement spécifiques à Penpot :**

> **Remarque :** Les variables de mise à l'échelle (`min_instance_count`, `max_instance_count`) et les variables de ressources (`cpu_limit`, `memory_limit`) s'appliquent au service **backend**. Les services frontend et exporter possèdent leurs propres limites de ressources définies en interne :
> - Frontend : `1000m` CPU, `512Mi` mémoire, mise à l'échelle avec `min_instance_count` / `max_instance_count`
> - Exporter : `2000m` CPU, `2Gi` mémoire, 1 réplica minimum, mise à l'échelle jusqu'à `max_instance_count`

| Variable | Valeur par défaut Penpot GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `container_port` | `6060` | `8080` | Port HTTP + WebSocket Clojure du backend Penpot. Ne pas modifier — la configuration du proxy nginx frontend est codée en dur pour se connecter au backend sur ce port via l'adresse de service interne au cluster. |
| `cpu_limit` | `"2000m"` | `"1000m"` | 2 vCPU constituent le minimum pour le backend JVM soumis à une charge collaborative. La JVM elle-même nécessite environ 500m au repos ; les connexions WebSocket simultanées et les opérations sur les fichiers de design exigent une marge de manœuvre supplémentaire. |
| `memory_limit` | `"2Gi"` | `"512Mi"` | La JVM requiert davantage de marge de mémoire que les applications Node.js ou Python classiques. Avec `jvm_max_heap = "1g"`, le conteneur a besoin d'au moins 1,5 Gi pour absorber la surcharge de la JVM, l'OS et les caches de fichiers en mémoire de Penpot. 2 Gi constituent le minimum recommandé ; augmentez à 4 Gi pour les équipes importantes ou les fichiers de design complexes. |
| `min_instance_count` | `1` | `1` | Toujours au moins un pod en cours d'exécution. Une mise à l'échelle à zéro entraîne des déconnexions WebSocket pour les collaborateurs actifs ainsi qu'un délai de démarrage à froid de la JVM de 60 à 120 secondes. |
| `max_instance_count` | `3` | `3` | Nombre maximal de réplicas pour le backend. Tous les réplicas partagent l'état de conception via Redis — la mise à l'échelle horizontale est sûre. |
| `timeout_seconds` | `3600` | `300` | Délai d'attente maximal pour accommoder les opérations d'exportation volumineuses (PDF/PNG de designs complexes multi-pages). La valeur maximale autorisée est de 3 600 secondes. |
| `enable_cloudsql_volume` | `true` | `true` | Le sidecar Cloud SQL Auth Proxy est requis. Le backend Penpot se connecte à PostgreSQL via le socket Unix d'Auth Proxy. |
| `enable_image_mirroring` | `true` | `true` | Les images Penpot sont hébergées sur Docker Hub. La mise en miroir vers Artifact Registry évite les limites de taux et satisfait aux exigences de Binary Authorization. Appliqué à l'image du backend ; les images du frontend et de l'exportateur sont également mises en miroir automatiquement. |

Les variables d'exécution restantes (`deploy_application`, `container_image`, `container_build_config`, `enable_vertical_pod_autoscaling`, `container_protocol`, `container_resources`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels`) se comportent comme décrit dans [App_GKE Groupe 4](./App_GKE.md#group-4--runtime--scaling).

---

## Groupe 4 : Accès et réseau {#group-4-access--networking}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-20--identity-aware-proxy), [App_GKE](./App_GKE.md#group-19--access--networking), et [App_GKE](./App_GKE.md#group-21--cloud-armor--cdn).

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Demande une connexion Google devant les pages et l'API. Nécessite `enable_custom_domain = true` et un client OAuth ; la formule refuse l'activation sans la Gateway. L'ancienne adresse http fait uniquement office de redirection. |
| `iap_authorized_users` | `[]` | Utilisateurs individuels ou comptes de service ayant accès à IAP. |
| `iap_authorized_groups` | `[]` | Groupes Google ayant accès à IAP. |
| `iap_oauth_client_id` | `""` | ID client OAuth pour la configuration IAP. |
| `iap_oauth_client_secret` | `""` | Secret client OAuth pour la configuration IAP. |
| `enable_custom_domain` | `true` | Configure Ingress/Gateway pour le routage de domaines personnalisés avec des certificats SSL gérés. Activé par défaut — une passerelle (Gateway) avec une IP statique est provisionnée automatiquement. Lors de l'utilisation d'un domaine personnalisé, mettez à jour `PENPOT_PUBLIC_URI` dans `environment_variables` pour correspondre au domaine. |
| `application_domains` | `[]` | Noms de domaines personnalisés (par ex. `["penpot.example.com"]`). |
| `reserve_static_ip` | `true` | Réserve une IP statique globale pour l'équilibreur de charge. Recommandé lors de l'utilisation d'un domaine personnalisé. |
| `static_ip_name` | `""` | Nom de l'IP réservée ; auto-généré si vide. |
| `network_tags` | `["nfsserver"]` | Tags de pare-feu appliqués aux nœuds du cluster GKE. Le tag `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_cloud_armor` | `false` | Place une politique Cloud Armor en amont des pages et de l'API. Active la passerelle (Gateway). L'ancienne adresse http ne fait que rediriger. |
| `admin_ip_ranges` | `[]` | Plages CIDR d'administration autorisées via Cloud Armor. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Nom de la politique de sécurité Cloud Armor à attacher. |
| `enable_vpc_sc` | `false` | Active l'application du périmètre des contrôles de service VPC. |
| `enable_cdn` | `false` | Active Cloud CDN sur l'équilibreur de charge. |

---

## Group 5: Penpot Application Configuration {#group-5-penpot-application-configuration}

Ces variables sont spécifiques à Penpot et sont transmises directement à `Penpot Common`. Elles contrôlent le comportement d'exécution du backend Clojure et l'allocation des ressources JVM.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `penpot_flags` | `"disable-registration enable-login disable-demo-users"` | Chaînes d'indicateurs séparées par des espaces | Indicateurs de fonctionnalités Penpot séparés par des espaces qui contrôlent quelles fonctionnalités et méthodes d'authentification sont actives. La même chaîne d'indicateurs est transmise à la fois au backend et au conteneur nginx du frontend afin que le rendu des fonctionnalités de la SPA corresponde aux capacités du backend. Un indicateur d'inscription est ignoré : `registration_open` décide. Indicateurs clés : `enable-login-with-password` (connexion standard par nom d'utilisateur/mot de passe), `disable-demo-users` (désactive le compte de démonstration accessible sans inscription), `enable-oidc` (active le fournisseur OIDC générique), `enable-google-login`, `enable-github-login`. Les indicateurs sont appliqués au démarrage — les modifier nécessite un redémarrage du pod. |
| `admin_email` | `"admin@example.com"` | Adresse e-mail | Adresse e-mail du premier compte, créé par le module sur un site sans compte ; son mot de passe se trouve dans le secret `admin_password_secret`. |
| `registration_open` | `false` | `true` / `false` | Indique si les visiteurs peuvent créer eux-mêmes un compte. Décide d'un indicateur d'inscription dans `penpot_flags`. |
| `jvm_max_heap` | `"1g"` | Chaîne de taille de tas JVM (par ex. `"1g"`, `"2g"`, `"512m"`) | Taille maximale du tas (heap) JVM pour le backend Penpot. Doit être définie à environ la moitié de `memory_limit` pour laisser une marge pour la surcharge de la JVM, les tampons hors-tas Netty/HttpKit et l'OS. Pour un conteneur de 2 Gi, `"1g"` est approprié. Pour un conteneur de 4 Gi, utilisez `"2g"`. Définir `jvm_max_heap` près de `memory_limit` risque des arrêts dus à des OOM (OOM kills) causés par la croissance de la mémoire hors-tas. |
| `jvm_min_heap` | `"512m"` | Chaîne de taille de tas JVM | Taille initiale du tas JVM. Contrôle la quantité de tas que la JVM réserve au démarrage. Un `jvm_min_heap` plus élevé réduit la fréquence des pauses d'expansion du tas JVM mais augmente l'empreinte mémoire de base du pod. Pour les déploiements de production, définir `jvm_min_heap` égal à `jvm_max_heap` élimine toutes les pauses de redimensionnement du tas au prix d'une réservation de mémoire constante plus élevée. |

### Validating Group 5 Settings {#validating-group-5-settings}

**Google Cloud Console :**
- **GKE Workloads:** Accédez à **Kubernetes Engine → Workloads**, sélectionnez le déploiement du backend Penpot et vérifiez que les variables d'environnement incluent `PENPOT_FLAGS`, `JVM_MAX_HEAP` et `JVM_MIN_HEAP`.

**gcloud CLI / kubectl :**
```bash
# Confirm Penpot feature flags are set in the backend pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep PENPOT_FLAGS

# Check JVM heap settings
kubectl exec -n NAMESPACE POD_NAME -- env | grep JVM

# View backend startup logs to confirm JVM initialisation and flag parsing
kubectl logs -n NAMESPACE POD_NAME --since=5m | grep -i "flags\|heap\|migration\|started"
```

---

## Groupe 6 : Sauvegarde et maintenance {#group-6-backup--maintenance}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-17--backup--maintenance).

**Valeurs par défaut spécifiques à Penpot :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Quotidiennement à 02:00 UTC. Ajustez pour correspondre à votre objectif de point de récupération (Recovery Point Objective). |
| `backup_retention_days` | `7` | Rétention de 7 jours. Augmentez pour les déploiements de production ; les fichiers de conception et l'historique des projets sont irremplaçables. |

**Importation de sauvegarde** — Penpot GKE prend en charge l'importation d'une sauvegarde de base de données existante lors du premier déploiement :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_backup_import` | `false` | Lorsque défini sur `true`, exécute un job d'importation unique pendant le déploiement pour restaurer la sauvegarde spécifiée par `backup_file`. |
| `backup_source` | `"gcs"` | Laisser à `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_uri` | `""` | Inutilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_file` | `"backup.sql"` | Nom de fichier d'une sauvegarde déjà placée dans le bucket de sauvegardes géré par le module. Utilisé uniquement lorsque `enable_backup_import = true`. |
| `backup_format` | `"sql"` | Format du fichier de sauvegarde. Valeurs prises en charge : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve dépend d'une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `PENPOT_SECRET_KEY` : les jetons d'accès sont signés avec celle-ci, de sorte que les jetons créés avant cessent de fonctionner sous une autre clé. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde la nomme dans son journal. Une restauration ne s'arrête pas pour cela : avec une autre clé, tout le reste est présent, seule celle-ci ne l'est pas. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { PENPOT_SECRET_KEY = "..." }`. Une clé n'est prise qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après une restauration » (Keys after a restore). |

> **Remarque :** Une importation de sauvegarde restaure uniquement la base de données PostgreSQL. Les fichiers de ressources de conception stockés dans le bucket GCS `assets` (`gcs-<service-name>-assets`) doivent être migrés séparément — copiez-les dans le bucket de ressources une fois la restauration de la base de données terminée.

---

## Groupe 7 : Variables d'environnement et secrets {#group-7-environment-variables--secrets}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

**Un secret au niveau de l'application est généré automatiquement.** `Penpot Common` crée `PENPOT_SECRET_KEY` (une valeur aléatoire de 64 caractères stockée dans Secret Manager en tant que `secret-<prefix>-penpot-key`) — la clé de signature JWT partagée utilisée par le backend et l'exportateur. Elle est exposée via la sortie `secret_ids` et injectée en tant que `module_secret_env_vars` ; l'exportateur y fait en outre directement référence puisque son schéma de configuration requiert `:secret-key`. Penpot ne crée par ailleurs aucun mot de passe administrateur ni autre secret d'application. Le mot de passe de la base de données (`DB_PASSWORD`) est provisionné automatiquement par `App GKE`.

**`PENPOT_PUBLIC_URI` est injecté automatiquement** par le module en utilisant l'URL de service prédite. Pour le surcharger (par exemple, lors de l'utilisation d'un domaine personnalisé), définissez-le explicitement dans `environment_variables` :

```
environment_variables = {
  PENPOT_PUBLIC_URI = "https://penpot.example.com"
}
```

**`PENPOT_EXPORTER_URI` est injecté automatiquement** par le bloc local `penpot.tf`. Il est défini sur l'URL interne au cluster du service d'exportation. Ne surchargez pas cette valeur sauf si vous déployez un exportateur personnalisé à une autre adresse.

Les variables standard (`environment_variables`, `secret_environment_variables`, `secret_rotation_period`, `secret_propagation_delay`, `manage_storage_kms_iam`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Group 8: SMTP Configuration {#group-8-smtp-configuration}

Penpot utilise SMTP pour les e-mails d'invitation (invitation de membres d'équipe à une organisation Penpot) et les notifications de réinitialisation de mot de passe. Le protocole SMTP est facultatif : sans lui, Penpot fonctionne toujours pleinement pour les utilisateurs invités et la connexion, mais les e-mails d'invitation et de réinitialisation de mot de passe ne peuvent pas être envoyés.

**Connexion sans serveur de messagerie.** Penpot demande à chaque nouveau compte de confirmer son adresse e-mail et refuse la connexion tant que cela n'est pas fait. Tant que `smtp_enabled` est `false`, ce message ne peut jamais être envoyé, le module désactive donc la confirmation (`disable-email-verification` est ajouté aux indicateurs) et un nouveau compte peut se connecter immédiatement. Pour conserver la confirmation, configurez `smtp_enabled = true` avec un serveur de messagerie opérationnel, ou ajoutez vous-même `enable-email-verification` dans `penpot_flags`. Un compte enregistré alors que la confirmation était encore demandée reste non confirmé après la mise à jour : réenregistrez-le avec une autre adresse ou confirmez-le dans la base de données.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `smtp_enabled` | `false` | Active l'envoi d'e-mails SMTP. Lorsque `false`, tous les e-mails d'invitation et de notification sont ignorés silencieusement. |
| `smtp_from` | `""` | Adresse e-mail de l'expéditeur affichée dans les e-mails sortants (par ex. `"noreply@example.com"`). |
| `smtp_reply_to` | `""` | Adresse e-mail de réponse pour les e-mails sortants. Laissez vide pour utiliser `smtp_from`. |
| `smtp_host` | `""` | Nom d'hôte du serveur SMTP (par ex. `"smtp.mailgun.org"`, `"smtp.sendgrid.net"`). Requis lorsque `smtp_enabled = true`. |
| `smtp_port` | `587` | Port du serveur SMTP. `587` est le port STARTTLS standard. Utilisez `465` pour SSL/TLS, `25` pour non chiffré (non recommandé). |
| `smtp_username` | `""` | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_use_tls` | `true` | Active la négociation STARTTLS. Recommandé pour le port 587. |
| `smtp_use_ssl` | `false` | Active SSL/TLS direct. À utiliser pour le port 465. Exclusif avec `smtp_use_tls`. |

> **Mot de passe SMTP :** Le mot de passe SMTP n'est pas une variable de premier niveau. Ajoutez-le via `secret_environment_variables` pour le garder hors de l'état Terraform :
> ```
> secret_environment_variables = {
>   PENPOT_SMTP_PASSWORD = "your-smtp-password-secret-name"
> }
> ```

### Validating SMTP Settings {#validating-smtp-settings}

**gcloud CLI / kubectl :**
```bash
# Confirm SMTP environment variables are set in the backend pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep -i smtp

# Check backend logs for SMTP configuration confirmation
kubectl logs -n NAMESPACE POD_NAME | grep -i "smtp\|email\|mail"
```

---

## Groupe 9 : Jobs et tâches planifiées {#group-9-jobs--scheduled-tasks}

Ces variables se comportent comme décrit dans [App_GKE](./App_GKE.md#group-11--workload-automation).

**Job `db-init` par défaut :** Lorsque `initialization_jobs` est vide (valeur par défaut), `Penpot Common` fournit un job Kubernetes `db-init` (image `postgres:15-alpine`, script `scripts/db-init.sh`, `execute_on_apply = true`) qui crée la base de données PostgreSQL et l'utilisateur de l'application. L'application Clojure de Penpot gère ensuite la création du schéma et la migration en interne au démarrage du backend, avant d'accepter les connexions HTTP ou WebSocket. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré.

**CronJobs :**

La variable `cron_jobs` est disponible pour les tâches planifiées personnalisées telles que les jobs d'exportation par lot ou le traitement analytique. Consultez [App_GKE](./App_GKE.md#group-11--workload-automation) pour la documentation complète du schéma.

> **Remarque :** Les CronJobs GKE utilisent les champs `restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds` et `suspend`. Les champs de style Cloud Run (`parallelism`, `paused`, `max_retries`, `task_count`) ne sont pas disponibles.

**Services supplémentaires :** Le frontend et l'exportateur sont provisionnés automatiquement — vous n'avez pas besoin de les ajouter via `additional_services`. La variable `additional_services` est disponible pour tout service supplémentaire au-delà des trois services standard (par exemple, un processeur de webhook personnalisé ou un service sidecar d'exportation de métriques).

---

## Groupe 10 : Stockage et système de fichiers — NFS {#group-10-storage--filesystem--nfs}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-13--nfs-storage).

**Valeurs par défaut spécifiques à Penpot :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_nfs` | `true` | Le stockage NFS est activé par défaut. Lorsque `enable_redis = true` et qu'aucun `redis_host` externe n'est fourni, le module utilise l'IP du serveur NFS comme hôte Redis. Si vous désactivez NFS, vous devez fournir un `redis_host` explicite — sans Redis, la collaboration en temps réel est indisponible. |
| `nfs_mount_path` | `"/mnt/nfs"` | Le chemin où le volume NFS est monté à l'intérieur du conteneur. Penpot n'utilise pas NFS directement pour le stockage applicatif — dans ce module, NFS héberge principalement et conjointement le processus Redis utilisé pour la publication/abonnement WebSocket. |

---

## Groupe 11 : Stockage et système de fichiers — GCS {#group-11-storage--filesystem--gcs}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE Groupe 14](./App_GKE.md#group-14--cloud-storage).

**Bucket provisionné automatiquement et spécifique à Penpot :**

`Penpot Common` provisionne automatiquement un bucket GCS (`name_suffix = "assets"`, nom complet `gcs-<service-name>-assets`) pour le stockage des éléments de design. Contrairement à Paperless-ngx (qui utilise GCS FUSE pour le stockage des documents), le backend Clojure de Penpot accède à ce bucket **de manière native via Workload Identity ADC** — aucun montage de volume GCS FUSE n'est requis. Le backend utilise le SDK Java GCS pour lire et écrire les éléments de design directement.

| Bucket | `name_suffix` | Méthode d'accès | Objectif |
|---|---|---|---|
| Provisionné automatiquement | `assets` | Workload Identity ADC (SDK GCS) | Éléments de design : polices, images, miniatures, téléversements de fichiers |

Les variables d'environnement suivantes sont injectées automatiquement par `Penpot Common` :
- `PENPOT_STORAGE_BACKEND=gcs` — indique à Penpot d'utiliser GCS comme backend de stockage des éléments
- `PENPOT_STORAGE_GCS_BUCKET_NAME` — défini sur le nom du bucket provisionné

Vous n'avez pas besoin de configurer manuellement les identifiants GCS. Le compte de service Kubernetes du backend est lié à un compte de service GCP disposant des autorisations Storage Object Admin sur le bucket d'éléments via Workload Identity.

Les variables `create_cloud_storage`, `storage_buckets`, `gcs_volumes`, `manage_storage_kms_iam`, `enable_artifact_registry_cmek`, `max_images_to_retain`, `delete_untagged_images` et `image_retention_days` se comportent comme décrit dans [App_GKE Groupe 14](./App_GKE.md#group-14--cloud-storage).

---

## Groupe 12 : Configuration de la base de données {#group-12-database-configuration}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-16--database-configuration).

**Valeurs par défaut et restrictions spécifiques à Penpot :**

| Variable | Valeur par défaut Penpot GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `db_name` | `"penpot"` | `"gkeappdb"` | Nom de la base de données PostgreSQL créée pour Penpot. **Immuable après le déploiement** — modifier cette valeur recrée la base de données et détruit tous les projets Penpot, fichiers de design et données d'équipe. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"penpot"` | `"gkeappuser"` | Utilisateur PostgreSQL pour Penpot. **Immuable après le déploiement.** Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | `32` | Longueur du mot de passe de base de données généré automatiquement. Plage valide : 16 à 64 caractères. |

> **Important :** Penpot nécessite PostgreSQL. La variable `database_type` déclarée sur `Penpot_GKE` n'est présente que pour la convention de mise en miroir des variables du socle (par défaut `"POSTGRES"`) — elle n'est jamais transmise à `Penpot Common` ni à `App_GKE`, de sorte que sa modification n'a **aucun effet**. Le moteur de base de données réellement provisionné est toujours `POSTGRES_15`, codé en dur dans `Penpot Common`.

**Découverte de l'instance Cloud SQL :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `sql_instance_name` | `""` | Nom d'une instance Cloud SQL existante à utiliser. Laisser vide pour découvrir automatiquement une instance gérée par Services GCP ou créer une instance intégrée (inline). |
| `sql_instance_base_name` | `"app-sql"` | Nom de base pour l'instance Cloud SQL intégrée (inline) lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté. |

**Rotation automatique des mots de passe :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_auto_password_rotation` | `false` | Déploie un job de rotation automatique du mot de passe de la base de données. Lorsque `true`, le mot de passe de la base de données est renouvelé selon le calendrier défini par `secret_rotation_period` et les pods GKE sont redémarrés pour prendre en compte la nouvelle information d'identification. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

---

## Groupe 13 : Scripts SQL personnalisés {#group-13-custom-sql-scripts}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-18--custom-sql-scripts).

Variables disponibles : `enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root`.

---

## Groupe 14 : Observabilité et santé {#group-14-observability--health}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-10--observability).

**Valeurs par défaut spécifiques à Penpot :**

Le backend Clojure de Penpot exécute l'initialisation de la JVM et les migrations PostgreSQL au démarrage. Le premier démarrage après un déploiement neuf peut prendre entre 60 et 120 secondes avant que le backend n'accepte les connexions HTTP.

### Routage des sondes de santé {#health-probe-routing}

`Penpot GKE` expose **deux jeux parallèles** de variables de sonde qui configurent les sondes Kubernetes via différents chemins de routage :

| Ensemble de variables | Transmis à | Configure |
|---|---|---|
| `startup_probe`, `liveness_probe` | Sous-module `Penpot Common` | Spécification de sonde Kubernetes du conteneur d'application (`initialDelaySeconds`, `path`, `failureThreshold`, etc.) |
| `startup_probe_config`, `health_check_config` | `App GKE` directement | La configuration de sonde standard d'App GKE utilisée pour les bilans de santé de l'équilibreur de charge et les sondes d'infrastructure GKE |

Ce sont des chemins parallèles, et non des alias. Modifier `startup_probe` n'affecte pas `startup_probe_config`, et vice versa.

**Sonde de démarrage (startup)** (`startup_probe` → `Penpot Common`) :

| Champ | Valeur par défaut pour Penpot | Notes |
|---|---|---|
| `type` | `"TCP"` | Sonde TCP sur le port du backend (6060). Délibérément **pas** HTTP `/api/health` — le backend Penpot n'a pas d'endpoint `/api/health` (ce chemin renvoie une erreur 404 ; le bon est `/readyz`), de sorte qu'une sonde HTTP entraînerait une boucle de redémarrages d'un backend sain. |
| `path` | `"/api/health"` | Présent dans l'objet mais ignoré pour une sonde TCP. |
| `initial_delay_seconds` | `30` | Laisse 30 secondes avant la première tentative de sonde. La JVM démarre rapidement ; le délai initial tient compte du temps de migration du schéma. |
| `timeout_seconds` | `10` | Délai d'attente (timeout) de la sonde par tentative. |
| `period_seconds` | `10` | Intervalle entre les sondes. |
| `failure_threshold` | `30` | Jusqu'à 300 secondes (30 × 10 s) de délai de démarrage accordé avant que le pod ne soit redémarré. |

**Sonde de vivacité (liveness)** (`liveness_probe` → `Penpot Common`) :

| Champ | Valeur par défaut pour Penpot | Notes |
|---|---|---|
| `type` | `"TCP"` | Sonde TCP sur le port 6060. Délibérément **pas** HTTP `/api/health` (ce chemin renvoie 404 sur le backend Penpot, ce qui mettrait un pod sain en boucle de redémarrage). |
| `path` | `"/api/health"` | Présent dans l'objet mais ignoré pour une sonde TCP. |
| `initial_delay_seconds` | `60` | Donne au backend un délai supplémentaire pour se stabiliser avant que les vérifications de vivacité ne débutent. |
| `period_seconds` | `30` | Moins fréquente que la sonde de démarrage — adaptée à un service en cours d'exécution stable. |
| `failure_threshold` | `3` | Trois échecs consécutifs déclenchent un redémarrage du pod. |

**Sondes standard App GKE** (`startup_probe_config`, `health_check_config` → `App GKE`) :

| Variable | Valeur par défaut pour Penpot | Notes |
|---|---|---|
| `startup_probe_config` | `{ enabled = true, type = "TCP", timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }` | Sonde TCP sur `container_port` (6060). Laisse jusqu'à 240 secondes pour le démarrage. |
| `health_check_config` | `{ enabled = true, type = "HTTP", path = "/api/health" }` | HTTP GET sur `/api/health`. Endpoint de santé dédié de Penpot. |

**`uptime_check_config` :** Valeur par défaut `{ enabled = false, path = "/api/health" }` — les tests de disponibilité sont désactivés par défaut. Activez-les explicitement pour la surveillance en production. Si le backend Penpot n'est pas accessible publiquement (par exemple derrière IAP), les tests de disponibilité doivent utiliser un endpoint joignable par Google ou être configurés via une surveillance interne au VPC.

### Validating Health Probes {#validating-health-probes}

**gcloud CLI / kubectl :**
```bash
# Check startup probe status from pod events
kubectl describe pod -n NAMESPACE POD_NAME | grep -A5 "Startup Probe"

# Manually test the health endpoint from inside the pod
kubectl exec -n NAMESPACE POD_NAME -- \
  wget -qO- http://localhost:6060/api/health

# Check the frontend service health
kubectl exec -n NAMESPACE FRONTEND_POD_NAME -- \
  wget -qO- http://localhost:80/
```

---

## Groupe 15 : Politiques de fiabilité {#group-15-reliability-policies}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-9--reliability).

**Valeurs par défaut spécifiques à Penpot :**

| Variable | Valeur par défaut GKE pour Penpot | Notes |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Le PDB est désactivé par défaut. Activez-le pour les déploiements en production — sans PDB, la maintenance des nœuds peut interrompre tous les réplicas du backend simultanément, déconnectant tous les collaborateurs actifs et risquant de corrompre les modifications de conception en cours. |
| `pdb_min_available` | `1` | Au moins un pod de backend doit rester disponible lors des perturbations volontaires. Requiert au moins 2 réplicas (`min_instance_count >= 2`) pour être effectif. |

Variables disponibles : `enable_pod_disruption_budget`, `pdb_min_available`, `enable_topology_spread`, `topology_spread_strict`.

---

## Groupe 15 : Domaine personnalisé et adresse IP statique {#group-15-custom-domain--static-ip}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-19--access--networking).

> **`public_uri` et domaines personnalisés :** Penpot doit connaître son URL publique au démarrage. `PENPOT_PUBLIC_URI` est injecté automatiquement en utilisant l'URL de service prédite. Lors de l'utilisation d'un domaine personnalisé, définissez explicitement `PENPOT_PUBLIC_URI` via `environment_variables` pour correspondre au domaine dans `application_domains`. Penpot utilise `public_uri` pour :
> - Générer les liens d'invitation envoyés dans les notifications par e-mail
> - Configurer l'URL de base de l'API backend de la SPA frontend
> - Fournir l'URL correcte au Chromium sans tête (headless) de l'exporteur pour le rendu des pages
> 
> Un `public_uri` incorrect perturbe les e-mails d'invitation, le rendu des exportations et toutes les URL absolues intégrées dans les fichiers de conception.

---

## Group 16: Redis (WebSocket Pub/Sub) {#group-16-redis-websocket-pubsub}

Ces variables configurent l'intégration Redis de Penpot. Le support de l'infrastructure Redis sous-jacente est fourni par `App_GKE` (voir [App_GKE](./App_GKE.md#group-15--redis-cache)). Redis est **obligatoire** pour Penpot — c'est le bus d'événements pub/sub WebSocket qui synchronise les modifications de conception en temps réel entre tous les utilisateurs connectés sur l'ensemble des réplicas du backend.

> **Remarque :** Dans `Penpot GKE`, les variables Redis se trouvent dans le **groupe 21**.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_redis` | `true` | `true` / `false` | Active Redis en tant que bus d'événements pub/sub WebSocket de Penpot. **Doit rester `true` pour que la collaboration en temps réel fonctionne.** Lorsque `true` et `redis_host` sont vides, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Sans Redis, tout déploiement comptant plus d'un réplica de backend présentera un comportement de type « cerveau partagé » (split-brain) : les utilisateurs situés sur des réplicas différents ne pourront pas voir les modifications de conception des autres. Avec un seul réplica, le bus d'événements intégré au processus de Penpot est utilisé, mais cela s'interrompt lors de tout redémarrage de pod ou mise à jour glissante (rolling update). |
| `redis_host` | `""` *(par défaut, l'IP du serveur NFS)* | Nom d'hôte ou adresse IP | Le nom d'hôte ou l'adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS découverte automatiquement. Remplacez-la par une IP ou un nom d'hôte explicite lors de l'utilisation d'une instance Redis dédiée — telle que Google Cloud Memorystore for Redis — pour une haute disponibilité et un débit accrus. Exemple : `"10.128.0.10"`. |
| `redis_port` | `"6379"` | Chaîne de numéro de port | Le port TCP sur lequel le serveur Redis écoute. La valeur par défaut `6379` est le port Redis standard. |
| `redis_auth` | `""` | Chaîne de caractères *(sensible)* | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne requiert pas d'authentification. Pour Google Cloud Memorystore avec l'authentification (AUTH) activée, définissez cette valeur sur la chaîne AUTH de l'instance. Cette valeur est traitée comme sensible. |

### Validation des paramètres Redis {#validating-redis-settings}

**Google Cloud Console :**
- **Instance Memorystore (si utilisée) :** Naviguez vers **Memorystore → Redis** pour confirmer que l'instance existe, son adresse IP, son port et son statut AUTH.
- **Environnement du pod GKE :** Accédez à **Kubernetes Engine → Workloads** (Charges de travail), sélectionnez le déploiement du backend Penpot et vérifiez les variables d'environnement du pod pour `PENPOT_REDIS_URI`.

**gcloud CLI / kubectl :**
```bash
# List Memorystore Redis instances in the project (if using Memorystore)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Confirm the Redis URI is set in the Penpot backend pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep PENPOT_REDIS

# Test Redis connectivity from inside the Penpot backend pod
kubectl exec -n NAMESPACE POD_NAME -- \
  nc -zv REDIS_HOST 6379

# Check Penpot backend logs for Redis connection confirmation
kubectl logs -n NAMESPACE POD_NAME | grep -i "redis\|connected\|pub/sub"
```

---

## Groupe 17 : Configuration du backend GKE {#group-17-gke-backend-configuration}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-6--gke-backend-config).

**Valeurs par défaut spécifiques à Penpot :**

| Variable | Valeur par défaut GKE pour Penpot | Notes |
|---|---|---|
| `session_affinity` | `"ClientIP"` | Recommandé pour la stabilité des connexions WebSocket. Avec `"None"`, les requêtes de mise à niveau (upgrade) WebSocket et les trames WebSocket ultérieures peuvent être routées vers différents réplicas backend — ce qui peut interrompre les sessions de collaboration actives. `"ClientIP"` garantit que la connexion WebSocket d'un utilisateur atteint toujours le même pod backend. |
| `service_type` | `"LoadBalancer"` | Expose le backend de Penpot via un équobrideur de charge Google Cloud (Google Cloud Load Balancer). Le service frontend (`ingress = "INGRESS_TRAFFIC_ALL"`) dispose de sa propre adresse externe : le site lui-même tant que https n'est pas prêt, puis uniquement une redirection vers la Gateway. Un nouveau site bascule lors du premier apply après que son certificat est prêt, un ancien site nécessite deux apply ; la sortie `https_status` indique si un site est ou non passé en https. Ne vous connectez pas tant que le site est en http. Modifier le domaine d'un site en https l'interrompt pendant le apply et le replace en http jusqu'à ce que le nouveau certificat soit prêt et qu'un nouveau apply ait été exécuté. Le service d'export (`ingress = "INGRESS_TRAFFIC_INTERNAL_ONLY"`) est strictement interne au cluster. |
| `termination_grace_period_seconds` | `60` | Permet aux sessions WebSocket en cours et aux opérations d'export de se terminer (drain) avant que le pod ne soit supprimé. Envisagez de passer à 120 secondes ou plus pour les équipes qui utilisent fréquemment la fonctionnalité d'export PDF/PNG. |

Variables disponibles : `gke_cluster_name`, `namespace_name`, `workload_type`, `service_type`, `session_affinity`, `configure_service_mesh`, `enable_network_segmentation`, `termination_grace_period_seconds`, `deployment_timeout`, `network_name`, `prereq_subnet_cidr_override`. (`enable_multi_cluster_service` et `gke_cluster_selection_mode` existent sur `App_GKE` mais ne sont pas mises en miroir sur `Penpot_GKE`.)

---

## Groupe 18 : Charges de travail avec état {#group-18-stateful-workloads}

Identique à `App_GKE`. Voir la configuration StatefulSet décrite dans [App_GKE](./App_GKE.md#group-7--statefulset--pvc).

Le paramètre `stateful_pvc_enabled = true` sélectionne automatiquement `workload_type = "StatefulSet"`. Le stockage des assets de design de Penpot est adossé à GCS, un PVC par pod n'est donc pas requis pour la durabilité des données de design. Un StatefulSet avec PVC peut s'avérer utile pour stocker des dumps de tas (heap dumps) JVM locaux ou des caches internes persistants de Penpot entre les redémarrages.

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Définir sur `true` pour activer le StatefulSet avec PVC par pod. |
| `stateful_pvc_size` | `"10Gi"` | Taille initiale du PVC. |
| `stateful_pvc_mount_path` | `"/data"` | Chemin du conteneur où le PVC par pod est monté. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | StorageClass pour le PVC. |
| `stateful_headless_service` | `null` | Crée un service sans tête (headless service) pour des identités DNS de pods stables. |
| `stateful_pod_management_policy` | `null` | `"OrderedReady"` ou `"Parallel"`. |
| `stateful_update_strategy` | `null` | `"RollingUpdate"` ou `"OnDelete"`. |
| `stateful_fs_group` | `null` | GID pour le fsGroup au niveau du pod dans le contexte de sécurité. |

---

## Sorties du module {#module-outputs}

`Penpot GKE` expose les sorties Terraform suivantes :

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes principal (backend) |
| `service_cluster_ip` | ClusterIP interne au cluster du service Kubernetes principal |
| `frontend_url` | URL externe du frontend Penpot |
| `backend_cluster_url` | URL interne au cluster du service backend Penpot |
| `exporter_cluster_url` | URL interne au cluster du service d'export Penpot |
| `service_external_ip` | Adresse IP externe de l'équilibreur de charge |
| `project_id` | ID du projet GCP |
| `deployment_id` | Suffixe de l'ID de déploiement |
| `namespace` | Espace de noms Kubernetes |
| `database_instance_name` | Nom de l'instance Cloud SQL |
| `database_name` | Nom de la base de données de l'application |
| `database_user` | Nom de l'utilisateur de la base de données de l'application |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données |
| `storage_buckets` | Buckets de stockage GCS créés (inclut le bucket d'assets provisionné automatiquement) |
| `container_image` | Image de conteneur backend utilisée pour le déploiement |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé |
| `github_repository_url` | URL du dépôt GitHub connecté pour le CI/CD |
| `kubernetes_ready` | `true` lorsque le point de terminaison du cluster GKE est accessible et que toutes les ressources de charge de travail Kubernetes sont déployées. `false` lors du premier apply d'un nouveau cluster intégré — relancez l'apply pour terminer le déploiement. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe du premier compte. Connectez-vous avec admin_email. |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | *(requis)* | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| `enable_redis` | `true` | **Critique** | Redis est le bus pub/sub WebSocket. Le désactiver provoque l'arrêt immédiat de la collaboration en temps réel avec plus d'un réplica backend. Split-brain : les utilisateurs sur différents réplicas ne peuvent pas voir les modifications de design des autres. |
| `redis_host` | `""` | **Élevé** | Se résout automatiquement vers l'IP NFS. Si NFS est désactivé et qu'aucun hôte explicite n'est fourni, la connexion Redis de Penpot échoue au démarrage et le backend refuse de démarrer. |
| `enable_nfs` | `true` | **Élevé** | Requis lorsque `redis_host` est vide. Désactiver NFS sans fournir d'hôte Redis explicite provoque l'échec du démarrage du backend. |
| `container_port` | `6060` | **Critique** | Le backend de Penpot écoute sur le port 6060. Modifier ceci sans faire correspondre le port lié du conteneur provoque l'échec immédiat de toutes les sondes de santé et du proxy nginx du frontend. |
| `memory_limit` | `"2Gi"` | **Élevé** | La JVM nécessite une marge au-delà de `jvm_max_heap`. Définir `memory_limit` égal à `jvm_max_heap` ne laisse aucune place pour la mémoire hors tas (tampons Netty, surcharge du GC) et provoque des plantages par OOM (OOM kills). Définissez toujours `memory_limit` à au moins 1,5× `jvm_max_heap`. |
| `jvm_max_heap` | `"1g"` | **Élevé** | Définir `jvm_max_heap` au-dessus de `memory_limit` provoque un plantage OOM immédiat au démarrage de la JVM. Le définir trop bas provoque un ramassage des déchets (garbage collection) excessif sous charge, réduisant la réactivité et le débit des WebSocket. |
| `timeout_seconds` | `3600` | **Moyen** | Les exports PDF/PNG volumineux de designs complexes multi-pages peuvent prendre plusieurs minutes. Réduire cette valeur en dessous de 120 secondes provoque l'expiration du délai des jobs d'export et renvoie une erreur à l'utilisateur. |
| `session_affinity` | `"ClientIP"` | **Élevé** | Sans affinité de session, les requêtes de mise à niveau WebSocket et leurs trames ultérieures peuvent être routées vers différents réplicas backend. Les sessions de collaboration actives subissent des déconnexions et une perte d'événements. |
| `penpot_flags` | `"disable-registration enable-login disable-demo-users"` | **Moyen** | Des indicateurs (flags) incorrects peuvent désactiver complètement la connexion (par exemple, supprimer `enable-login-with-password` sans configurer OIDC). L'inscription est régie par `registration_open`. |
| `public_uri` (via `environment_variables`) | *(auto-prédit)* | **Élevé** | Doit correspondre à l'URL réelle utilisée par les utilisateurs pour accéder à Penpot. Un `public_uri` incorrect rompt les liens des e-mails d'invitation, les redirections OIDC et la navigation Chromium sans tête (headless) de l'exportateur — les PDF et PNG exportés seront vides ou échoueront. |
| `db_name` | `"penpot"` | **Critique** | Immuable après le déploiement — modifier ceci recrée la base de données et détruit tous les projets Penpot, fichiers de design, composants et données d'équipe. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"penpot"` | **Critique** | Immuable après le déploiement — modifier ceci recrée l'utilisateur, invalide les identifiants et rompt la connexion à la base de données de Penpot. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `application_version` | `"latest"` | **Élevé** | Les trois images de service (backend, frontend, exporter) doivent utiliser le même tag de version. Des versions discordantes entre le backend et le frontend peuvent entraîner des incompatibilités d'API qui cassent l'interface web. Fixez une version spécifique pour la production. |
| `backup_retention_days` | `7` | **Moyen** | Insuffisant pour les équipes de design ayant des exigences strictes en matière de reprise après sinistre. Augmentez à 30 jours ou plus pour les déploiements de production avec un travail de conception actif qui ne peut pas être recréé. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Critique** (spécifique à GKE) | Doit utiliser des suffixes binaires (`Gi`, `Mi`) lors de la configuration. Les entiers bruts sont traités comme des octets et empêchent tous les pods d'être planifiés — cela affecte simultanément les trois services Penpot. |
| `enable_pod_disruption_budget` | `false` | **Élevé** | Sans PDB, la maintenance des nœuds peut interrompre tous les réplicas du backend simultanément, déconnectant tous les collaborateurs actifs et entraînant potentiellement la perte de modifications de design non sauvegardées. À activer pour tout déploiement de production avec des utilisateurs actifs. |
| `smtp_enabled` | `false` | **Moyen** | Sans SMTP, les e-mails d'invitation ne peuvent pas être envoyés. L'intégration des équipes nécessite de partager les identifiants de connexion manuellement ou d'utiliser un fournisseur OIDC. La réinitialisation du mot de passe est également indisponible sans SMTP. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Penpot sur GKE Autopilot](../labs/Penpot_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Penpot sur Google Cloud Run](Penpot_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune pour Penpot](Penpot_Common.md) — la configuration partagée par les deux cibles de déploiement.
