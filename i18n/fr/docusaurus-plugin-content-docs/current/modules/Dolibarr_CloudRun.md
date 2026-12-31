---
title: "Dolibarr sur Google Cloud Run"
description: "Référence de configuration pour déployer Dolibarr sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Dolibarr_CloudRun.md @ 2ea88681 sha256:403fcb316cd5 -->

# Dolibarr sur Google Cloud Run {#dolibarr-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Dolibarr_CloudRun.png" alt="Dolibarr on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Dolibarr est une suite ERP et CRM open source et gratuite couvrant les clients et prospects, les devis, les commandes, les factures, les produits et le stock, les RH, les projets et la comptabilité via une interface web PHP modulaire. Ce module déploie Dolibarr sur **Cloud Run v2** au-dessus du module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Dolibarr et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toute application Cloud Run — identité de service, entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Dolibarr sur RAD et comment cela se compare {#what-dolibarr-costs-on-rad-and-how-that-compares}

**Dolibarr sur le module Cloud Run de RAD coûte environ 83,61 $ US par mois, sans licence par utilisateur.** En comparaison, DoliCloud facture environ 140 € par mois (10 utilisateurs) pour sa formule Basic, ou 180 € par mois pour sa formule Premium. Un serveur autogéré revient moins cher en espèces, mais vous devez alors gérer vous-même la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau. GKE Autopilot convient à Dolibarr si l'application doit rester continuellement active ou s'étendre sur plusieurs pods ; pour un coût minimal, ce module Cloud Run constitue déjà l'option la plus économique — consultez le [guide GKE](Dolibarr_GKE.md) si vous avez besoin de l'autre option. Les chiffres sont valables au 8 octobre 2026 ; les sources sont indiquées à la fin de cette section.

Si vous n'en avez besoin que ponctuellement — études, démonstration, activité saisonnière —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui ramène le coût de 83,61 $ US à quelques dollars par mois. Consultez la section **Suspendre gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 110 crédits (11 $ US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Compris dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou d'échec de build, jusqu'à 10 échecs de build par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **83,61 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des barrières de sécurité, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ US lors d'un achat unique, et moins cher dans le cadre d'un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet ; par conséquent, une seconde application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB (scaleToZero) | 13,16 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (extensions, sauvegardes) | 1 $ US |
| **Total** | **environ 83,61 $ US** |

### Comment cela se compare {#how-it-compares}

