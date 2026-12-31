---
title: "Nextcloud sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Nextcloud sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Nextcloud_CloudRun.md @ cd6b5825 sha256:289e24b8382a -->

# Nextcloud sur Google Cloud Run {#nextcloud-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Nextcloud_CloudRun.png" alt="Nextcloud on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Nextcloud est la principale plateforme auto-hébergée de synchronisation de fichiers et de
collaboration, à laquelle font confiance 400 millions d'utilisateurs dans plus de 100 000
organisations — y compris des gouvernements et des prestataires de soins de santé à la
recherche d'une alternative à Google Drive et OneDrive conforme au RGPD. Ce module
déploie Nextcloud sur **Cloud Run v2** au-dessus de la fondation
[App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
partagée de Google Cloud.

Ce guide se concentre sur les services cloud utilisés par Nextcloud et sur la manière de
les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande.
Pour les mécanismes communs à toutes les applications Cloud Run — identité de service,
entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du
déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md)
plutôt que de les répéter ici.

---

## Ce que coûte Nextcloud sur RAD, et comment cela se compare {#what-nextcloud-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Nextcloud sur RAD coûte environ 102 $ US par mois, les frais de module étant facturés une seule fois en crédits RAD.** Si vous avez besoin que Nextcloud reste opérationnel en continu, qu'il s'adapte à plusieurs pods ou qu'il fonctionne aux côtés d'autres charges de travail Kubernetes, consultez le [guide GKE](Nextcloud_GKE.md) pour cette option. Si vous n'en avez besoin qu'occasionnellement — une démo, un projet saisonnier, quelque chose que vous évaluez — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires au lieu de payer pour qu'il reste inactif. Voir **Mettez-le en pause gratuitement**, ci-dessous. Les chiffres sont à jour au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

