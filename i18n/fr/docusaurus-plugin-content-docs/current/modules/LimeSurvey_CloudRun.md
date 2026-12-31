---
title: "LimeSurvey on Google Cloud Run"
description: "Référence de configuration pour le déploiement de LimeSurvey sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/LimeSurvey_CloudRun.md @ 2ea88681 sha256:7aabdedc4c0b -->

# LimeSurvey on Google Cloud Run {#limesurvey-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LimeSurvey_CloudRun.png" alt="LimeSurvey on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LimeSurvey est une plateforme de questionnaires et d'enquêtes en ligne gratuite et open-source (GPL)
développée en PHP, prenant en charge un nombre illimité d'enquêtes, le branchement conditionnel, les quotas et
des questionnaires multilingues avec des résultats exportables. Ce module déploie LimeSurvey
sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui
provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par LimeSurvey ainsi que sur la manière de les explorer et
de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes
communs à toutes les applications Cloud Run — identité de service, trafic entrant (ingress) et répartition de charge,
mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte LimeSurvey sur RAD, et comment cela se compare {#what-limesurvey-costs-on-rad-and-how-that-compares}

**LimeSurvey sur le module Cloud Run de RAD coûte environ 84 $ US par mois dans un projet Google Cloud dont vous êtes propriétaire, plus des frais de module uniques de 75 crédits (7,50 $ US).** LimeSurvey lui-même étant gratuit et open-source (GPL), il s'agit du coût d'infrastructure de votre propre instance à réponses illimitées plutôt que d'une licence. Si vous n'en avez besoin que de temps en temps — une étude ponctuelle, une campagne d'enquêtes saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ramenant ainsi ces 84 $ US à quelques dollars par mois. Consultez la section **Pause it for free**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et aucun frais en cas de suppression ou d'échec de build, jusqu'à 10 builds en échec par jour (UTC). Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **84 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé en crédits à l'heure ; RAD affiche **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Propriété | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum de crédits achetés est conservé en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans le cadre d'une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'une recharge ponctuelle, et moins dans le cadre d'un abonnement mensuel. Dans un projet
géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes
les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième
base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB (scaleToZero) | 13,16 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (add-ons, sauvegardes) | 1,00 $ US |
| **Total** | **environ 84 $ US** |

### Comment cela se compare {#how-it-compares}

- **Le projet LimeSurvey vend une solution hébergée LimeSurvey Cloud** sur [limesurvey.org/pricing](https://www.limesurvey.org/pricing) : l'offre Basic est à 66 £/mois (1 000 réponses/mois, 250 Mo, 1 administrateur) ; l'offre Expert est à 30 £/mois facturée annuellement (10 000 réponses/an, 1 Go, 3 administrateurs) ; l'offre Business est à 64 £/mois facturée annuellement (50 000 réponses/an, 3 Go, 5 à 10 administrateurs) ; l'offre Corporate propose un tarif sur mesure avec SSO/LDAP/SAML.
- **L'offre Expert, à environ 38 $ US/mois, est plus économique que les 84 $ US de RAD** pour un usage léger et plafonné. L'avantage de RAD s'affirme dès que vous avez besoin de plus de 10 000 réponses par an, de plus de trois administrateurs, ou si vous ne souhaitez aucune limite de réponses ni de stockage — des conditions qu'aucune des offres hébergées inférieures à Corporate ne propose.
- Un VPS nu (Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go, environ 24 $ US/mois) est plus économique dans les deux cas, avec le compromis habituel de devoir gérer soi-même MySQL, les sauvegardes et les correctifs.
- Consultez le [guide GKE](LimeSurvey_GKE.md) si vous préférez l'exécuter aux côtés d'autres charges de travail Kubernetes.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si LimeSurvey s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui
va bien au-delà de la mise à l'échelle à zéro (scale-to-zero) : **supprimer l'ensemble du projet et le restaurer dans un délai de
30 jours pour un coût quasi nul.** Cette solution convient beaucoup mieux à un LimeSurvey dont vous n'avez besoin que ponctuellement — un
projet de cours, une démo, une évaluation de courte durée — que de le faire tourner
en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis
  demande à Google de supprimer le projet. Google ne supprime pas le projet
  immédiatement : elle le conserve, récupérable, pendant 30 jours. La facturation étant déjà
  dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un module unique, cela
  ne détruit pas Cloud SQL, une machine virtuelle ou le calcul propre de LimeSurvey un par un — c'est tout le
  projet, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, non un rebuild.** Dans un délai de 30 jours, le
  propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et
  rattache son compte de facturation, puis vous demande d'exécuter **Update** sur chaque
  déploiement pour confirmer que tout est bien revenu. Rien n'ayant été individuellement
  détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification,
  non d'un rebuild, et un Update ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet apporté par vos soins pour lequel RAD gère uniquement
  la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé
  ce délai, Google le supprime définitivement. La restauration est soumise aux mêmes conditions que la création d'un nouveau
  projet : votre solde de crédits achetés doit toujours atteindre le plancher du palier (100
  crédits pour le palier bac à sable utilisé par la plupart des études et démos). Google indique que la plupart
  des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Une lacune notable : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de LimeSurvey sont
  écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant
  7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois
  que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez
  personnalisé LimeSurvey et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un
  bucket externe au projet) avant de procéder à la suppression, de la même manière que pour le flux de redéploiement ci-dessous.
  Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run effectue déjà une mise à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans
votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à
supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $ US), car RAD
  recrée le projet et les services partagés avant LimeSurvey. La suppression ne permet de faire des économies
  que si LimeSurvey devait par ailleurs rester inutilisé pendant environ trois jours
  ou plus, que ce soit dans votre propre projet (environ 2,79 $ US par jour) ou dans
  un projet géré par RAD (67 crédits par jour).
