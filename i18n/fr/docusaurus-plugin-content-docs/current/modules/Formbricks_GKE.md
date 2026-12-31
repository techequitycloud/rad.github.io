---
title: "Module Formbricks GKE — Guide de configuration"
description: "Référence de configuration pour le déploiement de Formbricks sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Formbricks_GKE.md @ 3ab7d334 sha256:863f9aae0006 -->

# Module Formbricks GKE — Guide de configuration {#formbricks-gke-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Formbricks_GKE.png" alt="Module Formbricks GKE — Guide de configuration" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit toutes les variables de configuration disponibles dans le module `Formbricks_GKE`. `Formbricks_GKE` est un **module enveloppe (wrapper)** qui combine le module d'infrastructure générique `App_GKE` avec la configuration d'application partagée `Formbricks_Common` pour déployer la plateforme open source de gestion d'enquêtes et d'expérience [Formbricks](https://formbricks.com/) sur Google Kubernetes Engine (GKE) Autopilot.

La plupart des options de configuration de `Formbricks GKE` correspondent directement aux mêmes options dans `App GKE`. Lorsqu'une variable se comporte de la même manière, ce guide renvoie au guide `App GKE` plutôt que de répéter la même documentation. Seules les variables et les valeurs par défaut **propres à Formbricks** sont décrites en détail ici.

> **Remarque :** Les variables marquées comme *gérées par la plateforme* sont définies et maintenues par la plateforme. Vous n'avez normalement pas besoin de les modifier.

---

## Ce que coûte Formbricks sur RAD et comment cela se compare {#what-formbricks-costs-on-rad-and-how-that-compares}

**Exécuter Formbricks dans votre propre projet Google Cloud coûte environ 142,62 $US/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). Formbricks est une plateforme open source de gestion d'enquêtes et d'expérience. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir « Mettre en pause gratuitement » ci-dessous.

*Formbricks est également disponible sur Cloud Run — consultez le [guide Cloud Run](Formbricks_CloudRun.md) pour l'option la moins coûteuse ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (unique) | **99 crédits** (unique, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) gratuites puis 2 crédits chacune, rien pour la suppression ou un build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Idem |
| Coût de fonctionnement Google Cloud | ~142,62 $US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~138 crédits/jour (~13,80 $US/jour), mesurés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : le premier qui réussit ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $US/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 2 Go | 72,16 $US |
| Cloud SQL for PostgreSQL, 1 vCPU / 3,75 Go, zonal, SSD 10 Go | 51,02 $US |
| Serveur de fichiers NFS / cache (petite machine virtuelle) | 13,43 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (add-ons, sauvegardes) | 1 $US |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **142,62 $US** |

### Comment cela se compare {#how-it-compares}

- Le forfait payant le moins cher de **Formbricks Cloud**, Pro, est à 74 $US/mois (3 espaces de travail, 2 000 réponses par mois, sièges illimités) — vérifié sur [https://formbricks.com/pricing](https://formbricks.com/pricing). Cela bat la facture Google Cloud d'environ 142,62 $US/mois de RAD pour la variante GKE sur la seule base du prix affiché, mais l'utilisation est limitée ; l'instance RAD est illimitée, auto-hébergée et les données ne quittent jamais votre propre projet.
- Le véritable compromis ici concerne les limites par rapport au contrôle, pas le prix : un forfait SaaS géré est moins cher à cette échelle, et le coût de fonctionnement de RAD correspond au coût réel de Cloud SQL, du compute et du réseau aux tarifs publics de Google, sans aucun coût masqué dans un prix par siège groupé.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Formbricks s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression du module Formbricks de manière isolée, cela ne démonte pas Cloud SQL, ni les machines virtuelles ou les ressources de calcul une par une : le projet entier s'arrête simplement et rien n'est facturé pendant qu'il est en attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme méthode de récupération d'un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google de rétablir le projet et de rattaché son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés une seconde fois.

Prérequis nécessaires : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours respecter le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études/démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une limite réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Formbricks et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si Formbricks se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéployement facture à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet de faire des économies que si Formbricks devait autrement rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement : soit environ **3 jours ou plus** d'inactivité dans votre propre projet (au regard de sa facture Google Cloud d'environ 142,62 $US/mois), ou environ **1 jour ou plus** d'inactivité dans un projet géré par RAD (au regard de ses ~138 crédits/jour).

La majeure partie du coût de fonctionnement de Formbricks provient de la base de données et de la machine virtuelle partagée de fichiers/cache. Celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise. Supprimer cette application alors qu'une autre partage le projet ne permet donc d'économiser que la part de calcul propre à cette application par rapport au total ci-dessus.

Conservez d'abord vos données : les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans la limite d'un montant défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille isolé qu'il alimente, et règle directement ses comptes avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de prélèvement imprévu. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** liste des prix de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression et la restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension et de restauration ; [tarification de Formbricks Cloud](https://formbricks.com/pricing) pour les chiffres de Formbricks Cloud.

## Référence de la configuration standard {#standard-configuration-reference}

Les zones de configuration suivantes sont fournies par le module sous-jacent `App_GKE`.

