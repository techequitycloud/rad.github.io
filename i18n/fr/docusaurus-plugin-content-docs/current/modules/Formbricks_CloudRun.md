---
title: "Formbricks on Google Cloud Run"
description: "Configuration reference for deploying Formbricks on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Formbricks_CloudRun.md @ 3ab7d334 sha256:6bcf19f30ba9 -->

# Formbricks sur Google Cloud Run {#formbricks-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Formbricks_CloudRun.png" alt="Formbricks on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce document fournit une référence complète pour le module `modules/Formbricks_CloudRun`. Il couvre l'architecture, l'IAM, les variables de configuration, les comportements spécifiques à Formbricks et les modes opératoires pour déployer Formbricks sur Google Cloud Run (v2).

---

## Ce que coûte Formbricks sur RAD, et comparaison {#what-formbricks-costs-on-rad-and-how-that-compares}

**Exécuter Formbricks dans votre propre projet Google Cloud coûte environ 83,61 $/mois en frais Google Cloud, en plus d'un frais de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). Formbricks est une plateforme open-source de gestion d'enquêtes et d'expérience. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir la section « Mettre en pause gratuitement » ci-dessous.

*Formbricks est également disponible sur GKE — consultez le [guide GKE](Formbricks_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, plus économique.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (en une seule fois) | **99 crédits** (en une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, aucun frais pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent une exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | ~83,61 $/mois, facturé sur votre propre compte de facturation Google au tarif public | ~67 crédits/jour (~6,70 $/mois), comptabilisés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Go (scaleToZero) | 13,16 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go de SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ |
| **Total** | **83,61 $** |

### Comparaison {#how-it-compares}

- La formule payante la moins chère de **Formbricks Cloud**, Pro, est à 74 $/mois (3 espaces de travail, 2 000 réponses mensuelles, sièges illimités) — vérifié sur [https://formbricks.com/pricing](https://formbricks.com/pricing). Cela se positionne sous la facture Google Cloud de ~83,61 $/mois de RAD pour la variante Cloud Run sur le seul prix affiché, mais l'offre impose des limites ; l'instance de RAD est illimitée, auto-hébergée et les données ne quittent jamais votre propre projet.
- Le vrai compromis ici concerne les limites et le contrôle, pas le prix : un plan SaaS géré est moins cher à cette échelle, et le coût de fonctionnement de RAD correspond au coût réel de Cloud SQL, du calcul et du réseau au tarif public de Google, sans frais cachés intégrés dans un prix par siège.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Formbricks s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — en utilisant la suppression douce récupérable de 30 jours propre à Google. Contrairement à la suppression du module Formbricks de manière isolée, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : tout le projet s'arrête simplement et aucun frais n'est facturé pendant son inactivité, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen infaillible de récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu en ordre. Étant donné qu'aucun élément n'a été détruit individuellement, cette mise à jour retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas prélevés à nouveau.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans un délai de 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (le palier bac à sable de 100 crédits, utilisé pour la plupart des études et démonstrations, convient). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Formbricks et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Formbricks se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en aurez à nouveau besoin.

Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus) : 110 crédits (11,00 $) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet de réaliser des économies que si Formbricks devait par la suite rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement : environ **5 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google Cloud d'environ 83,61 $/mois), ou **4 jours ou plus** d'inactivité dans un projet géré par RAD (au regard de ses ~67 crédits/jour).

La majeure partie du coût de fonctionnement de Formbricks provient de la base de données et de la VM partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application sur le total ci-dessus.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un compartiment à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est mise en pause et les données sont conservées, de sorte que personne ne reçoit de débit inattendu. À la fin, le partenaire cède le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits journaliers ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration ; [tarifs de Formbricks Cloud](https://formbricks.com/pricing) pour les chiffres de Formbricks Cloud.

## 1. Module Overview {#1-module-overview}

Formbricks est une plateforme open-source de gestion des enquêtes et de l'expérience. Elle permet aux équipes de créer des enquêtes produit, des enquêtes NPS, des parcours d'intégration et des widgets de retours in-app à partir d'une seule plateforme. Basée sur Next.js avec l'ORM Prisma, elle nécessite PostgreSQL, Redis en option et un stockage d'objets compatible S3. `Formbricks CloudRun` est un **module wrapper** construit par-dessus `App CloudRun`. Il utilise `App CloudRun` pour le provisionnement de toute l'infrastructure GCP et injecte la configuration d'application spécifique à Formbricks, les secrets, l'initialisation de la base de données et le stockage compatible S3 hébergé sur GCS via `Formbricks Common`.

**Fonctionnalités clés :**
*   **Calcul (Compute)** : Cloud Run v2 (Gen2), conteneur Next.js sur le port 3000, 1 vCPU / 2 Go par défaut (2 vCPU / 2 Go recommandés pour la production). Scale-to-zero (mise à l'échelle à zéro) (`min_instance_count = 0`) avec `max_instance_count = 1`.
*   **Persistance des données** : Cloud SQL **PostgreSQL 15**. NFS (VM GCE ou Filestore) activé par défaut. Le téléversement de fichiers (images, logos, réponses avec fichier) est désactivé par défaut. Définissez `enable_s3_storage = true` pour les activer : le module crée alors un bucket `uploads` et une clé d'accès (HMAC) associée. Certaines organisations interdisent ces clés (`iam.disableServiceAccountKeyCreation`) ; le déploiement échoue alors. Tant qu'ils sont désactivés, Formbricks affiche « File storage not set up ».
*   **Sécurité** : Hérite du WAF Cloud Armor, d'IAP, de Binary Authorization et de VPC Service Controls depuis `App CloudRun`. De multiples secrets d'application générés automatiquement (clé NextAuth, clé de chiffrement, jeton cron, clés HMAC) sont provisionnés dans Secret Manager par `Formbricks Common`.
*   **Mise en cache** : Redis **activé par défaut** (`enable_redis = true`) — Formbricks utilise Redis pour la mise en cache et les files d'attente de jobs en arrière-plan.
*   **CI/CD** : Pipeline d'images personnalisées Cloud Build par défaut ; livraison progressive Cloud Deploy en option.
*   **Sondes de santé** : La sonde de démarrage (startup probe) est **TCP** sur le port du conteneur par conception, et non HTTP `/api/v2/health` — cet endpoint ne renvoie 2xx qu'une fois que Formbricks signale une disponibilité TOTALE (BDD + Redis + dépendances), de sorte qu'une sonde de démarrage HTTP ne réussit jamais alors même que Next.js écoute déjà (« Ready » dans les logs, mais le service n'est jamais créé). La sonde de vivacité (liveness probe) est **désactivée par défaut** pour la même raison : la vivacité Cloud Run ne peut pas utiliser de socket TCP, et l'endpoint HTTP `/api/v2/health` mettrait en boucle de redémarrage un conteneur sain avant qu'il n'atteigne sa pleine disponibilité. La sonde de démarrage TCP à elle seule contrôle l'acheminement du trafic.

**Identité du projet et de l'application**

| Variable | Groupe | Type | Valeur par défaut | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | ID du projet GCP. **Requis.** |
| `tenant_id` | 2 | `string` | `'demo'` | Court suffixe ajouté à tous les noms de ressources. |
| `support_users` | 2 | `list(string)` | `[]` | Destinataires des e-mails pour les alertes de surveillance. |
| `resource_labels` | 2 | `map(string)` | `{}` | Labels appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `string` | `'formbricks'` | Nom de base de la ressource. Ne pas modifier après le déploiement initial. |
| `display_name` | 3 | `string` | `'Formbricks Surveys'` | Nom explicite affiché dans la console GCP. |
| `description` | 3 | `string` | `'Formbricks - Open Source Survey and Experience Management'` | Description du service Cloud Run. |
| `application_version` | 3 | `string` | `'5.4.11'` | Tag de version de l'image Formbricks. Incrémentez pour déployer une nouvelle version. |
| `webapp_url` | 3 | `string` | `""` | URL publique de l'instance Formbricks. À définir après le premier apply. |

**Architecture du wrapper :** `Formbricks CloudRun` appelle `Formbricks Common` pour construire un objet `application_config` contenant les variables d'environnement spécifiques à Formbricks, les secrets générés automatiquement, le câblage de stockage S3/GCS, la configuration des sondes et la définition du job `db-init`. `module_storage_buckets` transporte le bucket `uploads` provisionné par `Formbricks Common`. `scripts_dir` est résolu vers le répertoire `Formbricks_Common/scripts` au moment de l'apply.

**Remarque sur l'URL de l'application web :** Lorsque `webapp_url` est laissé vide, `main.tf` calcule une URL de service Cloud Run déterministe (`https://<service>-<project-number>.<region>.run.app`) et la transmet à `Formbricks Common` en tant que `WEBAPP_URL`/`NEXTAUTH_URL` — Formbricks ne se replie jamais réellement sur la valeur par défaut `localhost:3000` de l'image sur Cloud Run (Cloud Run n'interpole pas les références `$(VAR)`, l'URL est donc calculée sous forme de chaîne simple). Définissez explicitement `webapp_url` uniquement pour pointer les callbacks OAuth et les liens e-mail vers un domaine personnalisé au lieu de l'URL prédite `run.app`.

---


**Ses propres bases de données Redis.** Sur le Redis partagé du tenant, ce site utilise son propre bloc de dix bases de données ; la plateforme fournit la première en tant que `RAD_REDIS_DATABASE`. Jusqu'au 2026-12-26, il utilisait la base de données 0, que tous les autres sites de cette application dans le tenant utilisaient également, si bien qu'un site pouvait lire le cache d'un autre et s'emparer de ses jobs en attente. Lors de la première mise à jour suivant cette date, le site bascule sur ses propres bases de données, et le contenu de l'ancienne est abandonné une seule fois : les utilisateurs peuvent devoir se reconnecter, et un job en attente à ce moment-là ne s'exécute pas. Si `redis_host` est défini (un Redis qui vous est propre), rien ne change.

## 2. IAM & Access Control {#2-iam--access-control}

`Formbricks_CloudRun` délègue tout le provisionnement IAM à `App_CloudRun`. Le compte de service Cloud Run, le compte de service Cloud Build, l'agent de service IAP et les jeux de rôles de rotation des mots de passe sont identiques à ceux du module App_CloudRun.

**Secrets d'application générés automatiquement :** Contrairement à Ghost, `Formbricks Common` génère automatiquement plusieurs secrets au niveau de l'application et les stocke dans Secret Manager. Ceux-ci sont créés une seule fois et restent stables d'un déploiement à l'autre :

| Secret | Variable d'environnement | Notes |
|---|---|---|
| `NEXTAUTH_SECRET` | `NEXTAUTH_SECRET` | Clé de chiffrement de session NextAuth.js (aléatoire de 32 caractères). |
| `ENCRYPTION_KEY` | `ENCRYPTION_KEY` | Clé de chiffrement des données Formbricks. |
| `CRON_SECRET` | `CRON_SECRET` | Jeton d'authentification pour les tâches cron. |
| `HUB_API_KEY` | `HUB_API_KEY` | Clé API Formbricks Hub. |
| `CUBEJS_API_SECRET` | `CUBEJS_API_SECRET` | Secret d'analytique Cube.js. |
| `S3_ACCESS_KEY` | `S3_ACCESS_KEY` | Clé d'accès GCS HMAC pour les téléversements compatibles S3. |
| `S3_SECRET_KEY` | `S3_SECRET_KEY` | Clé secrète GCS HMAC pour les téléversements compatibles S3. |
| `SMTP_PASSWORD` | `SMTP_PASSWORD` | Créé uniquement lorsque `smtp_host` est configuré. |
| `REDIS_URL` | `REDIS_URL` | Créé uniquement lorsque Redis est activé avec authentification. |

Les secrets `DB_PASSWORD` et `ROOT_PASSWORD` sont provisionnés automatiquement par `App CloudRun` et consommés par le job `db-init`.

**Accès à Secret Manager :** Le compte de service Cloud Run se voit accorder `roles/secretmanager.secretAccessor` sur tous les secrets provisionnés. Les valeurs en clair ne sont jamais écrites dans l'état du déploiement.

---

## 3. Core Service Configuration {#3-core-service-configuration}

### A. Compute (Cloud Run) {#a-compute-cloud-run}

Formbricks est une application Next.js qui exécute des migrations de base de données Prisma au démarrage. `Formbricks CloudRun` expose `cpu_limit` et `memory_limit` en tant que variables de premier niveau dotées de valeurs par défaut judicieuses.

**Le scale-to-zero est activé** (`min_instance_count = 0` par défaut). Les démarrages à froid de Formbricks prennent généralement 15 à 20 secondes le temps que Next.js compile et que Prisma valide sa connexion à la base de données. Pour les enquêtes de production soumises à des exigences de SLA, définissez `min_instance_count = 1` pour éliminer les démarrages à froid.

Le **boost de processeur au démarrage (Startup CPU Boost)** est toujours activé (codé en dur dans `App CloudRun`).

**Image de conteneur :** `container_image_source` utilise par défaut `'custom'`, ce qui signifie que Cloud Build construit une image personnalisée en utilisant le Dockerfile de `Formbricks_Common` (qui encapsule `ghcr.io/formbricks/formbricks`). Définissez `container_image_source = 'prebuilt'` et `container_image = 'ghcr.io/formbricks/formbricks:5.4.11'` pour ignorer le build et déployer directement en amont.

**Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`), avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Modifiez-le après la première connexion. Lors de la première connexion, Formbricks demande à cette personne de nommer l'organisation ; un nouveau site n'en a pas, et les enquêtes ainsi que les clés API en exigent une. Ensuite, Formbricks n'accepte que les personnes invitées. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement d'infrastructure uniquement (SQL, stockage, secrets). |
| `container_image_source` | 4 | `'custom'` | `'custom'` effectue le build via Cloud Build. `'prebuilt'` déploie un URI d'image existant. |
| `container_image` | 4 | `""` | Surcharger l'URI de l'image. Laisser vide pour que Cloud Build gère l'image. |
| `cpu_limit` | 4 | `'1000m'` | vCPU par instance. 1 vCPU minimum ; `'2000m'` recommandé pour la production. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par instance. 2 Go par défaut ; ne pas définir en dessous de 512 Mo. |
| `container_port` | 4 | `3000` | Port HTTP natif de Formbricks. Ne pas modifier. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Durée maximale des requêtes. À augmenter pour les téléversements de fichiers volumineux. |
| `enable_cloudsql_volume` | 4 | `true` | Monte le volume de socket Unix Cloud SQL Auth Proxy. Utilise par défaut `true` : une connexion TCP IP direct force `sslmode=require`, et le client `pg` de Formbricks/Prisma vérifie le certificat Cloud SQL sur IP privée, ce qui échoue face à son AC non approuvée (chaque requête renvoie 500). Le socket évite cela — le proxy gère le mTLS et l'application se connecte avec `sslmode=disable`. |
| `traffic_split` | 4 | `[]` | Allocation de trafic canary/blue-green basée sur un pourcentage. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Labels appliqués au service Cloud Run. |
| `min_instance_count` | 4 | `0` | Instances minimales en cours d'exécution. Définir sur `1` pour éliminer les démarrages à froid. |
| `max_instance_count` | 4 | `1` | Instances concurrentes maximales. À augmenter pour les déploiements à fort trafic. |
| `cpu_always_allocated` | 4 | `false` | Facturation basée sur les requêtes par défaut : Formbricks sert les enquêtes/le tableau de bord sur requête, et son pipeline de réponse (e-mails de notification, webhooks, intégrations) ne s'exécute qu'après la réponse à une enquête. Définissez `true` si vous exécutez des enquêtes en direct qui nécessitent la livraison de notifications/webhooks en temps réel sans attendre que la requête suivante réveille l'instance. |

**Différences par rapport aux valeurs par défaut de `App CloudRun` :**

| Variable | `App CloudRun` | `Formbricks CloudRun` | Raison |
|---|---|---|---|
| `container_port` | `8080` | `3000` | Le serveur Next.js de Formbricks écoute sur le port 3000. |
| `cpu_limit` | `'1000m'` | `'1000m'` | Même valeur par défaut — passez à `'2000m'` pour la production. |
| `memory_limit` | `'512Mi'` | `'2Gi'` | Next.js + Prisma + rendu d'enquêtes nécessitent nettement plus de RAM. |
| `enable_image_mirroring` | `false` | `true` | Formbricks fait une mise en miroir vers Artifact Registry pour éviter les limites de débit ghcr.io. |

### B. Database (Cloud SQL — PostgreSQL 15) {#b-database-cloud-sql--postgresql-15}

Formbricks nécessite PostgreSQL. `Formbricks Common` corrige `database_type = "POSTGRES_15"`. Le module utilise `db_name` et `db_user` comme variables abrégées spécifiques à Formbricks.

**Connexion par socket Unix :** `enable_cloudsql_volume` a pour valeur par défaut `true`. Formbricks se connecte à Cloud SQL PostgreSQL via le socket Unix Cloud SQL Auth Proxy (monté sur `cloudsql_volume_mount_path`, par défaut `/cloudsql`), injecté en tant que `DB_HOST`. Cela évite un échec de vérification de certificat qui se produit lorsque le client `pg` de Formbricks/Prisma se connecte directement en TCP sur IP privée avec `sslmode=require` face à l'autorité de certification non approuvée de Cloud SQL. Ne définissez `enable_cloudsql_volume = false` que pour une connexion TCP sur IP directe dont vous savez qu'elle présente un certificat vérifiable.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `db_name` | 12 | `'formbricks'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 12 | `'formbricks'` | Utilisateur applicatif PostgreSQL. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe généré automatiquement. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée des mots de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |
| `sql_instance_name` | 12 | `""` | Nom d'une instance Cloud SQL existante. Laissez vide pour la découverte automatique. |
| `sql_instance_base_name` | 12 | `'app-sql'` | Nom de base pour une instance Cloud SQL intégrée (inline). L'ID de déploiement y est ajouté. |

> `database_type` est figé à `"POSTGRES_15"` par `Formbricks Common` et ne peut pas être surchargé par l'utilisateur via la variable standard `database_type`. Formbricks nécessite PostgreSQL et ne pourra pas démarrer face à MySQL ou SQL Server.

### C. Storage (NFS & GCS) {#c-storage-nfs--gcs}

**Le NFS est activé par défaut** (`enable_nfs = true`). Formbricks stocke les fichiers partagés sur le volume NFS lorsque plusieurs instances sont actives. Nécessite `execution_environment = 'gen2'`.

**Bucket de téléversements GCS :** Les téléversements de fichiers (images, logos, réponses avec fichier) sont désactivés par défaut. Définissez `enable_s3_storage = true` pour les activer : le module crée alors un bucket `uploads` et une clé d'accès (HMAC) pour celui-ci. Certaines organisations interdisent de telles clés (`iam.disableServiceAccountKeyCreation`) ; le déploiement échoue alors. Tant qu'il est désactivé, Formbricks affiche « File storage not set up ». Le bucket est distinct de tous les buckets répertoriés dans `storage_buckets`.

**Injection de clé HMAC :** avec `enable_s3_storage = true`, `S3_ACCESS_KEY` et `S3_SECRET_KEY` sont créés, stockés dans Secret Manager et transmis au conteneur.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_nfs` | 11 | `true` | Provisionne un volume NFS pour le stockage de fichiers partagés. Nécessite `gen2`. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Chemin du conteneur où le partage NFS est monté. |
| `create_cloud_storage` | 11 | `true` | Définissez `false` pour ignorer la création de buckets supplémentaires. Le bucket `uploads` dépend uniquement de `enable_s3_storage`. |
| `storage_buckets` | 11 | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires au-delà du bucket de téléversements. |
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse (nécessite `gen2`). |
| `nfs_instance_name` | 9 | `""` | Nom d'une machine virtuelle GCE NFS existante. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | 9 | `'app-nfs'` | Nom de base pour une machine virtuelle GCE NFS intégrée (inline). L'ID de déploiement y est ajouté. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `manage_storage_kms_iam` | 11 | `false` | Crée un trousseau de clés CMEK KMS et active CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |

### D. Networking {#d-networking}

Cloud Run utilise l'accès VPC sortant direct (Direct VPC Egress) pour atteindre Cloud SQL. Comme `enable_cloudsql_volume = true` est la valeur par défaut, Formbricks se connecte à PostgreSQL via le socket Unix Cloud SQL Auth Proxy plutôt que par une connexion TCP directe vers l'IP privée.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `ingress_settings` | 5 | `'all'` | `'all'` — Internet public ; `'internal'` — VPC uniquement ; `'internal-and-cloud-load-balancing'` — force le trafic via l'équilibreur de charge HTTPS. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` achemine uniquement le trafic RFC 1918 via le VPC. |

### E. Initialization & Bootstrap {#e-initialization--bootstrap}

Un job Cloud Run `db-init` est automatiquement provisionné par `Formbricks Common`. Il utilise une image compatible PostgreSQL et exécute `Formbricks_Common/scripts/db-init.sh`, qui effectue la création idempotente de la base de données et de l'utilisateur avant le démarrage du service Formbricks.

Les **migrations Prisma** sont gérées par Formbricks lui-même au démarrage du conteneur (`PRISMA_MIGRATE=false` est défini pour désactiver la migration forcée, car Formbricks exécute sa propre logique de migration Prisma au démarrage).

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). `Formbricks Common` fournit le job `db-init` par défaut. |
| `cron_jobs` | 13 | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. |

---

## 4. Advanced Security {#4-advanced-security}

### A. Cloud Armor WAF {#a-cloud-armor-waf}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global doté d'une règle WAF Cloud Armor (OWASP Top 10, déni de service adaptatif [DDoS], limitation du taux de requêtes) est provisionné en amont de Cloud Run.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_armor` | 10 | `false` | Provisionne l'équilibreur de charge HTTPS global + Cloud Armor WAF. Requis pour les domaines personnalisés, le CDN et la protection contre les DDoS. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF (par exemple, VPN d'entreprise, IP de sortie CI/CD). |

### B. Identity-Aware Proxy (IAP) {#b-identity-aware-proxy-iap}

Lorsque `enable_iap = true`, l'intégration IAP native de Cloud Run est activée directement sur le service. L'authentification par identité Google est requise avant que les requêtes n'atteignent Formbricks. Utile pour les déploiements internes ou les environnements de staging d'enquêtes.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_iap` | 5 | `false` | Active IAP de manière native sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/comptes de service autorisés. Format : `'user:email'` ou `'serviceAccount:sa@...'`. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups autorisés. Format : `'group:name@example.com'`. |

> Les personnes que vous autorisez n'accèdent qu'à cette application. Lorsque vous effectuez une mise à niveau depuis la version 11 ou antérieure, mettez à jour toutes les applications Cloud Run avec IAP dans le projet en même temps, sous peine de voir certains utilisateurs temporairement bloqués sur les autres applications. Pour en savoir plus, consultez [App_CloudRun](./App_CloudRun.md#group-15--identity-aware-proxy).

### C. Binary Authorization {#c-binary-authorization}

Avec `enable_binary_authorization = true`, l'image est signée et Cloud Run vérifie les images par rapport à la politique du projet. Avec la politique par défaut (`ALWAYS_ALLOW`), cela ne bloque rien.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_binary_authorization` | 8 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique s'applique à l'ensemble du projet et se paramètre dans `Services_GCP` (`binauthz_evaluation_mode`). |

### D. VPC Service Controls {#d-vpc-service-controls}

Lorsque `enable_vpc_sc = true`, tous les appels d'API GCP de ce module sont encadrés par un périmètre VPC-SC existant.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_vpc_sc` | 22 | `false` | Enregistre les appels d'API du module dans le périmètre VPC-SC du projet. Un périmètre doit déjà exister avant l'activation. |

### E. Secret Manager Integration {#e-secret-manager-integration}

Les secrets de l'application Formbricks sont stockés dans Secret Manager et injectés de manière native par Cloud Run au démarrage de la révision — aucun texte en clair n'est jamais écrit dans l'état.

`Formbricks Common` génère automatiquement tous les secrets d'application requis. Des secrets définis par l'utilisateur peuvent être ajoutés via `secret_environment_variables` pour les mots de passe SMTP et autres valeurs sensibles personnalisées.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Table de correspondance nom de variable d'environnement → ID de secret Secret Manager. Résolu à l'exécution. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence à laquelle Secret Manager émet des notifications de rotation. Par défaut : 30 jours. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret avant que les ressources dépendantes ne continuent. |

---

## 5. Traffic & Ingress {#5-traffic--ingress}

### A. HTTPS Load Balancer {#a-https-load-balancer}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS mondial (Global HTTPS Load Balancer) adossé à un Serverless NEG est provisionné. Le trafic suit le chemin : Internet → Cloud Armor → Global HTTPS LB → Serverless NEG → Cloud Run.

Le paramètre `ingress_settings = 'internal-and-cloud-load-balancing'` force tout le trafic Formbricks à transiter par l'équilibreur de charge, empêchant l'accès direct par l'URL `*.run.app`.

### B. Cloud CDN {#b-cloud-cdn}

Lorsque `enable_cdn = true` (nécessite `enable_cloud_armor = true`), Cloud CDN est associé au backend de l'équilibreur de charge HTTPS. Formbricks sert un mélange de pages rendues côté serveur Next.js et de composants statiques. Le CDN convient parfaitement aux composants statiques (bundles JS, CSS, images de sondage importées), mais les soumissions de sondages et les endpoints d'API ne doivent pas être mis en cache.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. Efficace uniquement lorsque `enable_cloud_armor = true`. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Supprime automatiquement les images sans tag (orphelines) d'Artifact Registry. |
| `image_retention_days` | 10 | `30` | Nombre de jours après lesquels les images peuvent être supprimées. |

### C. Custom Domains {#c-custom-domains}

Les domaines personnalisés sont associés à l'équilibreur de charge HTTPS mondial via `application_domains`. Des certificats SSL gérés par Google sont provisionnés automatiquement. Le DNS doit pointer vers l'IP de l'équilibreur de charge après l'apply.

Après avoir défini un domaine personnalisé, mettez à jour `webapp_url` pour qu'il corresponde — NextAuth.js utilise cette valeur pour les URI de redirection OAuth et les liens par e-mail.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `application_domains` | 10 | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. Certificats SSL gérés par Google provisionnés par domaine. |

---

## 6. CI/CD & Delivery {#6-cicd--delivery}

### A. Cloud Build Triggers {#a-cloud-build-triggers}

Lorsque `enable_cicd_trigger = true`, une connexion Cloud Build GitHub et un trigger de push sont provisionnés. Le trigger compile et déploie une image Formbricks personnalisée lorsque du code est poussé sur la branche configurée.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `enable_cicd_trigger` | 8 | `false` | Provisionne un trigger Cloud Build GitHub. Nécessite `github_repository_url` et des identifiants. |
| `github_repository_url` | 8 | `""` | URL HTTPS complète du dépôt GitHub. |
| `github_token` | 8 | `""` | PAT GitHub (`repo`, portées `admin:repo_hook`). Sensible. |
| `github_app_installation_id` | 8 | `""` | ID d'installation de l'application GitHub (recommandé pour les dépôts d'organisation). |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Configuration avancée du trigger : `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `substitutions`. |

### B. Cloud Deploy Pipeline {#b-cloud-deploy-pipeline}

Lorsque `enable_cloud_deploy = true` (nécessite `enable_cicd_trigger = true`), le pipeline CI/CD est mis à niveau vers un pipeline de livraison Cloud Deploy géré avec des étapes de promotion séquentielles.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `enable_cloud_deploy` | 8 | `false` | Provisionne un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger = true`. Chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Étapes de promotion ordonnées. Chacune : `name`, `require_approval`, `auto_promote`. |

---

## 7. Reliability & Scheduling {#7-reliability--scheduling}

### A. Scaling & Concurrency {#a-scaling--concurrency}

`min_instance_count = 0` et `max_instance_count = 1` constituent les valeurs par défaut. Les démarrages à froid (cold starts) de Formbricks prennent entre 15 et 20 secondes en raison de l'initialisation de Next.js et de la configuration de la connexion Prisma. Pour les déploiements de production, définissez `min_instance_count = 1`.

Lorsque Redis est activé (`enable_redis = true`), plusieurs instances Formbricks peuvent partager l'état du cache, ce qui sécurise le mise à l'échelle horizontale (horizontal scaling). Augmentez `max_instance_count` pour les périodes de sondage à fort trafic.

### B. Traffic Splitting {#b-traffic-splitting}

La répartition du trafic (traffic splitting) est prise en charge. Étant donné que Formbricks externalise l'état des sessions vers PostgreSQL et l'état du cache vers Redis, les déploiements canary sont sûrs : les requêtes sont acheminées de manière cohérente, quelle que soit l'instance qui les traite.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `traffic_split` | 4 | `[]` | Allocation du trafic basée sur un pourcentage entre des révisions nommées. Le total de toutes les entrées doit être égal à 100. |

### C. Health Probes & Uptime Monitoring {#c-health-probes--uptime-monitoring}

Formbricks expose `/api/v2/health`, un endpoint de santé dédié qui renvoie `HTTP 200` uniquement lorsque l'application ET ses dépendances (base de données et Redis) signalent une disponibilité complète (readiness). En raison de cette sémantique de « disponibilité complète », les sondes ne ciblent délibérément **pas** toutes les deux cet endpoint comme une vérification HTTP :

- **`startup_probe` utilise TCP par défaut**, et non HTTP `/api/v2/health` : une sonde HTTP ciblant ce chemin ne réussit jamais tant que la disponibilité complète n'est pas atteinte. Par conséquent, la sonde de démarrage de Cloud Run ne réussirait jamais, même si Next.js écoute déjà sur le port du conteneur (« Ready » dans les journaux, mais le service ne devient jamais routable). Une sonde TCP réussit dès que l'application lie le port — c'est le mécanisme de contrôle approprié pour indiquer « router le trafic ici ».
- **`liveness_probe` est désactivée par défaut** (`enabled = false`) : les sondes de vivacité de Cloud Run ne peuvent pas utiliser de socket TCP, et le chemin HTTP `/api/v2/health` entraînerait une boucle de redémarrage (restart-loop) sur un conteneur par ailleurs sain avant qu'il n'atteigne une disponibilité complète. La sonde de démarrage TCP contrôle déjà le routage du trafic, la vivacité est donc laissée désactivée.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `startup_probe` | 14 | `{ enabled=true, type="TCP", path="/api/v2/health", initial_delay_seconds=0, timeout_seconds=1, period_seconds=1, failure_threshold=230 }` | Sonde de disponibilité au démarrage (startup readiness). **TCP par conception** — voir l'explication ci-dessus. Le conteneur ne reçoit aucun trafic tant que cette sonde n'a pas réussi. |
| `liveness_probe` | 14 | `{ enabled=false, type="HTTP", path="/api/v2/health", initial_delay_seconds=15, timeout_seconds=5, period_seconds=30, failure_threshold=3 }` | Sonde de vivacité (liveness). **Désactivée par défaut** — voir l'explication ci-dessus. À activer uniquement si vous comprenez le risque de boucle de redémarrage (restart-loop) sur `/api/v2/health` avant l'atteinte d'une disponibilité complète. |
| `startup_probe_config` | 14 | `{ enabled=true, type="TCP" }` | Sonde de démarrage du service au niveau d'App_CloudRun, indépendante de la sonde spécifique à Formbricks `startup_probe` ci-dessus. |
| `health_check_config` | 14 | `{ enabled=true, type="HTTP", path="/" }` | Sonde de vivacité du service au niveau d'App_CloudRun, indépendante de la sonde spécifique à Formbricks `liveness_probe` ci-dessus. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring (uptime check). Désactivé par défaut ; à activer pour la surveillance en production — les alertes notifient `support_users` en cas d'injoignabilité. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte sur les métriques Cloud Monitoring. |

### D. Auto Password Rotation {#d-auto-password-rotation}

Lorsque `enable_auto_password_rotation = true`, un pipeline de rotation de mot de passe sans interruption (zero-downtime) est provisionné :

1. Secret Manager émet une notification de rotation à chaque intervalle `secret_rotation_period`.
2. Eventarc déclenche un job de rotation Cloud Run.
3. Le job génère un nouveau mot de passe, met à jour l'utilisateur Cloud SQL PostgreSQL et écrit une nouvelle version du secret.
4. Après `rotation_propagation_delay_sec` secondes, le job redémarre le service Formbricks.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 12 | `false` | Active la rotation automatisée des mots de passe. |
| `rotation_propagation_delay_sec` | 12 | `90` | Nombre de secondes à attendre après l'écriture du nouveau secret avant de redémarrer le service. |

---

## 8. Integrations {#8-integrations}

### A. Redis Cache {#a-redis-cache}

Redis est **activé par défaut** (`enable_redis = true`). Formbricks utilise Redis pour la mise en cache des réponses d'API, la limitation du taux de requêtes (rate limiting) et les files d'attente de jobs en arrière-plan. Lorsque Redis est activé et que `redis_host` n'est pas fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis (une instance Redis légère co-implantée sur la machine virtuelle GCE NFS). Pour les déploiements de production, pointez `redis_host` vers une instance dédiée Google Cloud Memorystore for Redis.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `enable_redis` | 21 | `true` | Active Redis pour la mise en cache Formbricks et la limitation du taux de requêtes (rate limiting). Recommandé pour tous les déploiements. |
| `redis_host` | 21 | `""` | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | 21 | `'6379'` | Port TCP du serveur Redis (chaîne de caractères). |
| `redis_auth` | 21 | `""` | Mot de passe d'authentification (AUTH) Redis. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform. |

### B. Email (SMTP) {#b-email-smtp}

Formbricks utilise SMTP pour les e-mails transactionnels : invitations d'utilisateurs, notifications de réponse aux enquêtes et e-mails d'accueil. Les variables SMTP dédiées offrent une interface plus propre que `environment_variables` :

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `smtp_host` | 5 | `'smtp.gmail.com'` | Nom d'hôte du serveur SMTP. Définissez sur `""` pour désactiver les e-mails. |
| `smtp_port` | 5 | `587` | Port SMTP. Utilisez 587 pour STARTTLS (recommandé) ou 465 pour le TLS implicite. |
| `smtp_user` | 5 | `""` | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_password` | 5 | `""` | Mot de passe SMTP. Généré automatiquement et stocké dans Secret Manager s'il est laissé vide. Sensible. |
| `smtp_secure_enabled` | 5 | `false` | Activer le TLS implicite. Définissez `true` lorsque `smtp_port = 465`. |
| `mail_from` | 5 | `""` | Adresse de l'expéditeur affichée dans les e-mails Formbricks (par ex., `'noreply@surveys.example.com'`). |

### C. Formbricks Hub & Cube.js {#c-formbricks-hub--cubejs}

À partir de Formbricks v5, la plateforme se connecte à un service Formbricks Hub pour la gestion des licences et l'analytique, ainsi qu'à un sidecar Cube.js pour les requêtes analytiques.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `hub_api_url` | 21 | `'http://localhost:8080'` | URL de l'API Formbricks Hub. À surcharger lors de l'exécution du Hub en tant que service Cloud Run séparé. |
| `cubejs_api_url` | 21 | `'http://localhost:4000'` | URL de l'API analytique Cube.js. À surcharger pour un déploiement Cube.js séparé. |

### D. Backup Import & Recovery {#d-backup-import--recovery}

Lorsque `enable_backup_import = true`, un job Cloud Run dédié restaure une sauvegarde de base de données existante dans l'instance Cloud SQL PostgreSQL provisionnée lors du premier apply.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression cron (UTC) pour les sauvegardes quotidiennes automatisées. |
| `backup_retention_days` | 7 | `7` | Nombre de jours de conservation des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration unique lors de l'apply. Définissez `false` après un import réussi. |
| `restore_data_keys` | `{}` | map of key name to value | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site ayant généré la sauvegarde. Voir ci-dessous. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (le bucket de sauvegardes) ou `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_format` | 7 | `'sql'` | Format du fichier de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : les secrets d'authentification à deux facteurs des utilisateurs et les identifiants des intégrations enregistrés dans Formbricks. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant d'apporter le moindre changement et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est attribuée que lors de la création du secret du site ; sur un site existant, ce paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

---

## 9. Platform-Managed Behaviours {#9-platform-managed-behaviours}

Les comportements suivants sont appliqués automatiquement par `Formbricks CloudRun`, indépendamment des valeurs des variables.

| Comportement | Implémentation | Détail |
|---|---|---|
| **PostgreSQL 15 required** | `database_type = "POSTGRES_15"` fixé par `Formbricks Common` | Formbricks nécessite PostgreSQL. MySQL et SQL Server ne sont pas pris en charge. |
| **S3-compatible storage via GCS** | `STORAGE_PROVIDER=s3`, `S3_ENDPOINT_URL=https://storage.googleapis.com` avec `enable_s3_storage = true` | Le client de téléchargement de fichiers S3 de Formbricks est pointé vers GCS via l'API XML. Des identifiants HMAC dans Secret Manager authentifient la connexion. |
| **GCS uploads bucket** | `uploads` bucket avec `enable_s3_storage = true` | Un bucket GCS dédié aux téléchargements de fichiers Formbricks est provisionné séparément de `storage_buckets`. |
| **Auto-generated secrets** | `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `HUB_API_KEY`, `CUBEJS_API_SECRET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Tous les secrets au niveau de l'application sont créés une seule fois par `Formbricks Common` et restent stables. |
| **NFS enabled by default** | `enable_nfs = true` default | Un stockage NFS partagé est provisionné. Nécessite `execution_environment = 'gen2'`. |
| **Redis enabled by default** | `enable_redis = true` default | La mise en cache Redis est activée par défaut. Lorsque `redis_host` est vide, l'adresse IP du serveur NFS est utilisée. |
| **Image mirroring** | `enable_image_mirroring = true` default | Les images Formbricks sont mises en miroir de `ghcr.io` vers Artifact Registry pour éviter les limites de taux (rate limits). |
| **Unix-socket database connection** | `enable_cloudsql_volume = true` default | Formbricks se connecte à PostgreSQL via le socket Unix du Cloud SQL Auth Proxy plutôt qu'en TCP sur IP directe, évitant ainsi un échec de vérification de certificat Prisma par rapport à l'AC non sécurisée de Cloud SQL. |
| **TCP startup probe** | `startup_probe.type = "TCP"` default | Le propre point de terminaison `/api/v2/health` de Formbricks ne renvoie 2xx qu'à pleine disponibilité (BDD + Redis + dépendances), de sorte qu'une sonde HTTP ciblant ce point ne réussit jamais ; le TCP réussit dès que l'application lie le port. |
| **Liveness probe disabled** | `liveness_probe.enabled = false` default | La vivacité Cloud Run ne peut pas utiliser le TCP, et un HTTP `/api/v2/health` provoquerait une boucle de redémarrage sur un conteneur sain mais pas entièrement prêt. La sonde de démarrage TCP gère déjà le routage. |
| **Scripts directory** | `scripts_dir = abspath("${module.formbricks_app.path}/scripts")` | Les scripts d'initialisation proviennent de `Formbricks Common`. |

---

## 10. Exploring with the GCP Console {#10-exploring-with-the-gcp-console}

Après le déploiement, utilisez la console GCP pour observer et exploiter le déploiement Formbricks.

**Service Cloud Run :**
- Accédez à **Cloud Run** dans la console et sélectionnez votre service Formbricks (nommé `appformbricks<tenant><id>`).
- L'onglet **Revisions** (Révisions) affiche chaque révision déployée avec son allocation de trafic, son nombre d'instances et son horodatage de création.
- L'onglet **Metrics** (Métriques) affiche le nombre de requêtes, les temps de latence des requêtes, le nombre d'instances de conteneur et la latence de démarrage — utile pour évaluer les paramètres `min_instance_count`.
- L'onglet **Logs** diffuse directement les logs des conteneurs. Recherchez la sortie de migration Prisma et les messages de démarrage de NextAuth.js lors du premier démarrage.
- L'onglet **YAML** révèle la spécification complète du service Cloud Run, y compris toutes les variables d'environnement injectées (les références de secrets apparaissent sous forme de noms de secrets, et non de valeurs).

**Secret Manager :**
- Accédez à **Security → Secret Manager** (Sécurité > Secret Manager) et filtrez par le préfixe de déploiement (par ex., `formbricks-demo`).
- Les secrets générés automatiquement — `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `HUB_API_KEY`, `CUBEJS_API_SECRET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` — seront tous présents.
- L'onglet **Versions** de chaque secret indique sa date de création. Un secret comportant une seule version et aucune activité de rotation se trouve dans son état initial.
- Cliquez sur le nom d'un secret pour voir quels services Cloud Run y font référence (sous **Usage**).

**Cloud SQL :**
- Accédez à **SQL** et sélectionnez l'instance PostgreSQL utilisée par Formbricks.
- L'onglet **Connections** (Connexions) affiche les connexions de base de données actives depuis le compte de service Cloud Run.
- L'onglet **Databases** (Bases de données) confirme l'existence de la base de données `formbricks`.
- L'onglet **Users** (Utilisateurs) confirme que l'utilisateur `formbricks` a été créé par le job `db-init`.
- L'onglet **Operations** (Opérations) journalise toutes les actions administratives, y compris la création d'utilisateurs et les modifications de mot de passe.

**Cloud Storage :**
- Avec `enable_s3_storage = true` : accédez à **Cloud Storage → Buckets** et recherchez le bucket `uploads` (nommé avec l'application et le préfixe de déploiement).
- Les pièces jointes aux réponses aux enquêtes téléchargées par les utilisateurs apparaissent sous forme d'objets dans le bucket.
- L'onglet **Permissions** confirme que le compte de service HMAC dispose des droits `roles/storage.objectAdmin` sur le bucket.
- L'onglet **Configuration** affiche l'état CMEK si `manage_storage_kms_iam = true`.

**Cloud Build :**
- Accédez à **Cloud Build → History** (Historique) pour consulter l'historique de build de l'image Formbricks.
- Chaque build correspond à un déploiement ou à une incrémentation de version.
- Cliquez sur n'importe quel build pour afficher les étapes du Dockerfile, les arguments de build et la cible de transfert dans Artifact Registry.

**Artifact Registry :**
- Accédez à **Artifact Registry** et recherchez le dépôt du déploiement Formbricks.
- Les images sont étiquetées avec la valeur `application_version`.
- L'onglet **Vulnerabilities** (Vulnérabilités, si l'analyse est activée) affiche les CVE détectées dans l'image Formbricks.

**Cloud Monitoring :**
- Accédez à **Monitoring → Uptime checks** (Tests de disponibilité) pour voir le test de disponibilité créé par le module (lorsque `uptime_check_config.enabled = true`).
- Accédez à **Monitoring → Alerting** (Alertes) pour voir les éléments `alert_policies` configurés.
- Dans **Metrics Explorer** (Explorateur de métriques), interrogez `run.googleapis.com/request_latencies` filtré sur le nom de votre service pour suivre les temps de réponse p50/p95/p99.

## 11. Exploring with gcloud {#11-exploring-with-gcloud}

Les commandes suivantes sont utiles pour les opérations quotidiennes d'un déploiement Formbricks Cloud Run. Remplacez `PROJECT_ID`, `REGION`, `SERVICE_NAME` et `RESOURCE_PREFIX` par vos valeurs (voir [App_CloudRun](App_CloudRun.md#finding-your-sites-names)).

**Décrire le service Cloud Run et récupérer l'URL :**
```bash
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="yaml(status.url, spec.template.spec.containers[0].resources)"
```

**Lister toutes les révisions Cloud Run et leur répartition du trafic :**
```bash
gcloud run revisions list \
  --service=SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(metadata.name, status.conditions[0].status, spec.containerConcurrency, metadata.creationTimestamp)"
```

**Suivre les logs en direct du conteneur Cloud Run :**
```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME"' \
  --project=PROJECT_ID \
  --freshness=10m \
  --format="table(timestamp, textPayload)" \
  --order=asc
```

**Lister tous les secrets Formbricks dans Secret Manager :**
```bash
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name~formbricks" \
  --format="table(name, replication.automatic, createTime)"
```

**Afficher la dernière version d'un secret spécifique (métadonnées uniquement — pas la valeur) :**
```bash
gcloud secrets versions describe latest \
  --secret=secret-RESOURCE_PREFIX-formbricks-nextauth-secret \
  --project=PROJECT_ID
```

**Lister les jobs Cloud Run (inclut db-init) :**
```bash
gcloud run jobs list \
  --region=REGION \
  --project=PROJECT_ID \
  --filter="metadata.name~formbricks"
```

**Exécuter le job db-init manuellement (par exemple, après une modification de schéma) :**
```bash
gcloud run jobs execute SERVICE_NAME-db-init \
  --region=REGION \
  --project=PROJECT_ID \
  --wait
```

**Vérifier l'instance Cloud SQL et la base de données :**
```bash
gcloud sql instances describe <SQL_INSTANCE_NAME> \
  --project=PROJECT_ID \
  --format="table(name, state, databaseVersion, settings.tier, ipAddresses)"

gcloud sql databases list \
  --instance=<SQL_INSTANCE_NAME> \
  --project=PROJECT_ID
```

**Lister les buckets GCS pour le déploiement Formbricks :**
```bash
gcloud storage buckets list \
  --project=PROJECT_ID \
  --filter="name~formbricks" \
  --format="table(name, location, storageClass)"
```

**Afficher l'historique de Cloud Build pour les builds d'images :**
```bash
gcloud builds list \
  --project=PROJECT_ID \
  --filter="substitutions.REPO_NAME~formbricks" \
  --limit=10 \
  --format="table(id, status, createTime, duration)"
```

**Lister les images d'Artifact Registry :**
```bash
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --filter="package~formbricks" \
  --format="table(package, tags, updateTime)"
```

**Vérifier l'état du test de disponibilité :**
```bash
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --filter="displayName~formbricks"
```

---

## 12. Variable Reference {#12-variable-reference}

Toutes les variables configurables par l'utilisateur exposées par `Formbricks CloudRun`, triées par groupe d'UI puis par ordre.

| Variable | Groupe | Par défaut | Description |
|---|---|---|---|
| `project_id` | 1 | — | ID de projet GCP. **Obligatoire.** |
| `region` | 1 | `'us-central1'` | Région GCP pour le déploiement des ressources. |
| `tenant_id` | 2 | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 2 | `[]` | Adresses e-mail pour les alertes de surveillance. |
| `resource_labels` | 2 | `{}` | Labels appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `'formbricks'` | Nom de base de la ressource. Ne pas modifier après le déploiement initial. |
| `display_name` | 3 | `'Formbricks Surveys'` | Nom explicite affiché dans la console GCP. |
| `description` | 3 | `'Formbricks - Open Source Survey and Experience Management'` | Description du service. |
| `application_version` | 3 | `'5.4.11'` | Tag de l'image du conteneur. Incrémentez pour déployer une nouvelle version. |
| `webapp_url` | 3 | `""` | URL publique de l'instance Formbricks. **À définir après le premier déploiement.** |
| `deploy_application` | 4 | `true` | Définir `false` pour un déploiement axé uniquement sur l'infrastructure. |
| `container_image_source` | 4 | `'custom'` | `'custom'` (Cloud Build) ou `'prebuilt'` (image existante). |
| `container_image` | 4 | `""` | URI de l'image du conteneur. Laissez vide pour laisser Cloud Build gérer. |
| `container_build_config` | 4 | `{ enabled = true }` | Configuration Cloud Build : chemin du Dockerfile, contexte, arguments de build. |
| `cpu_limit` | 4 | `'1000m'` | CPU par instance. Passez à `'2000m'` pour la production. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par instance. Formbricks (Next.js 16) requiert un minimum de 2Gi — 512Mi provoque des plantages OOM au démarrage. |
| `container_port` | 4 | `3000` | Port natif de Formbricks. Ne pas modifier. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages NFS. |
| `timeout_seconds` | 4 | `300` | Durée maximale d'une requête. |
| `enable_cloudsql_volume` | 4 | `true` | Monter la socket Cloud SQL Auth Proxy. Par défaut `true` — évite un échec de vérification de certificat sur une connexion TCP IP directe. |
| `cloudsql_volume_mount_path` | 4 | `'/cloudsql'` | Chemin du conteneur pour la socket Auth Proxy lorsque `enable_cloudsql_volume = true`. |
| `container_protocol` | 4 | `'http1'` | `'http1'` ou `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Met en miroir l'image Formbricks dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic canary / blue-green. |
| `min_instance_count` | 4 | `0` | Instances minimales en cours d'exécution. Définir sur `1` pour la production. |
| `max_instance_count` | 4 | `1` | Nombre maximal d'instances simultanées. Augmentez en cas de trafic plus élevé. |
| `cpu_always_allocated` | 4 | `false` | Facturation basée sur les requêtes par défaut (Formbricks dessert les sondages/le tableau de bord sur requête ; le pipeline de réponse — e-mails de notification, webhooks, intégrations — ne s'exécute qu'après la réponse à un sondage). Définissez `true` pour les sondages en direct nécessitant des notifications/webhooks en temps réel sans attendre la prochaine requête. |
| `max_revisions_to_retain` | 4 | `7` | Nombre maximal de révisions Cloud Run à conserver. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Labels appliqués au service Cloud Run. |
| `ingress_settings` | 5 | `'all'` | `'all'`, `'internal'` ou `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` ou `'ALL_TRAFFIC'`. |
| `enable_iap` | 5 | `false` | Active IAP de manière native sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/comptes de service (SA) autorisés à accéder via IAP. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups autorisés à accéder via IAP. |
| `smtp_host` | 5 | `'smtp.gmail.com'` | Nom d'hôte du serveur SMTP. Définissez sur `""` pour désactiver les e-mails. |
| `smtp_port` | 5 | `587` | Port SMTP (587 pour STARTTLS, 465 pour TLS implicite). |
| `smtp_user` | 5 | `""` | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_password` | 5 | `""` | Mot de passe SMTP. Généré automatiquement dans Secret Manager s'il est vide. Sensible. |
| `smtp_secure_enabled` | 5 | `false` | Activer le TLS implicite (`true` pour le port 465). |
| `mail_from` | 5 | `""` | Adresse de l'expéditeur dans les e-mails Formbricks. |
| `environment_variables` | 6 | SMTP defaults | Variables d'environnement en texte brut. Valeurs par défaut SMTP pré-remplies. |
| `secret_environment_variables` | 6 | `{}` | Références Secret Manager pour des valeurs sensibles supplémentaires. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence des notifications de rotation de Secret Manager. |
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression Cron (UTC) pour les sauvegardes automatisées. |
| `backup_retention_days` | 7 | `7` | Nombre de jours de conservation des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration unique lors d'un apply. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (le bucket de sauvegardes) ou `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Non utilisé. L'import lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_format` | 7 | `'sql'` | Format de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |
| `enable_cicd_trigger` | 8 | `false` | Provisionne un déclencheur GitHub Cloud Build. |
| `github_repository_url` | 8 | `""` | URL HTTPS complète du dépôt GitHub. |
| `github_token` | 8 | `""` | Jeton d'accès personnel (PAT) GitHub. Requis lors du premier apply. Sensible. |
| `github_app_installation_id` | 8 | `""` | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | 8 | `false` | Provisionne un pipeline de livraison progressive Cloud Deploy. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Étapes de promotion Cloud Deploy ordonnées. |
| `enable_binary_authorization` | 8 | `false` | Signe l'image du conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique l'exige. La politique appartient à l'ensemble du projet et est définie dans `Services_GCP` (`binauthz_evaluation_mode`). |
| `enable_custom_sql_scripts` | 9 | `false` | Exécute des scripts SQL depuis GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | 9 | `""` | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | 9 | `""` | Préfixe de chemin au sein du bucket. |
| `custom_sql_scripts_use_root` | 9 | `false` | Exécuter les scripts en tant qu'utilisateur de base de données root. |
| `nfs_instance_name` | 9 | `""` | Nom d'une machine virtuelle GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | 9 | `'app-nfs'` | Nom de base pour la machine virtuelle NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `enable_cloud_armor` | 10 | `false` | Provisionne un LB HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | 10 | `[]` | Domaines personnalisés avec des certificats SSL gérés par Google. |
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend du LB HTTPS. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Supprime automatiquement les images sans tag. |
| `image_retention_days` | 10 | `30` | Nombre de jours après lesquels les images peuvent être supprimées. |
| `create_cloud_storage` | 11 | `true` | Définir `false` pour ignorer la création du bucket GCS. |
| `storage_buckets` | 11 | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | 11 | `true` | Provisionne un stockage partagé NFS. Nécessite `gen2`. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Chemin du conteneur où NFS est monté. |
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse. |
| `manage_storage_kms_iam` | 11 | `false` | Crée une clé KMS CMEK et active CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |
| `db_name` | 12 | `'formbricks'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 12 | `'formbricks'` | Utilisateur applicatif PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | 12 | `'POSTGRES_15'` | Moteur de base de données. Ne pas modifier — Formbricks requiert PostgreSQL. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe généré automatiquement. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée du mot de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). `Formbricks Common` fournit le job `db-init` par défaut. |
| `cron_jobs` | 13 | `[]` | Jobs Cloud Run planifiés récurrents. |
| `startup_probe` | 14 | `{ type="TCP", initial_delay_seconds=0, period_seconds=1, failure_threshold=230 }` | Sonde de démarrage (startup probe) sur le port du conteneur. |
| `liveness_probe` | 14 | `{ path="/api/v2/health", initial_delay_seconds=15, failure_threshold=3 }` | Sonde de vivacité. |
| `startup_probe_config` | 14 | `{ enabled=true, type="TCP" }` | Sonde de démarrage du service au niveau App_CloudRun. |
| `health_check_config` | 14 | `{ enabled=true, type="HTTP", path="/" }` | Sonde de vivacité du service au niveau App_CloudRun. |
| `uptime_check_config` | 14 | `{ enabled=true, path="/" }` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte sur les métriques Cloud Monitoring. |
| `enable_redis` | 21 | `true` | Redis pour la mise en cache de Formbricks et la limitation du taux (rate limiting). |
| `redis_host` | 21 | `""` | Nom d'hôte/IP Redis. Par défaut, l'IP du serveur NFS lorsqu'il est vide. |
| `redis_port` | 21 | `'6379'` | Port TCP Redis (chaîne de caractères). |
| `redis_auth` | 21 | `""` | Mot de passe AUTH Redis. Sensible. |
| `hub_api_url` | 21 | `'http://localhost:8080'` | URL de l'API Formbricks Hub (v5+). |
| `cubejs_api_url` | 21 | `'http://localhost:4000'` | URL de l'API d'analytique Cube.js (v5+). |
| `enable_vpc_sc` | 22 | `false` | Enregistre les appels API dans le périmètre VPC-SC du projet. |
| `vpc_cidr_ranges` | 22 | `[]` | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | 22 | `true` | Enregistre dans les logs les violations VPC-SC sans bloquer. Définir `false` pour appliquer le blocage. |
| `organization_id` | 22 | `""` | ID d'organisation GCP pour VPC-SC. Découvert automatiquement s'il est vide. |
| `enable_audit_logging` | 22 | `false` | Active les Cloud Audit Logs détaillés. |

## 13. Outputs {#13-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL publique du service Cloud Run. |
| `service_location` | Région GCP où le service Cloud Run est déployé. |
| `project_id` | ID du projet GCP. |
| `deployment_id` | Suffixe d'ID de déploiement utilisé dans les noms de ressources. |
| `database_instance_name` | Nom de l'instance Cloud SQL PostgreSQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Nom de l'utilisateur de la base de données de l'application. |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données. |
| `storage_buckets` | Buckets de stockage GCS créés (inclut le bucket `uploads`). |
| `container_image` | Image de conteneur utilisée pour le déploiement. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour la CI/CD. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connexion avec admin_email, par défaut admin@example.com). |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation importante) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(requis)_ | **Critique** | Aucune valeur par défaut — le déploiement échoue immédiatement. |
| `webapp_url` | `""` (calculé automatiquement) | **Moyen** | Si laissé vide, `main.tf` calcule une URL de service Cloud Run déterministe et l'injecte en tant que `WEBAPP_URL`/`NEXTAUTH_URL` — Formbricks ne se replie pas réellement sur `localhost:3000` sur cette plateforme. Définissez `webapp_url` explicitement pour pointer les URI de redirection OAuth et les liens e-mail vers un domaine personnalisé au lieu de l'URL prédite `run.app`. |
| `db_name` | `"formbricks"` | **Critique** | ment — modifier cette valeur entraîne la recréation de la base de données, ce qui détruit toutes les définitions de questionnaires, les réponses et les données utilisateur. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"formbricks"` | **Critique** | ment — modifier cette valeur recrée l'utilisateur PostgreSQL et invalide tous les identifiants stockés. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_redis` | `true` | **Élevé** | Redis est activé par défaut. Lorsque `redis_host = ""`, le module se replie sur l'IP du serveur NFS. Si `enable_nfs = false` et `redis_host` est également vide, Formbricks ne peut pas initialiser sa couche de mise en cache et échouera au démarrage. |
| `redis_host` | `""` (résout automatiquement vers l'IP NFS) | **Élevé** | S'appuie sur l'IP du serveur NFS si laissé vide. Si NFS est également désactivé, la connectivité Redis échoue au démarrage. |
| `enable_nfs` | `true` | Faible | Formbricks conserve ses fichiers dans le bucket `uploads` (`enable_s3_storage = true`), et non sur le disque partagé. |
| `memory_limit` | `"2Gi"` | **Élevé** | Le runtime Next.js et l'ORM Prisma de Formbricks nécessitent un tas (heap) important. Une réduction en deçà de `512Mi` provoque des plantages OOM en cas de trafic de questionnaires normal. `2Gi` est le minimum recommandé pour la production. |
| `min_instance_count` | `0` | **Moyen** | La mise à l'échelle à zéro (scale-to-zero) provoque des démarrages à froid de 15 à 20 secondes. Les utilisateurs visitant un questionnaire immédiatement après une période d'inactivité subiront ce délai. À définir sur `1` pour tout questionnaire de production soumis à des exigences de SLA. |
| `cpu_always_allocated` | `false` | **Moyen** | Facturation basée sur les requêtes par défaut — le pipeline de réponse (e-mails de notification, webhooks, intégrations) ne s'exécute que lorsqu'une instance dessert une requête. Si vous exécutez des questionnaires en direct qui nécessitent la livraison de notifications/webhooks en temps réel sans attendre la prochaine requête pour réveiller l'instance, définissez `true` (facturation basée sur les instances, coût plus élevé). |
| `smtp_host` | `'smtp.gmail.com'` (espace réservé) | **Élevé** | Utilise par défaut un nom d'hôte réservé afin que la validation des variables d'environnement de Formbricks dispose d'un bloc SMTP complet ; sans identifiants `smtp_user`/`smtp_password` réels, l'envoi d'e-mails échouera toujours. Configurez un fournisseur SMTP réel avant d'inviter des membres de l'équipe. |
| `enable_cloud_armor` | `false` | **Moyen** | Sans Cloud Armor, le panneau d'administration de Formbricks est accessible depuis l'internet public, protégé uniquement par la propre authentification de Formbricks. À activer pour tout déploiement en production. |
| `backup_retention_days` | `7` | **Moyen** | Sept jours sont insuffisants pour des déploiements de questionnaires actifs. Augmentez à 30 jours ou plus pour toute instance Formbricks en production collectant des réponses de questionnaires précieuses. |
| `container_port` | `3000` | **Critique** | Formbricks se lie au port 3000. Modifier cette valeur sans l'harmoniser avec la configuration du serveur d'application provoque l'échec de toutes les sondes de santé Cloud Run et le marquage du service comme non sain. |
| `enable_backup_import` | `false` | **Critique** | Nécessite que `backup_file` nomme un fichier dans le bucket de sauvegardes. Un fichier manquant provoque l'échec du job de restauration lors de l'apply. |
| `secret_propagation_delay` | `30` | Faible | Parfois insuffisant dans les configurations multi-régions. Augmentez à 60–90s si les secrets Formbricks ne sont pas trouvés lors de l'apply. |

---

## Supprimer les ressources {#destroying-resources}

### Problème de suppression connu : libération de l'adresse IPv4 serverless {#known-deletion-issue-serverless-ipv4-address-release}

Lors de la suppression d'un déploiement Cloud Run, vous pouvez rencontrer une erreur similaire à :

```
Error: Error waiting for Subnetwork to be deleted: The following serverless IPv4 address(es) on subnet ... are still in use.
```

**Cause :** GCP conserve les adresses IPv4 sans serveur (serverless) sur le sous-réseau VPC de manière asynchrone après la suppression d'un service Cloud Run. Ces adresses sont libérées environ **20 à 30 minutes** après la suppression du service Cloud Run.

**Résolution :** Attendez 20 à 30 minutes après la première tentative de suppression, puis relancez la commande de suppression :

```bash
tofu destroy
```

La seconde exécution réussira une fois que GCP aura libéré les adresses réservées.

## Guides associés {#related-guides}

- [Lab pratique : Formbricks sur Cloud Run](../labs/Formbricks_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Guide de configuration du module Formbricks GKE](Formbricks_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commun Formbricks](Formbricks_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Flarum sur Google Cloud Run](Flarum_CloudRun.md), [Fider sur Google Cloud Run](Fider_CloudRun.md), [LimeSurvey sur Google Cloud Run](LimeSurvey_CloudRun.md), [Rallly sur Google Cloud Run](Rallly_CloudRun.md) dans la solution **Community & Voice of Customer**.