| Option | Par mois | Qui l'exécute |
|---|---|---|
| DoliCloud, formule Basic (10 utilisateurs) | 140 € par mois (14 €/utilisateur) | DoliCloud (l'hébergeur officiel de Dolibarr) |
| DoliCloud, formule Premium (10 utilisateurs) | 180 € par mois (30 € + 15 €/utilisateur) | DoliCloud |
| **RAD, Cloud Run, votre propre projet** | **Environ 83,61 $ US** | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **Environ 96 $ US** | RAD |

- DoliCloud étant l'hébergeur officiel de Dolibarr, il s'agit de la comparaison la plus directe de ce guide — même logiciel, lieu d'exécution différent. Pour dix utilisateurs, RAD coûte moins des deux tiers de la formule Basic de DoliCloud et moins de la moitié de la formule Premium.
- Le prix de DoliCloud augmente avec chaque utilisateur ajouté ; le coût de RAD correspond à l'infrastructure, qu'une équipe en croissance n'atteint que lorsqu'elle a besoin de plus de capacité.

### Suspendre gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Dolibarr s'exécute dans **un projet géré par RAD pour vous**, vous disposez d'une seconde option qui va bien au-delà de la mise à l'échelle à zéro (scale-to-zero) : **supprimer le projet entier et le restaurer dans les 30 jours pour un coût proche de zéro.** Cette approche convient bien mieux à un Dolibarr dont vous n'avez besoin qu'occasionnellement (études, démonstration, activité saisonnière) que de le faire tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est prélevé pendant cette période d'attente. Contrairement à la suppression d'un module individuel, cela ne désinstalle pas Cloud SQL, la VM NFS ou Cloud Run un par un — c'est le projet entier, ainsi que tout ce qu'il contient, qui s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans un délai de 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et réassocie son compte de facturation, puis vous invite à exécuter **Update** sur chaque déploiement pour confirmer que tout est bien revenu. Rien n'ayant été détruit individuellement, cette mise à jour (Update) constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 201 $ US par mois nécessaires pour le maintenir en fonctionnement.** Déployez Dolibarr, utilisez-le pendant un certain temps, puis supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures pendant lesquelles Dolibarr a réellement été actif.
- **Prérequis.** Vous devez être propriétaire du projet (et non d'un projet "apportez votre propre cloud" où RAD gère uniquement la facturation), et vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement. La restauration est traitée comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (le palier bac à sable (sandbox), utilisé pour la plupart des études et démonstrations, avec ses 100 crédits, convient). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une lacune notable : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage (soft delete), telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé les données et souhaitez les conserver, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression, de la même manière que pour le flux de travail de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run passe déjà à l'échelle à zéro entre les requêtes. L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont compris) : 110 crédits (11,00 $ US), et environ une heure, car RAD recrée le projet et les services partagés avant Dolibarr. La suppression permet de faire des économies dès lors que Dolibarr resterait sinon inutilisé pendant **environ 4 jours ou plus** dans votre propre projet (environ 2,79 $ US par jour), ou **environ 2 jours ou plus** dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce que Dolibarr utilise.** La majeure partie du coût d'exécution provient de la base de données et de la VM NFS/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer le déploiement alors qu'un autre élément partage le projet ne permet d'économiser que la partie calcul propre à Dolibarr.
- **Conservez vos données au préalable.** Les sauvegardes de base de données nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui. Avant la suppression, copiez la dernière sauvegarde sur Google Drive ou dans un bucket que vous conservez.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé à votre place ; vous devez saisir à nouveau les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant dispose de Dolibarr dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Dolibarr pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** Prix publics Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres à RAD et estimations de crédits journaliers sur [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes et délais de suspension/restauration. [Tarifs DoliCloud](https://www.dolicloud.com/en-faq-pricing.php) pour les chiffres des formules Basic et Premium.

## 1. Vue d'ensemble {#1-overview}

Dolibarr s'exécute sous la forme d'un conteneur PHP/Apache unique sur Cloud Run v2. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache sur le port 80, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; prise en charge de la réduction à zéro (scale-to-zero) |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — le moteur est fixé à `MYSQL_8_0` |
| Persistance des fichiers | Cloud Filestore (NFS) | Les documents et PDF importés persistent sous `/var/www/documents` entre les redémarrages |
| Stockage d'objets | Cloud Storage | Un bucket `dolibarr-documents` provisionné automatiquement |
| Secrets | Secret Manager | `DOLI_ADMIN_PASSWORD` et `DOLI_INSTANCE_UNIQUE_ID` générés automatiquement ; mot de passe de la base de données |
| Entrée (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée (`database_type = MYSQL_8_0`) ; aucun autre moteur n'est pris en charge.
- **Cloud SQL est joint via TCP sur l'adresse IP privée.** Sur Cloud Run, cette variante utilise par défaut `enable_cloudsql_volume = false` ; Dolibarr et le job `db-init` se connectent ainsi à l'adresse IP privée de l'instance sur le port 3306 (Cloud SQL MySQL 8 utilise `caching_sha2_password`, géré par le job d'initialisation).
- **Instance unique par défaut.** `max_instance_count = 1`. Dolibarr gère des états de session et de verrouillage qui ne sont pas compatibles avec plusieurs instances sans stockage partagé et routage avec affinité (sticky routing) — n'augmentez pas `max_instance_count` au-delà de 1 sans avoir vérifié ce point au préalable.
- **La réduction à zéro est activée** (`min_instance_count = 0`). Les démarrages à froid (cold starts) ajoutent quelques secondes ainsi que le temps de démarrage de PHP/Apache lors de la première requête après une période d'inactivité ; configurez `min_instance_count = 1` pour obtenir un service toujours chaud.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur `/var/www/documents`) afin que les documents importés et les PDF générés survivent à la recréation des conteneurs.
- **Le job d'installation `dolibarr-install`** crée le schéma et le met à niveau lorsque `application_version` passe à une version plus récente.
- **`DOLI_ADMIN_PASSWORD` et `DOLI_INSTANCE_UNIQUE_ID` sont générés automatiquement** et stockés dans Secret Manager. Le mot de passe administrateur sert à créer le compte super-administrateur de premier démarrage (nom d'utilisateur `DOLI_ADMIN_LOGIN`, par défaut `admin`).
- **`DOLI_URL_ROOT` est défini à partir de l'URL de service prédite** au moment du plan afin que les liens absolus et les redirections de connexion pointent vers la véritable adresse Cloud Run.

---

## 2. Services Google Cloud et méthodes d'exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définies. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Dolibarr {#a-cloud-run--the-dolibarr-service}

Dolibarr s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~dolibarr"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Dolibarr stocke toutes les données applicatives (tiers, factures, produits, utilisateurs, comptabilité) dans une instance gérée Cloud SQL pour MySQL 8.0. Avec la valeur par défaut `enable_cloudsql_volume = false` de Cloud Run, le service se connecte via **TCP à l'adresse IP privée de l'instance** sur le port 3306 ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données applicative, l'utilisateur et les privilèges ; le programme d'installation de Dolibarr crée ensuite le schéma.

- **Console :** SQL → sélectionnez l'instance pour gérer les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe figurent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers {#c-cloud-storage--file-persistence}

Un bucket **Cloud Storage** dédié (suffixe `dolibarr-documents`, injecté par la couche Common) est provisionné automatiquement, parallèlement au bucket standard portant le suffixe `data` issu de `storage_buckets`. Par ailleurs, l'arborescence des documents de Dolibarr réside sur **NFS** à l'emplacement `/var/www/documents`, garantissant que les imports et les PDF générés survivent à la recréation des conteneurs.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~dolibarr-documents"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse, NFS et CMEK.

### D. Secret Manager {#d-secret-manager}

Deux secrets Dolibarr sont générés automatiquement et stockés dans Secret Manager : `DOLI_ADMIN_PASSWORD` (le mot de passe super-administrateur du premier démarrage) et `DOLI_INSTANCE_UNIQUE_ID` (un sel de sécurité par instance). Le mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~dolibarr"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails relatifs à l'injection et à la rotation.

### E. Réseau et entrée (Ingress) {#e-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings = "all"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres d'entrée et le contrôle de sortie VPC régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL vont vers Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Dolibarr {#3-dolibarr-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il se connecte à Cloud SQL (adresse IP privée TCP sur Cloud Run), crée de manière idempotente la base de données applicative, l'utilisateur et les privilèges, vérifie que l'utilisateur de l'application peut se connecter, puis arrête le conteneur secondaire (sidecar) Auth Proxy. Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`).
- **Job d'installation et de mise à niveau.** Le job `dolibarr-install` s'exécute après `db-init` lors de chaque apply, avant le remplacement du site. Il installe une base de données vide, ne fait rien si la version est inchangée et met à niveau une base de données plus ancienne. Avant une mise à niveau, il sauvegarde une copie sous le nom `backup-before-upgrade.sql` avec les documents ; en cas d'échec d'une étape, il restaure la base de données et l'ancien site continue de fonctionner. Il refuse de revenir à une version antérieure. Planifiez les mises à niveau pour un moment calme : les modifications effectuées pendant l'exécution du job peuvent être perdues.
- **Ajout de modules Dolibarr.** `/var/www/html/custom` est en lecture seule ici, de sorte que les pages d'administration ne permettent pas d'installer des modules supplémentaires. Ajoutez-les à une image personnalisée.
- **Compte administrateur.** Le programme d'installation crée un super-administrateur dont le nom d'utilisateur est `DOLI_ADMIN_LOGIN` (par défaut `admin`) et dont le mot de passe est le secret généré `DOLI_ADMIN_PASSWORD`. Récupérez-le avant la première connexion.
- **Alias des variables d'environnement de base de données.** La plateforme injecte les variables standard `DB_*` ; Dolibarr lit `DOLI_DB_*`. Le point d'entrée "wrapper" fait correspondre ces variables (alias) à l'exécution et privilégie les valeurs injectées `DB_*` par rapport aux valeurs par défaut intégrées à l'image `mysql`/`dolidb` — sans quoi le conteneur attendrait indéfiniment un hôte inexistant.
- **Chemin de santé (Health path).** La sonde de démarrage (startup probe) est de type **TCP** sur le port 80 ; la sonde de vivacité (liveness probe) est de type **HTTP** `GET /` (la page de connexion renvoie 200 sans authentification).
- **`DOLI_INSTANCE_UNIQUE_ID` est un sel stable.** Conservez-le identique tout au long du cycle de vie du déploiement ; il est utilisé pour les URL de cron et la signature de jetons (tokens).
- **Inspecter le job d'initialisation et la configuration en cours :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION" --filter="metadata.name~dolibarr"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

**Tâches planifiées (Scheduled jobs).** Le module optionnel de Dolibarr *Tâches planifiées* (rappels par e-mail, exportations automatiques, etc.) est désactivé après l'installation, et aucun élément de la plateforme ne l'appelle. Si vous l'activez, un composant doit appeler `https://<your site>/public/cron/cron_run_jobs_by_url.php?securitykey=<key>&userlogin=<login>` selon l'intervalle de votre choix, par exemple un job Cloud Scheduler. La clé figure sur la page de configuration de ce module Dolibarr. L'adresse contient la clé, traitez-la donc comme un mot de passe.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Dolibarr sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `dolibarr` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag d'image `dolibarr/dolibarr` utilisé comme base de build personnalisé ; `latest` est épinglé à un tag valide connu (`23.0.3`) au moment du build. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP ; à augmenter pour les modules lourds ou les grandes bibliothèques de documents. |
| `upload_max_filesize` / `post_max_size` | `64M` | Taille maximale d'import / POST ; conservez `post_max_size ≥ upload_max_filesize`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | Dolibarr est fourni sous forme de build personnalisé léger ; conservez `custom`. |
| `cpu_limit` | `1000m` | 1 vCPU minimum pour Dolibarr + MySQL. |
| `memory_limit` | `2Gi` | Minimum 512 Mio ; 2 Gio recommandés pour la production. |
| `min_instance_count` | `0` | Réduction à zéro (scale-to-zero) ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | **Maintenir à 1** sauf si le partage multi-instance est vérifié. |
| `container_port` | `80` | Dolibarr s'exécute sur Apache, port 80. |
| `enable_cloudsql_volume` | `false` | `false` = connexion IP privée TCP (valeur par défaut de Cloud Run). |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est activé par défaut afin que les documents importés persistent. |
| `nfs_mount_path` | `/var/www/documents` | Emplacement où Dolibarr stocke les documents et PDF. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Bucket supplémentaire venant s'ajouter au bucket provisionné automatiquement `dolibarr-documents`, que la couche Common injecte via `module_storage_buckets`. |

### Groupe 12 — Moteur de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Moteur figé — Dolibarr nécessite MySQL. |
| `db_name` | `dolibarr` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `dolibarr` | Utilisateur de la base de données applicative ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | Port TCP 80, délai 30 s, 20 essais | Nécessite uniquement l'écoute Apache active. |
| `liveness_probe` | HTTP `/` délai 300 s | La page de connexion renvoie 200 sans authentification. |
| `uptime_check_config` | désactivé (`path = "/"`) | Test de disponibilité (uptime check) Cloud Monitoring optionnel. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Cache d'objets optionnel ; désactivé par défaut. |
| `redis_host` / `redis_port` | `""` / `6379` | Point de terminaison Redis lorsqu'il est activé. |

Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URL de service spécifiques à l'environnement (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données applicative / utilisateur. |
| `database_password_secret` | Secret de Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build (build trigger). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur du module socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — un paramètre `container_port` invalide, un `timeout_seconds`/`backup_retention_days` hors limites, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS. Une configuration non valide provoque l'échec de la phase de **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critique | Sélectionner un moteur autre que MySQL perturbe le programme d'installation et toutes les requêtes. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `DOLI_INSTANCE_UNIQUE_ID` (généré automatiquement) | Ne jamais modifier | Critique | Modifier le sel après le premier démarrage invalide les jetons signés et les URL de cron. |
| `enable_nfs` | `true` | Élevé | Le désactiver rend les documents/PDF importés éphémères — perdus à chaque recréation de conteneur. |
| `max_instance_count` | `1` | Élevé | L'augmenter sans stockage partagé ni routage avec affinité expose à des sessions divisées, des conflits de verrouillage et un état des documents incohérent. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans un `backup_file` valide entraîne l'échec du job d'importation. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant déjà des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `restore_data_keys` | `{}` | dictionnaire de nom de clé à valeur | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `DOLI_URL_ROOT` (défini automatiquement) | URL de service réelle | Élevé | Une URL racine erronée rompt les liens absolus et la redirection de connexion. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 512 Mio, le conteneur PHP/Apache subit une erreur OOM sous la charge ; la gen2 impose un plancher de 512 Mio. |
| `DOLI_ADMIN_PASSWORD` (généré automatiquement) | À récupérer avant la première connexion | Moyen | L'ignorer vous bloque l'accès au premier compte super-administrateur jusqu'à une réinitialisation via la base de données. |
| `ingress_settings` | `all` | Moyen | `internal` bloque l'accès public à l'interface de Dolibarr. |
| `min_instance_count` | `1` pour la production | Moyen | La réduction à zéro (`0`) ajoute une latence de démarrage à froid lors de la première requête après une période d'inactivité. |
| `enable_cloud_armor` | Activer pour la production | Moyen | L'interface est accessible publiquement sans protection WAF. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `DOLI_INSTANCE_UNIQUE_ID` : les valeurs que Dolibarr stocke de manière chiffrée (mots de passe et clés dans ses paramètres). Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit en indiquant la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site que vous restaurez lors de son premier déploiement : `restore_data_keys = { DOLI_INSTANCE_UNIQUE_ID = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne change rien. Détails : guide App_CloudRun, section "Clés après une restauration".

---

Pour le comportement du module socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, entrée et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, reportez-vous à **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Dolibarr partagée avec la variante GKE est décrite dans **[Dolibarr_Common](Dolibarr_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Dolibarr sur Cloud Run](../labs/Dolibarr_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Dolibarr sur GKE Autopilot](Dolibarr_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Dolibarr Common — Configuration d'application partagée](Dolibarr_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Invoice Ninja sur Google Cloud Run](InvoiceNinja_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md), [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md), [Nextcloud sur Google Cloud Run](Nextcloud_CloudRun.md) dans la solution **Small Business Suite**.
