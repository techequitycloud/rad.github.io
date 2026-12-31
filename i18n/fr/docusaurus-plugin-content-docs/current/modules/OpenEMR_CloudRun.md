---
title: "OpenEMR sur Google Cloud Run"
description: "Référence de configuration pour déployer OpenEMR sur Google Cloud Run avec le module RAD : variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/OpenEMR_CloudRun.md @ cd6b5825 sha256:e42f38b2ecd8 -->

# OpenEMR sur Google Cloud Run {#openemr-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/OpenEMR_CloudRun.png" alt="OpenEMR on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

OpenEMR est le système de dossiers médicaux électroniques (DME) et de gestion de cabinet open source le plus adopté au monde, utilisé par plus de 100 000 professionnels de santé dans plus de 100 pays. Ce module déploie OpenEMR sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par OpenEMR et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte OpenEMR sur RAD, et comment cela se compare {#what-openemr-costs-on-rad-and-how-that-compares}

**Pour un petit cabinet, OpenEMR sur le module Cloud Run de RAD coûte environ 181 $ par mois, sans licence par utilisateur.** Un fournisseur de DME commercial concède généralement les mêmes fonctionnalités sous forme de licence par prestataire et par mois, avec des frais de mise en œuvre et d'hébergement en sus. Les chiffres sont valables au 8 octobre 2026 ; les sources sont répertoriées à la fin de cette section.

Si vous n'en avez besoin qu'occasionnellement — pour préparer une certification, une démo, une activité saisonnière — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ces 181 $ US deviennent quelques dollars par mois. Voir **Mettez-le en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 300 crédits (30 $ US au prix de la recharge) | 270 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **113 crédits par jour**, soit environ 3 390 par mois (environ 339 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | 110,42 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 181 $ US** |

- Cloud SQL et Cloud Run coûtent le même prix en africa-south1 (Johannesburg) ; la VM coûte environ 10 % de plus.
- **Ce module maintient au moins une instance en cours d'exécution par défaut** (`min_instance_count` est au moins 1), de sorte que la ligne Cloud Run ci-dessus ne se réduit pas entre les requêtes.
- **Évitez Filestore pour un petit déploiement.** Le module utilise par défaut une petite VM NFS/cache. La plus petite instance de Filestore est de 1 Tio, ce qui coûte environ 164 $ US par mois à elle seule.

### Comment cela se compare {#how-it-compares}

- **Aucun SaaS OpenEMR commercial vérifié n'est nommé ici.** La plupart des offres OpenEMR hébergées sont de petits revendeurs régionaux sans liste de prix publique et actuelle, cette comparaison se fait donc avec un serveur nu à la place.
- Un VPS nu dimensionné proche de l'empreinte propre d'OpenEMR de 2 vCPU / 4 Gio — Hetzner CPX22 ou un Droplet DigitalOcean de 2 vCPU/4 Go, tous deux à environ 24 $/mois, ou un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) à environ 49 $/mois — semble moins cher en espèces que les chiffres RAD ci-dessus.
- La différence réside dans ce qui est géré pour vous. Les données des patients sont stockées dans Cloud SQL avec des sauvegardes quotidiennes et sept jours de récupération à un point dans le temps ; les secrets vivent dans Secret Manager ; les journaux et la surveillance proviennent de Google Cloud. Sur un VPS nu, les sauvegardes, les correctifs du système d'exploitation, les mises à niveau de la base de données et la journalisation des accès sont votre propre travail.
- RAD n'est pas l'option la moins chère en termes d'argent — un VPS nu l'est généralement — mais pour un système de dossiers de santé, qui corrige le serveur et qui peut voir les sauvegardes n'est pas un détail à négliger.
- Si OpenEMR doit rester actif sans réduction à zéro, ou s'exécuter aux côtés d'autres charges de travail Kubernetes, consultez plutôt le [guide GKE](OpenEMR_GKE.md) — environ 150 $ par mois dans votre propre projet, ou 3 360 crédits (environ 269–336 $) par mois dans un projet géré par RAD.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si OpenEMR s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième
option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du
projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à
une utilisation occasionnelle — étudier pour une certification, un environnement de
démonstration, une activité saisonnière — que de faire fonctionner OpenEMR en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL, aucune VM ou Cloud Run un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Mettre à jour** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle ne coûte que quelques dollars, et non les 339 $ par mois nécessaires pour le laisser tourner en continu.**
  Déployez OpenEMR, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez qu'une seule fois les frais de module et le temps pendant lequel OpenEMR a réellement été actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Un véritable écart : le bucket de sauvegarde ne survit pas.** Les sauvegardes d'OpenEMR sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez apporté des modifications à OpenEMR que vous souhaitez conserver, copiez une sauvegarde à l'extérieur (vers Google Drive ou un bucket hors du projet) avant la suppression, de la même manière que pour le workflow de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se met déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un nouveau déploiement.** De nouveau les frais de module (les builds sont inclus) : 300 crédits (30,00 $), car RAD recrée le projet et les services partagés avant OpenEMR. La suppression ne fait réaliser des économies qu'à partir du moment où OpenEMR serait de toute façon resté inutilisé pendant environ 6 jours ou plus, que ce soit dans votre propre projet (environ 6,03 $ par jour) ou dans un projet géré par RAD (113 crédits par jour).
- **La majeure partie du coût d'exécution est généralement la base de données et la VM de fichier/cache partagée.** Elles ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression d'OpenEMR alors que quelque chose d'autre partage le projet n'économise que la partie calcul propre à OpenEMR.
- **Conservez d'abord les données.** Les sauvegardes sont écrites dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.
- **RAD ne recrée pas un déploiement supprimé pour vous** ; vous saisissez à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et ce qu'elle dit sur les objets Cloud Storage sans suppression logicielle.

---

## 1. Vue d'ensemble {#1-overview}

OpenEMR s'exécute en tant que conteneur Apache/PHP 8.3 FPM sur Cloud Run v2. Le déploiement interconnecte un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Service Apache/PHP, 2 vCPU / 4 GiB par défaut, mise à l'échelle automatique basée sur les requêtes |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — OpenEMR ne prend pas en charge PostgreSQL |
| Documents des patients | Filestore (NFS) | Répertoire `sites/` contenant les documents des patients, le cache de session et l'état de l'application partagés entre toutes les instances (gen2 requis) |
| Stockage d'objets | Cloud Storage | Un bucket de données à usage général |
| Stockage de session | Redis | Activé par défaut ; revient à l'IP du serveur NFS si aucun hôte Redis n'est donné |
| Secrets | Secret Manager | Mot de passe administrateur (`OE_PASS`) et mot de passe de base de données (`MYSQL_PASS`) générés automatiquement |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** La sélection de PostgreSQL ou `NONE`
  interrompt le démarrage.
- **Le NFS est obligatoire et requiert `gen2`.** Le répertoire `sites/` d'OpenEMR — contenant `sqlconf.php`, les documents des patients, les caches Twig/Smarty et les fichiers importés — doit se trouver sur un volume NFS partagé monté via l'environnement d'exécution gen2 de Cloud Run.
- **La sonde de démarrage est TCP, et non HTTP.** Le trafic de santé de Cloud Run arrive en HTTP standard. La pile Apache/PHP d'OpenEMR ne servant peut-être pas encore de requêtes HTTP lors de la phase d'installation au premier démarrage, une sonde HTTP expirerait (timeout). Une sonde TCP vérifie uniquement que le port est ouvert et permet à l'installateur de se terminer.
- **L'installation au premier démarrage est automatisée et lente.** Lors du premier déploiement, deux jobs d'initialisation s'exécutent — `nfs-init` (configuration du répertoire NFS et restauration optionnelle d'une sauvegarde) et `db-init` (création de l'utilisateur et de la base de données MySQL) —, après quoi le conteneur lui-même exécute `auto_configure.php` pour installer le schéma de la base de données. Cela peut prendre entre 5 et 20 minutes.
- Le **mot de passe administrateur** d'OpenEMR est généré automatiquement et stocké dans
  Secret Manager ; vous ne le définissez jamais en texte clair.
- **`min_instance_count` est défini sur 1 par défaut.** La mise à l'échelle à zéro n'est pas recommandée pour les systèmes de dossiers médicaux électroniques (DME/EHR) cliniques — les démarrages à froid ajoutent une latence que les cliniciens peuvent interpréter comme une panne du système.
- **`max_instance_count` est défini sur 1 par défaut.** N'augmentez cette valeur qu'après avoir confirmé que le partage de session Redis est opérationnel ; plusieurs instances sans Redis entraînent une perte de session PHP.
- **`cpu_always_allocated` est défini sur `true` par défaut.** La configuration du premier démarrage d'OpenEMR (nettoyage du cache Twig, vérification de la base de données pour la mise en page de la page de connexion, et passe de sécurisation récursive des permissions de fichiers) est un travail de fond non lié à une requête entrante unique. Avec la facturation basée sur les requêtes (`false`), Cloud Run bride le processeur (CPU) à une valeur proche de zéro entre les requêtes, si bien que cette configuration ponctuelle peut prendre de nombreuses minutes ou ne jamais se terminer — ce qui a été confirmé en conditions réelles : la séquence de démarrage identique est passée d'un état bloqué à une page de connexion entièrement affichée en moins de 15 secondes une fois ce paramètre défini sur `true`. Ne basculez sur `false` qu'après avoir vérifié que l'instance a dépassé le stade du premier démarrage.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service OpenEMR {#a-cloud-run--the-openemr-service}

OpenEMR s'exécute en tant que service Cloud Run v2. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs. Le service requiert **l'environnement d'exécution gen2** pour la prise en charge des volumes NFS.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

OpenEMR stocke toutes les données cliniques dans une instance gérée Cloud SQL pour MySQL 8.0. Le service se connecte de manière privée via **Cloud SQL Auth Proxy** sur un socket Unix (pas d'adresse IP publique). Lors du premier déploiement, le job Cloud Run `db-init` crée la base de données de l'application et l'utilisateur ; le job `nfs-init` prépare le répertoire NFS `sites/`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Le répertoire `sites/` d'OpenEMR est écrit sur un partage **Filestore (NFS)** monté dans le service au chemin `/var/www/localhost/htdocs/openemr/sites`. Ce répertoire contient `sqlconf.php` (qui signale la fin de l'installation), les documents importés par les patients et les caches de modèles Twig/Smarty. Toutes les instances doivent partager le même montage NFS. Un compartiment **Cloud Storage** à usage général est également provisionné.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  # Inspect the nfs-init job execution logs:
  gcloud run jobs executions list --job <service-name>-nfs-init --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Stockage de session Redis {#d-redis-session-store}

Redis prend en charge le stockage des sessions PHP d'OpenEMR. Lorsque `redis_host` est laissé vide et que le NFS est activé, l'instance Redis co-implantée sur le serveur NFS est utilisée automatiquement. Dans les déploiements à plusieurs instances, un magasin de sessions partagé est requis pour éviter toute perte de session.

- **Console :** Memorystore → Redis (si vous utilisez une instance Memorystore gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe administrateur d'OpenEMR (`OE_PASS`) et le mot de passe de la base de données MySQL (`MYSQL_PASS`) sont stockés dans Secret Manager et injectés dans le service au moment de l'exécution (runtime). Le texte en clair n'apparaît jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the admin password to log in for the first time:
  gcloud secrets versions access latest \
    --secret=<admin_password_secret_id> --project "$PROJECT"
  ```

L'ID du secret du mot de passe administrateur est exposé en tant que sortie `admin_password_secret_id`. Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé. Les paramètres d'entrée (ingress) et le contrôle de sortie (egress) VPC régissent le trafic à destination et en provenance du service.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> \
    --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application OpenEMR {#3-openemr-application-behaviour}

- **Trois jobs s'exécutent lors de la première installation**, et de nouveau lorsque leurs paramètres changent.

  | Job | Objectif | Image |
  |---|---|---|
  | `nfs-init` | Prépare la structure du répertoire NFS `sites/`, définit le propriétaire sur l'UID 1000 (Apache) et restaure éventuellement une sauvegarde lorsque `backup_uri` est défini | `google-cloud-cli:alpine` |
  | `db-init` | Crée la base de données MySQL et l'utilisateur de l'application | `mysql:8.0-debian` |
  | `openemr-install` | Installe OpenEMR, ou met à niveau sa base de données vers une nouvelle version | l'image OpenEMR |

  Inspectez les jobs et leurs exécutions :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <service-name>-nfs-init --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <service-name>-db-init --project "$PROJECT" --region "$REGION"
  ```

- **La première installation prend plusieurs minutes.** Le job `openemr-install` crée les tables et le compte administrateur avant que le service ne démarre.

- **La sonde de démarrage est TCP.** La sonde de démarrage Cloud Run utilise par défaut TCP sur le port 80 afin d'éviter les faux échecs pendant la phase d'installation au premier démarrage, période durant laquelle Apache/PHP ne sert peut-être pas encore de réponses HTTP.

- **Versions et mises à niveau.** `application_version` choisit la version d'OpenEMR. Une nouvelle version exécute d'abord le job `openemr-install`, qui met à niveau la base de données ; ce n'est qu'ensuite que la nouvelle version commence à servir. L'application refuse de démarrer sur une base de données plus récente que son code. Consultez la section *Mise à niveau à partir d'OpenEMR 7* ci-dessous avant de faire passer un site de la version 7 à la version 8.

- **Mot de passe de la base de données.** Chaque démarrage écrit les identifiants actuels dans `sqlconf.php`, de sorte qu'un mot de passe pivoté continue de fonctionner.

- **Fichiers dans `sites/default`.** Les fichiers fournis par OpenEMR à cet emplacement sont mis à jour avec OpenEMR, à l'exception de ceux que vous avez modifiés. Si vous avez modifié `config.php` ou `statement.inc.php`, le journal de démarrage vous demande de comparer votre copie avec la nouvelle.

- **Adresse du visiteur.** Les limites de connexion et le journal d'audit utilisent l'adresse ajoutée par l'équilibreur de charge de Google. Une adresse qu'un visiteur place dans l'en-tête `X-Forwarded-For` n'est pas approuvée.

- **Connexion administrateur.** Le nom d'utilisateur administrateur initial est `admin`.
  Le mot de passe est généré automatiquement et stocké dans Secret Manager —
  récupérez-le avec :
  ```bash
  gcloud secrets versions access latest \
    --secret=<admin_password_secret_id> --project "$PROJECT"
  ```
  Si le compte administrateur est verrouillé à la suite de tentatives de connexion infructueuses, utilisez l'utilitaire `/root/unlock_admin.sh <new_password>` depuis l'intérieur du conteneur en cours d'exécution.

- **Considérations relatives à la HIPAA.** OpenEMR stocke des données de santé protégées (PHI). Pour
  les déploiements soumis à la HIPAA, activez `enable_iap` ou `enable_cloud_armor` pour restreindre
  l'accès, définissez `enable_audit_logging = true` et élevez `backup_retention_days` à
  au moins 90.

### Mise à niveau à partir d'OpenEMR 7 {#upgrading-from-openemr-7}

L'ancien module installait OpenEMR 7.0.4, quel que soit ce que disait `application_version`. La mise à jour suivante ne fait pas passer un tel site à OpenEMR 8 : la mise à jour s'arrête avant que quoi que ce soit ne soit modifié, le site continue de fonctionner et le journal du job `openemr-install` explique la marche à suivre.

- **Pour rester sur la version 7 :** configurez `application_version = "7.0.4"`.
- **Pour effectuer la mise à niveau :**
  1. Sauvegardez la base de données et les fichiers (`sites/` sur le disque partagé). La mise à niveau modifie la base de données, et seule une sauvegarde permet de l'annuler.
  2. Vérifiez vos propres ajouts : modules personnalisés, formulaires et fichiers modifiés dans `sites/default`.
  3. Définissez `application_version = "latest"` et `allow_openemr_8_upgrade = true`, puis mettez à jour.
- **Pour faire un retour arrière :** restaurez la base de données et les fichiers à partir de la sauvegarde, puis définissez `application_version = "7.0.4"`.

L'ancienne version continue de répondre pendant que le job met à niveau la base de données. Effectuez donc cette opération lorsque personne ne saisit de données.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour OpenEMR sont répertoriés ; tous les autres champs proviennent
de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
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
| `application_name` | `openemr` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `OpenEMR` | Nom convivial affiché dans la Console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Version d'OpenEMR : `latest` (8.6.0), `7.0.4` ou une version 8.x exacte. |
| `allow_openemr_8_upgrade` | `false` | Permet à une mise à jour de faire passer un site d'OpenEMR 7 à 8. Effectuez d'abord une sauvegarde. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` sur pour provisionner uniquement l'infrastructure sans déployer le conteneur. |
| `cpu_limit` | `2000m` | Processeur par instance ; 2 vCPU recommandés pour les charges de travail cliniques simultanées. |
| `memory_limit` | `4Gi` | Mémoire par instance ; 4 GiB recommandés. En deçà de 2 GiB, des arrêts OOM se produisent sous charge clinique. |
| `cpu_always_allocated` | `true` | Allouer du processeur en tout temps (facturation basée sur l'instance), et non pas uniquement lors des requêtes. La configuration d'arrière-plan du premier démarrage d'OpenEMR (vidage du cache Twig, vérification de la structure de la base de données, passe de renforcement des autorisations) nécessite un processeur continu ; avec une facturation basée sur les requêtes (`false`), il est bridé à presque zéro et peut se figer pendant de nombreuses minutes ou ne jamais se terminer. |
| `min_instance_count` | `1` | Instances minimales. Maintenez ≥ 1 pour éviter les délais de démarrage à froid pour les utilisateurs cliniques. |
| `max_instance_count` | `1` | Augmenter uniquement après avoir confirmé que le partage de session Redis est opérationnel. |
| `container_port` | `80` | OpenEMR/Apache écoute sur le port 80. |
| `execution_environment` | `gen2` | **Doit rester `gen2`** pour la prise en charge du volume NFS. |
| `timeout_seconds` | `300` | Durée maximale des requêtes. À augmenter pour la génération de rapports ou les téléchargements de fichiers volumineux. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Nombre d'anciennes révisions à conserver. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Réseaux autorisés à atteindre le service. Utilisez `internal-and-cloud-load-balancing` pour les déploiements HIPAA dotés d'un équilibreur de charge en façade. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |
| `enable_iap` | `false` | Exiger une connexion Google via Identity-Aware Proxy. Recommandé pour un accès réservé au personnel clinique. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales `MYSQL_*` et `OE_*` sont définies automatiquement. Ajouts courants : `PHP_MEMORY_LIMIT`, `SMTP_HOST`, `SMTP_PORT`. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. À utiliser pour les valeurs sensibles telles que les identifiants SMTP. |
| `secret_propagation_delay` / `secret_rotation_period` | _(défini)_ | Attente de réplication / cadence de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). **Ne pas désactiver pour les déploiements réglementés par HIPAA.** |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` | `false` | Restauration à partir d'une sauvegarde lors du déploiement. **Restaure uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans le journal du job nomme l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `backup_source` | `gcs` | Source d'importation : `gcs` ou `gdrive`. |
| `backup_file` | `backup.sql` | Nom du fichier à importer, dans le bucket de sauvegardes ; avec `backup_source = "gdrive"`, l'identifiant du fichier sur Google Drive. Une archive créée par le job de sauvegarde de ce module restaure la base de données et les fichiers (définissez `backup_format = "auto"`). En lecture seule lorsque `enable_backup_import = true`. |
| `backup_uri` | `""` | La partie fichiers lorsque vous déplacez un OpenEMR depuis un autre emplacement vers un **nouveau** site : une adresse `gs://` ou un ID de fichier Google Drive d'un fichier zip contenant son dossier `sites`, ou le contenu de ce dossier. Il doit contenir `default/sqlconf.php` ; sans ce fichier, le job s'arrête et ne modifie rien. Pour une adresse `gs://` située en dehors de ce projet, donnez au compte de service du site le droit de la lire. La partie base de données est un dump nommé dans `backup_file`, avec `enable_backup_import = true` ; fournissez les deux. Laissez ce champ vide pour une sauvegarde effectuée par ce module, qui contient les deux. `nfs-init` l'extrait une seule fois, dans un dossier sans site. Il ne supprime ni ne remplace jamais de fichiers : un site installé est ignoré, et d'autres fichiers arrêtent le job avec un message. |
| `backup_format` | `sql` | Format de fichier de sauvegarde : `sql`, `tar`, `gz`, `tgz`, `tar.gz` ou `zip`. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Instance NFS et SQL personnalisé {#group-9--nfs-instance--custom-sql}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | désactivé | Exécuter SQL à partir d'un bucket GCS après le provisionnement. |

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | **Doit rester `true`.** OpenEMR nécessite NFS pour le répertoire `sites/`. |
| `nfs_mount_path` | `/var/www/localhost/htdocs/openemr/sites` | Chemin de montage. Doit correspondre au répertoire des sites OpenEMR. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(défini)_ | Bucket de données / buckets supplémentaires / montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixe — ne pas modifier. OpenEMR nécessite MySQL. |
| `db_name` | `openemr` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `openemr` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires sous lesquels les détails de connexion sont injectés. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la séquence intégrée `nfs-init` / `db-init`. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents exécutés selon une planification. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | **TCP** sur le port 80, 24 échecs × 10s | Sonde de démarrage TCP. Évite les échecs de sonde HTTP pendant la phase d'installation du premier démarrage. |
| `liveness_probe` | HTTP `GET /interface/login/login.php`, 10 échecs × 30s | La page de connexion renvoie un code HTTP 200 uniquement lorsque la pile complète est opérationnelle. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring. À activer explicitement une fois que le service est accessible. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Group 21 — Redis Session Store {#group-21--redis-session-store}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Utiliser Redis pour le stockage de session PHP. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS ; définir explicitement pour une instance Memorystore dédiée. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC. Nécessite que `organization_id` soit défini explicitement. Recommandé pour les environnements HIPAA. |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés (DATA_READ, DATA_WRITE). Recommandé pour la conformité HIPAA. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `admin_password_secret_id` | ID du secret Secret Manager pour le mot de passe administrateur OpenEMR (`OE_PASS`). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données (`MYSQL_PASS`). |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `nfs_server_ip` | IP interne du serveur NFS (sensible). |
| `nfs_instance_tags` | Balises de réseau de l'instance NFS. |
| `nfs_mount_path` | Chemin de montage NFS à l'intérieur du conteneur. |
| `nfs_share_path` | Chemin de partage NFS sur le serveur. |
| `nfs_setup_job` | Nom du job de configuration NFS. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_nfs` | `true` | Critique | OpenEMR ne peut pas fonctionner sans NFS. Le répertoire `sites/`, `sqlconf.php` et les documents des patients résident tous sur NFS. La désactivation entraîne un échec immédiat au démarrage. |
| `nfs_mount_path` | `/var/www/localhost/htdocs/openemr/sites` | Critique | Doit correspondre au chemin du répertoire des sites OpenEMR. Une non-concordance entraîne la préparation d'un mauvais emplacement par `nfs-init`, et le conteneur ne trouve jamais un élément `sqlconf.php` configuré. |
| `execution_environment` | `gen2` | Critique | `gen1` ne prend pas en charge les montages NFS ; le service ne parvient pas à démarrer. |
| `database_type` | `MYSQL_8_0` | Critique | OpenEMR nécessite MySQL ; PostgreSQL ou `NONE` perturbe le programme d'installation et tous les appels de base de données PHP. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans un `backup_file` valide fait échouer le job d'importation. Un `backup_uri` illisible fait échouer le job `nfs-init`. **Restaure uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans le journal du job nomme l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `backup_schedule` | `0 2 * * *` | Critique | La désactivation des sauvegardes pour un DSE contenant des informations de santé protégées (PHI) est une violation de la conformité HIPAA. |
| `startup_probe` | TCP (par défaut) | Élevé | Une sonde HTTP échoue pendant la phase d'installation du premier démarrage lorsque Apache n'a pas encore totalement démarré, ce qui amène Cloud Run à redémarrer le conteneur avant la fin de la configuration. |
| `enable_redis` | `true` | Élevé | Des instances multiples dotées de stockages de sessions PHP isolés provoquent une perte de session et des échecs de connexion pour les utilisateurs cliniques. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Un hôte Redis inaccessible provoque des échecs de session PHP et empêche toutes les connexions. |
| `memory_limit` | ≥ `4Gi` | Élevé | La génération de PDF et les rapports de facturation d'OpenEMR sont gourmands en mémoire. En deçà de 2 GiB, des arrêts OOM se produisent en cours de requête. |
| `min_instance_count` | `1` | Élevé | La mise à l'échelle à zéro ajoute de la latence lors des démarrages à froid et risque d'interrompre l'accès clinique. |
| `cpu_always_allocated` | `true` | Élevé | La configuration du premier démarrage d'OpenEMR (vidage du cache Twig, vérification de la structure de la base de données, passe de renforcement des autorisations) est une tâche d'arrière-plan, non liée à une requête. Avec la facturation basée sur les requêtes (`false`), le processeur est bridé à presque zéro entre les requêtes, si bien que le premier démarrage peut prendre de nombreuses minutes ou ne pratiquement jamais se terminer — constaté en conditions réelles : un démarrage identique est passé de bloqué à l'affichage de la page de connexion en &lt; 15s une fois le paramètre `true` défini. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Les environnements réglementés par HIPAA devraient conserver au moins 90 jours. |
| `enable_iap` / `enable_cloud_armor` | activer pour la santé | Moyen | L'interface d'administration d'OpenEMR et les dossiers des patients sont accessibles publiquement sans ces contrôles. |
| `enable_audit_logging` | `true` pour HIPAA | Moyen | HIPAA exige la journalisation d'audit de l'accès aux PHI. |

---

Pour le comportement du socle mentionné partout ailleurs — identité de service, mise à l'échelle et
concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**.
La configuration d'application spécifique à OpenEMR partagée avec la variante GKE est décrite dans
**[OpenEMR_Common](OpenEMR_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : OpenEMR sur Cloud Run](../labs/OpenEMR_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [OpenEMR sur GKE Autopilot](OpenEMR_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [OpenEMR Common — Configuration d'application partagée](OpenEMR_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Cal.com sur Google Cloud Run](CalCom_CloudRun.md), [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md), [Paperless-ngx sur Google Cloud Run](Paperless_CloudRun.md), [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md) dans la solution **Cabinet et gestion de pratique**.