| Zone de configuration | Notes spécifiques à Formbricks |
|---|---|
| Module Metadata | Réservé à la plateforme, non transmis à `App_GKE` ; voir la section [Group 0: Module Metadata](#group-0-module-metadata). |
| Project & Identity | Identique à `App_GKE`. |
| Application Identity | Valeurs par défaut spécifiques à Formbricks ; voir la section [Group 2: Application Identity](#group-2-application-identity). |
| Runtime & Scaling | Valeurs par défaut spécifiques à Formbricks pour `container_port`, `cpu_limit`, `memory_limit` ; voir la section [Group 3: Runtime & Scaling](#group-3-runtime--scaling). |
| GKE Cluster & Workload | Identique à `App_GKE` ; voir la section [Group 3b: GKE Cluster & Workload](#group-3b-gke-cluster--workload). |
| Environment Variables & Secrets | Secrets Formbricks injectés automatiquement ; voir la section [Group 5: Environment Variables & Secrets](#group-5-environment-variables--secrets). |
| Networking | Identique à `App_GKE`. |
| Custom SQL Scripts | Identique à `App_GKE` ; voir la section [Group 4b: Custom SQL Scripts](#group-4b-custom-sql-scripts). |
| Resource Quotas | Identique à `App_GKE` ; voir la section [Group 4c: Resource Quotas](#group-4c-resource-quotas). |
| VPC Service Controls | Identique à `App_GKE` ; voir la section [Group 4d: VPC Service Controls](#group-4d-vpc-service-controls). |
| Initialization Jobs | Job `db-init` PostgreSQL fourni automatiquement par `Formbricks Common` ; voir la section [Group 8: Jobs & Scheduled Tasks](#group-8-jobs--scheduled-tasks). |
| Storage — NFS | `enable_nfs` par défaut sur `true` ; voir la section [Group 9: Storage & Filesystem — NFS](#group-9-storage--filesystem--nfs). |
| Storage — GCS | Bucket GCS `uploads` avec `enable_s3_storage = true` ; voir la section [Group 10: Storage & Filesystem — GCS](#group-10-storage--filesystem--gcs). |
| Database Configuration | PostgreSQL 15 requis ; voir la section [Group 11: Database Configuration](#group-11-database-configuration). |
| Backup Schedule & Retention | Identique à `App_GKE`. |
| Observability & Health Checks | Point de terminaison `/api/v2/health` ; voir la section [Group 13: Observability & Health](#group-13-observability--health). |
| Cloud Armor WAF | Identique à `App_GKE`. |
| Identity-Aware Proxy | Identique à `App_GKE`. |
| Binary Authorization | Identique à `App_GKE`. |
| Traffic & Ingress | Identique à `App_GKE`. |
| Custom Domain & Static IP | Le paramètre `webapp_url` de Formbricks doit être configuré en conséquence ; voir la section [Group 11: Database Configuration](#group-11-database-configuration). |
| Cloud Build Triggers | Identique à `App_GKE`. |
| Cloud Deploy Pipeline | Identique à `App_GKE`. |
| Image Mirroring | `enable_image_mirroring` par défaut sur `true`. |
| Pod Disruption Budgets | Identique à `App_GKE`. |
| Topology Spread Constraints | Identique à `App_GKE`. |
| Auto Password Rotation | Voir la section [Group 11: Database Configuration](#group-11-database-configuration). |
| Redis Cache | `enable_redis` par défaut sur `true` ; voir la section [Group 12: Redis Cache](#group-12-redis-cache). |
| Backup Import | `backup_file` nomme le fichier dans le bucket de sauvegardes. |
| StatefulSet Configuration | Voir la section [Group 15: Stateful Workloads](#group-15-stateful-workloads). |

---

## Lien entre Formbricks GKE et App GKE {#how-formbricks-gke-relates-to-app-gke}

`Formbricks GKE` transmet toutes les variables à `App GKE` et ajoute un sous-module `Formbricks Common` qui fournit les valeurs par défaut, les secrets et la configuration d'application spécifiques à Formbricks. Les principaux effets sont les suivants :

1. **PostgreSQL 15 est requis.** Formbricks repose sur Prisma ORM ciblant PostgreSQL. La valeur par défaut pour `database_type` est `"POSTGRES_15"`.
2. **Les secrets de l'application sont générés automatiquement.** `Formbricks Common` crée `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `HUB_API_KEY`, `CUBEJS_API_SECRET`, `S3_ACCESS_KEY` et `S3_SECRET_KEY` dans Secret Manager lors du premier déploiement. Ceux-ci sont injectés dans le pod en tant que variables d'environnement secrètes via le pilote Secrets Store CSI.
3. **Le téléchargement de fichiers est désactivé par défaut.** Les téléchargements de fichiers (images, logos, réponses avec fichier) sont désactivés par défaut. Définissez `enable_s3_storage = true` pour les activer : le module crée alors un bucket `uploads` et une clé d'accès (HMAC) associée. Certaines organisations interdisent ces clés (`iam.disableServiceAccountKeyCreation`) ; le déploiement échoue alors. Tant qu'il est désactivé, Formbricks affiche « File storage not set up ».
4. **Un job `db-init` s'exécute lors du premier déploiement.** `Formbricks Common` fournit un Job Kubernetes `db-init` par défaut qui initialise le schéma PostgreSQL et crée l'utilisateur de l'application. Les migrations Prisma s'exécutent ensuite automatiquement au démarrage du conteneur Formbricks.
5. **Les ressources par défaut sont dimensionnées pour Formbricks.** Les valeurs par défaut de `cpu_limit` (2 vCPU) et `memory_limit` (2 Gi) reflètent le runtime Next.js de Formbricks et ses exigences en matière de pool de connexions Prisma.
6. **Le cache Redis est activé par défaut.** Formbricks utilise Redis pour la mise en cache des réponses API et la limitation du débit (rate limiting). C'est indispensable pour un passage à l'échelle horizontal en toute sécurité.
7. **`webapp_url` doit être défini après le premier apply.** NextAuth.js nécessite l'URL publique de l'instance Formbricks pour les URI de redirection OAuth et les liens par e-mail. Laissez le champ vide lors du premier apply ; mettez-le à jour avec l'IP externe, le domaine nip.io ou le domaine personnalisé une fois que l'adresse IP de l'équilibreur de charge est connue.
8. **L'affinité de session est configurée par défaut sur `ClientIP`.** La gestion des sessions Next.js de Formbricks bénéficie du routage des requêtes répétées provenant du même navigateur vers le même pod. C'est requis pour maintenir un état d'authentification cohérent dans l'ensemble du panneau d'administration.

---

## Groupe 0 : Métadonnées du module {#group-0-module-metadata}

Métadonnées de plateforme et d'UI lues par la plateforme RAD pour le référentiel du catalogue, l'ordre des dépendances, la facturation des crédits et le contrôle d'accès. Aucune d'entre elles n'est transmise à `App_GKE` — elles n'ont aucun effet sur l'infrastructure déployée.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `module_description` | Texte de description de Formbricks | Affiché dans le catalogue de la plateforme. |
| `module_documentation` | `"https://docs.radmodules.dev/docs/modules/Formbricks_GKE"` | Lien vers ce guide. |
| `module_dependency` | `["Services_GCP"]` | Modules que la plateforme déploie en premier. |
| `requires_services` | `{ create_postgres=true, create_network_filesystem=true, create_google_kubernetes_engine=true, ... }` | Indique à la plateforme quels commutateurs `Services_GCP` `create_*` doivent être activés lors du provisionnement automatique de `Services_GCP` pour ce déploiement. |
| `module_services` | `["GKE Autopilot", "Cloud SQL (PostgreSQL 15)", ...]` | Services GCP affichés dans l'UI de la plateforme. |
| `credit_cost` | `110` | Crédits de plateforme consommés par déploiement. |
| `require_credit_purchases` | `false` | Lorsque `true`, les frais de module ne peuvent être payés qu'à partir de crédits achetés (abonnement ou recharge), et non à partir de crédits offerts ou événementiels. |
| `enable_purge` | `true` | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | Lister ce module dans le catalogue public. |
| `require_services_gcp_module` | `true` | N'a aucun effet dans ce module : il n'est pas transmis. Le plan échoue systématiquement si aucun VPC géré par `Services_GCP` n'est trouvé dans le projet. |
| `shared_users` | `[]` | Utilisateurs auxquels l'accès est accordé indépendamment de `public_access`. |
| `technical_support_users` | `[]` | Utilisateurs vers lesquels la plateforme achemine les tickets de support. |
| `resource_creator_identity` | `"rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com"` | Compte de service utilisé par Terraform pour créer des ressources. |
| `application_module` | `""` | Non référencé — n'a aucun effet dans ce module d'application. |
| `impersonation_service_account` | `""` | Non référencé — n'a aucun effet dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Nombre maximal de secondes pendant lesquelles un déploiement attend le job `db-init` avant d'interrompre l'apply. |
| `explicit_secret_values` | `{}` | Non référencé — n'a aucun effet dans ce module d'application (les valeurs secrètes propres à `Formbricks_Common` sont configurées en interne). |
| `scripts_dir` | `""` | Non référencé — n'a aucun effet dans ce module d'application (le module pointe toujours vers le répertoire `scripts/` propre à `Formbricks_Common`). |

---

## Groupe 1 : Projet et identité {#group-1-project--identity}

Identique à `App_GKE`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | — | ID du projet GCP. **Obligatoire.** |
| `region` | `"us-central1"` | Région GCP pour le déploiement des ressources. Utilisée comme solution de repli pour la découverte du VPC et comme emplacement du bucket de stockage pour le bucket `uploads`. |
| `tenant_id` | `"demo"` | Court suffixe ajouté à tous les noms de ressources. |
| `support_users` | `[]` | Adresses e-mail pour les alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources provisionnées. |

---

## Groupe 2 : Identité de l'application {#group-2-application-identity}

**Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`), avec le mot de passe généré provenant du secret Secret Manager se terminant par `-admin-password`. Modifiez-le après la première connexion. Lors de la première connexion, Formbricks demande à cette personne de nommer l'organisation ; un nouveau site n'en a aucune, et les enquêtes ainsi que les clés API en ont besoin. Ensuite, Formbricks n'accepte que les personnes invitées. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.

**Valeurs par défaut spécifiques à Formbricks :**

| Variable | Valeur par défaut Formbricks GKE | Valeur par défaut App GKE | Remarques |
|---|---|---|---|
| `application_name` | `"formbricks"` | `"gkeapp"` | Utilisé comme nom de base pour toutes les ressources GCP et Kubernetes. **Ne pas modifier après le déploiement.** |
| `application_display_name` | `"Formbricks Surveys"` | `"App GKE Application"` | Affiché dans les tableaux de bord et l'UI de la plateforme. Peut être modifié librement. |
| `application_description` | `"Formbricks Surveys on GKE Autopilot"` | `"App GKE Custom Application"` | Libellé descriptif. Non transmis à `App_GKE` — la variable `description` contrôle ce point. |
| `application_version` | `"5.4.11"` | `"5.4.11"` | La version de Formbricks à builder et déployer. Les versions 6.0 et ultérieures ne sont pas encore prises en charge, car elles nécessitent un service supplémentaire (SpiceDB). |
| `description` | `"Formbricks - Open Source Survey and Experience Management"` | — | Transmis à `Formbricks Common` en tant que description du job db-init. |
| `webapp_url` | `""` | — | URL publique de l'instance Formbricks. Laisser vide lors du premier apply ; mettre à jour une fois l'IP externe connue. |

---

## Groupe 3 : Exécution et mise à l'échelle {#group-3-runtime--scaling}

**Valeurs par défaut et comportement spécifiques à Formbricks :**

| Variable | Valeur par défaut Formbricks GKE | Valeur par défaut App GKE | Remarques |
|---|---|---|---|
| `container_port` | `3000` | `8080` | Port HTTP natif de Formbricks. Ne pas modifier. |
| `cpu_limit` | `"2000m"` | `"1000m"` | Le serveur Next.js de Formbricks bénéficie de 2 vCPU ; `"1000m"` provoque une latence de réponse notable sous un trafic d'enquêtes modéré. |
| `memory_limit` | `"2Gi"` | `"512Mi"` | Formbricks avec le pool de connexions Prisma et la mise en cache des réponses nécessite au moins 1 Gi ; 2 Gi sont recommandés pour la production avec prise en charge du téléchargement de fichiers. |
| `min_instance_count` | `0` | — | Par défaut à 0 (mise à l'échelle à zéro). Définir sur `1` pour la production afin d'éliminer les démarrages à froid. |
| `max_instance_count` | `3` | `3` | maxReplicas du HPA. À augmenter pour les campagnes d'enquêtes à fort trafic. |
| `container_image_source` | `"custom"` | `"custom"` | `Formbricks Common` fournit un build basé sur un Dockerfile. Définissez sur `"prebuilt"` pour déployer directement l'image amont `ghcr.io/formbricks/formbricks`. |
| `enable_cloudsql_volume` | `true` | `true` | Le sidecar Cloud SQL Auth Proxy fournit l'endpoint PostgreSQL dans GKE (Cloud Run utilise le volume Cloud SQL natif — un socket Unix sous `/cloudsql`). |
| `enable_image_mirroring` | `true` | varie | Met en miroir l'image Formbricks depuis `ghcr.io` vers Artifact Registry pour éviter les limitations de taux (rate limits) et garantir la fiabilité des pulls. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `session_affinity` | `"ClientIP"` | varie | Requis pour un état d'authentification cohérent entre les sessions d'administration Formbricks. Voir la remarque ci-dessous. |

**Remarque concernant `session_affinity` :** Le serveur Next.js de Formbricks gère l'état de session en interne (avec Redis comme banque de données externe). Sans l'affinité de session `ClientIP`, les requêtes du panneau d'administration peuvent être acheminées vers différents pods qui n'ont pas encore synchronisé leur cache de session en mémoire, provoquant des échecs d'authentification intermittents. Conservez `"ClientIP"` pour tous les déploiements Formbricks GKE.

**`container_resources` :** La valeur par défaut de la variable `container_resources` (`{ cpu_limit = "1000m", memory_limit = "512Mi" }`) est remplacée par les valeurs `cpu_limit` et `memory_limit` fournies par Formbricks Common (respectivement `"2000m"` et `"2Gi"`) dans la fusion des locals `main.tf`. Pour définir des limites de ressources personnalisées, configurez directement `cpu_limit` et `memory_limit` plutôt que `container_resources`.

Les variables de runtime restantes (`deploy_application`, `container_image`, `container_build_config`, `enable_vertical_pod_autoscaling`, `container_protocol`, `timeout_seconds`, `cloudsql_volume_mount_path`, `service_annotations`, `service_labels`) se comportent comme décrit dans le guide App_GKE.

---

## Group 3b: GKE Cluster & Workload {#group-3b-gke-cluster--workload}

Identique à `App_GKE` — aucune valeur par défaut spécifique à Formbricks.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Nom du cluster GKE cible. Laisser vide pour la découverte automatique. |
| `namespace_name` | `""` | Espace de noms Kubernetes. Laisser vide pour générer automatiquement à partir de `application_name` + `tenant_id`. |
| `workload_type` | `"Deployment"` | `"Deployment"` ou `"StatefulSet"`. |
| `service_type` | `"LoadBalancer"` | `"LoadBalancer"`, `"ClusterIP"` ou `"NodePort"`. |
| `configure_service_mesh` | `false` | Active l'injection de sidecar Istio / Anthos Service Mesh pour l'espace de noms. |
| `enable_network_segmentation` | `false` | Crée des NetworkPolicies Kubernetes restreignant le trafic de pod à pod au même espace de noms. |
| `termination_grace_period_seconds` | `30` | Secondes d'attente par Kubernetes après SIGTERM avant SIGKILL. |
| `deployment_timeout` | `1800` | Secondes d'attente par Terraform pour que le rollout se termine pendant l'apply. |
| `network_name` | `""` | Réseau VPC à utiliser. Non référencé — n'a aucun effet dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Non référencé — n'a aucun effet dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Non référencé — n'a aucun effet dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | Non référencé — n'a aucun effet dans ce module d'application. |
| `prereq_subnet_cidr_override` | `""` | Déclaré pour des raisons de parité de convention ; non transmis, donc sa modification n'a aucun effet ici. |
| `extra_service_ports` | `[]` | Déclaré pour des raisons de parité de convention ; non transmis, donc sa modification n'a aucun effet ici. |

---

## Groupe 4 : Accès et réseau {#group-4-access--networking}

Les variables réseau suivantes sont disponibles dans `Formbricks GKE` :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Active l'authentification Identity-Aware Proxy sur l'équilibreur de charge. Recommandé pour les déploiements Formbricks internes ou de staging. |
| `iap_authorized_users` | `[]` | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. |
| `iap_authorized_groups` | `[]` | Google Groups autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | ID client OAuth pour IAP. Recommandé lorsque `enable_iap = true`. |
| `iap_oauth_client_secret` | `""` | Secret client OAuth pour IAP. Recommandé lorsque `enable_iap = true`. |
| `iap_support_email` | `""` | E-mail de support affiché sur l'écran de consentement Google OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |
| `enable_custom_domain` | `true` | Configure la Gateway API Kubernetes pour le routage de domaines personnalisés avec des certificats SSL gérés. |
| `application_domains` | `[]` | Noms de domaines personnalisés (par ex., `["surveys.example.com"]`). Lorsque `enable_custom_domain = true` et que ce champ est vide, un domaine nip.io est utilisé pour les tests. |
| `reserve_static_ip` | `true` | Réserve une IP statique globale pour l'équilibreur de charge. Recommandé pour la production. |
| `static_ip_name` | `""` | Nom de l'IP réservée. Généré automatiquement s'il est vide. |
| `network_tags` | `["nfsserver"]` | Tags de pare-feu appliqués aux nœuds du cluster GKE. Le tag `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_cloud_armor` | `false` | Active une politique de sécurité WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR administratives autorisées à travers Cloud Armor. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Nom de la politique de sécurité Cloud Armor à associer. |
| `enable_cdn` | `false` | Active Cloud CDN via GCPBackendPolicy pour la Gateway. |

> **Configuration de l'URL Formbricks :** Lors de l'utilisation d'un domaine personnalisé, définissez `webapp_url` pour qu'il corresponde au domaine. Formbricks utilise cette valeur pour générer les URI de redirection NextAuth.js, les liens de confirmation par e-mail et les URL de partage d'enquêtes. Une non-correspondance entre l'URL réelle du service et `webapp_url` rompt l'authentification et génère des liens brisés dans les e-mails d'enquêtes.

## Groupe 4b : Scripts SQL personnalisés {#group-4b-custom-sql-scripts}

Identique à `App_GKE`. Exécute des scripts SQL personnalisés depuis un bucket GCS lors de l'initialisation, en plus (et non à la place) du job `db-init` fourni par `Formbricks_Common`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_sql_scripts` | `false` | Exécuter des scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Bucket GCS contenant les scripts. |
| `custom_sql_scripts_path` | `""` | Préfixe de chemin dans le bucket ; les scripts s'exécutent par ordre alphabétique. |
| `custom_sql_scripts_use_root` | `false` | Exécuter les scripts en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

---

## Groupe 4c : Quotas de ressources {#group-4c-resource-quotas}

Identique à `App_GKE`. Crée un objet ResourceQuota Kubernetes limitant le total des CPU, de la mémoire et du nombre d'objets dans l'espace de noms Formbricks — utile dans les clusters partagés. Les valeurs de mémoire nécessitent des suffixes binaires (`Gi`/`Mi`) ; les entiers bruts sont traités comme des octets et bloquent la planification de tous les pods.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Créer un objet ResourceQuota Kubernetes dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Total des requêtes (requests) de CPU autorisées. Vide = pas de quota. |
| `quota_cpu_limits` | `""` | Total des limites (limits) de CPU autorisées. Vide = pas de quota. |
| `quota_memory_requests` | `""` | Total des requêtes (requests) de mémoire autorisées (ex. `"4Gi"`). Vide = pas de quota. |
| `quota_memory_limits` | `""` | Total des limites (limits) de mémoire autorisées (ex. `"8Gi"`). Vide = pas de quota. |
| `quota_max_pods` | `""` | Nombre maximal de pods dans l'espace de noms. Vide = pas de quota. |
| `quota_max_services` | `""` | Nombre maximal de Services Kubernetes dans l'espace de noms. Vide = pas de quota. |
| `quota_max_pvcs` | `""` | Nombre maximal de PVC dans l'espace de noms. Uniquement pertinent lorsque `workload_type = "StatefulSet"`. Vide = pas de quota. |

---

## Groupe 4d : VPC Service Controls {#group-4d-vpc-service-controls}

Identique à `App_GKE`.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | CIDR de sous-réseau pour le niveau d'accès VPC-SC. Découvert automatiquement à partir du VPC lorsqu'il est vide. |
| `vpc_sc_dry_run` | `true` | Journaliser les violations sans bloquer, recommandé pour un déploiement initial. |
| `organization_id` | `""` | ID d'organisation GCP pour Access Context Manager. Découvert automatiquement lorsqu'il est vide. |
| `enable_audit_logging` | `false` | Activer les Cloud Audit Logs détaillés (DATA_READ/DATA_WRITE/ADMIN_READ) pour le projet. |

---

## Groupe 5 : Variables d'environnement et secrets {#group-5-environment-variables--secrets}

`Formbricks Common` injecte automatiquement les variables d'environnement suivantes. Vous n'avez pas besoin de les définir dans `environment_variables` :

| Variable d'environnement | Valeur / Source | Remarques |
|---|---|---|
| `STORAGE_PROVIDER` | `"s3"` | Indique à Formbricks d'utiliser le pilote de stockage S3. |
| `S3_ENDPOINT_URL` | `"https://storage.googleapis.com"` | Pointe le client S3 de Formbricks vers GCS. |
| `S3_BUCKET_NAME` | `<uploads-bucket-name>` | Bucket GCS `uploads` provisionné automatiquement. |
| `NEXTAUTH_URL` | `var.webapp_url` | URL de base NextAuth.js. Vide tant que `webapp_url` n'est pas défini. |
| `WEBAPP_URL` | `var.webapp_url` | URL publique de Formbricks pour les liens e-mail. |
| `HUB_API_URL` | `var.hub_api_url` | Point de terminaison de l'API Formbricks Hub (v5+). |
| `CUBEJS_API_URL` | `var.cubejs_api_url` | Point de terminaison de l'API Cube.js analytics (v5+). |
| `SMTP_HOST` | `var.smtp_host` | Serveur SMTP. Vide désactive les e-mails. |
| `SMTP_PORT` | `var.smtp_port` | Port SMTP (`587` par défaut). |
| `SMTP_USER` | `var.smtp_user` | Nom d'utilisateur SMTP. |
| `SMTP_SECURE_ENABLED` | `var.smtp_secure_enabled` (`"1"` / `"0"`) | Indicateur TLS implicite. `true` pour le port `465`, `false` pour STARTTLS sur `587`. |
| `MAIL_FROM` | `var.mail_from` | Adresse de l'expéditeur. |

`smtp_password` (par défaut `""`, sensible) est injecté en tant que Secret Kubernetes `SMTP_PASSWORD` — voir le tableau des secrets ci-dessous. Lorsqu'il est laissé vide, `Formbricks_Common` génère automatiquement une valeur aléatoire dans Secret Manager.

Les valeurs sensibles suivantes sont injectées en tant que Secrets Kubernetes via le Secrets Store CSI Driver (depuis Secret Manager) :

| Secret Kubernetes | Variable d'environnement | Remarques |
|---|---|---|
| `NEXTAUTH_SECRET` | `NEXTAUTH_SECRET` | Clé de signature JWT — ne pas modifier une fois que des utilisateurs existent. |
| `ENCRYPTION_KEY` | `ENCRYPTION_KEY` | Clé de chiffrement des données. |
| `CRON_SECRET` | `CRON_SECRET` | Jeton d'authentification Cron. |
| `HUB_API_KEY` | `HUB_API_KEY` | Clé de connectivité Hub. |
| `CUBEJS_API_SECRET` | `CUBEJS_API_SECRET` | Secret JWT Cube.js. |
| `S3_ACCESS_KEY` | `S3_ACCESS_KEY` | Clé d'accès HMAC GCS. |
| `S3_SECRET_KEY` | `S3_SECRET_KEY` | Clé secrète HMAC GCS. |
| `SMTP_PASSWORD` | `SMTP_PASSWORD` | Lorsque `smtp_host` est configuré. |
| `REDIS_URL` | `REDIS_URL` | Lorsque l'authentification Redis est activée. |

Utilisez `secret_environment_variables` pour injecter des secrets Secret Manager supplémentaires au-delà de ceux fournis par `Formbricks Common`.

Les variables de secrets restantes (`secret_rotation_period`, `secret_propagation_delay`, `manage_storage_kms_iam`) se comportent de manière identique à `App_GKE`.

---

## Groupe 6 : Sauvegarde et maintenance {#group-6-backup--maintenance}

**Valeurs par défaut spécifiques à Formbricks :**

| Variable | Valeur par défaut | Remarques |
|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Tous les jours à 02:00 UTC. À ajuster en fonction de vos objectifs de récupération des données d'enquête. |
| `backup_retention_days` | `7` | Augmentez à 30 jours ou plus pour les déploiements d'enquêtes actifs contenant des données de réponse précieuses. |

**Import de sauvegarde :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_backup_import` | `false` | Lorsque `true`, exécute un job d'importation unique lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |
| `backup_source` | `"gcs"` | Laisser à `gcs` : sur GKE, l'importation ne lit que le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_uri` | `""` | Non utilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_file` | `"backup.sql"` | Nom de fichier d'une sauvegarde déjà placée dans le bucket de sauvegardes géré par le module. |
| `backup_format` | `"sql"` | Format : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : les secrets à double facteur des utilisateurs et les identifiants des intégrations enregistrés dans Formbricks. Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde note une empreinte de celle-ci, et une restauration dans un site possédant une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

## Groupe 7 : CI/CD et intégration GitHub {#group-7-cicd--github-integration}

Identique à `App_GKE`. Variables disponibles : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`, `enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

---

## Groupe 8 : Jobs et tâches planifiées {#group-8-jobs--scheduled-tasks}

**Job `db-init` par défaut de Formbricks :**

`Formbricks Common` fournit automatiquement un job `db-init` :

| Champ | Valeur |
|---|---|
| Nom du job | `db-init` |
| Image | Image client compatible PostgreSQL |
| Objectif | Crée la base de données PostgreSQL `formbricks` ainsi que l'utilisateur, puis accorde les privilèges |
| Exécuter à chaque apply | `true` |
| CPU / Mémoire | `1000m` / `512Mi` |

Les migrations Prisma s'exécutent ensuite automatiquement au démarrage du conteneur Formbricks — le job `db-init` garantit uniquement que la base de données et l'utilisateur existent au préalable.

Les jobs que vous ajoutez s'exécutent en parallèle de ceux intégrés ; un job portant le même nom remplace le job intégré. Chaque job personnalisé doit spécifier au moins l'un des éléments suivants : `command`, `args` ou `script_path`.

`additional_services` (par défaut `[]`) déploie des services GKE complémentaires aux côtés de Formbricks — non utilisés par la configuration par défaut, mais disponibles pour une personnalisation avancée.

> **Remarque :** Les tâches cron GKE (`cron_jobs`) utilisent les champs CronJob Kubernetes (`restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds`, `suspend`) plutôt que les champs de type Cloud Run (`parallelism`, `paused`, `max_retries`, `task_count`) utilisés dans `Formbricks CloudRun`.

## Groupe 9 : Stockage et système de fichiers — NFS {#group-9-storage--filesystem--nfs}

**Valeurs par défaut spécifiques à Formbricks :**

| Variable | Valeur par défaut | Remarques |
|---|---|---|
| `enable_nfs` | `true` | Le stockage NFS est activé par défaut. Formbricks n'y conserve aucun fichier ; les imports vont dans le bucket `uploads`. |
| `nfs_mount_path` | `"/mnt/nfs"` | Le chemin où le volume NFS est monté à l'intérieur du conteneur Formbricks. |
| `nfs_instance_name` | `""` | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Nom de base pour une VM GCE NFS intégrée lorsqu'aucune n'existe. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `nfs_volume_name` | `"nfs-data-volume"` | Nom du volume Kubernetes pour le montage NFS. Déclaré par conformité aux conventions ; non transmis, donc le définir n'a aucun effet ici. |

---

## Groupe 10 : Stockage et système de fichiers — GCS {#group-10-storage--filesystem--gcs}

Les imports de fichiers (images, logos, réponses avec un fichier) sont désactivés par défaut. Définissez `enable_s3_storage = true` pour les activer : le module crée alors un bucket `uploads` et une clé d'accès (HMAC) pour celui-ci. Certaines organisations interdisent de telles clés (`iam.disableServiceAccountKeyCreation`) ; le déploiement échoue alors. Tant qu'il est désactivé, Formbricks affiche « File storage not set up ».

| Bucket | `name_suffix` | Objectif |
|---|---|---|
| Avec `enable_s3_storage = true` | `uploads` | Imports de fichiers Formbricks via l'API XML GCS compatible S3 |

Les variables `create_cloud_storage`, `storage_buckets`, `gcs_volumes`, `manage_storage_kms_iam`, `enable_artifact_registry_cmek`, `max_images_to_retain` (par défaut `7`), `delete_untagged_images` (par défaut `true`) et `image_retention_days` (par défaut `30`) se comportent de manière identique à `App_GKE` — les trois dernières gèrent le nettoyage des images d'Artifact Registry pour le dépôt créé de manière intégrée.

---

## Groupe 11 : Configuration de la base de données {#group-11-database-configuration}

**Valeurs par défaut et restrictions spécifiques à Formbricks :**

| Variable | Valeur par défaut Formbricks GKE | Valeur par défaut App GKE | Remarques |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | `"POSTGRES"` | Formbricks nécessite PostgreSQL. Ne pas remplacer par MySQL ou SQL Server — l'ORM Prisma de ce module cible PostgreSQL. |
| `db_name` | `"formbricks"` | — | Abréviation pour le nom de la base de données Formbricks.ment.** Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"formbricks"` | — | Abréviation pour l'utilisateur de la base de données Formbricks.ment.** Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `application_database_name` | `"formbricksdb"` | `"gkeappdb"` | La variable de niveau `App_GKE` pour le nom de la base de données. Elle est effectivement remplacée par `db_name` dans `Formbricks Common` — utilisez `db_name` pour Formbricks. |
| `application_database_user` | `"formbricksuser"` | `"gkeappuser"` | La variable de niveau `App_GKE` pour l'utilisateur de la base de données. Utilisez `db_user` pour Formbricks. |
| `enable_postgres_extensions` | `true` | `false` | Les extensions PostgreSQL sont activées par défaut pour Formbricks. |
| `postgres_extensions` | `["vector", "uuid-ossp"]` | `[]` | `vector` (pgvector) est requis par le schéma Prisma de Formbricks (fonctionnalités d'embeddings/IA) — le job d'installation l'ajoute également, car l'utilisateur propre de l'application ne peut pas `CREATE EXTENSION`. `uuid-ossp` prend en charge la génération d'UUID. |
| `enable_mysql_plugins` | `false` | `false` | N/A — Formbricks nécessite PostgreSQL. Transmis à `App_GKE` mais sans effet tant que `database_type` reste `POSTGRES_15`. |
| `mysql_plugins` | `[]` | `[]` | N/A — Formbricks nécessite PostgreSQL. |

**Découverte des instances Cloud SQL :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `sql_instance_name` | `""` | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Nom de base pour une instance Cloud SQL intégrée. L'ID de déploiement y est ajouté. |

**Rotation automatique des mots de passe :**

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_auto_password_rotation` | `false` | Déploie un job automatisé de rotation des mots de passe de base de données. Lorsque `true`, le mot de passe de la base de données est renouvelé selon la planification définie par `secret_rotation_period` et les pods GKE sont redémarrés. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |
| `database_password_length` | `32` | Longueur du mot de passe de base de données généré automatiquement (16 à 64 caractères). |

**Variables inertes de conformité aux conventions :** `application_database_name` (`"formbricksdb"`) et `application_database_user` (`"formbricksuser"`) sont les variables d'identité de base de données de niveau `App_GKE` — Formbricks utilise plutôt `db_name`/`db_user` (voir ci-dessus), elles ne sont donc pas référencées. `db_host_env_var_name`, `db_name_env_var_name`, `db_password_env_var_name`, `db_port_env_var_name` et `db_user_env_var_name` (toutes par défaut `""`) permettent à un module wrapper d'exposer les détails de connexion à la base de données sous des noms de variables d'environnement supplémentaires et non standard ; `Formbricks_GKE` les déclare par conformité aux conventions mais ne les transmet pas, donc les définir n'a aucun effet ici.

---

## Groupe 12 : Cache Redis {#group-12-redis-cache}

Formbricks utilise Redis pour la mise en cache des réponses de l'API, la limitation du débit (rate limiting) et la coordination des jobs en arrière-plan. Redis est **obligatoire pour la mise à l'échelle horizontale** — sans Redis, plusieurs pods Formbricks ne peuvent pas partager l'état du cache, ce qui entraîne des compteurs de limitation de débit en double et des réponses d'API incohérentes.

> **Remarque :** Dans `Formbricks GKE`, les variables Redis se trouvent dans le **groupe 15** du fichier de variables, mais sont documentées ici sous le groupe 12 pour plus de clarté.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Active Redis en tant que backend de cache et de limitation du débit pour Formbricks. **Requis pour `max_instance_count > 1`.** Lorsque `redis_host` est vide, le module utilise par défaut l'adresse IP du serveur NFS. |
| `redis_host` | `""` | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser l'adresse IP du serveur NFS. Remplacez par une instance Cloud Memorystore pour la production. |
| `redis_port` | `"6379"` | Port TCP de Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification (AUTH) Redis. Laissez vide si Redis ne nécessite pas d'authentification. Sensible. |
| `hub_api_url` | `"http://localhost:8080"` | URL de l'API Formbricks Hub (groupe 15). |
| `cubejs_api_url` | `"http://localhost:4000"` | URL de l'API d'analytique Cube.js (groupe 15). |

**Validation de Redis dans GKE :**
```bash
# Confirm the Redis environment variable is set in the Formbricks pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep REDIS

# Test Redis connectivity from inside the Formbricks pod
kubectl exec -n NAMESPACE POD_NAME -- \
  nc -zv REDIS_HOST 6379

# List Memorystore Redis instances (if using Memorystore)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,authEnabled)"
```

---

## Groupe 13 : Observabilité et santé {#group-13-observability--health}

Formbricks expose `/api/v2/health` — un point de terminaison de santé dédié qui renvoie `HTTP 200` uniquement lorsque l'application et sa connexion PostgreSQL sont opérationnelles.

`Formbricks GKE` expose **deux ensembles parallèles** de variables de sonde :

| Ensemble de variables | Configure |
|---|---|
| `startup_probe`, `liveness_probe` | Transmises à `Formbricks Common` ; configurent la spécification de sonde Kubernetes du conteneur de l'application |
| `startup_probe_config`, `health_check_config` | Transmises directement à `App GKE` ; configurent les vérifications de santé au niveau de l'infrastructure et de l'équilibreur de charge |

**Sonde de démarrage (startup)** (`startup_probe` → Formbricks Common) :

| Champ | Valeur par défaut Formbricks | Remarques |
|---|---|---|
| `path` | `"/api/v2/health"` | Point de terminaison de santé natif de Formbricks — reflète la connectivité à la base de données. |
| `initial_delay_seconds` | `0` | La sonde de démarrage Kubernetes utilise `failureThreshold × periodSeconds` comme délai total accordé. |
| `period_seconds` | `30` | Vérification toutes les 30 secondes. |
| `failure_threshold` | `10` | Jusqu'à 300 secondes au total (10 × 30s) pour le démarrage de Formbricks. |
| `timeout_seconds` | `10` | |

**Sonde de vivacité (liveness)** (`liveness_probe` → Formbricks Common) :

| Champ | Valeur par défaut Formbricks | Remarques |
|---|---|---|
| `path` | `"/api/v2/health"` | Même point de terminaison que la sonde de démarrage. |
| `initial_delay_seconds` | `60` | Laisse à Formbricks le temps de se stabiliser avant le début des vérifications de vivacité. |
| `period_seconds` | `30` | |
| `failure_threshold` | `3` | Conteneur redémarré après 3 échecs consécutifs (90 secondes). |

**Sondes standard App GKE** (`startup_probe_config`, `health_check_config` → App GKE) :

Toutes deux ont pour valeur par défaut `path = "/"`. Pour des vérifications de santé précises de l'équilibreur de charge, remplacez les deux pour utiliser `path = "/api/v2/health"` afin de correspondre au véritable point de terminaison de santé de Formbricks.

| Variable | Groupe | Valeur par défaut |
|---|---|---|
| `startup_probe_config` | 10 | `{ enabled = true, type = "TCP", path = "/" }` |
| `health_check_config` | 10 | `{ enabled = true, type = "HTTP", path = "/" }` |
| `uptime_check_config` | 10 | `{ enabled = false, path = "/" }` |
| `alert_policies` | 10 | `[]` |

## Groupe 14 : Politiques de fiabilité {#group-14-reliability-policies}

Identique à `App_GKE`. Variables disponibles : `enable_pod_disruption_budget` (par défaut `true`), `pdb_min_available` (par défaut `"1"`), `enable_topology_spread` (par défaut `false`), `topology_spread_strict` (par défaut `false`).

Pour les déploiements Formbricks de production avec `max_instance_count > 1`, définissez `enable_topology_spread = true` pour répartir les pods entre les zones de nœuds GKE Autopilot et améliorer la disponibilité.

---

## Groupe 15 : Charges de travail avec état {#group-15-stateful-workloads}

Lorsque `stateful_pvc_enabled = true`, le module utilise automatiquement un type de charge de travail `StatefulSet`. Cela provisionne une PVC par pod pour le stockage local de Formbricks.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Active la PVC par pod pour le StatefulSet. Définissez `true` si NFS est désactivé et qu'un stockage persistant local est nécessaire. |
| `stateful_pvc_size` | `"10Gi"` | Taille de la PVC par pod. Les fichiers téléchargés dans les enquêtes pouvant croître rapidement, prévoyez 50+ Gio pour les déploiements actifs. |
| `stateful_pvc_mount_path` | `"/data"` | Chemin de montage pour la PVC par pod. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | Valeur par défaut de GKE Autopilot (Balanced PD, ReadWriteOnce). |
| `stateful_headless_service` | `true` | Crée un Service headless pour des identités DNS de pods stables. |
| `stateful_pod_management_policy` | `"OrderedReady"` | Démarrage séquentiel des pods. Utilisez `"Parallel"` pour démarrer tous les pods simultanément. |
| `stateful_update_strategy` | `"RollingUpdate"` | Remplacements de pods progressifs lors de modifications de template. |

> **Remarque :** `stateful_pvc_enabled = true` et `workload_type = "Deployment"` ne peuvent pas être utilisés ensemble, cela échoue au moment du plan.

---

## Sorties du module {#module-outputs}

`Formbricks GKE` expose les sorties suivantes :

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `service_url` | URL du service. |
| `service_external_ip` | Adresse IP externe de l'équilibreur de charge. |
| `project_id` | ID du projet GCP. |
| `deployment_id` | Suffixe de l'ID de déploiement. |
| `namespace` | Espace de noms Kubernetes. |
| `database_instance_name` | Nom de l'instance Cloud SQL PostgreSQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Nom de l'utilisateur de la base de données de l'application. |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données. |
| `storage_buckets` | Buckets de stockage GCS créés (inclut le bucket `uploads`). |
| `container_image` | Image de conteneur utilisée pour le déploiement. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour la CI/CD. |
| `kubernetes_ready` | `true` lorsque l'endpoint du cluster GKE est joignable et que toutes les ressources Kubernetes sont déployées. `false` lors du premier apply d'un nouveau cluster intégré — relancez l'apply pour terminer le déploiement. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## Explorer avec la console GCP {#exploring-with-the-gcp-console}

Après le déploiement, utilisez la console GCP pour observer et exploiter le déploiement GKE de Formbricks.

**GKE Workloads :**
- Accédez à **Kubernetes Engine → Workloads** (Charges de travail) et sélectionnez votre projet et votre cluster.
- Filtrez par l'espace de noms Formbricks (par ex., `formbricks-demo`). Vous verrez le Formbricks `Deployment` ou `StatefulSet` ainsi que les jobs `db-init` éventuels.
- Cliquez sur la charge de travail pour afficher le nombre de pods, l'état de la mise à jour progressive et les requêtes/limites de ressources.
- L'onglet **Events** (Événements) affiche les décisions du planificateur Kubernetes, l'état du téléchargement d'image et les échecs de sonde. C'est le premier endroit à consulter lorsque des pods ne parviennent pas à démarrer.
- L'onglet **YAML** affiche le manifeste Kubernetes complet, y compris toutes les variables d'environnement injectées et les montages de volumes de secrets.

**GKE Services & Ingress :**
- Accédez à **Kubernetes Engine → Services & Ingress** et sélectionnez l'espace de noms Formbricks.
- Le Service Formbricks (de type `LoadBalancer`) affiche son IP externe. C'est l'IP à définir comme base `webapp_url` lors du premier déploiement.
- Si `enable_custom_domain = true`, une ressource Gateway apparaît ici avec l'état du certificat SSL associé.
- L'onglet **Backend health** (Intégrité du backend) sur l'Ingress/Gateway indique si l'équilibreur de charge considère que les pods Formbricks sont sains.

**HPA (Horizontal Pod Autoscaler) :**
- Accédez à **Kubernetes Engine → Workloads**, sélectionnez le déploiement Formbricks, puis consultez la section **Horizontal Pod Autoscaler**.
- Le nombre actuel de réplicas, l'utilisation cible du CPU et les événements de mise à l'échelle y sont visibles.
- Vous pouvez également accéder au cluster dans **Kubernetes Engine → Clusters** et utiliser Cloud Shell intégré : `kubectl get hpa -n formbricks-demo`.

**Secret Manager :**
- Accédez à **Security → Secret Manager** et filtrez par `formbricks`.
- Tous les secrets générés automatiquement apparaissent ici : `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `HUB_API_KEY`, `CUBEJS_API_SECRET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, et de manière conditionnelle `SMTP_PASSWORD` et `REDIS_URL`.
- Cliquez sur n'importe quel secret pour afficher son historique de versions, son horodatage de création et les charges de travail Kubernetes qui y font référence (sous **Usage**).

**Cloud SQL :**
- Accédez à **SQL** et sélectionnez l'instance PostgreSQL.
- L'onglet **Connections** (Connexions) affiche les connexions actives provenant des pods GKE. En cas de forte charge, le nombre de connexions est un indicateur clé de santé — les limites du pool de connexions de Prisma maintiennent généralement cette valeur basse.
- L'onglet **Operations** (Opérations) journalise la création de la base de données et de l'utilisateur par le job `db-init`.

**Cloud Storage :**
- Avec `enable_s3_storage = true` : accédez à **Cloud Storage → Buckets** et trouvez le bucket `uploads`.
- Les pièces jointes d'enquêtes téléchargées par les répondants sont stockées ici sous forme d'objets.
- L'onglet **Permissions** confirme que le compte de service HMAC dispose de `roles/storage.objectAdmin`.

**Cloud Build :**
- Accédez à **Cloud Build → History** (Historique) pour consulter l'historique de build de l'image Formbricks.
- Chaque journal de build affiche les étapes du Dockerfile, les arguments de build faisant référence à `application_version` et l'étape de push vers Artifact Registry.

---

## Exploring with gcloud {#exploring-with-gcloud}

Les commandes suivantes sont utiles pour les opérations quotidiennes. Remplacez `PROJECT_ID`, `REGION`, `CLUSTER_NAME`, `NAMESPACE`, `SERVICE_NAME` et `RESOURCE_PREFIX` par vos valeurs (consultez [App_GKE](App_GKE.md#finding-your-sites-names)).

**Obtenir les identifiants du cluster et définir le contexte de l'espace de noms :**
```bash
gcloud container clusters get-credentials CLUSTER_NAME \
  --region=REGION \
  --project=PROJECT_ID

kubectl config set-context --current --namespace=NAMESPACE
```

**Lister tous les pods et leur état :**
```bash
kubectl get pods -n NAMESPACE -o wide
```

**Décrire un pod Formbricks (affiche les événements, l'état des sondes, l'utilisation des ressources) :**
```bash
kubectl describe pod POD_NAME -n NAMESPACE
```

**Afficher en direct les journaux du conteneur Formbricks :**
```bash
kubectl logs -n NAMESPACE -l app=formbricks --follow --tail=100
```

**Vérifier l'état du HPA et l'historique de mise à l'échelle :**
```bash
kubectl get hpa -n NAMESPACE
kubectl describe hpa SERVICE_NAME -n NAMESPACE
```

**Confirmer que tous les secrets Formbricks sont montés dans le pod :**
```bash
kubectl exec -n NAMESPACE POD_NAME -- env | grep -E 'NEXTAUTH|ENCRYPTION|CRON|S3|REDIS|SMTP'
```

**Lister les secrets Secret Manager pour le déploiement Formbricks :**
```bash
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name~formbricks" \
  --format="table(name, replication.automatic, createTime)"
```

**Afficher la dernière version d'un secret (métadonnées uniquement) :**
```bash
gcloud secrets versions describe latest \
  --secret=secret-RESOURCE_PREFIX-formbricks-nextauth-secret \
  --project=PROJECT_ID
```

**Vérifier l'instance Cloud SQL PostgreSQL :**
```bash
gcloud sql instances describe SQL_INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name, state, databaseVersion, settings.tier)"

gcloud sql databases list \
  --instance=SQL_INSTANCE_NAME \
  --project=PROJECT_ID
```

**Vérifier l'IP externe de l'Ingress / Gateway GKE :**
```bash
kubectl get gateway -n NAMESPACE
kubectl get svc -n NAMESPACE SERVICE_NAME
```

**Vérifier le bucket GCS des téléchargements Formbricks :**
```bash
gcloud storage buckets list \
  --project=PROJECT_ID \
  --filter="name~formbricks" \
  --format="table(name, location, storageClass)"

gcloud storage ls gs://UPLOADS_BUCKET_NAME/ --long
```

**Afficher les événements au niveau du cluster GKE (utile en cas d'échecs de planification) :**
```bash
kubectl get events -n NAMESPACE --sort-by='.lastTimestamp' | tail -30
```

**Vérifier Memorystore Redis (si vous utilisez Memorystore pour Redis) :**
```bash
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"
```

**Relancer le job db-init :**

Le job est un `Job` terminé, pas un CronJob, créez donc une copie de celui-ci sous un nouveau nom (nécessite `jq`) :
```bash
kubectl get job SERVICE_NAME-db-init -n NAMESPACE -o json \
  | jq 'del(.metadata.uid,.metadata.resourceVersion,.metadata.creationTimestamp,.metadata.annotations,.metadata.labels,.spec.selector,.spec.template.metadata.labels,.status) | .metadata.name="db-init-manual"' \
  | kubectl create -f -
kubectl logs -n NAMESPACE job/db-init-manual -c db-init --follow
kubectl delete job db-init-manual -n NAMESPACE   # afterwards
```

**Afficher l'historique de build des images Cloud Build :**
```bash
gcloud builds list \
  --project=PROJECT_ID \
  --limit=10 \
  --format="table(id, status, createTime, duration)"
```

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne complète, faille de sécurité) — **Élevé** (service indisponible ou dégradation importante) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(requis)_ | **Critique** | Aucune valeur par défaut — le déploiement échoue immédiatement. |
| `webapp_url` | Défini après le premier deploy | **Élevé** | NextAuth.js génère des URI de redirection OAuth et des liens par e-mail faisant référence à la valeur de `webapp_url`. S'il est laissé vide après le premier deploy, l'authentification échoue pour tout fournisseur OAuth et les liens par e-mail pointent vers localhost. Récupérez l'IP externe depuis `kubectl get svc`, définissez `webapp_url` et relancez le déploiement. |
| `db_name` | `"formbricks"` | **Critique** | ment — modifier cette valeur recrée la base de données, détruisant toutes les définitions de questionnaires, les réponses et les données d'équipe. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"formbricks"` | **Critique** | ment — modifier cette valeur recrée l'utilisateur de la base de données et rompt toutes les références d'identifiants existantes. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `"POSTGRES_15"` | **Critique** | Le schéma Prisma de Formbricks cible PostgreSQL. Définir sur `MYSQL_8_0` ou `NONE` provoque l'échec de Formbricks au démarrage avec une erreur client Prisma. |
| `enable_redis` | `true` | **Élevé** | Redis est activé par défaut. Lorsque `redis_host = ""`, le module se replie sur l'IP du serveur NFS. Si `enable_nfs = false` et `redis_host` sont également vides, Formbricks échoue au démarrage. Avec `max_instance_count > 1`, Redis est obligatoire — sans lui, chaque pod maintient un cache isolé, entraînant une limitation du taux (rate limiting) et un comportement de réponse incohérents. |
| `session_affinity` | `"ClientIP"` | **Élevé** | Sans affinité de session, les requêtes du panneau d'administration Formbricks sont acheminées vers différents pods. Les caches de session en mémoire divergent, provoquant des échecs d'authentification intermittents et des déconnexions inattendues. Conservez `"ClientIP"` pour tous les déploiements Formbricks à réplicas multiples. |
| `enable_nfs` | `true` | Faible | Formbricks conserve ses fichiers dans le bucket `uploads` (`enable_s3_storage = true`), et non sur le disque partagé. |
| `memory_limit` | `"2Gi"` | **Élevé** | La valeur par défaut de base GKE `container_resources` n'est que de `"512Mi"`. Le runtime Next.js de Formbricks nécessite au moins 1 Gi ; le pool de connexions Prisma et la mise en cache des réponses sous un trafic de questionnaires actif nécessitent 2 Gi. Un sous-dimensionnement provoque des plantages OOM de Node.js. |
| `smtp_host` | `""` | **Élevé** | Sans SMTP, Formbricks ne peut pas envoyer d'invitations d'utilisateurs, de notifications de réponse aux questionnaires ou d'e-mails de connexion par lien magique. Configurez un fournisseur SMTP valide avant d'inviter des membres de l'équipe. |
| `min_instance_count` | `0` | **Moyen** | Le passage à zéro (scale-to-zero) entraîne des démarrages à froid de 15 à 20 secondes. Les répondants aux questionnaires visitant immédiatement après une période d'inactivité subissent ce délai. Définissez sur `1` pour les questionnaires de production soumis à des exigences de SLA. |
| `backup_retention_days` | `7` | **Moyen** | Sept jours sont insuffisants pour les déploiements de questionnaires actifs. Augmentez à 30 jours ou plus pour tout déploiement Formbricks en production collectant des données de réponse de questionnaires précieuses. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Critique** (spécifique à GKE) | Doit utiliser des suffixes binaires (`Gi`, `Mi`) lorsqu'il est défini. Les entiers bruts sont traités comme des octets par Kubernetes et bloquent complètement la planification de tous les pods. |
| `enable_pod_disruption_budget` | `true` | **Moyen** | Déjà activé. La désactivation permet à tous les pods d'être terminés simultanément lors des mises à niveau des nœuds GKE Autopilot, provoquant une panne de service complète. |
| `pdb_min_available` | `"1"` | **Moyen** | Avec un seul réplica, le PDB empêche toutes les perturbations volontaires jusqu'à ce que le pod soit replanifié. Utilisez au moins 2 réplicas en production pour permettre une maintenance par roulement. |
| `stateful_pvc_size` | `"10Gi"` | **Moyen** | Les téléversements de fichiers de questionnaires augmentent rapidement. `10Gi` est un minimum pour le développement. Provisionnez 50 à 100 Gi pour les déploiements de production actifs acceptant les pièces jointes. La taille du PVC peut être augmentée mais pas réduite sans migration de données. |
| `enable_cloud_armor` | `false` | **Moyen** | Sans Cloud Armor, le panneau d'administration Formbricks n'est protégé que par la propre authentification de Formbricks. Activez-le pour tout déploiement de production accessible publiquement. |

## Guides associés {#related-guides}

- [Lab pratique : Formbricks sur GKE Autopilot](../labs/Formbricks_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Formbricks sur Google Cloud Run](Formbricks_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune Formbricks](Formbricks_Common.md) — la configuration partagée par les deux cibles de déploiement.
