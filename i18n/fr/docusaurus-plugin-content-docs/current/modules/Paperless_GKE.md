---
title: "Paperless-ngx GKE Module \u2014 Configuration Guide"
description: "Configuration reference for deploying Paperless on GKE Autopilot with the RAD module \u2014 variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Paperless_GKE.md @ cd6b5825 sha256:a9463e120604 -->

# Paperless-ngx GKE Module — Configuration Guide {#paperless-ngx-gke-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Paperless_GKE.png" alt="Paperless-ngx GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit chaque variable de configuration disponible dans le module `Paperless_GKE`. `Paperless_GKE` est un **module wrapper** qui combine le module d'infrastructure générique [`App_GKE`](./App_GKE.md) avec la configuration d'application partagée [`Paperless_Common`](./Paperless_Common) pour déployer [Paperless-ngx](https://docs.paperless-ngx.com/) — un système de gestion de documents open source doté de la reconnaissance optique de caractères (OCR), de la recherche plein texte et du balisage automatisé — sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration de `Paperless GKE` correspondent directement aux mêmes options dans `App GKE`. Lorsqu'une variable a un comportement identique, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et les valeurs par défaut **spécifiques à Paperless-ngx** sont décrites en détail ici.

> **Note :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

---

## Ce que coûte Paperless sur RAD, et comment cela se compare {#what-paperless-costs-on-rad-and-how-that-compares}

**Pour des archives de bureau, Paperless sur le module GKE Autopilot de RAD coûte environ 143 $ par mois sans licence par utilisateur.** GKE convient à une instance Paperless-ngx qui doit rester active ou s'exécuter aux côtés d'autres charges de travail Kubernetes. Pour un coût minimal, le [module Cloud Run](Paperless_CloudRun.md) exécute le même Paperless pour environ 99 $ par mois. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour étudier en vue d'une certification, pour une démo, pour une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 143 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût de fonctionnement sur Google Cloud | Facturé par Google sur votre propre compte de facturation (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **143 crédits par jour**, soit environ 4 290 par mois (environ 429 $ au prix de la recharge ; estimé à partir des prix publics de Google et incluant les frais de cluster) |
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
- **GKE Autopilot ne passe pas à l'échelle zéro.** Au moins un pod Paperless s'exécute en permanence, le coût indiqué ci-dessus est donc le même, que le service soit utilisé ou non. La valeur par défaut est exactement un pod (`max_instance_count = 1`).
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- Aucun fournisseur ne vend un "Paperless-ngx Cloud" officiel hébergé avec des prix publics, donc cette comparaison se fait avec un serveur nu.
- Un VPS nu dimensionné près de l'empreinte de Paperless-ngx — Hetzner CPX22 ou un Droplet DigitalOcean 2 vCPU/4 Go, tous deux à environ 24 $/mois, ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) à environ 49 $/mois — est moins cher en espèces que les chiffres RAD ci-dessus.
- La différence est ce que RAD gère : le stockage de documents adossé à GCS, les sauvegardes Cloud SQL et la récupération à un instant précis, Redis pour la file d'attente OCR/consommation, et Secret Manager pour le mot de passe administrateur — tout est inclus plutôt qu'auto-administré.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Paperless s'exécute dans **un projet que RAD gère pour vous**, vous avez une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à une utilisation occasionnelle — préparation d'une certification, environnement de démonstration, activité saisonnière — que l'exécution continue de Paperless.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le
  projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation
  étant déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la
  suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou le cluster GKE
  un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non les 429 $ par mois nécessaires pour le maintenir en permanence.**
  Déployez Paperless, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et le temps pendant lequel Paperless a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : le bucket de sauvegarde ne survit pas.** Les sauvegardes de Paperless sont écrites dans un
  bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud
  Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous avez supprimé le projet — même si
  le projet lui-même peut être récupéré pendant 30 jours. Si vous avez apporté à Paperless des modifications que vous souhaitez conserver,
  copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe au projet) avant la suppression, de la même manière
  que lors du workflow de redéploiement décrit ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE Autopilot ne s'adapte pas à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 175 crédits (17,50 $), car RAD recrée le projet et les services partagés avant Paperless. La suppression ne permet d'économiser de l'argent que si Paperless devait par la suite rester inutilisé pendant environ 4 jours ou plus, que ce soit dans votre propre projet (environ 4,75 $ par jour) ou dans un projet géré par RAD (143 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et la VM de fichier/cache partagée.** Elles ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de Paperless alors que quelque chose d'autre partage le projet n'économise que la partie calcul de Paperless.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle.

---

## Référence de configuration standard {#standard-configuration-reference}

Les zones de configuration suivantes sont fournies par le module sous-jacent `App_GKE`. Consultez les sections liées du [Guide de configuration App_GKE](./App_GKE.md) pour une documentation complète.

