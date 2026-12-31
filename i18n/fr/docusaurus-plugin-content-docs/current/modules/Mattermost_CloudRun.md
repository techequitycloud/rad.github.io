---
title: "Mattermost sur Google Cloud Run"
description: "Référence de configuration pour déployer Mattermost sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Mattermost_CloudRun.md @ cd6b5825 sha256:051745ecac70 -->

# Mattermost sur Google Cloud Run {#mattermost-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Mattermost_CloudRun.png" alt="Mattermost on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce document fournit une référence complète pour le module `modules/Mattermost_CloudRun`. Il couvre l'architecture, l'IAM, les variables de configuration, les comportements spécifiques à Mattermost et les modes opératoires pour déployer Mattermost sur Google Cloud Run (v2).

---

## Ce que coûte Mattermost sur RAD, et comment cela se compare {#what-mattermost-costs-on-rad-and-how-that-compares}

**Mattermost sur le module Cloud Run de RAD coûte environ 170 $ par mois dans votre propre projet, un montant forfaitaire quel que soit le nombre d'utilisateurs.** RAD prélève 175 crédits une seule fois par déploiement dans votre propre projet (157,5 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. Mattermost se déploie également sur GKE Autopilot pour environ 150 $ par mois — consultez le [guide GKE](Mattermost_GKE.md) si vous avez besoin de l'exécuter sur cette infrastructure. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui réduit le coût mensuel à quelques dollars — consultez la section **Le mettre en pause gratuitement** ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 175 crédits (17,50 $ US au prix de la recharge) | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **170 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé par heure en crédits ; RAD publie **108 crédits par jour**, soit environ 3 240 par mois (environ 324 $ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 2x vCPU / 2 GiB (alwaysOn) | 100 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 170 US$** |

### Comment cela se compare {#how-it-compares}

- **Slack**, tarifé par utilisateur, coûte **7 £ par utilisateur et par mois sur son plan Pro** (70 £ par mois
  pour une équipe de dix) ou **14,40 £ par utilisateur et par mois sur Business+** (144 £ par mois pour dix), facturé
  mensuellement ; la facturation annuelle est moins chère. Les prix ont été lus sur slack.com depuis le Royaume-Uni.
- Le module Mattermost de RAD coûte un montant forfaitaire d'environ 170 $ par mois dans votre propre
  projet, **quel que soit l'effectif** — pour une équipe de dix personnes, c'est proche de Slack Pro, mais une
  équipe de cinquante personnes paie à Slack cinquante fois le tarif par utilisateur tandis que le coût d'infrastructure de RAD bouge
  à peine, et chaque message, fichier et export reste dans votre propre projet plutôt que sur la
  plateforme multi-tenant d'un fournisseur.
- Comparaison auto-gérée : l'empreinte de 2 vCPU de Mattermost est proche d'un GCP Compute
  Engine e2-standard-2 (~49 $ US/mois) pour la configuration plus petite, mais ensuite vous exécutez
  PostgreSQL, le stockage de fichiers, les correctifs de sécurité et la disponibilité vous-même.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Mattermost fonctionne dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui va
bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour
presque rien.** Cela convient bien mieux à Mattermost dont vous n'avez besoin qu'occasionnellement — évaluation, environnement de démonstration, charge de travail saisonnière ou intermittente — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve,
  récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il
  attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, aucune VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc coûter quelques dollars, et non pas les 324 $ par mois nécessaires pour le maintenir en fonctionnement.**
  Déployez Mattermost, utilisez-le pendant un moment, puis supprimez le projet. Restaurez-le la prochaine fois que vous en aurez besoin,
  confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que le temps pendant lequel il a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'évaluation conviennent). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Mattermost et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou vers un bucket hors du projet) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'inremplaçable, cela n'a pas d'importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, la méthode pour cesser de payer consiste à supprimer le déploiement et à le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) — 175 crédits (17,50 $) au total. La suppression ne fait réaliser des économies
  que si Mattermost serait resté inactif assez longtemps pour que cette économie dépasse le coût de redéploiement
  par rapport à son coût d'exécution propre — soit environ **4 jours ou plus**, que ce soit dans votre propre projet
  (environ 5,68 $ par jour) ou dans un projet géré par RAD (108 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour Mattermost, il s'agit de la base de données et de la VM de fichier/cache partagée. Elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour
  une classe. Chaque participant obtient l'application dans son propre projet
  Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation
  définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit
  chaque participant paie la sienne. Tout est supprimé à la fin de la session
  et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.


**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle ; [Slack](https://slack.com/pricing). Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble du module {#1-module-overview}

Mattermost est une plateforme open source d'échange et de collaboration d'équipe auto-hégeable — une alternative sécurisée à Slack offrant des canaux persistants, des messages directs, le partage de fichiers, des intégrations, des bots, des commandes slash et des fonctionnalités de sécurité d'entreprise. `Mattermost CloudRun` est un **module wrapper** construit par-dessus `App CloudRun`. Il utilise `App CloudRun` pour le provisionnement de l'infrastructure GCP et injecte la configuration de l'application spécifique à Mattermost, l'initialisation de la base de données et le stockage via `Mattermost Common`.

**Capacités clés :**
*   **Calcul (Compute)** : Cloud Run v2 (Gen2), conteneur Mattermost personnalisé, 2 vCPU / 2 Gi par défaut. Le nombre minimal d'instances est défini à 1 par défaut — Mattermost maintient des connexions WebSocket persistantes pour la messagerie en temps réel, ce qui rend la mise à l'échelle à zéro (scale-to-zero) inadaptée à la plupart des déploiements.
*   **Persistance des données** : Cloud SQL **PostgreSQL 15**. Le volume NFS partagé est monté sur `/mattermost/data` par défaut (`enable_nfs = true`), de sorte que les fichiers importés et les pièces jointes survivent aux redémarrages et aux nouvelles révisions.
*   **Sécurité** : hérite de Cloud Armor WAF, d'IAP, de Binary Authorization et des contrôles de service VPC (VPC Service Controls) de `App CloudRun`. Mattermost génère ses propres clés de signature internes lors du premier démarrage et les stocke dans la base de données — le seul secret généré par ce module est le mot de passe du premier administrateur.
*   **Mise en cache** : dans la mémoire propre du serveur. `enable_redis` n'a aucun effet : Mattermost n'accepte un cache Redis qu'avec une licence incluant le clustering. Exécutez une seule instance.
*   **Éditions** : Team Edition (gratuite, par défaut) ou Enterprise Edition (licence payante requise). Contrôlé par la variable `edition`.
*   **Messagerie en temps réel** : Mattermost maintient des connexions WebSocket pour la livraison des messages en temps réel. Le délai d'attente des requêtes de 60 minutes de Cloud Run signifie que `timeout_seconds` doit être défini sur `3600` pour les déploiements intensifs en WebSockets. Pour les charges de travail de production nécessitant des connexions persistantes de longue durée, envisagez `Mattermost GKE`.

**Identité du projet et de l'application**

| Variable | Groupe | Type | Valeur par défaut | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | ID du projet GCP. **Obligatoire.** |
| `tenant_id` | 1 | `string` | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 1 | `list(string)` | `[]` | Destinataires des e-mails pour l'accès IAM et les alertes de surveillance. |
| `resource_labels` | 1 | `map(string)` | `{}` | Libellés appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `string` | `'mattermost'` | Nom de ressource de base. Ne pas modifier après le déploiement initial. |
| `display_name` | 3 | `string` | `'Mattermost'` | Nom lisible affiché dans l'interface utilisateur de la plateforme. |
| `description` | 3 | `string` | `'Mattermost - Open-source team messaging and collaboration'` | Description du service Cloud Run. |
| `application_version` | 3 | `string` | `'9.11.2'` | Tag de version de l'image Mattermost. À incrémenter pour déployer une nouvelle release. |

**Architecture du wrapper :** `Mattermost CloudRun` appelle `Mattermost Common` pour construire un objet `application_config` contenant les variables d'environnement spécifiques à Mattermost, la configuration des sondes, ainsi que les définitions de job `db-init` et `create-admin`. `module_storage_buckets` transporte tout compartiment de données GCS configuré pour le montage FUSE. `scripts_dir` est résolu vers le répertoire de scripts `Mattermost Common` au moment de l'apply.

---

## 2. IAM et contrôle d'accès {#2-iam--access-control}

`Mattermost_CloudRun` délègue tout le provisionnement IAM à `App_CloudRun`. Les ensembles de rôles du compte de service Cloud Run, du compte de service Cloud Build, de l'agent de service IAP et de la rotation des mots de passe sont identiques à ceux de `App_CloudRun`.

**Un secret généré :** `Mattermost Common` génère le premier mot de passe de l'utilisateur `admin` (sortie `admin_password_secret`). Il ne génère pas de secrets d'application tels qu'un `SECRET_KEY`. Mattermost génère ses propres clés de signature internes au premier démarrage et les stocke dans PostgreSQL. Les secrets `DB_PASSWORD` et `ROOT_PASSWORD` sont provisionnés automatiquement par `App CloudRun` et consommés par le job `db-init`.

**Identité d'initialisation de la base de données :** Le Cloud Run Job `db-init` s'exécute sous le compte de service Cloud Run (SA). Il se connecte à Cloud SQL PostgreSQL via le socket Unix Auth Proxy, en utilisant `DB_HOST`, `DB_USER` et le secret `DB_PASSWORD` provenant de Secret Manager.

**Délai de propagation IAM de 120 secondes :** Hérité de `App CloudRun` — le service Mattermost n'est déployé qu'à l'issue de ce délai, ce qui évite les échecs de lecture de secrets au premier démarrage d'une révision.

---

## 3. Configuration du service principal {#3-core-service-configuration}

### A. Calcul (Cloud Run) {#a-compute-cloud-run}

Mattermost est une application en Go qui consomme peu de ressources au démarrage, mais qui bénéficie d'une allocation CPU constante pour la gestion des connexions WebSocket et la distribution des messages. `Mattermost CloudRun` expose `cpu_limit` et `memory_limit` en tant que variables de premier niveau.

**Le nombre minimal d'instances est défini par défaut à 1** (`min_instance_count = 1`). Cela évite les démarrages à froid (scale-to-zero) qui interrompraient les connexions WebSocket actives. Pour les environnements de développement ou sensibles aux coûts, `min_instance_count = 0` est pris en charge, mais entraînera la déconnexion des sessions utilisateur lorsque l'instance passera à l'échelle inférieure.

Le **Startup CPU Boost** est toujours activé (codé en dur dans `App CloudRun`).

**Image conteneur :** `container_image_source` utilise par défaut `'custom'`, ce signifie que Cloud Build compile une image personnalisée en utilisant le Dockerfile de `Mattermost Common` (basé sur l'image officielle `mattermost/mattermost-team-edition` ou `mattermost/mattermost-enterprise-edition`, selon `edition`). Définissez `container_image_source = 'prebuilt'` et `container_image` sur un URI d'image pour ignorer l'étape de build.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement uniquement d'infrastructure (SQL, stockage, secrets). |
| `container_image_source` | 4 | `'custom'` | `'custom'` effectue le build via Cloud Build. `'prebuilt'` déploie un URI d'image existant. |
| `container_image` | 4 | `""` | Remplace l'URI de l'image. Laissez vide pour que Cloud Build gère l'image. |
| `cpu_limit` | 4 | `'2000m'` | CPU par instance. 2 vCPU recommandés pour Mattermost. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par instance. 2 Gi est le minimum ; augmentez cette valeur pour les grandes équipes. |
| `cpu_always_allocated` | 4 | `true` | CPU alloué en tout temps (facturation basée sur l'instance). Maintenu à `true` : les connexions WebSocket en temps réel nécessitent une instance sans limitation de débit (à associer avec `min_instance_count >= 1`). |
| `container_resources` | 4 | `null` | Lorsqu'elle est définie, remplace `cpu_limit` et `memory_limit`. |
| `min_instance_count` | 4 | `1` | Conserver à `1` en production pour éviter les interruptions des WebSockets. |
| `max_instance_count` | 4 | `1` | Plafond de coût pour l'auto-scaling. |
| `container_port` | 4 | `8065` | Port HTTP natif de Mattermost. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages de volume GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Durée maximale des requêtes. Définir sur `3600` pour les déploiements intensifs en WebSockets. |
| `enable_cloudsql_volume` | 4 | `true` | Injecte le sidecar Cloud SQL Auth Proxy. Définir `false` pour TCP. |
| `container_protocol` | 4 | `'http1'` | `'http1'` ou `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Met en miroir l'image Mattermost dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic canary/bleu-vert basée sur un pourcentage. |
| `max_revisions_to_retain` | 4 | `7` | Nombre maximal de révisions Cloud Run à conserver. Définissez `0` pour désactiver. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |

**Différences par rapport aux valeurs par défaut de `App CloudRun` :**

| Variable | `App CloudRun` | `Mattermost CloudRun` | Raison |
|---|---|---|---|
| `container_port` | `8080` | `8065` | Port natif de Mattermost. |
| `cpu_limit` | `'1000m'` | `'2000m'` | Mattermost gère les connexions WebSocket simultanées et l'indexation des messages. |
| `memory_limit` | `'512Mi'` | `'2Gi'` | Mattermost met en cache les canaux, les utilisateurs et les sessions en mémoire. |
| `min_instance_count` | `0` | `1` | La réduction à zéro (scale-to-zero) interrompt les connexions WebSocket actives des utilisateurs. |
| `cpu_always_allocated` | `false` | `true` | La distribution des WebSockets en temps réel ne doit pas subir de limitation CPU entre les requêtes. |

### B. Base de données (Cloud SQL — PostgreSQL 15) {#b-database-cloud-sql--postgresql-15}

Mattermost nécessite **PostgreSQL 13 ou une version ultérieure** — PostgreSQL 15 est la valeur par défaut. Mattermost exécute ses propres migrations de schéma au démarrage ; aucune configuration manuelle de schéma de base de données n'est requise en dehors de la création de la base de données et de l'utilisateur (gérée par le job `db-init`).

Le module utilise les variables abrégées `db_name` et `db_user` qui se propagent via `Mattermost Common` dans la configuration de l'application.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `database_type` | 12 | `'POSTGRES_15'` | Moteur de base de données Cloud SQL. Ne pas modifier (doit rester sur PostgreSQL). |
| `db_name` | 12 | `'mattermost'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | 12 | `'mattermost'` | Utilisateur applicatif PostgreSQL. Mot de passe généré automatiquement et stocké dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe auto-généré. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée du mot de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |

### C. Stockage (NFS) {#c-storage-nfs}

Mattermost stocke les fichiers importés, les pièces jointes et les données de plugins sous `/mattermost/data`. Sans stockage persistant, tous les fichiers importés par les utilisateurs sont perdus lors d'un redémarrage de conteneur ou du déploiement d'une nouvelle révision.

**Par défaut, le volume NFS partagé est monté sur `/mattermost/data`** (`enable_nfs = true`, `nfs_mount_path = "/mattermost/data"`), qui est l'emplacement vers lequel pointe `MM_FILESETTINGS_DIRECTORY` — ainsi, les fichiers importés sont persistants sans configuration supplémentaire. Monter un bucket GCS à cet endroit avec `gcs_volumes` n'est qu'une alternative si vous désactivez NFS ; ne montez pas les deux sur le même chemin.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_nfs` | 11 | `true` | Monte le volume NFS partagé sur `nfs_mount_path`, là où Mattermost conserve les fichiers importés. Laissez cette option activée sauf si vous y montez un autre stockage persistant. |
| `nfs_mount_path` | 11 | `'/mattermost/data'` | Chemin du conteneur où le NFS est monté. |
| `nfs_instance_name` | 11 | `""` | Nom de la VM GCE NFS existante. Laisser vide pour la découverte automatique. |
| `nfs_instance_base_name` | 11 | `'app-nfs'` | Nom de base de la VM GCE NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `create_cloud_storage` | 11 | `true` | Définissez `false` pour ignorer la création du bucket GCS. |
| `storage_buckets` | 11 | `[]` | Buckets GCS supplémentaires à provisionner. |
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse. Chaque entrée : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. Nécessaire uniquement sur `/mattermost/data` si NFS est désactivé. |
| `manage_storage_kms_iam` | 11 | `false` | Crée une clé CMEK KMS et active CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |

**Alternative (NFS désactivé) : un volume GCS FUSE pour le stockage de fichiers de Mattermost :**

```hcl
gcs_volumes = [
  {
    name        = "mattermost-data"
    bucket_name = "my-project-mattermost-data"
    mount_path  = "/mattermost/data"
    readonly    = false
    mount_options = [
      "implicit-dirs",
      "stat-cache-ttl=60s",
      "type-cache-ttl=60s"
    ]
  }
]
```

### D. Réseau {#d-networking}

Cloud Run utilise l'accès VPC direct (Direct VPC Egress) pour atteindre l'IP privée de Cloud SQL. Le sidecar Auth Proxy (`enable_cloudsql_volume = true`) gère la connexion à la base de données via un socket Unix.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `ingress_settings` | 5 | `'all'` | `'all'` — internet public ; `'internal'` — VPC uniquement ; `'internal-and-cloud-load-balancing'` — force le trafic via l'équilibreur de charge HTTPS. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` achemine uniquement le trafic RFC 1918 via VPC. `'ALL_TRAFFIC'` achemine tout le trafic sortant via VPC. |

### E. Initialisation et amorçage {#e-initialization--bootstrap}

Un job Cloud Run `db-init` est provisionné automatiquement par `Mattermost Common`. Il utilise une image basée sur `postgres` et exécute `Mattermost_Common/scripts/db-init.sh`, qui réalise les opérations idempotentes suivantes :

1. Se connecte à Cloud SQL PostgreSQL via le socket Unix du proxy d'authentification.
2. Crée la base de données `mattermost` si elle n'existe pas.
3. Crée l'utilisateur `mattermost` avec le mot de passe provenant de Secret Manager.
4. Accorde à l'utilisateur tous les privilèges sur la base de données.

Mattermost exécute ensuite ses propres migrations de schéma lors du premier démarrage — aucune configuration manuelle du schéma n'est requise.

Un second job, `create-admin`, s'exécute ensuite avant que le site ne soit créé ou mis à jour, afin qu'aucun visiteur ne puisse s'approprier le site.

- **Premier administrateur.** Connectez-vous en tant que `admin` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. Un site qui
  possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y repérer les comptes que vous ne connaissez pas.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). `Mattermost Common` fournit les jobs par défaut `db-init` et `create-admin`. Les jobs que vous ajoutez s'exécutent en même temps que ceux intégrés ; un job portant le même nom remplace le job intégré. Chaque entrée : `name`, `description`, `image`, `command`, `args`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `execution_mode`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `script_path`. |
| `cron_jobs` | 13 | `[]` | Jobs Cloud Run récurrents déclenchés par Cloud Scheduler. Chaque entrée : `name`, `schedule`, `image`, `command`, `args`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `parallelism`, `mount_nfs`, `mount_gcs_volumes`, `script_path`, `paused`. |

---

## 4. Sécurité avancée {#4-advanced-security}

### A. Cloud Armor WAF {#a-cloud-armor-waf}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global avec une politique Cloud Armor WAF (OWASP Top 10, DDoS adaptatif, limitation de débit de 500 requêtes/min) est provisionné devant Cloud Run.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_armor` | 10 | `false` | Provisionne un équilibreur de charge HTTPS global + Cloud Armor WAF. Requis pour les domaines personnalisés, le CDN et la protection DDoS. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF (par exemple, VPN de bureau, adresses IP de sortie CI/CD). |

### B. Proxy conscient de l'identité (IAP) {#b-identity-aware-proxy-iap}

Lorsque `enable_iap = true`, l'intégration IAP native de Cloud Run est activée sur le service. L'authentification par identité Google est requise avant que les requêtes n'atteignent Mattermost. Utile pour les déploiements strictement internes où les utilisateurs doivent s'authentifier avec le compte Google Workspace de leur organisation avant d'atteindre la page de connexion de Mattermost.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_iap` | 5 | `false` | Active IAP nativement sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/comptes de service autorisés à accéder via IAP. Format : `'user:email'` ou `'serviceAccount:sa@...'`. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups autorisés à accéder via IAP. Format : `'group:name@example.com'`. |

> Les personnes que vous autorisez n'accèdent qu'à cette application. Lors d'une mise à niveau depuis la version 11 ou antérieure, mettez à jour simultanément toutes les applications Cloud Run utilisant l'IAP dans le projet, sous peine de bloquer temporairement l'accès aux autres. Plus d'informations dans [App_CloudRun](./App_CloudRun.md#group-15--identity-aware-proxy).

### C. Autorisation binaire {#c-binary-authorization}

Avec `enable_binary_authorization = true`, l'image est signée et Cloud Run vérifie les images par rapport à la politique du projet. Avec la politique par défaut (`ALWAYS_ALLOW`), cela ne bloque rien.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_binary_authorization` | 8 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestation. La politique s'applique à l'ensemble du projet et se configure dans `Services_GCP` (`binauthz_evaluation_mode`). |

### D. Contrôles de service VPC {#d-vpc-service-controls}

Lorsque `enable_vpc_sc = true`, tous les appels d'API GCP de ce module sont liés à un périmètre VPC-SC existant.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_vpc_sc` | 22 | `false` | Enregistre les appels d'API du module dans le périmètre VPC-SC du projet. Un périmètre doit déjà exister avant l'activation. |

### E. Intégration de Secret Manager {#e-secret-manager-integration}

Les secrets de l'application Mattermost sont stockés dans Secret Manager et injectés de manière native par Cloud Run au démarrage de la révision — aucun texte en clair n'est jamais écrit dans l'état. Des secrets définis par l'utilisateur peuvent être ajoutés via `secret_environment_variables`.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Mappage du nom de la variable d'environnement → ID du secret Secret Manager. Résolu à l'exécution. |
| `explicit_secret_values` | 6 | `{}` | Valeurs sensibles brutes écrites dans Secret Manager lors du déploiement. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence des notifications de rotation de Secret Manager. Valeur par défaut : 30 jours. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret avant que les ressources dépendantes ne continuent. |

---

## 5. Trafic et entrée {#5-traffic--ingress}

### A. Équilibreur de charge HTTPS {#a-https-load-balancer}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global soutenu par un NEG sans serveur est provisionné. Le trafic circule : Internet → Cloud Armor → Équilibreur de charge HTTPS global → NEG sans serveur → Cloud Run.

Le paramètre `ingress_settings = 'internal-and-cloud-load-balancing'` force tout le trafic Mattermost à passer par l'équilibreur de charge (LB), empêchant l'accès direct par URL `*.run.app`.

### B. Cloud CDN {#b-cloud-cdn}

Lorsque `enable_cdn = true` (nécessite `enable_cloud_armor = true`), Cloud CDN est attaché au backend de l'équilibreur de charge HTTPS.

**Considération concernant Mattermost :** Mattermost dessert un mélange de trafic API en temps réel (WebSocket, REST) et de ressources statiques (bundles JavaScript, CSS, fichiers de plugins). Cloud CDN est adapté à la diffusion de ressources statiques, mais ne doit pas mettre en cache les réponses d'API ou les mises à niveau WebSocket. Mattermost définit les en-têtes `Cache-Control` appropriés sur ses ressources statiques, de sorte que le CDN peut être activé en toute sécurité pour la mise en cache en périphérie (edge caching) du bundle de l'application.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. N'est efficace que lorsque `enable_cloud_armor = true`. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez `0` pour désactiver. |
| `delete_untagged_images` | 10 | `true` | Supprime automatiquement les images non taguées d'Artifact Registry. |
| `image_retention_days` | 10 | `30` | Jours après lesquels les images sont éligibles à la suppression. Définissez `0` pour désactiver la suppression basée sur l'âge. |

### C. Domaines personnalisés {#c-custom-domains}

Les domaines personnalisés sont attachés à l'équilibreur de charge HTTPS global via `application_domains`. Les certificats SSL gérés par Google sont provisionnés automatiquement. Le DNS doit pointer vers l'adresse IP de l'équilibreur de charge après l'apply.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `application_domains` | 10 | `[]` | Noms de domaines personnalisés. Certificats SSL gérés par Google provisionnés par domaine. |

Après le premier apply, récupérez l'IP du LB et créez un enregistrement `A`. Le provisionnement du certificat SSL prend 10 à 30 minutes après la propagation DNS. Définissez ensuite `site_url` sur le domaine personnalisé pour que Mattermost génère des liens d'invitation et des URL de webhook corrects.

---

## 6. CI/CD et livraison {#6-cicd--delivery}

### A. Déclencheurs Cloud Build {#a-cloud-build-triggers}

Lorsque `enable_cicd_trigger = true`, une connexion GitHub Cloud Build et un déclencheur (trigger) de push sont provisionnés. Le déclencheur compile et déploie une image Mattermost personnalisée lors d'un push de code sur la branche configurée.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cicd_trigger` | 8 | `false` | Provisionne un déclencheur GitHub Cloud Build. Nécessite `github_repository_url` et des identifiants. |
| `github_repository_url` | 8 | `""` | URL HTTPS complète du dépôt GitHub. |
| `github_token` | 8 | `""` | PAT GitHub (`repo`, étendues `admin:repo_hook`). Requis lors du premier apply. Sensible. |
| `github_app_installation_id` | 8 | `""` | ID d'installation de l'application GitHub (préféré pour les dépôts d'organisation). |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Configuration avancée du déclencheur : `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `substitutions`. |

### B. Pipeline Cloud Deploy {#b-cloud-deploy-pipeline}

Lorsque `enable_cloud_deploy = true` (nécessite `enable_cicd_trigger = true`), le pipeline CI/CD est mis à niveau vers un pipeline de livraison Cloud Deploy géré avec des étapes de promotion séquentielles.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_deploy` | 8 | `false` | Provisionne un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger = true`. Chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : le contenu actuel du site reste là où il est et n'est pas copié. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Étapes de promotion ordonnées. Chaque : `name`, `target_name`, `service_name`, `require_approval`, `auto_promote`. |

---

## 7. Fiabilité et planification {#7-reliability--scheduling}

### A. Mise à l'échelle et concurrence {#a-scaling--concurrency}

`min_instance_count` a pour valeur par défaut `1` — Mattermost maintient des connexions WebSocket actives pour la messagerie en temps réel, et la mise à l'échelle à zéro (scale-to-zero) déconnecterait tous les utilisateurs actifs. `max_instance_count` a pour valeur par défaut `1` : Mattermost Team Edition ne dispose pas de clustering haute disponibilité (fonctionnalité Enterprise), de sorte qu'une seconde instance ne partage pas l'état des WebSockets, des sessions ou du cache — les clients situés sur des instances différentes cessent de voir les messages des autres en temps réel. N'augmentez cette valeur qu'avec une licence Enterprise et un clustering configuré.

### B. Répartition du trafic {#b-traffic-splitting}

La répartition du trafic est prise en charge pour les déploiements canary.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `traffic_split` | 4 | `[]` | Allocation de trafic basée sur un pourcentage entre les révisions nommées. Toutes les entrées doivent totaliser 100. Vide envoie 100 % à la dernière révision. |

### C. Sondes de santé et surveillance de la disponibilité {#c-health-probes--uptime-monitoring}

Mattermost expose un point de terminaison de santé dédié à l'adresse `/api/v4/system/ping` qui renvoie `HTTP 200` lorsque l'application est entièrement initialisée et connectée à la base de données. Les sondes de santé ciblent ce point de terminaison.

Mattermost effectue des migrations de schéma lors du premier démarrage. La sonde de démarrage (startup probe) laisse suffisamment de temps pour que la migration se termine avant que le trafic ne soit dirigé vers la nouvelle révision.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `startup_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=60, period_seconds=15, failure_threshold=30 }` | Sonde de démarrage. Le conteneur ne reçoit aucun trafic tant qu'elle n'a pas réussi. |
| `liveness_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=60, timeout_seconds=5, period_seconds=30, failure_threshold=3 }` | Sonde de vivacité. Le conteneur est redémarré après `failure_threshold` échecs consécutifs. |
| `startup_probe_config` | 14 | `{ enabled=true, path="/", initial_delay_seconds=60 }` | **Sans effet pour Mattermost.** `App_CloudRun` l'associe uniquement à son propre préréglage interne de secours/échantillon `cloudrunapp` inutilisé (`cloudrunapp.tf`) — il n'atteint jamais le service Mattermost déployé. |
| `health_check_config` | 14 | `{ enabled=true, path="/", initial_delay_seconds=60 }` | **Sans effet pour Mattermost**, de même que `startup_probe_config` ci-dessus. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring (désactivé par défaut). Lorsqu'il est activé, des alertes notifient `support_users` si inaccessible. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte métrique Cloud Monitoring. |

**Remarque sur le chemin des sondes :** Les sondes réellement déployées proviennent exclusivement de `startup_probe`/`liveness_probe` (transférées vers `Mattermost_Common`, puis dans `App_CloudRun` via `local.selected_module.startup_probe`/`.liveness_probe`) — celles-ci ont pour valeur par défaut `path = "/"` dans le module Cloud Run, tandis que la variante GKE utilise par défaut `/api/v4/system/ping`. Pour un signalement de santé plus précis dans Cloud Run, remplacez `path` de `startup_probe`/`liveness_probe` par `/api/v4/system/ping`. `startup_probe_config`/`health_check_config` constituent une paire de variables distincte et sans effet (voir le tableau ci-dessus) — les modifier n'a aucun impact sur les sondes déployées de Mattermost, inutile donc de vous en préoccuper.

### D. Rotation automatique des mots de passe {#d-auto-password-rotation}

Lorsque `enable_auto_password_rotation = true`, un pipeline de rotation de mot de passe sans interruption est provisionné :

1. Secret Manager émet une notification de rotation à chaque intervalle `secret_rotation_period`.
2. Eventarc déclenche un job de rotation Cloud Run.
3. Le job génère un nouveau mot de passe, met à jour l'utilisateur Cloud SQL et écrit une nouvelle version de secret.
4. Après `rotation_propagation_delay_sec` secondes, le job redémarre le service Mattermost.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 12 | `false` | Active la rotation automatique des mots de passe. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après l'écriture du nouveau secret avant de redémarrer. |

---

## 8. Intégrations {#8-integrations}

### A. Paramètres de l'application Mattermost {#a-mattermost-application-settings}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `site_url` | 20 | `""` | L'URL publique où Mattermost est accessible. Définit `MM_SERVICESETTINGS_SITEURL`. Si laissé vide, elle est déduite au démarrage à partir de l'URL du service Cloud Run ; définissez-la pour un domaine personnalisé (par ex., `'https://chat.example.com'`). |
| `edition` | 20 | `'team'` | `'team'` (gratuit) ou `'enterprise'` (payant — nécessite une clé de licence définie via `environment_variables`). Détermine quelle image de conteneur Mattermost est sélectionnée. |

**URL du site (Site URL).** Mattermost utilise SiteURL pour les liens d'invitation, les e-mails et les callbacks OAuth. Lorsque `site_url` est vide, le point d'entrée la définit au démarrage à partir de l'URL du service Cloud Run ; définissez explicitement `site_url` lorsque vous hébergez Mattermost sur un domaine personnalisé.

### B. Variables d'environnement {#b-environment-variables}

Mattermost se configure entièrement via des variables d'environnement utilisant le préfixe `MM_`. La variable `environment_variables` accepte n'importe quelle clé de configuration Mattermost :

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `environment_variables` | 6 | `{}` | Variables d'environnement en texte clair. À utiliser pour la configuration de Mattermost telle que l'e-mail, les plugins et les paramètres de service. |

Variables de configuration Mattermost courantes injectées automatiquement par `Mattermost Common` :

| Variable d'environnement | Valeur | Rôle |
|---|---|---|
| `MM_SERVICESETTINGS_LISTENADDRESS` | `:8065` | Adresse de liaison pour le serveur HTTP Mattermost. |
| `MM_METRICSSETTINGS_LISTENADDRESS` | `:8067` | Point de terminaison des métriques Prometheus. |
| `MM_FILESETTINGS_DRIVERTYPE` | `local` | Type de stockage de fichiers — fichiers locaux sous le répertoire monté. |
| `MM_FILESETTINGS_DIRECTORY` | `/mattermost/data/` | Chemin de stockage des fichiers — correspond au point de montage GCS FUSE ou NFS. |
| `MM_LOGSETTINGS_CONSOLELEVEL` | `INFO` | Niveau de journalisation envoyé vers stdout (capturé par Cloud Logging). |
| `MM_LOGSETTINGS_ENABLEFILE` | `false` | Journalisation basée sur les fichiers désactivée — Cloud Run capture stdout dans Cloud Logging. |
| `MM_SERVICESETTINGS_TRUSTEDPROXYIPHEADER` | `X-Forwarded-For` | Permet l'extraction correcte de l'IP client à partir de Cloud Run et des en-têtes de proxy du répartiteur de charge (load balancer). |
| `MM_EMAILSETTINGS_ENABLEEMAILBATCHING` | `false` | Désactivé pour la compatibilité avec la mise à l'échelle à zéro (scale-to-zero) de Cloud Run. Le traitement des e-mails par lots nécessite des files d'attente persistantes en mémoire. |
| `MM_CACHEBACKEND` | `redis` ou `memory` | Non lu par Mattermost ; sans effet. |
| `MM_REDIS_ADDRESS` | Redis host:port | Non lu par Mattermost ; sans effet. |

### C. Cache Redis {#c-redis-cache}

**Les paramètres Redis sont sans effet.** Mattermost n'accepte un cache Redis qu'avec une licence incluant le clustering et ne démarre pas sans, de sorte que le module ne l'active pas. Les sessions de connexion sont conservées dans la base de données, et non dans Redis. Laissez `enable_redis = false` et exécutez une seule instance ; plusieurs instances nécessitent Mattermost Enterprise avec une licence de clustering.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_redis` | 21 | `false` | Sans effet. Mattermost n'accepte un cache Redis qu'avec une licence incluant le clustering et ne démarre pas sans, de sorte que le module ne l'active pas. Les sessions de connexion sont conservées dans la base de données, et non dans Redis. |
| `redis_host` | 21 | `""` | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS lorsque `enable_redis = true`. Remplacez par une instance Memorystore pour la production. |
| `redis_port` | 21 | `'6379'` | Port TCP du serveur Redis (chaîne). |
| `redis_auth` | 21 | `""` | Mot de passe d'authentification Redis. Laissez vide si l'authentification n'est pas requise. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform. |

### D. Métriques {#d-metrics}

Mattermost expose des métriques au format Prometheus sur le port 8067 (`/metrics`). Activez les métriques dans la console système Mattermost sous **Environment → Performance Monitoring**, puis intégrez-les à Google Cloud Monitoring via un point de terminaison d'écriture distante Prometheus (remote write) ou un agent de scraping s'exécutant dans le même VPC.

### E. Importation de sauvegarde et restauration {#e-backup-import--recovery}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression Cron (UTC) pour les sauvegardes quotidiennes automatisées. |
| `backup_retention_days` | 7 | `7` | Jours de rétention des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration ponctuelle lors d'un apply. Définissez `false` après une importation réussie. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (nom de fichier du bucket GCS) ou `'gdrive'` (ID de fichier Drive). |
| `backup_file` | 7 | `'backup.sql'` | Nom de fichier de la sauvegarde dans le bucket GCS de sauvegardes géré par le module. |
| `backup_format` | 7 | `'sql'` | Format de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |

### F. Observabilité et alertes {#f-observability--alerting}

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Test de disponibilité (uptime check) : `enabled`, `path`, `check_interval`, `timeout`. Désactivé par défaut. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte sur les métriques. Chacune : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`. |
| `support_users` | 1 | `[]` | Adresses e-mail notifiées par les déclencheurs de tests de disponibilité et de politiques d'alerte. |

---

## 9. Exploration avec la console GCP {#9-exploring-with-the-gcp-console}

Après un déploiement réussi, la console Google Cloud est l'outil principal pour inspecter le déploiement Mattermost en direct.

**Service Cloud Run**
Accédez à **Cloud Run** dans la console Google Cloud et sélectionnez le service Mattermost (nommé `mattermost<tenant><id>` par défaut, par ex. `mattermostdemo1a2b3c4d`). Depuis la page du service, vous pouvez :
- Afficher l'URL du service pour accéder au client web Mattermost.
- Inspecter les révisions actives et leurs pourcentages d'attribution du trafic.
- Examiner la configuration du conteneur, y compris les variables d'environnement, les volumes montés et les limites de ressources.
- Consulter l'onglet **Logs** pour diffuser en continu les logs de l'application Mattermost — toute la sortie `stdout` est capturée par Cloud Logging.
- Surveiller les **Metrics** (métriques) concernant le nombre de requêtes, la latence (p50, p95, p99), le nombre d'instances de conteneur, l'utilisation de la mémoire et la latence de démarrage.
- Afficher **Revisions** (révisions) pour consulter l'historique des déploiements, les pondérations de trafic actuelles et les tags de révision actifs.

**Cloud SQL**
Accédez à **SQL** et sélectionnez l'instance PostgreSQL 15. Vérifications utiles :
- Onglet **Connections** (connexions) : nombre de connexions actives depuis le service Cloud Run (via l'Auth Proxy).
- **Operations & logs** : activité récente de création de base de données (CREATE DATABASE), d'attribution de privilèges utilisateur et de migration.
- Onglet **Databases** (bases de données) : vérifiez que la base de données `mattermost` existe après le premier déploiement.
- Onglet **Users** (utilisateurs) : confirmez que l'utilisateur `mattermost` a été créé par le job `db-init`.
- **Backups** (sauvegardes) : sauvegardes automatisées et à la demande. Effectuez une vérification croisée avec la variable `backup_schedule`.

**Cloud Storage**
Si vous avez remplacé le stockage NFS par un bucket `gcs_volumes` situé à `/mattermost/data`, accédez à **Cloud Storage** et sélectionnez le bucket. (Avec le montage NFS par défaut, la même arborescence se trouve sur le partage NFS.) Mattermost crée cette structure de répertoires sous le point de montage :
- `teams/` — icônes d'équipe et pièces jointes.
- `users/` — photos de profil.
- `plugins/` — fichiers de données des plugins.
Les opérations sur les fichiers dans le bucket reflètent les chargements et les pièces jointes effectués par les utilisateurs de Mattermost.

**Secret Manager**
Accédez à **Secret Manager** et filtrez par les libellés de ressources du déploiement. Les secrets créés pour Mattermost incluent :
- `DB_PASSWORD` — le mot de passe de l'utilisateur applicatif PostgreSQL.
- `ROOT_PASSWORD` — le mot de passe root/superutilisateur PostgreSQL utilisé par le job `db-init`.
- Le mot de passe du premier administrateur (le nom se termine par `-admin-password` ; sortie `admin_password_secret`).
Cliquez sur un secret pour afficher ses versions, son historique d'accès et sa configuration de rotation.

**Cloud Build**
Accédez à **Cloud Build → History** (historique) pour inspecter les logs de build des images. Chaque déploiement crée un build qui compile l'image personnalisée Mattermost (quand `container_image_source = 'custom'`). Les logs de build affichent les étapes de build Docker, le comportement de mise en cache des couches et l'envoi (push) vers Artifact Registry.

**Artifact Registry**
Accédez à **Artifact Registry** et recherchez le dépôt du projet. L'image Mattermost y est stockée après chaque execution de Cloud Build. Les images plus anciennes sont nettoyées conformément à `max_images_to_retain` et `image_retention_days`.

**Cloud Monitoring**
Accédez à **Monitoring → Dashboards** pour afficher les tableaux de bord des métriques Cloud Run. Si `uptime_check_config` est activé, le test de disponibilité apparaît sous **Monitoring → Uptime checks**. Les stratégies d'alerte créées via `alert_policies` apparaissent sous **Monitoring → Alerting**.

---

## 10. Exploration avec gcloud {#10-exploring-with-gcloud}

Les commandes `gcloud` suivantes sont utiles pour les opérations quotidiennes et le dépannage après le déploiement. Remplacez `PROJECT_ID`, `REGION` et `SERVICE_NAME` par vos valeurs réelles.

**Décrire le service Cloud Run :**
```bash
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="yaml(spec.template.spec.containers[0].env)"
```

**Afficher l'URL du service et la répartition actuelle du trafic :**
```bash
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(status.url, status.traffic[].revisionName, status.traffic[].percent)"
```

**Lister toutes les révisions et leurs pondérations de trafic :**
```bash
gcloud run revisions list \
  --service=SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --sort-by="~metadata.creationTimestamp" \
  --format="table(metadata.name, status.conditions[0].type, status.conditions[0].status, metadata.creationTimestamp)"
```

**Diffuser en direct les logs du service Mattermost :**
```bash
gcloud logging read \
  "resource.type=cloud_run_revision AND resource.labels.service_name=SERVICE_NAME" \
  --project=PROJECT_ID \
  --format="value(textPayload)" \
  --freshness=10m \
  --order=asc
```

**Vérifier l'historique d'exécution du Cloud Run Job db-init :**
```bash
gcloud run jobs executions list \
  --job=SERVICE_NAME-db-init \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(metadata.name, status.conditions[0].type, metadata.creationTimestamp)"
```

**Déclencher manuellement le job db-init (par exemple, après une restauration de base de données) :**
```bash
gcloud run jobs execute SERVICE_NAME-db-init \
  --region=REGION \
  --project=PROJECT_ID \
  --wait
```

**Inspecter l'instance Cloud SQL et vérifier la connectivité à la base de données :**
```bash
gcloud sql instances describe SQL_INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name, state, databaseVersion, settings.tier, ipAddresses[].ipAddress)"
```

**Lister les bases de données Cloud SQL sur l'instance :**
```bash
gcloud sql databases list \
  --instance=SQL_INSTANCE_NAME \
  --project=PROJECT_ID
```

**Afficher les secrets Secret Manager pour le déploiement :**
```bash
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="labels.app=mattermost" \
  --format="table(name, createTime, replication.automatic)"
```

**Accéder à la dernière version du secret de mot de passe de la base de données :**
```bash
gcloud secrets versions access latest \
  --secret=DB_PASSWORD_SECRET_NAME \
  --project=PROJECT_ID
```

**Lister les images de conteneur dans Artifact Registry :**
```bash
gcloud artifacts docker images list REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --filter="tags:mattermost" \
  --sort-by="~createTime" \
  --format="table(IMAGE, TAGS, CREATE_TIME, UPDATE_TIME)"
```

**Forcer un nouveau déploiement (redéployer la dernière révision) :**
```bash
gcloud run services update SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --update-env-vars=DEPLOY_TIMESTAMP=$(date +%s)
```

**Vérifier l'état du test de disponibilité Cloud Monitoring :**
```bash
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName, httpCheck.path, period, selectedRegions)"
```

**Afficher les stratégies d'alerte actives :**
```bash
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName, enabled, conditions[0].displayName)"
```

**Inspecter le bucket GCS utilisé pour le stockage des fichiers Mattermost :**
```bash
gsutil ls -l gs://BUCKET_NAME/
gsutil du -s gs://BUCKET_NAME/
```

**Vérifier si un fichier de chargement Mattermost spécifique est présent :**
```bash
gsutil stat gs://BUCKET_NAME/teams/TEAM_ID/channels/CHANNEL_ID/attachments/FILE_ID
```

---

## 11. Comportements gérés par la plateforme {#11-platform-managed-behaviours}

Les comportements suivants sont appliqués automatiquement par `Mattermost CloudRun`, quelles que soient les valeurs des variables.

| Comportement | Implémentation | Détail |
|---|---|---|
| **PostgreSQL 15 requis** | Valeur par défaut `database_type = "POSTGRES_15"` | Mattermost nécessite PostgreSQL 13 ou une version ultérieure. La chaîne de connexion à la base de données et le pilote sont configurés par `Mattermost Common`. |
| **NFS pour les données** | `enable_nfs = true`, `nfs_mount_path = "/mattermost/data"` | `/mattermost/data` se trouve par défaut sur le volume NFS partagé, ce qui garantit un stockage de fichiers durable. |
| **Mise en miroir des images activée par défaut** | `enable_image_mirroring = true` | L'image Docker Hub de Mattermost est mise en miroir dans Artifact Registry avant le déploiement, ce qui évite toute dépendance envers des registres externes. |
| **Minimum 1 instance** | Valeur par défaut `min_instance_count = 1` | Empêche la mise à l'échelle à zéro (scale-to-zero) de déconnecter les sessions WebSocket des utilisateurs actifs. |
| **Un secret d'application généré** | Premier mot de passe de l'utilisateur `admin` | Conservé dans Secret Manager et utilisé par le job `create-admin`. Les clés de signature internes, les secrets de session et les clés de chiffrement symétrique sont générés par Mattermost lui-même et stockés dans PostgreSQL — et non dans Secret Manager. |
| **Jobs d'initialisation par défaut** | `db-init` et `create-admin`, fournis par `Mattermost Common` | La base de données PostgreSQL, son utilisateur et le premier administrateur sont créés avant que Mattermost ne soit accessible. Les jobs que vous ajoutez s'exécutent parallèlement aux jobs intégrés ; un job portant le même nom remplace le job intégré. |
| **Confiance dans les en-têtes de proxy** | `MM_SERVICESETTINGS_TRUSTEDPROXYIPHEADER=X-Forwarded-For` | Nécessaire pour une extraction correcte de l'adresse IP du client lorsque Cloud Run se trouve derrière Cloud Armor ou un équilibreur de charge. Injecté automatiquement. |
| **Regroupement des e-mails (batching) désactivé** | `MM_EMAILSETTINGS_ENABLEEMAILBATCHING=false` | Le regroupement nécessite des files d'attente persistantes en mémoire, incompatibles avec le modèle d'exécution sans état (stateless) de Cloud Run. |
| **Variable d'env Site URL** | `MM_SERVICESETTINGS_SITEURL` défini à partir de la variable `site_url` | Lorsque `site_url` n'est pas vide, elle est injectée en tant que `MM_SERVICESETTINGS_SITEURL` ; sinon, le point d'entrée la déduit au démarrage à partir de `CLOUDRUN_SERVICE_URL`. |

---

## 12. Référence des variables {#12-variable-reference}

Toutes les variables configurables par l'utilisateur exposées par `Mattermost CloudRun`, triées par groupe d'interface utilisateur (UI), puis par ordre.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `project_id` | 1 | — | ID du projet GCP. **Obligatoire.** |
| `region` | 1 | `'us-central1'` | Région GCP pour le déploiement des ressources. |
| `tenant_id` | 1 | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 1 | `[]` | Adresses e-mail pour l'accès IAM et les alertes de surveillance. |
| `resource_labels` | 1 | `{}` | Libellés appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `'mattermost'` | Nom de ressource de base. Ne pas modifier après le déploiement. |
| `display_name` | 3 | `'Mattermost'` | Nom lisible affiché dans l'interface utilisateur. |
| `description` | 3 | `'Mattermost - Open-source team messaging and collaboration'` | Description du service. |
| `application_version` | 3 | `'9.11.2'` | Tag de l'image de conteneur Mattermost. |
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement uniquement d'infrastructure. |
| `container_image_source` | 4 | `'custom'` | `'custom'` (Cloud Build) ou `'prebuilt'` (image existante). |
| `container_image` | 4 | `""` | URI de l'image de conteneur. Laisser vide pour que Cloud Build s'en charge. |
| `cpu_limit` | 4 | `'2000m'` | CPU par instance. 2 vCPU recommandés. |
| `memory_limit` | 4 | `'2Gi'` | Mémoire par instance. |
| `cpu_always_allocated` | 4 | `true` | CPU alloué en tout temps. Maintenu à `true` pour la gestion des WebSockets en temps réel. |
| `container_resources` | 4 | `null` | Remplace `cpu_limit` et `memory_limit` lorsqu'il est défini. |
| `min_instance_count` | 4 | `1` | Maintenir sur `1` pour éviter les déconnexions WebSocket. |
| `max_instance_count` | 4 | `1` | Plafond de coût pour l'auto-scaling. |
| `container_port` | 4 | `8065` | Port HTTP natif de Mattermost. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Durée maximale des requêtes. Définir sur `3600` pour les connexions WebSocket. |
| `enable_cloudsql_volume` | 4 | `true` | Sidecar Cloud SQL Auth Proxy. |
| `container_protocol` | 4 | `'http1'` | `'http1'` ou `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Met en miroir l'image Mattermost dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic Canary/bleu-vert. |
| `max_revisions_to_retain` | 4 | `7` | Nombre maximal de révisions Cloud Run à conserver. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |
| `ingress_settings` | 5 | `'all'` | `'all'`, `'internal'` ou `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` ou `'ALL_TRAFFIC'`. |
| `enable_iap` | 5 | `false` | Active IAP nativement sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/SA autorisés à accéder à IAP. |
| `iap_authorized_groups` | 5 | `[]` | Groupes Google autorisés à accéder à IAP. |
| `environment_variables` | 6 | `{}` | Variables d'environnement en texte clair pour la configuration de Mattermost. |
| `secret_environment_variables` | 6 | `{}` | Références Secret Manager. |
| `explicit_secret_values` | 6 | `{}` | Valeurs sensibles brutes écrites dans Secret Manager. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence de notification de rotation de Secret Manager. |
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression Cron (UTC) pour les sauvegardes automatisées. |
| `backup_retention_days` | 7 | `7` | Jours de rétention des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration unique lors de l'apply. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` ou `'gdrive'`. |
| `backup_file` | 7 | `'backup.sql'` | Nom du fichier de sauvegarde dans le bucket de sauvegardes géré par le module. |
| `backup_format` | 7 | `'sql'` | Format de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |
| `enable_cicd_trigger` | 8 | `false` | Provisionne un déclencheur GitHub Cloud Build. |
| `github_repository_url` | 8 | `""` | URL HTTPS complète du dépôt GitHub. |
| `github_token` | 8 | `""` | PAT GitHub. Requis lors du premier apply. Sensible. |
| `github_app_installation_id` | 8 | `""` | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | 8 | `false` | Provisionne un pipeline de livraison progressive Cloud Deploy. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Étapes de promotion Cloud Deploy ordonnées. |
| `enable_binary_authorization` | 8 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestation. La politique s'applique à l'ensemble du projet et se configure dans `Services_GCP` (`binauthz_evaluation_mode`). |
| `binauthz_evaluation_mode` | 8 | `'ALWAYS_ALLOW'` | `'ALWAYS_ALLOW'`, `'REQUIRE_ATTESTATION'` ou `'ALWAYS_DENY'`. |
| `enable_custom_sql_scripts` | 9 | `false` | Exécute des scripts SQL depuis GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | 9 | `""` | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | 9 | `""` | Préfixe de chemin dans le bucket. |
| `custom_sql_scripts_use_root` | 9 | `false` | Exécute les scripts en tant qu'utilisateur root de la base de données. |
| `enable_cloud_armor` | 10 | `false` | Provisionne un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | 10 | `[]` | Domaines personnalisés avec certificats SSL gérés par Google. |
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images conteneurs récentes dans Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Supprime les images non taguées d'Artifact Registry. |
| `image_retention_days` | 10 | `30` | Jours après lesquels les images sont éligibles à la suppression. |
| `create_cloud_storage` | 11 | `true` | Définissez `false` pour ignorer la création du bucket GCS. |
| `storage_buckets` | 11 | `[]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | 11 | `true` | Provisionne un stockage partagé NFS. |
| `nfs_mount_path` | 11 | `'/mattermost/data'` | Chemin du conteneur où le NFS est monté. |
| `nfs_instance_name` | 11 | `""` | Nom de la VM GCE NFS existante. Laisser vide pour la découverte automatique. |
| `nfs_instance_base_name` | 11 | `'app-nfs'` | Nom de base pour la machine virtuelle NFS intégrée. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse. |
| `manage_storage_kms_iam` | 11 | `false` | Crée une clé KMS CMEK et active CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée la clé KMS d'Artifact Registry pour le chiffrement au repos. |
| `database_type` | 12 | `'POSTGRES_15'` | Moteur Cloud SQL. Mattermost nécessite PostgreSQL. |
| `db_name` | 12 | `'mattermost'` | Nom de la base de données PostgreSQL. Ne pas modifier après le déploiement. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 12 | `'mattermost'` | Utilisateur applicatif PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe auto-généré. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée du mot de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer. |
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). Laisser vide pour les valeurs par défaut `Mattermost Common` de `db-init` et `create-admin`. |
| `cron_jobs` | 13 | `[]` | Jobs Cloud Run planifiés récurrents. |
| `startup_probe` | 14 | `{ path="/", initial_delay_seconds=60, failure_threshold=30 }` | Sonde de démarrage (startup). |
| `liveness_probe` | 14 | `{ path="/", initial_delay_seconds=60, failure_threshold=3 }` | Sonde de vivacité. |
| `startup_probe_config` | 14 | `{ enabled=true, path="/" }` | Inactif pour Mattermost — voir §C. Utilisez `startup_probe` à la place. |
| `health_check_config` | 14 | `{ enabled=true, path="/" }` | Inactif pour Mattermost — voir §C. Utilisez `liveness_probe` à la place. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring (désactivé par défaut). |
| `alert_policies` | 14 | `[]` | Politiques d'alerte métrique Cloud Monitoring. |
| `site_url` | 20 | `""` | URL publique pour Mattermost. Définit `MM_SERVICESETTINGS_SITEURL`. |
| `edition` | 20 | `'team'` | `'team'` (gratuit) ou `'enterprise'` (payant). |
| `enable_redis` | 21 | `false` | N'a aucun effet (voir la section C). |
| `redis_host` | 21 | `""` | Nom d'hôte/IP Redis. Par défaut, l'adresse IP du serveur NFS si vide. |
| `redis_port` | 21 | `'6379'` | Port TCP Redis (chaîne). |
| `redis_auth` | 21 | `""` | Mot de passe d'authentification Redis. Sensible. |
| `enable_vpc_sc` | 22 | `false` | Enregistre les appels d'API dans le périmètre VPC-SC du projet. |
| `vpc_cidr_ranges` | 22 | `[]` | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | 22 | `true` | Enregistre les violations VPC-SC sans bloquer. Définissez `false` pour appliquer. |
| `organization_id` | 22 | `""` | ID d'organisation GCP pour VPC-SC. Découvert automatiquement si vide. |
| `enable_audit_logging` | 22 | `false` | Active les journaux d'audit Cloud détaillés. |

---

## 13. Sorties {#13-outputs}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL publique du service Cloud Run. |
| `service_location` | Région GCP où le service Cloud Run est déployé. |
| `project_id` | ID du projet GCP. |
| `deployment_id` | Suffixe de l'ID de déploiement utilisé dans les noms de ressources. |
| `database_instance_name` | Nom de l'instance Cloud SQL PostgreSQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Nom de l'utilisateur de la base de données de l'application. |
| `database_password_secret` | Nom du secret Secret Manager pour le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur `admin`. |
| `storage_buckets` | Buckets de stockage GCS créés. |
| `container_image` | Image de conteneur utilisée pour le déploiement. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour le CI/CD. |

---

## 14. Pièges de configuration et valeurs par défaut judicieuses {#14-configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(obligatoire)_ | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| `database_type` | `"POSTGRES_15"` | **Critique** | Mattermost nécessite PostgreSQL 13 ou version ultérieure. Définir une variante MySQL ou SQL Server empêche Mattermost de démarrer et génère une erreur de connexion au pilote. |
| `db_name` | `"mattermost"` | **Critique** | ment — modifier ce paramètre entraîne la recréation de la base de données par Mattermost, ce qui détruit tout l'historique des messages, les utilisateurs et la configuration. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"mattermost"` | **Critique** | ment — modifier ce paramètre recrée l'utilisateur Cloud SQL et rompt la connexion à la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `min_instance_count` | `1` | **Élevé** | La mise à l'échelle à zéro (`0`) entraîne la coupure des connexions WebSocket actives (messagerie en temps réel) pour tous les utilisateurs en ligne dès que l'instance unique se réduit. Définissez sur `1` pour tout déploiement de production. |
| `timeout_seconds` | `300` | **Élevé** | Mattermost maintient des connexions WebSocket pour la messagerie en temps réel. Un délai d'inactivité de 5 minutes amène Cloud Run à fermer toutes les connexions WebSocket actives toutes les 5 minutes. Définissez sur `3600` pour les déploiements de production intensifs en WebSockets. |
| `enable_redis` | `false` | Faible | N'a aucun effet. Plusieurs instances (`max_instance_count > 1`) nécessitent Mattermost Enterprise avec une licence de clustering. |
| `site_url` | `""` (dérivée de l'URL du service) | **Élevé** avec un domaine personnalisé | Laisser vide convient sur l'URL `run.app` — elle est dérivée au démarrage. Avec un domaine personnalisé, laisser ce champ vide fait pointer les liens d'invitation, les URI de redirection OAuth et les webhooks vers l'URL `run.app` à la place. |
| `enable_nfs` | `true` | **Élevé** | La désactiver sans monter un autre stockage persistant (par ex. `gcs_volumes`) sur `/mattermost/data` place les transferts et pièces jointes sur le système de fichiers éphémère du conteneur ; ils sont perdus lors du déploiement d'une nouvelle révision ou du redémarrage du conteneur. |
| `edition` | `"team"` | **Moyen** | Définir `edition = "enterprise"` sélectionne l'image de conteneur Enterprise Edition. Sans clé de licence valide configurée via `environment_variables`, Mattermost démarre en mode d'évaluation Enterprise et finit par basculer sur les fonctionnalités de la Team Edition. |
| `memory_limit` | `"2Gi"` | **Moyen** | Mattermost met en cache les listes de canaux, les sessions utilisateur et les index de messages en mémoire. Réduire en deçà de `1Gi` provoque des redémarrages pour dépassement de mémoire (OOM) en cas d'activité modérée de l'équipe. Augmentez à `4Gi` pour les équipes comptant plus de 100 utilisateurs actifs. |
| `backup_retention_days` | `7` | **Moyen** | Sept jours sont insuffisants pour les équipes actives. Passez à 30 jours ou plus pour toute instance Mattermost de production afin de permettre une récupération à un moment donné (point-in-time recovery) en cas de corruption de données ou de suppression accidentelle. |
| `enable_cloud_armor` | `false` | **Critique** | Sans Cloud Armor, Mattermost est exposé directement sur l'URL `*.run.app`. Pour les équipes de production, activez Cloud Armor afin de protéger l'API contre les attaques de bots et le credential stuffing. |
| `enable_iap` | `false` | **Faible** | Lorsque IAP est désactivé, Mattermost gère sa propre authentification. Envisagez d'activer IAP pour les déploiements internes uniquement afin d'ajouter une couche d'authentification supplémentaire avant que les requêtes n'atteignent Mattermost. |
| `secret_propagation_delay` | `30` | **Faible** | Parfois insuffisant dans les configurations multi-régions. Augmentez à 60–90s si les secrets ne sont pas trouvés lors de l'apply. |

---

## 15. Destruction des ressources {#15-destroying-resources}

### Problème de suppression connu : libération de l'adresse IPv4 serverless {#known-deletion-issue-serverless-ipv4-address-release}

Lors de la destruction d'un déploiement Cloud Run, vous pouvez rencontrer une erreur similaire à :

```
Error: Error waiting for Subnetwork to be deleted: The following serverless IPv4 address(es) on subnet ... are still in use.
```

**Cause :** GCP conserve les adresses IPv4 sans serveur sur le sous-réseau VPC de manière asynchrone après la suppression d'un service Cloud Run. Ces adresses sont libérées par GCP environ **20 à 30 minutes** après la suppression du service Cloud Run.

**Résolution :** Attendez 20 à 30 minutes après la tentative de destruction initiale, puis réexécutez la commande de destruction :

```bash
tofu destroy
```

La deuxième exécution réussira une fois que GCP aura libéré les adresses réservées.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Mattermost sur Cloud Run](../labs/Mattermost_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Module GKE Mattermost — Guide de configuration](Mattermost_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune de Mattermost](Mattermost_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Nextcloud sur Google Cloud Run](Nextcloud_CloudRun.md), [OnlyOffice sur Google Cloud Run](OnlyOffice_CloudRun.md), [Vikunja sur Google Cloud Run](Vikunja_CloudRun.md), [Homepage sur Google Cloud Run](Homepage_CloudRun.md) dans la solution **Team Workspace**.