RAD déploie **Nextcloud**, qui est open source, il n'y a donc pas de frais de licence par
utilisateur. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (18 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement de Google Cloud | Facturé par Google à votre propre compte de facturation, environ **102 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est détenu en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel.
Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau
sont partagés par toutes les applications du projet, de sorte qu'une deuxième
application n'ajoute pas un deuxième ensemble de ces éléments.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (scaleToZero) | 31,53 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Gio, zonal, 10 Gio SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 102 $ US** |

### Comment cela se compare {#how-it-compares}

- **Aucun SaaS géré clé en main n'a été vérifié pour Nextcloud lui-même**, la comparaison
  honnête est donc un serveur auto-géré : un Hetzner CPX22 (2 vCPU/4 Gio) coûte environ
  24 $/mois, un DigitalOcean 2 vCPU/4 Gio Droplet environ 24 $/mois, et un GCP Compute
  Engine e2-standard-2 (2 vCPU/8 Gio) environ 49 $/mois.
- Aucune offre SaaS gérée pour ce projet open source exact n'avait de prix publié
  correspondant à un déploiement typique pour une petite équipe, donc aucun chiffre
  n'est donné ici. La comparaison réaliste pour la plupart des utilisateurs de Nextcloud
  est un abonnement commercial de stockage cloud par rapport à une copie auto-hébergée
  que vous contrôlez entièrement, ce qui est l'argument de conformité au RGPD pour
  lequel le module existe en premier lieu.
- **Le prix du VPS n'est pas le coût total.** Sur un VPS nu, c'est aussi vous qui
  patchez le système d'exploitation, faites tourner les sauvegardes et maintenez la base
  de données (le cas échéant) en bonne santé. Cloud SQL géré par RAD, Secret Manager et
  la surveillance couvrent cela pour vous, ce qui est le véritable argument en faveur de
  RAD par rapport à une boîte moins chère — pas le prix affiché.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Nextcloud s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième
option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du
projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux
à un Nextcloud dont vous n'avez besoin qu'occasionnellement — une démo, une évaluation,
un projet saisonnier — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration. Il n'est donc pas possible de se fier à la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa
  facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le
  projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la
  facturation est déjà déliée, rien n'est facturé pendant cette attente. Contrairement
  à la suppression d'un module, cela ne détruit pas la base de données, la VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient,
  s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours,
  le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le
  projet et de rattacher son compte de facturation, puis vous demande d'exécuter
  **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a
  été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà
  présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne
  facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le
  prix (5 par mois pour chaque déploiement), donc une restauration ne coûte
  normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les
  201 $ US par mois pour le maintenir en fonctionnement.** Déployez Nextcloud,
  utilisez-le pendant un certain temps, supprimez le projet. Restaurez-le la prochaine
  fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau
  lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois et
  le temps réel où Nextcloud était actif.
- **Ce que cela nécessite.** Vous devez posséder le projet (pas un projet que vous
  apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même
  dans les 30 jours — après cela, Google le supprime définitivement. La restauration
  est admise comme la création d'un nouveau projet : votre solde de crédits achetés
  doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox
  adapté à la plupart des utilisations d'étude et de démo). Google indique que la
  plupart des services sont entièrement opérationnels dans les 36 heures suivant une
  restauration.
- **Un vrai manque : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Nextcloud et souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut sans données irremplaçables, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre
projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de
supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont
  inclus) : 175 crédits (17,50 $ US) dans votre propre projet, ou 157,5 crédits dans
  un projet géré par RAD. La suppression permet d'économiser de l'argent une fois que
  Nextcloud resterait inutilisé pendant environ 5 jours ou plus dans votre propre
  projet (environ 3,40 $ US par jour), ou environ 3 jours ou plus dans un projet géré
  par RAD (67 crédits par jour).
- **La majeure partie du coût de fonctionnement est généralement la base de données et
  toute VM de fichier/cache partagée.** Elles ne s'arrêtent que lorsque rien d'autre
  dans le projet ne les utilise, donc la suppression de Nextcloud alors que quelque
  chose d'autre partage le projet n'économise que la partie calcul de cette
  application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à
  l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière
  sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une
  classe. Chaque participant obtient Nextcloud dans son propre projet Google Cloud
  pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
  formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant
  paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés
  reviennent au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute
  Nextcloud pour un client à partir d'un portefeuille cloisonné qu'il finance, et
  règle directement avec le client. Si le portefeuille est faible, la facturation
  est interrompue et les données sont conservées, de sorte que personne ne reçoit
  de frais inattendus. À la fin, le partenaire transfère le projet et les
  déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN,
  GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ;
[Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
pour la fenêtre de récupération de 30 jours et ce qu'elle dit sur les objets Cloud Storage
sans suppression logicielle ; frais RAD et estimations de crédits quotidiens de
[radmodules.dev/pricing](https://radmodules.dev/pricing). Les prix changent ;
vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

Nextcloud s'exécute comme un conteneur PHP/Apache sur Cloud Run v2. Le déploiement
connecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache, 2 vCPU / 4 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — Nextcloud ne prend pas en charge PostgreSQL dans ce déploiement |
| Fichiers partagés | Filestore (NFS) | Répertoires `config/` et `data/` partagés entre toutes les instances (gen2 requis) |
| Stockage d'objets | Cloud Storage | Un bucket `nc-data` provisionné par déploiement |
| Cache et verrouillage | Redis | Activé par défaut ; empêche les conflits de verrouillage de fichiers entre les instances |
| Secrets | Secret Manager | Mot de passe administrateur auto-généré ; secrets de configuration post-installation |
| Entrée | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut, équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** La sélection de PostgreSQL ou `NONE`
  interrompt le démarrage.
- **NFS est activé par défaut et nécessite l'environnement d'exécution gen2.** Toutes
  les instances doivent partager `config.php` et le répertoire de données
  utilisateur. Sans NFS, chaque démarrage à froid supprime les fichiers.
- **Redis est activé par défaut.** Sans un cache partagé et un backend de verrouillage,
  les écritures concurrentes entre les instances provoquent des erreurs HTTP 503
  "Fichier verrouillé".
- **Les limites PHP sont intégrées à l'image du conteneur** au moment du build. La
  modification de `php_memory_limit`, `upload_max_filesize` ou `post_max_size`
  nécessite une nouvelle exécution de Cloud Build.
- **Le mot de passe administrateur est généré automatiquement** et stocké dans Secret
  Manager ; vous ne le définissez jamais en texte clair.
- **Le premier démarrage est intentionnellement lent.** Nextcloud exécute `occ maintenance:install`
  de manière synchrone avant le démarrage d'Apache. La sonde de démarrage autorise
  jusqu'à 10 minutes pour que la première installation se termine.
- **`scale-to-zero` est la valeur par défaut** (`min_instance_count = 0`). Pour les
  déploiements de production avec des clients de synchronisation WebDAV, définissez
  `min_instance_count = 1` pour éviter les déconnexions au démarrage à froid.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Nextcloud {#a-cloud-run--the-nextcloud-service}

Nextcloud s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement à la
charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement
crée une révision immuable ; le trafic peut être réparti entre les révisions pour des
déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les
  journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Nextcloud stocke toutes les données d'application (métadonnées de fichiers, utilisateurs,
partages, calendrier et contacts) dans une instance Cloud SQL pour MySQL 8.0 gérée. Le
service se connecte en privé via le **proxy d'authentification Cloud SQL** via un socket
Unix (pas d'IP publique). Lors du premier déploiement, un job d'initialisation crée la
base de données et l'utilisateur de l'application avec le jeu de caractères et le
classement `utf8mb4`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les
  indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe
se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md)
pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Les données de fichiers utilisateur de Nextcloud sont écrites dans un partage
**Filestore (NFS)** monté sur chaque instance. `entrypoint.sh` définit `NEXTCLOUD_DATA_DIR=<nfs_mount_path>/nextcloud-data`
(`/mnt/nfs/nextcloud-data` par défaut ; le wrapper passe le même `nfs_mount_path` au point
d'entrée que `NFS_MOUNT_PATH`, de sorte que le montage et le répertoire de données ne
peuvent pas être en désaccord) afin que toutes les instances partagent les mêmes
fichiers utilisateur. `config.php` n'est **pas** stocké sur NFS — il est
reconstruit localement sur chaque instance à partir des secrets de Secret Manager (voir
§3 "Secrets de configuration post-installation" ci-dessous). Un bucket
**Cloud Storage** `nc-data` est également provisionné par déploiement.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<nc-data-bucket>/
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Cache Redis et verrouillage de fichiers {#d-redis-cache-and-file-locking}

Redis prend en charge le cache distribué de Nextcloud (`memcache.distributed`) et le
verrouillage de fichiers (`filelocking.enabled`). Avec plus d'une instance, c'est obligatoire
— sans cela, les écritures concurrentes produisent des erreurs HTTP 503 "Fichier
verrouillé". Lorsqu'aucun hôte Redis externe n'est configuré et que NFS est activé,
l'adresse IP du serveur NFS est utilisée comme point de terminaison Redis par défaut.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe administrateur de Nextcloud et quatre secrets de configuration
post-installation (ID d'instance, sel de mot de passe, secret d'application et
éventuellement le mot de passe d'authentification Redis) sont stockés dans Secret
Manager et injectés dans le service au moment de l'exécution. Les trois secrets de
configuration commencent par des valeurs d'espace réservé `"UNSET"` ; le hook
post-installation du conteneur écrit les valeurs réelles après que `occ maintenance:install`
soit terminé.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~nextcloud"
  gcloud secrets versions access latest --secret=<admin-password-secret> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de
charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent
être superposés ; les paramètres d'entrée et le contrôle de sortie VPC contrôlent la
connectivité. Les domaines personnalisés sont également ajoutés automatiquement à la
liste `NEXTCLOUD_TRUSTED_DOMAINS` de Nextcloud.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run
et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests de disponibilité et
des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord /
  Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Nextcloud {#3-nextcloud-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job
  d'initialisation crée la base de données et l'utilisateur Nextcloud avec le jeu de
  caractères `utf8mb4` avant le démarrage du service. Il est idempotent.
- **Les tâches de fond s'exécutent via un job planifié.** Le module crée le job `nextcloud-cron`
  (un job Cloud Run déclenché par Cloud Scheduler), qui exécute la commande `cron.php` de Nextcloud via
  le script de démarrage selon la planification définie dans `scheduler_schedule` (par défaut `*/15 * * * *`) :
  notifications, nettoyage de la corbeille et des anciennes versions, expiration des partages, analyses de fichiers et e-mails d'activité. Son exécution bascule également le mode des tâches de fond de Nextcloud sur « Cron ». Sans ce job, elles ne s'exécutent que lorsque quelqu'un ouvre une page (mode AJAX). Le job nécessite le disque partagé
  (`enable_nfs`) ; définissez `scheduler_schedule = ""` pour le désactiver.
- **`occ maintenance:install` au premier démarrage.** Au tout premier démarrage, Nextcloud
  exécute sa routine d'installation de manière synchrone avant qu'Apache ne commence à
  servir. Cela peut prendre plusieurs minutes sur une instance Cloud SQL à froid. La
  sonde de démarrage autorise jusqu'à 10 minutes (délai initial de 60 s + 40 échecs ×
  période de 15 s) pour que cela se termine.
- **Secrets de configuration post-installation.** Une fois que `occ maintenance:install` est
  terminé, un hook dans le conteneur écrit les valeurs réelles `instanceid`,
  `passwordsalt` et `secret` dans Secret Manager. Les démarrages
  ultérieurs les relisent pour reconstruire `config.php` sans nécessiter NFS.
- **Mise à niveau PHP au démarrage.** `NEXTCLOUD_UPDATE=1` est défini par défaut, donc
  Nextcloud exécute `occ upgrade` automatiquement à chaque démarrage de conteneur.
  Définissez `NEXTCLOUD_UPDATE=0` dans `environment_variables` et gérez les mises à niveau
  manuellement lors du passage à des versions majeures.
- **Domaines de confiance.** Nextcloud applique une liste blanche de domaines de
  confiance. Le module initialise `NEXTCLOUD_TRUSTED_DOMAINS` à partir de `application_domains`.
  L'URL du service Cloud Run est résolue au démarrage par `entrypoint.sh` à partir de
  `CLOUDRUN_SERVICE_URL` et également ajoutée. Les requêtes provenant d'hôtes non listés
  reçoivent une erreur "Accès via un domaine non fiable".
- **`OVERWRITEPROTOCOL=https`.** Nextcloud est informé qu'il se trouve derrière un proxy HTTPS
  afin qu'il génère des liens de partage absolus et des URL WebDAV corrects.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/status.php`,
  qui renvoie un HTTP 200 avec un objet d'état JSON, quel que soit l'état de
  configuration de Nextcloud — ce qui en fait le point de terminaison de santé
  canonique.
- **Connexion administrateur.** Le nom d'utilisateur administrateur initial est
  configurable ; le mot de passe est récupéré de Secret Manager (voir §2.E).

### Paramètres et applications {#settings-and-apps}

Avec le stockage partagé (`enable_nfs = true`, la valeur par défaut), ces éléments survivent aux redémarrages et aux mises à jour :

- les paramètres modifiés dans Nextcloud, tels que le serveur de messagerie, et les paramètres configurés avec `occ config:system:set` ;
- apps you install from the app store.

Si le dossier partagé est vide alors que la base de données contient des utilisateurs avec des fichiers, le site ne démarre pas et la version en cours est conservée.
Restaurez le dossier et relancez un déploiement. Pour continuer sans les fichiers, définissez `NEXTCLOUD_START_WITHOUT_FILES = "true"` dans
`environment_variables`.

Le module lui-même configure la base de données, Redis, l'adresse du site, les domaines de confiance qu'il connaît et le mode maintenance à chaque démarrage.
**Lorsque vous mettez à jour un site à partir d'une version antérieure de ce module**, les paramètres et les applications sont perdus une dernière fois, car ils se trouvaient dans l'ancien conteneur. Avant de déployer, notez les paramètres que vous avez modifiés (par exemple le serveur de messagerie) et les noms des applications provenant de la boutique d'applications. Ensuite, saisissez à nouveau les paramètres et installez les applications ; les données des applications se trouvent dans la base de données et sont toujours présentes. Lors de nos tests, les utilisateurs connectés le sont restés pendant la mise à jour.

### Upgrading Nextcloud {#upgrading-nextcloud}

Nextcloud ne peut être mis à jour que d'une version majeure à la fois, et il est impossible de revenir en arrière. Un site en 31 passe à 32, puis 33, 34 et 35.

1. **Effectuez une sauvegarde** de la base de données et du dossier partagé.
2. Définissez `application_version` sur une version exacte de la version majeure suivante (par exemple `36.0.1`) et déployez.
3. Vérifiez le site : connectez-vous, ouvrez un fichier et consultez les applications que vous utilisez.
4. Répétez l'opération jusqu'à atteindre la version souhaitée.

Le job `nextcloud-upgrade` vérifie la version et met à jour la base de données avant que la nouvelle version ne serve les requêtes. Les visiteurs voient une page de maintenance. Dans le lab, avec peu de données, cela a pris 3 à 4 minutes par étape. Les grands sites prennent plus de temps ; choisissez un moment calme.

| What you deploy | What happens |
|---|---|
| La version majeure suivante | Le site est mis à jour |
| Un correctif plus récent de la même version | La base de données est également mise à jour, si nécessaire |
| Une release qui en saute une, ou une plus ancienne | Le déploiement échoue avec le motif correspondant, et la version en cours d'exécution est conservée |
| Rien de défini, ou `latest` | Signifie **35.0.4**. Un site en version 34 est mis à niveau ; un site plus ancien échoue comme ci-dessus, vous devez donc définir vous-même une release exacte de sa version majeure suivante |

Si une mise à jour est interrompue, la page de maintenance reste affichée. Déployez à nouveau la même version pour la terminer.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de
déploiement. Seuls les paramètres spécifiques ou notables pour Nextcloud sont listés ;
toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec
son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `nextcloud` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Nextcloud` | Nom convivial affiché dans la Console. |
| `description` | `Nextcloud self-hosted collaboration and file sharing platform`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; il n'est affiché nulle part. | Description du service Cloud Run. |
| `application_version` | `35.0.4` | Release Nextcloud, par exemple `35.0.4`. Nextcloud ne peut être mis à niveau que d'une seule version majeure à la fois et ne peut pas revenir en arrière : un site en version 31 doit être déployé avec la version 32, puis 33, et ainsi de suite. Un déploiement qui saute une release échoue avec un message, et la version en cours d'exécution est conservée. Effectuez d'abord une sauvegarde de la base de données. `latest` signifie 35.0.4. Pour passer à une release plus récente de la même version majeure, définissez son numéro exact (par exemple `35.0.5`) ; `35` seul suit chaque nouvelle release 35.x sans test. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `2000m` | CPU par instance ; 2 vCPU recommandés. |
| `memory_limit` | `4Gi` | Mémoire par instance ; 4 Gio recommandés. |
| `min_instance_count` | `0` | Instances minimales ; définissez sur `1` pour éviter les démarrages à froid pour les clients WebDAV. |
| `max_instance_count` | `1` | Instances maximales. Nécessite Redis + NFS lorsque > 1. |
| `container_port` | `80` | Nextcloud/Apache écoute sur le port 80. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS. |
| `enable_cloudsql_volume` | `true` | Proxy d'authentification Cloud SQL pour les connexions par socket. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Nextcloud dans Artifact Registry. |

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. Les variables Nextcloud principales sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de var d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |

### Groupe 8 — CI/CD et autorisation binaire {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — SQL personnalisé {#group-9--custom-sql}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le
provisionnement. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner l'équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | CIDR exemptés des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS ; également ajoutés à `NEXTCLOUD_TRUSTED_DOMAINS`. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionner le bucket `nc-data`. |
| `storage_buckets` | `[]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | `true` | Volume Filestore partagé pour la configuration et les données Nextcloud. **Nécessite gen2.** |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. Les données utilisateur vont à `<nfs_mount_path>/nextcloud-data`. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `gcs_volumes` | `[]` | Buckets GCS à monter via GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixe — ne pas modifier. |
| `db_name` | `nextcloud` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `nextcloud` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires sous lesquels les détails de connexion sont injectés. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs `db-init` et `nextcloud-upgrade` intégrés. |
| `scheduler_schedule` | `*/15 * * * *` | Fréquence d'exécution des jobs d'arrière-plan de Nextcloud (`cron.php`) via le job `nextcloud-cron` : notifications, nettoyage de la corbeille et des anciennes versions, expiration des partages, analyses de fichiers et e-mails d'activité. Nécessite `enable_nfs`. Laisser vide pour désactiver. Chaque exécution est facturée pour au moins une minute de 1 vCPU et 1 Go. Nextcloud recommande toutes les 5 minutes, ce qui coûte trois fois plus cher. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents déclenchés par Cloud Scheduler. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | `{ path="/status.php", initial_delay_seconds=5, failure_threshold=60 }` | Allows up to ~10 minutes for first-boot `occ maintenance:install`. |
| `liveness_probe` | `{ path="/status.php", initial_delay_seconds=120, failure_threshold=3 }` | Redémarre l'instance après 3 échecs consécutifs. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Utiliser Redis pour le cache distribué et le verrouillage de fichiers. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS ; définir explicitement lorsque NFS est désactivé. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation (dry-run). |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

### Groupe 23 — Paramètres de l'application Nextcloud {#group-23--nextcloud-application-settings}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `nextcloud_admin_user` | `admin` | Nom d'utilisateur de l'administrateur initial. À modifier par rapport à la valeur par défaut pour les déploiements publics. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP — intégrée à l'image du conteneur au moment du build. |
| `upload_max_filesize` | `512M` | Taille maximale de fichier à télécharger — intégrée à l'image. |
| `post_max_size` | `512M` | Limite de corps de requête POST PHP — doit être ≥ `upload_max_filesize`. |

### Groupe 24 — E-mail / SMTP {#group-24--email--smtp}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `smtp_host` | `""` | Nom d'hôte du serveur SMTP. Laisser vide pour désactiver l'e-mail. |
| `smtp_secure` | `""` | Chiffrement : `ssl`, `tls`, ou vide pour aucun. |
| `smtp_port` | `""` | Port SMTP ; par défaut au mode par défaut si vide. |
| `smtp_authtype` | `LOGIN` | Mécanisme d'authentification : `LOGIN`, `PLAIN`, ou `NONE`. |
| `smtp_name` | `""` | Nom d'utilisateur de connexion SMTP. |
| `mail_from_address` | `""` | Partie locale de l'adresse d'expéditeur (avant le `@`). |
| `mail_domain` | `""` | Partie domaine de l'adresse d'expéditeur (après le `@`). |

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Manager secret contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : nextcloud_admin_user, admin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critique | Nextcloud nécessite MySQL ; d'autres moteurs interrompent le job d'initialisation et le démarrage. |
| `enable_nfs` | `true` | Critique | Sans stockage partagé, tous les fichiers utilisateur et `config.php` sont perdus à chaque démarrage à froid. |
| `enable_cloudsql_volume` | `true` | Critique | Nextcloud se connecte via un socket Unix ; la suppression du sidecar interrompt toutes les connexions à la base de données. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `application_domains` | inclure tous les noms d'hôtes d'accès | Critique | Nextcloud bloque les requêtes provenant de domaines non listés avec "Accès via un domaine non fiable". |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `execution_environment` | `gen2` | Critique | Les montages NFS nécessitent la gen2 ; la gen1 ne peut pas monter NFS et le service ne démarre pas. |
| `enable_redis` | `true` | Élevé | Avec plus d'une instance, les verrous de fichiers deviennent obsolètes et les écritures concurrentes renvoient HTTP 503. |
| `redis_host` | `""` ou IP explicite | Élevé | Pas de point de terminaison Redis valide lorsque NFS est désactivé et qu'aucun hôte n'est défini. |
| `upload_max_filesize` / `post_max_size` | augmenter pour les fichiers volumineux | Élevé | Intégré à l'image ; les fichiers dépassant la limite échouent silencieusement. `post_max_size` doit être ≥ `upload_max_filesize`. |
| `memory_limit` | `4Gi` | Élevé | Trop peu de mémoire provoque des erreurs PHP OOM lors de téléchargements volumineux ou de la génération de vignettes. |
| `NEXTCLOUD_UPDATE` | `1` (par défaut) ou `0` | Élevé | Laisser `1` lors d'une mise à niveau de version majeure peut corrompre la base de données. Définir sur `0` et exécuter `occ upgrade` manuellement. |
| `min_instance_count` | `1` pour l'utilisation de WebDAV | Moyen | La mise à l'échelle à zéro provoque des déconnexions au démarrage à froid pour les clients de synchronisation de bureau. |
| `max_instance_count > 1` | nécessite Redis + NFS | Élevé | Plusieurs instances sans Redis provoquent des erreurs de verrouillage de fichiers et une éventuelle corruption des données. |
| `php_memory_limit` | `512M` (augmenter pour une utilisation intensive) | Moyen | Intégré à l'image ; nécessite une reconstruction pour être modifié. |
| `nextcloud_admin_user` | changer de `admin` | Moyen | Le `admin` par défaut est une cible courante d'attaques par force brute sur les déploiements publics. |
| `enable_iap` / `enable_cloud_armor` | activer pour l'administration | Moyen | Sans cela, le panneau d'administration de Nextcloud est accessible publiquement. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle référencé partout — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**.
La configuration d'application spécifique à Nextcloud partagée avec la variante GKE est décrite
dans **[Nextcloud_Common](Nextcloud_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Nextcloud sur Cloud Run](../labs/Nextcloud_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Nextcloud sur GKE Autopilot](Nextcloud_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Nextcloud Common — Configuration d'application partagée](Nextcloud_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé avec [Dolibarr sur Google Cloud Run](Dolibarr_CloudRun.md), [Invoice Ninja sur Google Cloud Run](InvoiceNinja_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md), [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md) dans la solution **Small Business Suite**.