| Zone de configuration | Section d'App GKE.md | Notes spécifiques à Paperless |
|---|---|---|
| Projet et identité | §2 IAM et contrôle d'accès | Identique. |
| Identité de l'application | §3.A Compute (GKE Autopilot) | Valeurs par défaut spécifiques à Paperless ; voir [Group 2: Application Identity](#group-2-application-identity). |
| Runtime et mise à l'échelle | §3.A Compute (GKE Autopilot) | Valeurs par défaut spécifiques à Paperless pour `container_port`, `cpu_limit`, `memory_limit` et `timeout_seconds` ; voir [Group 3: Runtime & Scaling](#group-3-runtime--scaling). |
| Variables d'environnement et secrets | §3 Core Service Configuration | Deux secrets générés automatiquement par `Paperless Common` ; voir [Group 5: Environment Variables & Secrets](#group-5-environment-variables--secrets). |
| Réseau et politiques réseau | §3.D Réseau et politiques réseau | Identique. |
| Jobs d'initialisation et CronJobs | §3.E Initialization Jobs & CronJobs | Un job `db-init` par défaut (provenant de `Paperless Common`) crée la base de données et l'utilisateur ; les migrations Django s'exécutent ensuite automatiquement au démarrage ; voir [Group 8: Jobs & Scheduled Tasks](#group-8-jobs--scheduled-tasks). |
| Services supplémentaires | §3.F Additional Services | `additional_services` peut être utilisé pour ajouter Gotenberg ou Tika ; voir [Group 8: Jobs & Scheduled Tasks](#group-8-jobs--scheduled-tasks). |
| Stockage — NFS | §3.C Storage (NFS / GCS / GCS Fuse) | `enable_nfs` a pour valeur par défaut `true` ; requis lorsqu'aucun `redis_host` explicite n'est fourni ; voir [Group 9: Storage & Filesystem — NFS](#group-9-storage--filesystem--nfs). |
| Stockage — GCS | §3.C Storage (NFS / GCS / GCS Fuse) | Bucket GCS `paperless-media` provisionné automatiquement ; GCS FUSE monté automatiquement sur `/usr/src/paperless/media` ; voir [Group 10: Storage & Filesystem — GCS](#group-10-storage--filesystem--gcs). |
| Configuration de la base de données | §3.B Base de données (Cloud SQL) | **PostgreSQL 15 requis** ; voir [Groupe 11 : Configuration de la base de données](#group-11-database-configuration). |
| Planification et rétention des sauvegardes | §3.B Base de données (Cloud SQL) | Identique. |
| Scripts SQL personnalisés | §3.E Jobs d'initialisation et CronJobs | Identique. |
| Observabilité et sondes de santé | §3.A Compute (GKE Autopilot) | Système de sondes à deux chemins ; voir [Group 13: Observability & Health](#group-13-observability--health). |
| Cloud Armor WAF | §4.A Cloud Armor WAF | Identique. |
| Proxy conscient de l'identité | §4.B Proxy conscient de l'identité (IAP) | Identique. |
| Autorisation binaire | §4.C Autorisation binaire | Identique. |
| Contrôles de service VPC | §4.D Contrôles de service VPC | Identique. |
| Pilote CSI du magasin de secrets | §4.E Pilote CSI du magasin de secrets | Toujours activé — aucune configuration requise. |
| Trafic et Ingress | §5 Trafic et Ingress | Identique. |
| CDN | §5.B CDN | Identique. |
| Domaine personnalisé et IP statique | §5.C Static IP Reservation | Identique. |
| Déclencheurs Cloud Build | §6.A Déclencheurs Cloud Build | Identique. |
| Pipeline Cloud Deploy | §6.B Pipeline Cloud Deploy | Identique. |
| Mise en miroir des images | §6.C Image Mirroring | `enable_image_mirroring` a pour valeur par défaut `true` ; les images Paperless-ngx sont hébergées sur GHCR. |
| Budgets d'interruption de pod | §7.A Pod Disruption Budgets | `enable_pod_disruption_budget` a pour valeur par défaut `false` ; voir [Group 14: Reliability Policies](#group-14-reliability-policies). |
| Contraintes de répartition de topologie | §7.B Contraintes de répartition de topologie | Identique. |
| Quotas de ressources | §7.C Quotas de ressources | Identique. |
| Rotation automatique des mots de passe | §7.D Rotation automatique des mots de passe | Voir [Groupe 11 : Configuration de la base de données](#group-11-database-configuration). |
| Cache Redis | §8.A Redis / Memorystore | `enable_redis` a pour valeur par défaut `true` — Redis est **requis**, et non optionnel ; voir [Group 16: Redis (Celery Broker)](#group-16-redis-celery-broker). |
| Import de sauvegarde | §8.B Backup Import | Voir [Group 6: Backup & Maintenance](#group-6-backup--maintenance). |
| Maillage de services (ASM) | §8.C Maillage de services (ASM via Fleet) | Identique. |
| Services multi-clusters | §8.D Services multi-clusters (MCS) | Identique. |

---

## How Paperless GKE Relates to App GKE {#how-paperless-gke-relates-to-app-gke}

`Paperless GKE` transmet toutes les variables à `App GKE` et ajoute un sous-module `Paperless Common` qui fournit des valeurs par défaut et une configuration d'application spécifiques à Paperless-ngx. Les principaux effets sont les suivants :

1. **PostgreSQL 15 est requis.** Paperless-ngx prend uniquement en charge PostgreSQL. Le type de base de données est fixé à `"POSTGRES_15"`.
2. **Deux secrets sont générés automatiquement par `Paperless Common`.** `PAPERLESS_ADMIN_PASSWORD` et `PAPERLESS_SECRET_KEY` sont créés dans Secret Manager et injectés automatiquement dans le conteneur. Vous n'avez pas besoin de les créer ou de les gérer manuellement.
3. **Un bucket GCS `paperless-media` est provisionné automatiquement.** `Paperless Common` fournit une définition de bucket `paperless-media`. Par défaut, le pilote CSI GCS FUSE monte ce bucket sur `/usr/src/paperless/media` à l'intérieur du conteneur. Vous n'avez pas besoin de définir ce bucket dans `storage_buckets`.
4. **Redis est obligatoire.** Paperless-ngx utilise Redis comme broker de messages Celery pour tout le traitement des documents en arrière-plan, l'OCR, les jobs du pipeline de consommation et la planification des tâches asynchrones. Contrairement à d'autres modules où Redis est optionnel pour le mise en cache, la suppression de Redis de Paperless-ngx entraîne l'arrêt complet du traitement des documents en arrière-plan.
5. **Un job `db-init` par défaut est fourni par `Paperless Common`.** Lorsque `initialization_jobs` est vide, un Job Kubernetes `db-init` (image `postgres:15-alpine`, script `db-init.sh`) crée la base de données PostgreSQL et l'utilisateur de l'application avant le démarrage de la charge de travail. Les migrations de schéma Django s'exécutent ensuite automatiquement au démarrage du conteneur via le script de point d'entrée.
6. **Les ressources par défaut sont dimensionnées pour les charges de travail OCR.** Les valeurs par défaut de `cpu_limit` (2 vCPU) et de `memory_limit` (2 Gi) reflètent les exigences de Tesseract OCR. L'OCR sur les PDF de plusieurs pages est gourmande en CPU — envisagez d'augmenter `cpu_limit` en cas d'ingestion à haut volume.
7. **La mise en miroir des images est activée par défaut.** Les images Paperless-ngx sont hébergées sur GitHub Container Registry (GHCR). Le module met l'image en miroir dans Artifact Registry par défaut pour éviter les limites de taux de GHCR.
8. **`timeout_seconds` a pour valeur par défaut 300 secondes** (la même que celle par défaut de la fondation `App_GKE` — il ne s'agit pas d'une surcharge). Le traitement OCR sur les documents volumineux peut être lent, cette valeur par défaut généreuse évite donc que Kubernetes ne termine prématurément les requêtes d'ingestion lentes.

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-1--project--identity).

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | *(requis)* | ID du projet GCP. |
| `region` | `"us-central1"` | Région GCP pour le déploiement des ressources. Utilisée comme solution de repli lorsque la découverte du réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. Également utilisée comme emplacement du bucket de stockage pour le bucket `paperless-media`. |

---

## Groupe 2 : Identité de l'application {#group-2-application-identity}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-3--application-identity) pour les descriptions.

**Valeurs par défaut spécifiques à Paperless :**

| Variable | Valeur par défaut Paperless GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `application_name` | `"paperless"` | `"gkeapp"` | Utilisé comme nom de base pour toutes les ressources GCP et Kubernetes. **Ne pas modifier après le déploiement.** |
| `display_name` | `"Paperless-ngx - Document Management System"` | `"App GKE Application"` | Affiché dans l'UI de la plateforme et les tableaux de bord. Modifiable à loisir. |
| `description` | `"Paperless-ngx - open-source document management system with OCR, full-text search, and automated tagging"` | `"App GKE Custom Application…"` | Libellé descriptif. Modifiable à loisir. |
| `application_version` | `"latest"` | `"1.0.0"` | Tag de version de l'image Paperless-ngx. Épinglez une version spécifique (p. ex., `"2.13.5"`) pour les déploiements de production afin de garantir des builds reproductibles. |

---

## Groupe 3 : Exécution et mise à l'échelle {#group-3-runtime--scaling}

La plupart des variables se comportent de manière identique à `App_GKE`. Voir [App_GKE Groupe 4](./App_GKE.md#group-4--runtime--scaling).

**Comportement et valeurs par défaut propres à Paperless :**

| Variable | Valeur par défaut Paperless GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `container_port` | `8000` | `8080` | Gunicorn de Paperless-ngx écoute sur le port 8000. Ne modifiez pas cette valeur à moins que votre Dockerfile personnalisé ne se lie à un autre port. |
| `cpu_limit` | `"2000m"` | `"1000m"` | Tesseract OCR est gourmand en processeur, en particulier pour les PDF multipages. 2 vCPU constituent le minimum recommandé pour la production. Passez à 4000m pour les pipelines d'ingestion de documents à fort volume. |
| `memory_limit` | `"2Gi"` | `"512Mi"` | Paperless-ngx charge en mémoire les miniatures de documents, les modèles de langue Tesseract et les modèles de classification ML. 2 Gi est le minimum ; passez à 4 Gi pour les déploiements traitant des documents volumineux ou plusieurs langues simultanément. |
| `min_instance_count` | `1` | `1` | Toujours au moins un réplica en cours d'exécution. La réduction à zéro (scale-to-zero) n'est pas recommandée : maintenir un réplica actif garantit que le processus worker Celery écoute en permanence sur le répertoire de consommation. |
| `max_instance_count` | `1` | `1` | Nombre maximal de réplicas de pods. Par défaut à 1 : chaque conteneur exécute le planificateur de tâches, le récupérateur d'e-mails et le consommateur de dossiers de Paperless. Par conséquent, avec plus d'un réplica, le même e-mail ou document peut être pris en compte plusieurs fois. N'augmentez cette valeur que si vous l'acceptez. |
| `timeout_seconds` | `300` | `300` | Non surchargé — la valeur par défaut propre à App_GKE est déjà de 300s, ce qui couvre confortablement l'OCR sur les PDF volumineux et multipages. |
| `enable_cloudsql_volume` | `true` | `true` | Le sidecar Cloud SQL Auth Proxy est requis. Paperless-ngx se connecte à PostgreSQL via la socket Unix d'Auth Proxy. |
| `enable_image_mirroring` | `true` | `true` | Non surchargé — App_GKE effectue déjà une mise en miroir par défaut. Cela reste important pour Paperless-ngx : les images hébergées sur GHCR bénéficient de la copie vers Artifact Registry pour éviter les limites de taux (rate limits) et satisfaire aux exigences de Binary Authorization. |

Les variables d'exécution restantes (`deploy_application`, `container_image`, `container_build_config`, `enable_vertical_pod_autoscaling`, `container_protocol`, `container_resources`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels`) se comportent comme décrit dans [App_GKE Groupe 4](./App_GKE.md#group-4--runtime--scaling).

---

## Groupe 4 : Accès et réseau {#group-4-access--networking}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-20--identity-aware-proxy), [App_GKE](./App_GKE.md#group-19--access--networking), et [App_GKE](./App_GKE.md#group-21--cloud-armor--cdn).

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Active l'authentification Identity-Aware Proxy sur l'équilibreur de charge. Recommandé pour les déploiements de gestion de documents où l'accès doit être restreint à votre organisation. |
| `iap_authorized_users` | `[]` | Utilisateurs individuels ou comptes de service ayant accès à IAP. |
| `iap_authorized_groups` | `[]` | Groupes Google ayant accès à IAP. |
| `iap_oauth_client_id` | `""` | ID client OAuth pour la configuration IAP. |
| `iap_oauth_client_secret` | `""` | Secret client OAuth pour la configuration IAP. |
| `enable_custom_domain` | `true` | Configure Ingress/Gateway pour le routage de domaines personnalisés avec des certificats SSL gérés. Activé par défaut — une passerelle (Gateway) avec une IP statique est provisionnée automatiquement. |
| `application_domains` | `[]` | Noms de domaine personnalisés (p. ex. `["paperless.example.com"]`). |
| `reserve_static_ip` | `true` | Réserve une IP statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | Nom de l'IP réservée ; auto-généré si vide. |
| `network_tags` | `["nfsserver"]` | Tags de pare-feu appliqués aux nœuds du cluster GKE. Le tag `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `enable_cloud_armor` | `false` | Active une stratégie de sécurité Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | Plages CIDR d'administration autorisées via Cloud Armor. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Nom de la politique de sécurité Cloud Armor à attacher. |
| `enable_vpc_sc` | `false` | Active l'application du périmètre des contrôles de service VPC. |
| `enable_cdn` | `false` | Active Cloud CDN sur l'équilibreur de charge. |

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

**Secrets générés automatiquement propres à Paperless :**

`Paperless Common` crée et gère automatiquement deux secrets au niveau de l'application dans Secret Manager :

| Secret | Description |
|---|---|
| `PAPERLESS_ADMIN_PASSWORD` | Mot de passe du compte superutilisateur initial. Généré automatiquement au moment du déploiement. Récupérez-le depuis Secret Manager pour vous connecter pour la première fois. |
| `PAPERLESS_SECRET_KEY` | Clé secrète de l'application Django. Utilisée pour la signature des sessions et la protection CSRF. Générée automatiquement au moment du déploiement ; n'est pas pivotée automatiquement — la régénérer invalide toutes les sessions utilisateur actives. |

Les deux secrets sont injectés dans le conteneur au démarrage du pod via le pilote CSI Secrets Store. Le texte en clair n'est jamais écrit dans l'état Terraform.

Les **paramètres d'application spécifiques à Paperless-ngx** (`time_zone`, `ocr_language`, `admin_user`, `admin_email`) sont documentés dans la section [Groupe 15 : Paramètres d'application Paperless-ngx](#group-15-paperless-ngx-application-settings).

Les variables de secrets standard (`environment_variables`, `secret_environment_variables`, `secret_rotation_period`, `secret_propagation_delay`, `manage_storage_kms_iam`) se comportent comme décrit dans [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Groupe 6 : Sauvegarde et maintenance {#group-6-backup--maintenance}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-17--backup--maintenance).

**Valeurs par défaut spécifiques à Paperless :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Quotidiennement à 02:00 UTC. Ajustez cette valeur pour l'aligner sur votre objectif de point de reprise (RPO) et vos heures ouvrées. |
| `backup_retention_days` | `7` | Rétention de 7 jours. Passez à 30–90 jours pour les déploiements de production traitant des documents juridiques ou de conformité. |

**Importation de sauvegarde** — Paperless GKE prend en charge l'importation d'une sauvegarde de base de données existante lors du premier déploiement :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_backup_import` | `false` | Lorsque défini sur `true`, exécute un job d'importation unique pendant le déploiement pour restaurer la sauvegarde spécifiée par `backup_file`. |
| `backup_source` | `"gcs"` | Laisser à `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_uri` | `""` | Inutilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_format` | `"sql"` | Format du fichier de sauvegarde. Valeurs prises en charge : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

> **Note :** Une importation de sauvegarde restaure uniquement la base de données PostgreSQL. Les fichiers de documents stockés dans le seau (bucket) GCS de médias doivent être migrées séparément — copiez-les dans le seau `paperless-media` une fois la restauration de la base de données terminée.

---

## Groupe 7 : CI/CD et intégration GitHub {#group-7-cicd--github-integration}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-12--cicd).

Variables disponibles : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`, `enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

---

## Groupe 8 : Jobs et tâches planifiées {#group-8-jobs--scheduled-tasks}

Ces variables se comportent comme décrit dans [App_GKE](./App_GKE.md#group-11--workload-automation).

**Job `db-init` par défaut :** Lorsque `initialization_jobs` est vide (valeur par défaut), `Paperless Common` fournit un job Kubernetes `db-init` (image `postgres:15-alpine`, script `scripts/db-init.sh`, `execute_on_apply = true`) qui crée la base de données PostgreSQL et l'utilisateur de l'application. Les migrations de schéma Django s'exécutent ensuite automatiquement dans le cadre du point d'entrée du conteneur lors du premier démarrage. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré.

**Gotenberg et Tika comme services supplémentaires :** Paperless-ngx prend en charge l'intégration optionnelle avec [Gotenberg](https://gotenberg.dev/) (conversion de documents avancée) et [Apache Tika](https://tika.apache.org/) (extraction de contenu à partir de fichiers Office). Ceux-ci ne sont pas provisionnés par défaut. Pour les ajouter, définissez-les dans `additional_services` :

| Service | Image | Port | Objectif |
|---|---|---|---|
| Gotenberg | `gotenberg/gotenberg:7` | `3000` | Convertir les documents Office, le HTML et les URL en PDF avant l'OCR |
| Tika | `apache/tika:latest` | `9998` | Extraire le contenu textuel de fichiers `.docx`, `.xlsx`, `.pptx` et d'autres formats Office |

Une fois ajoutés, configurez Paperless-ngx pour les utiliser en définissant `PAPERLESS_TIKA_ENABLED=true`, `PAPERLESS_TIKA_ENDPOINT` et `PAPERLESS_TIKA_GOTENBERG_ENDPOINT` dans `environment_variables`.

**CronJobs :**

La variable `cron_jobs` est disponible pour des tâches telles que la re-classification périodique de documents ou la reconstruction d'index. Consultez [App_GKE](./App_GKE.md#group-11--workload-automation) pour la documentation complète du schéma.

> **Remarque :** Contrairement aux jobs de style Cloud Run, les CronJobs GKE utilisent les champs `restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds` et `suspend`. Les champs de style Cloud Run (`parallelism`, `paused`, `max_retries`, `task_count`) ne sont pas disponibles.

---

## Groupe 9 : Stockage et système de fichiers — NFS {#group-9-storage--filesystem--nfs}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-13--nfs-storage).

**Valeurs par défaut spécifiques à Paperless :**

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `enable_nfs` | `true` | Le stockage NFS est activé par défaut. Lorsque `enable_redis = true` est défini et qu'aucun `redis_host` externe n'est fourni, le module utilise l'IP du serveur NFS comme hôte Redis. Si vous désactivez NFS, vous devez fournir un `redis_host` explicite. |
| `nfs_mount_path` | `"/mnt/nfs"` | Le chemin où le volume NFS est monté à l'intérieur du conteneur. Il est distinct du chemin de stockage des documents (`/usr/src/paperless/media`), qui est monté via GCS FUSE. |

---

## Groupe 10 : Stockage et système de fichiers — GCS {#group-10-storage--filesystem--gcs}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE Groupe 14](./App_GKE.md#group-14--cloud-storage).

**Bucket provisionné automatiquement spécifique à Paperless :**

`Paperless Common` provisionne automatiquement un bucket GCS `paperless-media` et, par défaut, le monte via le pilote CSI GCS FUSE sur `/usr/src/paperless/media` à l'intérieur du conteneur. C'est le chemin où Paperless-ngx stocke :

- Les fichiers de documents originaux (avant le traitement OCR)
- Les fichiers de documents traités (après l'OCR et la classification)
- Les images miniatures pour l'interface web
- Le répertoire de consommation temporaire pour l'ingestion de nouveaux documents

| Bucket | `name_suffix` | Chemin de montage | Rôle |
|---|---|---|---|
| Provisionné automatiquement | `paperless-media` | `/usr/src/paperless/media` | Stockage persistant des documents via GCS FUSE |

Vous n'avez pas besoin de définir ce bucket dans `storage_buckets`. Remplacez `gcs_volumes` pour personnaliser les options de montage ou ajouter des montages de volumes supplémentaires.

**Options de montage par défaut de GCS FUSE :**

La configuration `gcs_volumes` par défaut monte le bucket de médias avec `implicit-dirs`, `stat-cache-ttl=60s` et `type-cache-ttl=60s`. Ces paramètres conviennent au modèle d'écriture séquentielle de Paperless-ngx (les documents sont écrits une seule fois puis lus). Pour une ingestion à haut débit, envisagez de réduire les durées de vie (TTL) du cache ou d'utiliser `metadata-cache-ttl=0` pour garantir une cohérence immédiate.

Les variables `create_cloud_storage`, `storage_buckets`, `gcs_volumes`, `manage_storage_kms_iam`, `enable_artifact_registry_cmek`, `max_images_to_retain`, `delete_untagged_images` et `image_retention_days` se comportent comme décrit dans [App_GKE Groupe 14](./App_GKE.md#group-14--cloud-storage).

---

## Groupe 11 : Configuration de la base de données {#group-11-database-configuration}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-16--database-configuration).

**Valeurs par défaut et restrictions spécifiques à Paperless :**

| Variable | Valeur par défaut Paperless GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `db_name` | `"paperless"` | `"gkeappdb"` | Nom de la base de données PostgreSQL créée pour Paperless-ngx. **Immuable après le déploiement** — modifier cette valeur recrée la base de données et détruit toutes les métadonnées des documents. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"paperless"` | `"gkeappuser"` | Utilisateur PostgreSQL pour Paperless-ngx. **Immuable après le déploiement.** Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | `32` | Longueur du mot de passe de base de données généré automatiquement. Plage valide : 16 à 64 caractères. |

> **Important :** Paperless-ngx nécessite PostgreSQL. Ne remplacez pas `database_type` par une variante MySQL ou SQL Server — l'ORM Django de Paperless-ngx ne prend en charge que PostgreSQL.

**Découverte de l'instance Cloud SQL :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `sql_instance_name` | `""` | Nom d'une instance Cloud SQL existante à utiliser. Laisser vide pour découvrir automatiquement une instance gérée par Services GCP ou créer une instance intégrée (inline). |
| `sql_instance_base_name` | `"app-sql"` | Nom de base pour l'instance Cloud SQL intégrée (inline) lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté. |

**Rotation automatique des mots de passe :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_auto_password_rotation` | `false` | Déploie un job de rotation automatique du mot de passe de la base de données. Lorsque `true`, le mot de passe de la base de données est renouvelé selon le calendrier défini par `secret_rotation_period` et les pods GKE sont redémarrés pour prendre en compte la nouvelle information d'identification. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods, pour permettre la réplication de Secret Manager. |

---

## Groupe 12 : Scripts SQL personnalisés {#group-12-custom-sql-scripts}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-18--custom-sql-scripts).

Variables disponibles : `enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root`.

---

## Groupe 13 : Observabilité et santé {#group-13-observability--health}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-10--observability).

**Valeurs par défaut spécifiques à Paperless :**

Paperless-ngx exécute les migrations de base de données Django et initialise les workers Celery au premier démarrage. Les valeurs par défaut des sondes de santé tiennent compte de ce délai de démarrage.

### Routage des sondes de santé {#health-probe-routing}

`Paperless GKE` expose **deux jeux parallèles** de variables de sondes qui configurent les sondes Kubernetes via différents chemins de routage :

| Ensemble de variables | Transmis à | Configure |
|---|---|---|
| `startup_probe`, `liveness_probe` | Sous-module `Paperless Common` | La spécification de sonde Kubernetes du conteneur de l'application (`initialDelaySeconds`, `path`, `failureThreshold`, etc.) |
| `startup_probe_config`, `health_check_config` | `App GKE` directement | La configuration de sonde standard d'App GKE utilisée pour les bilans de santé de l'équilibreur de charge et les sondes d'infrastructure GKE |

Ce sont des chemins parallèles, et non des alias. Modifier `startup_probe` n'affecte pas `startup_probe_config`, et vice versa.

**Sonde de démarrage (startup probe)** (`startup_probe` → `Paperless Common`) :

| Champ | Valeur par défaut Paperless | Remarques |
|---|---|---|
| `type` | `"HTTP"` | Sonde HTTP GET sur le chemin racine. |
| `path` | `"/"` | La page de connexion de Paperless-ngx renvoie HTTP 200 lorsque l'application est prête. |
| `initial_delay_seconds` | `60` | Laisse 60 secondes avant la première tentative de sonde, ce qui permet de tenir compte du temps de migration de la base de données au premier démarrage. |
| `timeout_seconds` | `10` | Délai d'attente (timeout) de la sonde par tentative. |
| `period_seconds` | `10` | Intervalle entre les sondes. |
| `failure_threshold` | `30` | Jusqu'à 300 secondes (30 × 10 s) de délai de démarrage accordé avant que le pod ne soit redémarré. |

**Sonde de vivacité (liveness probe)** (`liveness_probe` → `Paperless Common`) :

| Champ | Valeur par défaut Paperless | Remarques |
|---|---|---|
| `type` | `"HTTP"` | Sonde HTTP GET. |
| `path` | `"/"` | Le chemin racine renvoie HTTP 200 lorsque l'application est saine. |
| `initial_delay_seconds` | `60` | Laisse le temps à Paperless-ngx de terminer son démarrage avant le début des contrôles de vivacité. |
| `period_seconds` | `30` | Moins fréquente que la sonde de démarrage — adaptée à un service en cours d'exécution stable. |
| `failure_threshold` | `3` | Trois échecs consécutifs déclenchent un redémarrage du pod. |

**Sondes standard App GKE** (`startup_probe_config`, `health_check_config` → `App GKE`) :

| Variable | Valeur par défaut Paperless | Remarques |
|---|---|---|
| `startup_probe_config` | `{ enabled = true, type = "TCP", timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }` | Sonde TCP sur `container_port` (8000). Laisse jusqu'à 240 secondes pour le démarrage. |
| `health_check_config` | `{ enabled = true, type = "HTTP", path = "/" }` | HTTP GET sur `/`. Le chemin racine de Paperless-ngx est le point de terminaison de santé correct. |

**`uptime_check_config` :** Par défaut à `{ enabled = false, path = "/" }` — les tests de disponibilité sont désactivés par défaut. Activez-les explicitement pour la surveillance en production.

---

## Groupe 14 : Politiques de fiabilité {#group-14-reliability-policies}

Ces variables se comportent de manière identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-9--reliability).

**Valeurs par défaut spécifiques à Paperless :**

| Variable | Valeur par défaut Paperless GKE | Valeur par défaut App GKE | Notes |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | `true` | Le PDB est désactivé par défaut dans Paperless GKE. Activez-le pour les déploiements en production où la continuité du traitement des documents pendant la maintenance des nœuds est importante. |
| `pdb_min_available` | `1` | `1` | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. |

Variables disponibles : `enable_pod_disruption_budget`, `pdb_min_available`, `enable_topology_spread`, `topology_spread_strict`.

---

## Group 15: Paperless-ngx Application Settings {#group-15-paperless-ngx-application-settings}

Ces variables sont spécifiques à Paperless-ngx et sont transmises directement à `Paperless Common`. Elles contrôlent le comportement d'exécution de l'application et ne sont pas présentes dans `App_GKE`.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `time_zone` | `"UTC"` | Chaîne de fuseau horaire IANA (ex. `"Europe/London"`, `"America/New_York"`) | Fuseau horaire utilisé pour les horodatages des documents, l'exécution des tâches planifiées et l'analyse des dates dans les titres de documents. **Important pour la reconnaissance des dates de documents :** Paperless-ngx utilise le fuseau horaire configuré lors de l'analyse des dates dans les noms de fichiers et les métadonnées des documents. Définissez cette valeur de manière à correspondre au fuseau horaire des documents que vous numérisez afin d'éviter les erreurs d'un jour d'écart sur les règles de classement basées sur les dates. |
| `ocr_language` | `"eng"` | Code de langue Tesseract ISO 639-2/T. Combinez plusieurs codes avec `+` (ex. `"fra+eng"`, `"deu+eng"`) | Pack de langue OCR principal chargé par Tesseract. Définir la bonne langue améliore considérablement la précision de l'OCR. Pour les archives multilingues, combinez les codes — chaque langue supplémentaire augmente l'utilisation de la mémoire et le temps de traitement OCR. Codes disponibles : `eng` (anglais), `deu` (allemand), `fra` (français), `spa` (espagnol), `ita` (italien), `nld` (néerlandais), `por` (portugais) et bien d'autres. |
| `admin_user` | `"admin"` | Chaîne (String) | Nom d'utilisateur pour le compte superutilisateur initial de Paperless-ngx, créé lors du premier démarrage. Utilisé pour se connecter à l'interface Web et à l'API REST. Remplacez-le par un nom d'utilisateur non par défaut afin de réduire l'exposition aux attaques par devinement d'identifiants. |
| `admin_email` | `"admin@example.com"` | Adresse e-mail valide | Adresse e-mail associée au compte administrateur initial. Utilisée pour la récupération de mot de passe et les notifications système. Définissez une adresse valide sous votre contrôle avant le premier déploiement. |

### Validation des paramètres du groupe 15 {#validating-group-15-settings}

**Google Cloud Console :**
- **Secret Manager :** Accédez à **Security → Secret Manager** (Sécurité → Secret Manager) et confirmez que `PAPERLESS_ADMIN_PASSWORD` et `PAPERLESS_SECRET_KEY` existent. Utilisez **Access Secret Version** (Accéder à la version du secret) pour récupérer le mot de passe administrateur pour la première connexion.
- **Workloads GKE :** Accédez à **Kubernetes Engine → Workloads** (Charges de travail) et confirmez que le déploiement Paperless-ngx est en cours d'exécution. Cliquez sur le déploiement pour afficher la configuration des variables d'environnement du pod.

**gcloud CLI / kubectl :**
```bash
# Retrieve the admin password from Secret Manager
# (secret name pattern: secret-<resource-prefix>-paperless-admin-password)
gcloud secrets versions access latest \
  --secret="secret-RESOURCE_PREFIX-paperless-admin-password" \
  --project=PROJECT_ID

# Confirm the OCR language environment variable is set in the running pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep PAPERLESS_OCR_LANGUAGE

# Confirm the timezone environment variable
kubectl exec -n NAMESPACE POD_NAME -- env | grep PAPERLESS_TIME_ZONE

# Check Paperless-ngx startup logs for migration output
kubectl logs -n NAMESPACE POD_NAME --since=10m | grep -i "migration\|celery\|ready"
```

---

## Group 16: Redis (Celery Broker) {#group-16-redis-celery-broker}

Ces variables configurent l'intégration Redis de Paperless-ngx. La prise en charge de l'infrastructure Redis sous-jacente est assurée par `App_GKE` (voir [App_GKE](./App_GKE.md#group-15--redis-cache)). Redis **n'est pas optionnel** pour Paperless-ngx — c'est le broker de messages Celery qui pilote l'ensemble du traitement documentaire en arrière-plan, les tâches OCR et le pipeline de consommation.

> **Remarque :** Dans `Paperless GKE`, les variables Redis se trouvent dans le **groupe 21**.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_redis` | `true` | `true` / `false` | Active Redis en tant que broker Celery et backend de résultats pour Paperless-ngx. **Doit rester `true` pour que Paperless-ngx fonctionne.** Lorsque `true` et `redis_host` sont vides, le module utilise par défaut l'adresse IP du serveur NFS comme hôte Redis. La désactivation de Redis entraîne l'arrêt de tout le traitement OCR en arrière-plan, de la classification des documents et du pipeline de consommation. Les documents déposés dans le répertoire de consommation ne seront pas traités. |
| `redis_host` | `""` *(par défaut : adresse IP du serveur NFS)* | Nom d'hôte ou adresse IP | Le nom d'hôte ou l'adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS découverte automatiquement (qui héberge également un processus Redis dans la configuration par défaut de la plateforme). Remplacez-la par une adresse IP ou un nom d'hôte explicite si vous utilisez une instance Redis dédiée telle que Google Cloud Memorystore. Exemple : `"10.128.0.10"`. |
| `redis_port` | `"6379"` | Chaîne de numéro de port | Le port TCP sur lequel le serveur Redis écoute. La valeur par défaut `6379` est le port Redis standard. |
| `redis_auth` | `""` | Chaîne *(sensible)* | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour Google Cloud Memorystore avec AUTH activé, définissez cette valeur sur la chaîne AUTH de l'instance. |

### Validation des paramètres Redis {#validating-redis-settings}

**Google Cloud Console :**
- **Instance Memorystore (si utilisée) :** Naviguez vers **Memorystore → Redis** pour confirmer que l'instance existe, son adresse IP, son port et son statut AUTH.
- **Environnement du pod GKE :** Accédez à **Kubernetes Engine → Workloads** (Charges de travail), sélectionnez le déploiement Paperless-ngx et vérifiez les variables d'environnement du pod pour `PAPERLESS_REDIS`.

**gcloud CLI / kubectl :**
```bash
# List Memorystore Redis instances in the project (if using Memorystore)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Confirm the Redis connection string is set in the Paperless-ngx pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep PAPERLESS_REDIS

# Test Redis connectivity from inside the Paperless-ngx pod
kubectl exec -n NAMESPACE POD_NAME -- \
  nc -zv REDIS_HOST 6379

# Check Celery worker status in logs
kubectl logs -n NAMESPACE POD_NAME | grep -i "celery\|broker\|ready"
```

---

## Groupe 17 : Configuration du backend GKE {#group-17-gke-backend-configuration}

Identique à `App_GKE`. Voir [App_GKE](./App_GKE.md#group-6--gke-backend-config).

**Valeurs par défaut spécifiques à Paperless :**

| Variable | Valeur par défaut GKE Paperless | Notes |
|---|---|---|
| `session_affinity` | `"ClientIP"` | Garantit que les sessions de téléchargement de documents sont acheminées vers le même réplica de pod. Sans affinité de session, les téléchargements en plusieurs parties et les sessions administrateur peuvent rencontrer des échecs lorsqu'ils sont acheminés vers des réplicas différents. |
| `service_type` | `"LoadBalancer"` | Expose Paperless-ngx via un équilibreur de charge Google Cloud (Google Cloud Load Balancer). |
| `termination_grace_period_seconds` | `60` | Permet aux tâches OCR en cours de se terminer avant la suppression du pod. Envisagez d'augmenter cette valeur à 120 secondes ou plus pour les déploiements traitant des documents volumineux. |

Variables disponibles : `gke_cluster_name`, `namespace_name`, `workload_type`, `service_type`, `session_affinity`, `enable_multi_cluster_service`, `configure_service_mesh`, `enable_network_segmentation`, `termination_grace_period_seconds`, `deployment_timeout`, `gke_cluster_selection_mode`, `network_name`, `prereq_gke_subnet_cidr`.

---

## Groupe 18 : Charges de travail avec état {#group-18-stateful-workloads}

Identique à `App_GKE`. Voir la configuration StatefulSet décrite dans [App_GKE](./App_GKE.md#group-7--statefulset--pvc).

Le paramètre `stateful_pvc_enabled = true` sélectionne automatiquement `workload_type = "StatefulSet"`. Lors de l'utilisation d'un StatefulSet pour Paperless-ngx, le PVC fournit un volume persistant par pod en plus du montage média partagé GCS FUSE. Celui-ci peut être utilisé pour stocker la base de données de consommation SQLite de Paperless-ngx ou les fichiers de travail OCR temporaires.

| Variable | Valeur par défaut | Notes |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Défini sur `true` pour activer StatefulSet avec un PVC par pod. Sélectionne automatiquement `workload_type = "StatefulSet"`. |
| `stateful_pvc_size` | `"10Gi"` | Taille initiale du PVC. Extensible selon les besoins — GKE Autopilot prend en charge l'extension des PVC. |
| `stateful_pvc_mount_path` | `"/data"` | Chemin de conteneur où le PVC par pod est monté. Distinct du montage média GCS FUSE situé à `/usr/src/paperless/media`. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | StorageClass pour le PVC. `standard-rwo` provisionne un disque persistant Compute Engine (ReadWriteOnce). |
| `stateful_headless_service` | `null` | Crée un service sans tête (headless service) pour des identités DNS de pods stables. |
| `stateful_pod_management_policy` | `null` | `"OrderedReady"` ou `"Parallel"`. |
| `stateful_update_strategy` | `null` | `"RollingUpdate"` ou `"OnDelete"`. |
| `stateful_fs_group` | `0` | GID pour le fsGroup au niveau du pod dans le contexte de sécurité. |

---

## Sorties du module {#module-outputs}

`Paperless GKE` expose les sorties (Outputs) Terraform suivantes :

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes |
| `service_cluster_ip` | ClusterIP interne au cluster du service Kubernetes |
| `service_external_ip` | Adresse IP externe de l'équilibreur de charge |
| `project_id` | ID du projet GCP |
| `deployment_id` | Suffixe de l'ID de déploiement |
| `namespace` | Espace de noms Kubernetes |
| `database_instance_name` | Nom de l'instance Cloud SQL |
| `database_name` | Nom de la base de données de l'application |
| `database_user` | Nom de l'utilisateur de la base de données de l'application |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données |
| `storage_buckets` | Buckets de stockage GCS créés (inclut le bucket media provisionné automatiquement) |
| `container_image` | Image de conteneur utilisée pour le déploiement |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé |
| `github_repository_url` | URL du dépôt GitHub connecté pour le CI/CD |
| `kubernetes_ready` | `true` lorsque le point de terminaison du cluster GKE est accessible et que toutes les ressources de charge de travail Kubernetes sont déployées. `false` lors du premier apply d'un nouveau cluster intégré — relancez l'apply pour terminer le déploiement. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_user, par défaut admin). |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | *(requis)* | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| `enable_redis` | `true` | **Critique** | Redis est le broker Celery. Sa désactivation arrête tout le traitement en arrière-plan. Les documents déposés dans le répertoire de consommation sont mis en file d'attente silencieusement mais ne sont jamais traités. L'interface Web de Paperless-ngx reste accessible mais n'affiche aucun nouveau document en cours d'ingestion. |
| `redis_host` | `""` | **Élevé** | Résolution automatique vers l'IP NFS. Si le NFS est désactivé et qu'aucun hôte explicite n'est fourni, Celery ne peut pas se connecter à son broker et le pipeline de consommation échoue au démarrage. |
| `enable_nfs` | `true` | **Élevé** | Requis lorsque `redis_host` est vide. La désactivation du NFS sans fournir d'hôte Redis explicite provoque l'échec du démarrage de Celery. |
| `container_port` | `8000` | **Critique** | Gunicorn de Paperless-ngx écoute sur le port 8000. Modifier ce paramètre sans l'aligner sur le port lié du conteneur provoque l'échec immédiat de toutes les sondes de santé. |
| `memory_limit` | `"2Gi"` | **Élevé** | Tesseract OCR charge les modèles de langue et les vignettes de documents en mémoire. Un dimensionnement insuffisant (en deçà de `1Gi`) provoque des arrêts sur OOM (OOM kills) lors du traitement des documents, en particulier pour les PDF multipages ou l'OCR multilingue. |
| `cpu_limit` | `"2000m"` | **Moyen** | L'OCR est gourmand en processeur. Réduire en deçà de 1 vCPU ralentit considérablement l'OCR ; à partir de `500m`, les documents volumineux risquent d'expirer avant la fin de l'OCR. |
| `timeout_seconds` | `300` | **Moyen** | L'OCR sur des PDF volumineux peut prendre plusieurs minutes. Une réduction en deçà de 120 secondes amène gunicorn à interrompre les requêtes OCR lentes. |
| `ocr_language` | `"eng"` | **Moyen** | L'utilisation du mauvais pack de langue produit des résultats OCR aberrants. La recherche textuelle et le marquage automatique basés sur le contenu du document ne fonctionneront pas correctement pour les documents non anglophones si le pack de langue approprié n'est pas spécifié. |
| `time_zone` | `"UTC"` | **Faible** | Un fuseau horaire incorrect décale de plusieurs heures les dates de documents analysées à partir des noms de fichiers et des métadonnées. Les règles de classement basées sur les dates et les tâches du planificateur s'exécutent à des moments inattendus. |
| `admin_email` | `"admin@example.com"` | **Moyen** | Le compte administrateur initial est créé avec cet e-mail. Définissez une adresse valide pour permettre la récupération du mot de passe. |
| `db_name` | `"paperless"` | **Critique** | Immuable après le déploiement — modifier ce paramètre recrée la base de données et détruit toutes les métadonnées de documents, balises, correspondants et règles de classement. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"paperless"` | **Critique** | Immuable après le déploiement — modifier ce paramètre recrée l'utilisateur, invalide les identifiants et rompt la connexion à la base de données de Paperless-ngx. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `stateful_pvc_size` | `"10Gi"` | **Moyen** | En cas d'utilisation d'un StatefulSet avec PVC pour le stockage local, 10 Gi peuvent se remplir rapidement avec les fichiers de travail OCR temporaires. Surveillez l'utilisation du disque et augmentez l'espace si nécessaire. |
| `backup_retention_days` | `7` | **Moyen** | Insuffisant pour les archives de documents sensibles en matière de conformité. Augmentez à 30–90 jours pour les déploiements de gestion de documents juridiques ou réglementaires. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Critique** (spécifique à GKE) | Doit utiliser des suffixes binaires (`Gi`, `Mi`) lorsqu'il est défini. Les entiers nus sont traités comme des octets et empêchent la planification de tous les pods. |
| `enable_pod_disruption_budget` | `false` | **Moyen** | Le PDB est désactivé par défaut. Sans PDB, la maintenance des nœuds peut interrompre tous les pods simultanément, ce qui perturbe le traitement OCR en cours et provoque la remise en file d'attente ou la perte de documents dans le pipeline. |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Paperless-ngx sur GKE Autopilot](../labs/Paperless_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Paperless-ngx sur Google Cloud Run](Paperless_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune Paperless-ngx](Paperless_Common.md) — la configuration partagée par les deux cibles de déploiement.