- **Supprimer tout ce que LimeSurvey utilise.** La majeure partie du coût d'exécution provient généralement de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer LimeSurvey alors qu'une autre application partage le projet ne permet d'économiser que la partie calcul propre à LimeSurvey.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes sont envoyées dans un bucket à l'intérieur du déploiement
  et sont supprimées avec lui, pensez donc à copier la sauvegarde la plus récente avant la suppression si vous
  souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (Lab sessions), pour la formation.** Un formateur anime une session LimeSurvey pour une classe. Chaque
  participant dispose de LimeSurvey dans son propre projet Google Cloud pour une durée de 15 minutes à 24
  heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place
  à l'avance, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la
  session, et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (Managed Environments), pour les sociétés de conseil.** Un partenaire déploie LimeSurvey pour un client
  à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le
  portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit
  de facture inattendue. À la fin de la mission, le partenaire rétrocède le projet
  au client, et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES
et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ;
frais RAD et estimation journalière de 32 crédits issus de
[radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Suppression et restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour
la fenêtre de récupération de 30 jours et ses indications concernant les objets Cloud Storage sans suppression différée. [Tarifs LimeSurvey Cloud](https://www.limesurvey.org/pricing). Les prix sont susceptibles d'évoluer ; vérifiez chaque source avant de vous baser sur un chiffre.

## 1. Vue d'ensemble {#1-overview}

LimeSurvey s'exécute sous la forme d'un conteneur PHP/Apache sur Cloud Run v2. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache sur le port 8080, 1 vCPU / 2 GiB par défaut ; prise en charge du scale-to-zero |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixe et InnoDB est forcé |
| Persistance des fichiers | Cloud Filestore (NFS) | Persiste `/var/www/html/upload` entre les redémarrages ; activé par défaut |
| Stockage d'objets | Cloud Storage | Un bucket `limesurvey-uploads` dédié provisionné automatiquement |
| Cache (optionnel) | Redis | Cache d'objets optionnel ; désactivé par défaut |
| Secrets | Secret Manager | `ADMIN_PASSWORD` généré automatiquement ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire et InnoDB est forcé.** Le moteur est fixé par la couche
  applicative partagée (`database_type = MYSQL_8_0`). InnoDB est forcé car Cloud SQL
  désactive MyISAM — la configuration par défaut MyISAM de l'image échouerait sinon lors de la création des tables au
  premier démarrage.
- **Deux jobs préparent le site.** `db-init` crée une base de données et un utilisateur vides ;
  `limesurvey-setup` vérifie la clé de chiffrement et crée ou met à jour les tables.
- **Lisez ceci avant de mettre à jour un site créé avec une version antérieure :** le conteneur en cours d'exécution peut
  détenir la seule clé permettant d'accéder à vos données chiffrées. Reportez-vous à la section [clé de chiffrement](LimeSurvey_Common.md#3-encryption-key).
- **`ADMIN_PASSWORD` est généré automatiquement** et stocké dans Secret Manager. Le
  conteneur refuse de démarrer sans lui. Le premier super-administrateur est initialisé sous le nom `admin` /
  `admin@example.com`.
- **Cloud SQL est accessible via TCP par défaut** (`enable_cloudsql_volume = false`) —
  LimeSurvey se connecte à l'adresse IP privée de Cloud SQL via le réseau privé ; MySQL sur
  TCP avec IP privée ne nécessite pas de SSL.
- **NFS est activé par défaut** (`enable_nfs = true`) afin que les ressources importées persistent
  malgré les redémarrages de conteneurs. Nécessite l'environnement d'exécution gen2 (par défaut).
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`) avec
  `max_instance_count = 1`. Les démarrages à froid (cold starts) ajoutent de la latence après une inactivité ; définissez
  `min_instance_count = 1` pour maintenir le service toujours chaud.
- **`PUBLIC_URL` est défini à partir de l'URL du service** lors de la planification et corrigé à l'exécution
  par le point d'entrée du conteneur, garantissant ainsi que les liens des enquêtes et les ressources se résolvent sur le véritable hôte.
- **L'accès public (public ingress) est configuré par défaut** (`ingress_settings = "all"`) afin que les participants puissent
  accéder aux enquêtes publiques. L'activation d'IAP bloquera les participants anonymes.

> Un site initialement installé avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez
> saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service LimeSurvey {#a-cloud-run--the-limesurvey-service}

LimeSurvey s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre les
nombres d'instances minimum et maximum. Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux logs et
  aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution
et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

LimeSurvey stocke toutes les données applicatives (enquêtes, questions, réponses, utilisateurs, paramètres
globaux) dans une instance gérée Cloud SQL pour MySQL 8.0. Par défaut, le service
se connecte via **TCP sur IP privée** (`enable_cloudsql_volume = false`) ; aucune adresse IP publique n'est
exposée. Lors du premier déploiement, le job `db-init` crée la base de données et l'utilisateur de l'application ;
le schéma est ensuite généré par le propre installeur de LimeSurvey au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe figurent dans les
[Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion,
les sauvegardes et la rotation des mots de passe.

### C. Cloud Filestore (NFS) {#c-cloud-filestore-nfs}

Activé par défaut, une instance Cloud Filestore (NFS) est montée dans le service afin que
le répertoire de téléchargement de LimeSurvey (`/var/www/html/upload` — images de ressources, signatures,
codes-barres, fichiers de réponses importés) persiste au fil des redémarrages de conteneurs et des révisions.
Les montages NFS nécessitent l'environnement d'exécution gen2.

- **Console :** Filestore → Instances.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de découverte du serveur NFS partagé.

### D. Cloud Storage {#d-cloud-storage}

Un bucket **Cloud Storage** dédié (`limesurvey-uploads`) est provisionné
automatiquement. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<uploads-bucket>/       # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### E. Redis (cache d'objets facultatif) {#e-redis-optional-object-cache}

Redis est **désactivé par défaut** (`enable_redis = false`). Il s'agit d'un cache
d'objets optionnel qui n'est pas requis pour exécuter LimeSurvey. Lorsque `redis_host` est laissé vide et
que `enable_nfs` est défini sur true, l'adresse IP de la machine virtuelle du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Inspect env injected into the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Secret Manager {#f-secret-manager}

Le mot de passe du super-administrateur LimeSurvey (`ADMIN_PASSWORD`) est généré
automatiquement et stocké dans Secret Manager, puis injecté en tant que variable d'environnement secrète. Le
mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### G. Réseau et entrée {#g-networking--ingress}

Le service est accessible via son URL `run.app` par défaut, ce qui autorise l'accès public
nécessaire pour les répondants anonymes aux enquêtes. Un équilibreur de charge HTTPS externe avec un domaine
personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres d'accès (ingress) et le contrôle de la sortie VPC (VPC egress) gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les logs des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL sont acheminées vers Cloud
Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application LimeSurvey {#3-limesurvey-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant
  `mysql:8.0-debian`. Il se connecte via le socket Cloud SQL (s'il est monté) ou la
  solution de repli TCP sur IP privée, puis crée de manière idempotente la base de données et l'utilisateur de l'application,
  accorde les privilèges et vérifie que l'utilisateur de l'application peut se connecter. Le job peut être relancé en toute sécurité.
- **Tables.** Le job `limesurvey-setup` les crée ou les met à jour avant que la nouvelle version
  ne commence à traiter les requêtes. En cas d'échec, la mise à jour s'arrête et la version en cours d'exécution est maintenue ; le log du job
  en indique la raison.
- **Clé de chiffrement.** Conservée dans Secret Manager, elle est identique pour chaque conteneur. Reportez-vous à la section
  [clé de chiffrement](LimeSurvey_Common.md#3-encryption-key).
- **InnoDB est forcé.** `DB_MYSQL_ENGINE = InnoDB` et `DBENGINE = InnoDB` sont définis
  parce que Cloud SQL désactive MyISAM. Ne remplacez pas ces paramètres par MyISAM — la création des
  tables échouerait.
- **`ADMIN_PASSWORD` est requis.** Le conteneur s'arrête avec le code de sortie 1 en son absence. Il est
  généré automatiquement et stocké dans Secret Manager, et initialise le super-administrateur initial
  (`admin` / `admin@example.com`) au premier démarrage. Récupérez-le avant la première connexion :
  ```bash
  gcloud secrets versions access latest \
    --secret="$(gcloud secrets list --project "$PROJECT" \
      --filter='name~admin-password' --format='value(name)' | head -1)" \
    --project "$PROJECT"
  ```
- **URL publique.** `PUBLIC_URL` est défini à partir de l'URL de service prédite lors de la planification et
  corrigé à l'exécution à partir de `CLOUDRUN_SERVICE_URL`, de sorte que les liens des enquêtes et les ressources statiques
  se résolvent sur le véritable hôte Cloud Run. Confirmez l'URL déployée :
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --project "$PROJECT" --format='value(status.url)'
  ```
- **Chemin de santé (Health path).** La sonde de démarrage (startup probe) effectue un test TCP sur le port du conteneur ; la sonde de vivacité (liveness probe)
  est `GET /` (LimeSurvey renvoie un code 200 sans authentification sur la page d'accueil racine).
  Prévoyez un délai suffisant lors du premier démarrage pour l'installeur de la console.
- **Fichiers importés.** Ils persistent sous `/var/www/html/upload` via le montage NFS. Sans
  NFS, les ressources importées sont perdues lorsque l'instance est recyclée.
- **Inspecter l'exécution d'un job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour LimeSurvey sont répertoriés ; chaque autre paramètre d'entrée est hérité de
[App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `limesurvey` | Nom de base du service, du dépôt du registre et des secrets. Ne pas modifier après le premier déploiement. |
| `display_name` | `LimeSurvey` | Nom lisible par l'homme affiché dans la console. |
| `accept_unreadable_encrypted_data` | `false` | Uniquement pour une mise à jour qui s'est interrompue parce que l'ancienne clé de chiffrement est perdue. Reportez-vous à la section [clé de chiffrement](LimeSurvey_Common.md#3-encryption-key). |
| `application_version` | `latest` | Version (release) de LimeSurvey à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `6.17.18-261222-apache`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le tag correspond à l'une des images martialblog/limesurvey. Un tag mobile tel que `6-apache` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | Processeur (CPU) par instance ; 1 vCPU minimum pour LimeSurvey + MySQL. |
| `memory_limit` | `2Gi` | Mémoire par instance ; 512Mi minimum, 2Gi recommandé. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero) ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Conserver à 1 à moins que le partage NFS + la gestion des sessions pour le multi-instance ne soient confirmés. |
| `container_port` | `8080` | LimeSurvey (Apache) écoute sur le port 8080. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale d'une requête ; à augmenter pour les importations massives de fichiers CSV. |
| `enable_cloudsql_volume` | `false` | `false` utilise TCP sur IP privée vers MySQL ; définissez `true` pour le socket du proxy d'authentification (Auth Proxy). |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` autorise les répondants anonymes aux enquêtes. `internal` bloque le public. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les répondants anonymes.** |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne Filestore et le monte pour faire persister `/var/www/html/upload`. Nécessite gen2. |
| `nfs_mount_path` | `/var/www/html/upload` | Chemin de montage du volume NFS dans le conteneur. |
| `create_cloud_storage` | `true` | Crée les buckets GCS déclarés. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixé à MySQL 8.0. Les autres moteurs ne sont pas pris en charge. |
| `db_name` | `limesurvey` | Nom de la base de données (injecté en tant que `DB_NAME`). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `limesurvey` | Utilisateur de la base de données de l'application (injecté en tant que `DB_USERNAME`). Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Cache d'objets optionnel ; non requis. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'adresse IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

Tous les autres paramètres d'entrée suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyés lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | Adresse IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build (build trigger). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification (plan-time).** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment de la planification — un runtime `gen1` avec des montages NFS/GCS, IAP sans identités autorisées, un paramètre `redis_port`/`backup_retention_days` hors limites, ou un paramètre `database_type` qui ne correspond pas à une extension activée. Une configuration non valide provoque l'échec de la **planification** (plan) avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; par conséquent, la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'application (apply) ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `DB_MYSQL_ENGINE` / `DBENGINE` (auto `InnoDB`) | Ne jamais définir sur MyISAM | Critique | Cloud SQL désactive MyISAM ; le job `CREATE TABLE … ENGINE=MyISAM` de l'installeur échoue et chaque page renvoie une erreur 500 (« table settings_global not found »). |
| `database_type` | `MYSQL_8_0` | Critique | LimeSurvey nécessite MySQL ; basculer vers Postgres ou None empêche le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `ADMIN_PASSWORD` (généré automatiquement) | Récupérer depuis Secret Manager | Critique | Le conteneur s'arrête avec le code 1 sans ce paramètre ; après l'installation, modifiez le mot de passe directement dans LimeSurvey. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans un paramètre `backup_file` valide provoque l'échec du job d'importation. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation exceptionnelle permettant de remplacer intentionnellement les données. |
| `restore_data_keys` | `{}` | paires nom de clé / valeur | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `enable_nfs` | `true` | Élevé | Sans NFS, les ressources importées sous `/var/www/html/upload` sont perdues lorsque l'instance est recyclée. |
| `max_instance_count` | `1` | Élevé | Plusieurs instances sans partage NFS confirmé + gestion des sessions entraînent un état des téléchargements incohérent. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS/GCS nécessitent gen2 ; `gen1` entraîne l'échec de la validation au moment de la planification. |
| `ingress_settings` | `all` | Élevé | `internal` empêche les répondants anonymes d'accéder aux enquêtes publiques. |
| `enable_iap` | Uniquement pour les enquêtes internes | Élevé | IAP exige une connexion Google pour chaque requête, bloquant les répondants anonymes. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 512Mi, risque de manque de mémoire (OOM) lors du rendu d'enquêtes volumineuses ou d'importations CSV. |
| `enable_cloudsql_volume` | `false` (TCP) | Moyen | LimeSurvey/MySQL utilise TCP sur IP privée ; forcer l'utilisation du socket sans volume monté peut bloquer la connexion à la base de données. |
| `min_instance_count` | `1` pour la production | Moyen | La mise à l'échelle à zéro (`0`) ajoute une latence de démarrage à froid sur la première requête après une période d'inactivité. |
| `application_version` | `latest` (`6.17.18-261222-apache`) ou un tag exact | Moyen | Version (release) de LimeSurvey à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `6.17.18-261222-apache`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. Le tag correspond à l'une des images martialblog/limesurvey. Un tag mobile tel que `6-apache` suit chaque nouvelle version sans test préalable et n'est pas recommandé. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `LIMESURVEY_ENCRYPTION_KEY` : les données chiffrées des participants et des réponses de LimeSurvey (le secret contient encryptionnonce et encryptionsecretboxkey). Cette clé ne se trouve pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte (fingerprint) de celle-ci, et une restauration dans un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit tout en indiquant la marche à suivre. Conservez la valeur à l'endroit où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { LIMESURVEY_ENCRYPTION_KEY = "..." }`. Une clé n'est enregistrée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et
concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à
**[App_CloudRun](App_CloudRun.md)**. La configuration applicative propre à LimeSurvey et
partagée avec la variante GKE est décrite dans
**[LimeSurvey_Common](LimeSurvey_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : LimeSurvey sur Cloud Run](../labs/LimeSurvey_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [LimeSurvey sur GKE Autopilot](LimeSurvey_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [LimeSurvey Common — Configuration d'application partagée](LimeSurvey_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Flarum sur Google Cloud Run](Flarum_CloudRun.md), [Fider sur Google Cloud Run](Fider_CloudRun.md), [Formbricks sur Google Cloud Run](Formbricks_CloudRun.md), [Rallly sur Google Cloud Run](Rallly_CloudRun.md) dans la solution **Community & Voice of Customer**.
