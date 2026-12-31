---
title: "Listmonk sur Google Cloud Run"
description: "Référence de configuration pour déployer Listmonk sur Google Cloud Run avec le module RAD — variables, architecture, réseau et exploitation."
---

<!-- translated-from: docs/modules/Listmonk_CloudRun.md @ cd6b5825 sha256:3e607932e5e7 -->

# Listmonk sur Google Cloud Run {#listmonk-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Listmonk_CloudRun.png" alt="Listmonk on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce document fournit une référence complète pour le module `modules/Listmonk_CloudRun`. Il couvre l'architecture, IAM, les variables de configuration, les comportements spécifiques à Listmonk et les schémas d'exploitation pour le déploiement de Listmonk sur Google Cloud Run (v2).

---

## Ce que coûte Listmonk sur RAD, et comment cela se compare {#what-listmonk-costs-on-rad-and-how-that-compares}

**Listmonk sur le module Cloud Run de RAD coûte environ 68 $ par mois dans un projet Google Cloud qui vous appartient si vous laissez le site se mettre en veille en cas d'inactivité, et environ 107 $ avec la valeur par défaut qui maintient un conteneur actif 24h/24, en plus de frais de module uniques de 75 crédits (7,50 $).** Listmonk lui-même est gratuit et open source (AGPL), sans limite d'abonnés ; il s'agit donc du coût d'infrastructure de votre propre gestionnaire de listes de diffusion plutôt que d'un abonnement SaaS par abonné. Si vous n'en avez besoin que ponctuellement — une campagne saisonnière, l'envoi d'une newsletter unique —, un projet géré par RAD peut être supprimé et restauré dans un délai de 30 jours sans frais supplémentaires, ce qui réduit la facture à quelques dollars par mois. Voir **Mettre en pause gratuitement** ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **68 $ par mois** si le site se met en veille en cas d'inactivité (tableau ci-dessous), environ 107 $ avec la valeur par défaut toujours active | Comptabilisé par heure en crédits ; environ **61 crédits par jour**, 1 830 par mois (environ 183 $ au prix de la recharge) si le site se met en veille en cas d'inactivité ; plus avec la valeur par défaut |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de deuxième base de données.

**Coût d'exécution dans votre propre projet, pour un site qui se met en veille en cas d'inactivité** (us-central1, prix publics Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 0,5 Go avec `min_instance_count = 0` et `cpu_always_allocated = false` (scaleToZero, pas la valeur par défaut) | 10,78 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 68 $** |

**Ces chiffres concerné un site qui se met en veille en cas d'inactivité** (`min_instance_count = 0` et `cpu_always_allocated = false`). Ce n'est pas le comportement par défaut. Par défaut, un conteneur tourne 24 h/24 et est facturé comme tel, ce qui fait que la ligne Cloud Run et le total sont plus élevés. Les autres lignes restent identiques. Le chiffre des crédits par jour ci-dessus s'applique également au site en veille. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) avant de déployer.

### Comment cela se compare {#how-it-compares}

- **Il n'existe aucun SaaS Listmonk hébergé officiel** — Zerodha l'a conçu pour l'auto-hébergement, et il n'y a pas de prix fournisseur auquel le comparer. La comparaison commerciale la plus proche est un SaaS d'e-mailing par abonné (Mailchimp, SendGrid Marketing), dont le modèle tarifaire est entièrement différent. Nous n'en citons donc aucun ici.
- **Dimensionné selon sa valeur par défaut de 1 vCPU / 0,5 Go, une classe de VPS plus petite et moins chère** que la comparaison habituelle (largement en deçà d'un Hetzner CPX22 ou d'un DigitalOcean 2 vCPU / 4 Go à 24 $/mois) peut faire tourner Listmonk et Postgres ensemble — moins les sauvegardes gérées de RAD, Secret Manager et la surveillance liée à la délivrabilité.
- La proposition de valeur propre de Listmonk (des millions d'abonnés sur un unique binaire Go, sans frais par abonné) reste valable dans tous les cas ; RAD élimine principalement la charge opérationnelle.
- Consultez le [guide GKE](Listmonk_GKE.md) pour un déploiement sur Kubernetes.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Listmonk s'exécute dans **un projet géré par RAD pour vous**, vous avez une deuxième option qui va bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour presque rien.** Cela convient bien mieux à Listmonk dont vous n'avez besoin qu'occasionnellement — un projet de cours, une démo, une évaluation de courte durée — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà déliée, rien n'est facturé pendant cette attente. Contrairement à la suppression d'un module, cela ne supprime pas Cloud SQL ou le calcul propre à Listmonk un par un — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet que vous apportez et dont RAD ne gère que la facturation), et vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement. La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude et de démonstration). Google indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune notable : le bucket de sauvegarde ne survit pas.** Les sauvegardes nocturnes de Listmonk sont écrites dans un bucket au sein du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Listmonk et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket hors du projet) avant la suppression, selon la même méthode que le flux de redéploiement ci-dessous. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Vous pouvez laisser le site se mettre en veille entre les visites grâce à `min_instance_count = 0` et `cpu_always_allocated = false` ; la base de données coûte toujours le même prix. L'option ci-dessus s'applique uniquement à un projet géré par RAD ; **dans votre propre projet, ou une fois le délai de 30 jours écoulé, le moyen d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 %), car RAD recrée le projet et les services partagés avant Listmonk. La suppression ne fait faire des économies qu'à partir du moment où Listmonk serait resté inutilisé pendant environ quatre jours ou plus, que ce soit dans votre propre projet (environ 2,26 $ par jour) ou dans un projet géré par RAD (61 crédits par jour). Ces tarifs s'appliquent à un site qui se met en veille en cas d'inactivité ; avec la valeur par défaut toujours active, la suppression est rentabilisée plus rapidement.
- **Supprimez tout ce que Listmonk utilise.** La majeure partie du coût d'exécution est généralement la base de données. Elle ne s'arrête que si rien d'autre dans le projet ne l'utilise, donc la suppression de Listmonk alors que quelque chose d'autre partage le projet n'économise que la partie calcul de Listmonk.
- **Conservez d'abord vos données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session Listmonk pour une classe. Chaque participant reçoit Listmonk dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places à l'avance, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session, et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute Listmonk pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin de l'engagement, le partenaire transfère le projet, et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation quotidienne de 26 crédits de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de récupération de 30 jours et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble du module {#1-module-overview}

Listmonk est un gestionnaire de listes de diffusion et de newsletters auto-hébergé, haute performance, écrit en Go. `Listmonk CloudRun` est un **module wrapper** construit par-dessus `App CloudRun`. Il utilise `App CloudRun` pour le provisionnement de l'infrastructure GCP et injecte la configuration de l'application spécifique à Listmonk, l'initialisation de la base de données et la configuration du stockage via `Listmonk Common`.

**Capacités clés :**
*   **Calcul (Compute)** : Cloud Run v2 (Gen2), conteneur binaire Go, 1 vCPU / 512 Mo par défaut. Un conteneur reste actif par défaut (`min_instance_count = 1`, `max_instance_count = 1`, `cpu_always_allocated = true`), de sorte que les campagnes planifiées démarrent et s'envoient sans qu'un visiteur ne soit présent.
*   **Persistance des données** : Cloud SQL **PostgreSQL 15**. Les fichiers importés sous Media sont conservés dans le bucket GCS `uploads`, monté avec GCS Fuse sur `/listmonk/uploads` par défaut. NFS optionnel pour un stockage partagé supplémentaire.
*   **Sécurité** : Hérite de Cloud Armor WAF, IAP, Binary Authorization et VPC Service Controls depuis `App CloudRun`. Le mot de passe administrateur est généré automatiquement et stocké dans Secret Manager.
*   **Mise en cache** : Redis **désactivé par défaut** (`enable_redis = false`). Listmonk est un binaire Go sans état et ne requiert pas Redis pour un fonctionnement normal.
*   **CI/CD** : Pipeline d'images personnalisées Cloud Build par défaut ; livraison progressive Cloud Deploy en option.
*   **Fiabilité** : la sonde de vivacité (startup probe) est une vérification de port TCP (délai initial de 30 secondes, 30 essais) — `/api/health` exige une authentification de session et renvoie une erreur 403 à une sonde HTTP, Cloud Run vérifie donc à la place que le conteneur écoute. La sonde de vivacité (liveness probe) est désactivée par défaut (Cloud Run ne dispose pas de sonde de vivacité TCP, et `/api/health` renvoie également une erreur 403). Le script de démarrage installe le schéma au premier démarrage et exécute les mises à niveau de base de données en attente à chaque démarrage.

**Identité du projet et de l'application**

| Variable | Groupe | Type | Valeur par défaut | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | ID du projet GCP. **Obligatoire.** |
| `tenant_id` | 2 | `string` | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 2 | `list(string)` | `[]` | Destinataires des e-mails pour les alertes de surveillance. |
| `resource_labels` | 2 | `map(string)` | `{}` | Étiquettes appliquées à toutes les ressources provisionnées. |
| `application_name` | 3 | `string` | `'listmonk'` | Nom de ressource de base. Ne le modifiez pas après le déploiement initial. |
| `display_name` | 3 | `string` | `'Listmonk'` | Nom lisible affiché dans la console GCP. |
| `description` | 3 | `string` | `'Listmonk is a high-performance, self-hosted newsletter and mailing list manager'` | Description du service Cloud Run. |
| `application_version` | 3 | `string` | `'v6.2.0'` | Tag de version de l'image Listmonk. Incrémentez-le pour déployer une nouvelle version. |

**Architecture du wrapper :** `Listmonk CloudRun` appelle `Listmonk Common` pour construire un objet `application_config` contenant les variables d'environnement spécifiques à Listmonk, la configuration des sondes et la définition du job `db-init`. `module_storage_buckets` transporte tout bucket de transferts provisionné par `Listmonk Common`. `scripts_dir` est résolu vers le répertoire `Listmonk_Common/scripts` au moment du apply.

**Remarque sur PostgreSQL :** Listmonk nécessite **PostgreSQL 15**. `database_type = "POSTGRES_15"` est la valeur par défaut et Listmonk ne démarrera pas avec un autre moteur de base de données.

---

## 2. IAM et contrôle d'accès {#2-iam--access-control}

`Listmonk_CloudRun` délègue l'intégralité du provisionnement IAM à `App_CloudRun`. Les ensembles de rôles pour le compte de service Cloud Run, le compte de service Cloud Build, l'agent de service IAP et la rotation des mots de passe sont identiques à ceux de `App_CloudRun`.

**Application secrets:** `Listmonk Common` auto-generates one application-level secret:
- `LISTMONK_ADMIN_PASSWORD` — le mot de passe de l'utilisateur administrateur Listmonk, stocké dans Secret Manager et injecté au moment de l'exécution (l'ancien nom de configuration obsolète avec double underscore `LISTMONK_app__admin_password` a été supprimé — `__` n'est pas une clé de Secret k8s valide).

Le mot de passe de la base de données est stocké dans un secret séparé (`database_password_secret`) provisionné automatiquement par `App CloudRun`. Aucune de ces deux valeurs n'est écrite dans l'état Terraform.

**Nom de la variable d'environnement du mot de passe de base de données :** Listmonk lit directement `LISTMONK_db__password`. La variable `db_password_env_var_name` est pré-configurée avec cette valeur afin que `App CloudRun` injecte le secret sous le nom correct.

**Délai de propagation IAM de 120 secondes :** Hrité de `App CloudRun` — le service Listmonk n'est déployé qu'une fois le délai écoulé, ce qui évite les échecs de lecture de secret lors du démarrage de la première révision.

**Interface d'administration :** L'interface complète de Listmonk, incluant la gestion des abonnés, les campagnes, les modèles et les paramètres, est accessible à la racine `/`. Le nom d'utilisateur administrateur et le mot de passe généré automatiquement sont les seuls identifiants requis.

---

## 3. Configuration du service principal {#3-core-service-configuration}

### A. Calcul (Cloud Run) {#a-compute-cloud-run}

Listmonk est un binaire Go compilé. Il est économe en mémoire et démarre rapidement par rapport aux applications en langage interprété. L'allocation de ressources par défaut (1 vCPU / 512Mi) est suffisante pour des listes de taille modérée et des charges de travail de campagne.

**Un conteneur reste actif par défaut** (`min_instance_count = 1`, `cpu_always_allocated = true`). Listmonk démarre les campagnes planifiées et les envoie depuis le conteneur en cours d'exécution ; sans conteneur actif, ce travail s'arrête lorsque personne n'utilise le site. Le conteneur est facturé 24 h/24. Pour permettre au site de se mettre en veille en cas d'inactivité, définissez `min_instance_count = 0` **et** `cpu_always_allocated = false` : c'est beaucoup moins cher, mais les campagnes planifiées attendent alors la prochaine visite. La mise en veille est sans risque pour les identifiants de l'API : le point d'entrée de `Listmonk_Common` effectue un UPSERT d'un utilisateur d'API déterministe et adossé à un secret dans la base de données à chaque démarrage, de sorte qu'une instance démarrée à froid recharge toujours des identifiants valides.

**Sites existants.** Un site qui a enregistré sa propre `min_instance_count` la conserve, de même qu'un 0 enregistré. Un site qui n'a jamais enregistré de valeur reçoit la nouvelle valeur par défaut, et son coût associé, lors de sa prochaine mise à jour : définissez `min_instance_count = 0` avant la mise à jour si vous ne le souhaitez pas.

Le **Startup CPU Boost** est toujours activé (codé en dur dans `App CloudRun`).

**Image de conteneur :** `container_image_source` utilise par défaut `'custom'`, ce qui signifie que Cloud Build compile une image personnalisée à l'aide du Dockerfile de `Listmonk_Common`. Définissez `container_image_source = 'prebuilt'` et fournissez un URI `container_image` pour ignorer le build et déployer directement.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement uniquement d'infrastructure (SQL, stockage, secrets). |
| `cpu_limit` | 4 | `'1000m'` | CPU par instance. 1 vCPU suffit pour le binaire Go de Listmonk. |
| `memory_limit` | 4 | `'512Mi'` | Mémoire par instance. Augmentez à 1–2 Gi pour de grandes listes de diffusion ou un traitement intensif de campagnes. |
| `min_instance_count` | 4 | `1` | Nombre minimal d'instances. Un conteneur s'exécute et est facturé 24 h/24, ce qui permet aux campagnes planifiées et à l'expéditeur de campagnes de continuer à fonctionner sur un site inactif. Définissez `0` avec `cpu_always_allocated = false` pour laisser le site se mettre en veille lorsqu'il est inactif : c'est plus économique, mais les campagnes planifiées patientent alors jusqu'à la visite suivante. Le conteneur permanent coûte environ 39 $ de plus par mois qu'un site qui se met en veille en cas d'inactivité (1 CPU, 512 Mio ; tarif public, calculé). |
| `max_instance_count` | 4 | `1` | Nombre maximal d'instances en cours d'exécution. Maintenu à 1 — Listmonk ne dispose d'aucun mécanisme de coordination pour les processeurs de campagnes simultanés. |
| `cpu_always_allocated` | 4 | `true` | Le conteneur conserve son CPU entre les requêtes, permettant aux campagnes planifiées et à l'expéditeur de campagnes de fonctionner sans visiteur. Définissez `false` avec `min_instance_count = 0` pour ne payer que pendant l'utilisation du site ; les campagnes planifiées attendent la visite suivante. |
| `container_port` | 4 | `9000` | Port HTTP natif de Listmonk. À modifier uniquement si votre Dockerfile personnalisé utilise un port différent. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Durée maximale des requêtes. Les points de terminaison de l'API Listmonk répondent généralement en quelques secondes. |
| `enable_cloudsql_volume` | 4 | `true` | Injecte le sidecar Cloud SQL Auth Proxy pour les connexions par socket Unix à PostgreSQL. |
| `container_protocol` | 4 | `'http1'` | `'http1'` ou `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Met l'image Listmonk en miroir dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic canary/bleu-vert basée sur un pourcentage. |
| `max_revisions_to_retain` | 4 | `7` | Nombre maximal de révisions Cloud Run à conserver. Définissez `0` pour désactiver. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |

**Différences par rapport aux valeurs par défaut de `App CloudRun` :**

| Variable | `App CloudRun` | `Listmonk CloudRun` | Raison |
|---|---|---|---|
| `container_port` | `8080` | `9000` | Port natif de Listmonk. |
| `cpu_always_allocated` | `false` | `true` | Les campagnes planifiées démarrent et l'expéditeur intégré s'exécute sans requête HTTP ; une facturation basée sur les requêtes les briderait. |
| `enable_image_mirroring` | `false` | `true` | Listmonk met en miroir son image de base vers Artifact Registry par défaut pour éviter les limites de taux de Docker Hub. |

### B. Base de données (Cloud SQL — PostgreSQL 15) {#b-database-cloud-sql--postgresql-15}

Listmonk requiert **PostgreSQL 15**. `database_type = "POSTGRES_15"` constitue la valeur par défaut et ne doit pas être modifié. Listmonk crée son propre schéma lors du premier démarrage et le met à niveau lors d'un démarrage ultérieur lorsqu'une version plus récente le nécessite — le job Cloud Run `db-init` crée uniquement la base de données et l'utilisateur ; l'application remplit le schéma.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `database_type` | 12 | `'POSTGRES_15'` | Moteur Cloud SQL. Listmonk requiert PostgreSQL. Ne pas modifier. |
| `db_name` | 12 | `'listmonk'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 12 | `'listmonk'` | Utilisateur applicatif PostgreSQL. Mot de passe généré automatiquement et stocké dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_password_env_var_name` | 12 | `'LISTMONK_db__password'` | Nom de la variable d'environnement sous laquelle le mot de passe de la base de données est injecté. Préconfiguré pour Listmonk ; ne pas modifier. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe auto-généré. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée du mot de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |

> `sql_instance_name` et `sql_instance_base_name` ne sont pas exposés ; la découverte/le provisionnement intégré de Cloud SQL sont gérés de manière transparente par `App CloudRun`. |

### C. Stockage (GCS Fuse & NFS) {#c-storage-gcs-fuse--nfs}

**Le NFS est désactivé par défaut** (`enable_nfs = false`). Listmonk est un binaire Go sans état qui ne nécessite pas de stockage sur système de fichiers partagé. Plusieurs instances Cloud Run partagent une unique base de données PostgreSQL ; les données des abonnés et le contenu des campagnes sont stockés dans la base de données.

**Volume d'uploads GCS Fuse :** `Listmonk Common` crée le bucket `gcs-<application_name><prefix>-uploads` et le monte sur `/listmonk/uploads` par défaut. Il définit également `LISTMONK_upload__provider=filesystem` et `LISTMONK_upload__filesystem__upload_path=/listmonk/uploads`, de sorte que les fichiers uploadés sous Media soient écrits dans le bucket et survivent à un redémarrage. Testé sur un site Cloud Run réel le 25 décembre 2026 : le fichier était toujours présent, identique, après un redémarrage et après un nouvel apply. Avec le code précédent, le fichier disparaissait après un redémarrage.

Vos propres entrées `gcs_volumes` sont ajoutées à ce point de montage ; un volume supplémentaire ne le supprime pas. Le montage est omis uniquement lorsqu'un autre élément occupe déjà `/listmonk/uploads` : votre propre entrée `gcs_volumes` avec ce chemin de montage, ou le NFS (`enable_nfs`) avec `nfs_mount_path` défini sur celui-ci. Les fichiers uploadés sont alors conservés sur ce montage à la place. Vérifié dans un plan, et non sur un site en cours d'exécution.

Avec `create_cloud_storage = false`, le module ne crée aucun bucket mais monte tout de même `gcs-<application_name><prefix>-uploads`. Créez d'abord un bucket portant ce nom, sous peine de voir le site ne pas démarrer (d'après le code, non testé). Le montage nécessite `execution_environment = "gen2"`, ce qui constitue la valeur par défaut (d'après le code, non testé).

> **Sites existants : téléchargez vos fichiers importés avant la mise à jour.** Les fichiers importés avant ce changement se trouvent à l'intérieur du conteneur et non dans le bucket. La mise à jour remplace le conteneur et ils sont perdus. Rien ne les copie. Téléchargez-les d'abord depuis la page Média (Media), puis importez-les à nouveau après la mise à jour.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse (nécessite `gen2`). Chaque entrée : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. Le bucket d'uploads est également toujours monté sur `/listmonk/uploads` ; vos entrées y sont ajoutées. Une entrée disposant de ce chemin de montage prend sa place. |
| `enable_nfs` | 11 | `false` | Provisionne un volume NFS partagé. Non requis pour les déploiements Listmonk standard. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Chemin du conteneur où le partage NFS est monté. Uniquement pertinent lorsque `enable_nfs = true`. |
| `create_cloud_storage` | 11 | `true` | Définir `false` pour ignorer la création du bucket GCS définie dans `storage_buckets`. |
| `storage_buckets` | 11 | `[]` | Buckets GCS supplémentaires à provisionner. |
| `manage_storage_kms_iam` | 11 | `false` | Crée un trousseau de clés/clé KMS CMEK et active CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos par CMEK. |

### D. Réseau {#d-networking}

Cloud Run utilise l'accès VPC direct (Direct VPC Egress) pour atteindre l'IP interne de Cloud SQL. Comme `enable_cloudsql_volume = true` est la valeur par défaut, le conteneur secondaire (sidecar) Auth Proxy gère la connexion à Cloud SQL via un socket Unix, et la connexion à la base de données ne nécessite pas de routage VPC.

Listmonk se connecte à des fournisseurs externes SMTP/Mailgun/SES/Postmark pour l'envoi des campagnes. Assurez-vous que `vpc_egress_setting = 'PRIVATE_RANGES_ONLY'` (par défaut) afin que la sortie publique directe soit disponible pour les ports SMTP 587/465/25.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `ingress_settings` | 5 | `'all'` | `'all'` — internet public ; `'internal'` — VPC uniquement ; `'internal-and-cloud-load-balancing'` — force le trafic via l'équilibreur de charge HTTPS. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` achemine uniquement le trafic RFC 1918 via le VPC. Définissez `'ALL_TRAFFIC'` uniquement si tout le trafic sortant (y compris le SMTP) doit transiter par le VPC. |

### E. Initialisation et amorçage {#e-initialization--bootstrap}

Un job Cloud Run `db-init` est automatiquement provisionné par `Listmonk Common`. Il utilise l'image `postgres:15-alpine` et exécute `Listmonk_Common/scripts/db-init.sh`, qui effectue les opérations idempotentes suivantes :

1. Se connecte à Cloud SQL PostgreSQL via le socket Unix du proxy d'authentification.
2. Crée l'utilisateur de base de données `listmonk` avec le mot de passe provenant de Secret Manager.
3. Crée la base de données `listmonk` si elle n'existe pas.
4. Accorde à l'utilisateur `listmonk` tous les privilèges sur la base de données.

Listmonk lui-même exécute `--install` au premier démarrage pour remplir le schéma et créer l'utilisateur administrateur en utilisant `LISTMONK_ADMIN_USER` (provenant de `admin_username`, par défaut `admin`) et `LISTMONK_ADMIN_PASSWORD` issus de l'environnement — les anciens noms de configuration de style double underscore `LISTMONK_app__admin_username`/`LISTMONK_app__admin_password` ont été supprimés (dépréciés en v6 ; `__` n'est pas une clé de Secret k8s valide).

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). `Listmonk Common` fournit le job `db-init` par défaut. Les jobs que vous ajoutez s'exécutent parallèlement à ceux intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | 13 | `[]` | Jobs récurrents déclenchés par Cloud Scheduler. Chaque entrée : `name`, `schedule` (cron UTC), `image`, `command`, `args`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `parallelism`, `mount_nfs`, `mount_gcs_volumes`, `script_path`, `paused`. |

---

## 4. Sécurité avancée {#4-advanced-security}

### A. Cloud Armor WAF {#a-cloud-armor-waf}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) doté d'une règle WAF Cloud Armor (OWASP Top 10, protection adaptative contre les DDoS, limitation du taux de requêtes) est provisionné en amont de Cloud Run.

Pour les déploiements Listmonk en production qui traitent des données d'abonnés et envoient des campagnes, Cloud Armor est fortement recommandé pour se protéger contre le bourrage d'identifiants (*credential stuffing*) sur la page de connexion administrateur et les abus d'API.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_armor` | 10 | `false` | Provisionne un équilibreur de charge HTTPS global + Cloud Armor WAF. Requis pour les domaines personnalisés, le CDN et la protection DDoS. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF (par exemple, VPN de bureau, adresses IP de sortie CI/CD). |

### B. Proxy conscient de l'identité (IAP) {#b-identity-aware-proxy-iap}

Lorsque `enable_iap = true`, l'intégration IAP native de Cloud Run est activée directement sur le service. L'authentification par identité Google est requise avant que les requêtes n'atteignent Listmonk. Recommandé pour les déploiements de bulletins d'information internes où l'accès doit être restreint aux comptes Google de l'organisation.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_iap` | 5 | `false` | Active IAP nativement sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/comptes de service ayant accès. Format : `'user:email'` ou `'serviceAccount:sa@...'`. |
| `iap_authorized_groups` | 5 | `[]` | Groupes Google ayant accès. Format : `'group:name@example.com'`. |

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
| `vpc_sc_dry_run` | 22 | `true` | Enregistre les violations VPC-SC sans bloquer. Définissez `false` pour appliquer. |
| `enable_audit_logging` | 22 | `false` | Active les Cloud Audit Logs détaillés (DATA_READ, DATA_WRITE, ADMIN_READ). |

### E. Intégration de Secret Manager {#e-secret-manager-integration}

Les secrets de l'application Listmonk sont stockés dans Secret Manager et injectés de manière native par Cloud Run au démarrage de la révision — aucun texte en clair n'est jamais écrit dans l'état Terraform.

`Listmonk Common` génère automatiquement le secret du mot de passe administrateur, injecté dans le conteneur sous la forme `LISTMONK_ADMIN_PASSWORD`. Le mot de passe de la base de données (`LISTMONK_db__password`) est provisionné automatiquement par `App CloudRun`. Des secrets supplémentaires peuvent être ajoutés via `secret_environment_variables`.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Mappage nom de variable d'environnement → ID de secret Secret Manager. Résolu à l'exécution ; jamais stocké dans l'état. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence à laquelle Secret Manager émet des notifications de rotation. Par défaut : 30 jours. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret avant que les ressources dépendantes ne continuent. |

---

## 5. Trafic et entrée {#5-traffic--ingress}

### A. Équilibreur de charge HTTPS {#a-https-load-balancer}

Lorsque `enable_cloud_armor = true`, un équilibreur de charge HTTPS global soutenu par un NEG sans serveur est provisionné. Le trafic circule : Internet → Cloud Armor → Équilibreur de charge HTTPS global → NEG sans serveur → Cloud Run.

Le paramètre `ingress_settings = 'internal-and-cloud-load-balancing'` force tout le trafic Listmonk à travers l'équilibreur de charge (LB), empêchant l'accès direct par URL `*.run.app`.

### B. Cloud CDN {#b-cloud-cdn}

Lorsque `enable_cdn = true` (nécessite `enable_cloud_armor = true`), Cloud CDN est attaché au backend de l'équilibreur de charge HTTPS.

**Considération relative à Listmonk :** Listmonk sert un mélange de points de terminaison API et de ressources statiques. Le CDN est particulièrement bénéfique pour les ressources d'interface utilisateur statiques (HTML, JS, CSS). Les réponses de l'API Listmonk (`/api/*`) ne peuvent pas être mises en cache et doivent être exclues de la mise en cache du CDN via des en-têtes Cache-Control ou des règles de motifs d'URL.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. N'est efficace que lorsque `enable_cloud_armor = true`. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez `0` pour désactiver. |
| `delete_untagged_images` | 10 | `true` | Supprime automatiquement les images non taguées (pendantes) d'Artifact Registry. |
| `image_retention_days` | 10 | `30` | Jours après lesquels les images sont éligibles à la suppression. Définissez `0` pour désactiver la suppression basée sur l'âge. |

### C. Domaines personnalisés {#c-custom-domains}

Les domaines personnalisés sont attachés à l'équilibreur de charge HTTPS global via `application_domains`. Les certificats SSL gérés par Google sont provisionnés automatiquement. Le DNS doit pointer vers l'adresse IP de l'équilibreur de charge après l'apply.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `application_domains` | 10 | `[]` | Noms de domaine personnalisés pour le LB HTTPS. Certificats SSL gérés par Google provisionnés par domaine (par ex., `['newsletters.example.com']`). |

---

## 6. CI/CD et livraison {#6-cicd--delivery}

### A. Déclencheurs Cloud Build {#a-cloud-build-triggers}

Lorsque `enable_cicd_trigger = true`, une connexion Cloud Build GitHub et un déclencheur de push (*push trigger*) sont provisionnés. Le déclencheur compile et déploie une image Listmonk personnalisée lorsque du code est poussé sur la branche configurée.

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

Listmonk est un binaire Go sans état (*stateless*) — plusieurs instances Cloud Run peuvent traiter des requêtes simultanément sans problème d'état de session partagé. Le paramètre par défaut `min_instance_count = 1` maintient un conteneur actif, de sorte que les campagnes planifiées peuvent démarrer sans visiteur. Avec `min_instance_count = 0`, le site se met en veille entre les visites et les campagnes planifiées attendent ; l'utilisateur d'API auto-réparateur alimenté par la base de données garantit qu'une instance démarrée à froid dispose d'un identifiant valide. `max_instance_count` utilise `1` par défaut car Listmonk ne dispose pas de coordination pour les processeurs de campagnes simultanés — ne l'augmentez que si la charge de lecture interactive/API l'exige.

### B. Répartition du trafic {#b-traffic-splitting}

Le fractionnement du trafic est pris en charge. La conception sans état de Listmonk rend les déploiements canaris sans danger — toutes les requêtes partagent le même backend PostgreSQL indépendamment de l'instance qui les traite.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `traffic_split` | 4 | `[]` | Allocation de trafic basée sur un pourcentage entre les révisions nommées. Toutes les entrées doivent totaliser 100. Vide envoie 100 % à la dernière révision. |

### C. Sondes de santé et surveillance de la disponibilité {#c-health-probes--uptime-monitoring}

Listmonk expose un point de terminaison `/api/health` dédié, mais depuis Listmonk v6.1.0, ce point de terminaison se trouve derrière une authentification par session et renvoie `403 {"message":"invalid session"}` à un appelant non authentifié — une sonde HTTP à son encontre échoue donc systématiquement. La sonde de démarrage (*startup probe*) revient donc par défaut à une vérification d'écoute de port **TCP** (elle confirme que le serveur est lié au port du conteneur), et la sonde de vivacité est définie par défaut sur **désactivée** (Cloud Run ne propose pas de sonde de vivacité TCP, et le format HTTP renverrait la même erreur 403). La sonde de démarrage TCP contrôle la disponibilité (readiness), et Cloud Run redémarre le conteneur s'il s'arrête.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `startup_probe` | 14 | `{ enabled=true, type="TCP", path="/api/health", initial_delay_seconds=30, timeout_seconds=5, period_seconds=10, failure_threshold=30 }` | Sonde de disponibilité (readiness) au démarrage (TCP). Le conteneur ne reçoit aucun trafic tant que cette sonde n'a pas réussi. |
| `liveness_probe` | 14 | `{ enabled=false, type="HTTP", path="/api/health", initial_delay_seconds=30, timeout_seconds=5, period_seconds=30, failure_threshold=3 }` | Sonde de vivacité. Désactivée par défaut ; la sonde de démarrage TCP couvre la disponibilité (readiness). |
| `uptime_check_config` | 14 | `{ enabled=false, path="/api/health" }` | Test de disponibilité (*uptime check*) Cloud Monitoring. Désactivé par défaut — activez-le pour que les alertes notifient `support_users` en cas d'injoignabilité. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte métrique Cloud Monitoring. |

**Comportement de la sonde de démarrage :** Le paramètre `failure_threshold=30` combiné avec `period_seconds=10` donne à Listmonk jusqu'à 300 secondes (plus le délai initial de 30 secondes) pour achever l'installation du schéma lors du premier démarrage. C'est généreux — l'installation du schéma Listmonk s'achève généralement en moins de 30 secondes sur une instance PostgreSQL fraîche.

### D. Rotation automatique des mots de passe {#d-auto-password-rotation}

Lorsque `enable_auto_password_rotation = true`, un pipeline de rotation de mot de passe sans interruption est provisionné :

1. Secret Manager émet une notification de rotation à chaque intervalle `secret_rotation_period`.
2. Eventarc déclenche un job de rotation Cloud Run.
3. Le job génère un nouveau mot de passe, met à jour l'utilisateur Cloud SQL PostgreSQL, écrit une nouvelle version du secret.
4. Après `rotation_propagation_delay_sec` secondes, le job redémarre le service Listmonk.

Listmonk rétablit sa connexion à la base de données au redémarrage et lit le mot de passe mis à jour depuis Secret Manager.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 12 | `false` | Active la rotation automatique des mots de passe. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après l'écriture du nouveau secret avant de redémarrer le service. |

---

## 8. Intégrations {#8-integrations}

### A. Mail Sending (SMTP / API) {#a-mail-sending-smtp--api}

Listmonk se connecte à des fournisseurs de messagerie externes pour l'envoi de campagnes et de messages transactionnels. Configurez le fournisseur de messagerie via l'interface d'administration de Listmonk dans **Settings → SMTP** après le déploiement. Les fournisseurs courants incluent Mailgun, Amazon SES, Postmark et SendGrid.

Listmonk prend en charge à la fois SMTP et les intégrations API natives (Mailgun, SES, Postmark, Sparkpost). Pour les envois à grand volume, les intégrations API sont préférées à SMTP.

**Approche de configuration :** Les identifiants du fournisseur de messagerie ne sont pas définis via des variables de module. Après le déploiement, accédez à l'interface d'administration de Listmonk et configurez :
1. **Settings → SMTP** pour l'envoi basé sur SMTP.
2. **Settings → Sending settings** pour la limitation du taux d'envoi (messages par minute), la concurrence et les paramètres de nouvelle tentative.

Pour conserver ces paramètres lors des redéploiements, exportez les paramètres Listmonk sous forme de vidage SQL (*SQL dump*) et importez-les lors de la restauration.

### B. Importation et récupération de sauvegarde {#b-backup-import--recovery}

Lorsque `enable_backup_import = true`, un job Cloud Run dédié restaure une sauvegarde de base de données PostgreSQL existante dans l'instance Cloud SQL provisionnée. Cette opération s'exécute après le job `db-init` et avant le déploiement du service Listmonk.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression Cron (UTC) pour les sauvegardes quotidiennes automatisées. |
| `backup_retention_days` | 7 | `7` | Jours de rétention des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration unique lors de l'apply. Définissez `false` après une importation réussie. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (le bucket des sauvegardes) ou `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | 7 | `'sql'` | Format du fichier de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |

### C. Observabilité et alertes {#c-observability--alerting}

Un test de disponibilité (*uptime check*) Cloud Monitoring peut interroger le point de terminaison `/api/health` depuis plusieurs emplacements mondiaux ; il est désactivé par défaut. Des politiques d'alerte personnalisées peuvent surveiller les métriques Cloud Run et notifier `support_users`.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `uptime_check_config` | 14 | `{ enabled=false, path="/api/health" }` | Test de disponibilité (*uptime check*) : `enabled`, `path`, `check_interval`, `timeout`. Désactivé par défaut. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte métrique. Chacune : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`. |
| `support_users` | 2 | `[]` | Adresses e-mail notifiées par les déclencheurs de test de disponibilité et de stratégie d'alerte. |

---

## 9. Exploration avec la console GCP {#9-exploring-with-the-gcp-console}

Après un déploiement réussi, utilisez la console GCP pour vérifier et explorer le déploiement Listmonk.

**Service Cloud Run**

Accédez à **Cloud Run** dans la console et sélectionnez le service `listmonk` (nommé `app<listmonk><tenant><id>`). Domaines clés à examiner :
- **Revisions tab** : Affiche toutes les révisions de conteneurs déployées, les pourcentages d'attribution du trafic et les empreintes (*digests*) des images de conteneurs. La révision active doit afficher la balise `latest` ou une version spécifique.
- **Logs tab** (Onglet Logs) : diffuse les logs du conteneur Cloud Run en temps réel. Filtrez sur `severity=ERROR` pour identifier les problèmes de démarrage de Listmonk ou de connexion à la base de données. Au premier démarrage, recherchez les lignes de log d'installation du schéma de Listmonk (`Running install...`, `Admin user created`).
- **Metrics tab** (Onglet Métriques) : affiche le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances et la latence de démarrage des conteneurs. Un pic du nombre d'instances lors de l'envoi d'une campagne importante est normal.
- **YAML tab** (Onglet YAML) : affiche la spécification complète du service Cloud Run, y compris les noms des variables d'environnement (pas les valeurs), les montages de volumes, la configuration des sondes de santé et les limites de ressources.

**Secret Manager**

Accédez à **Secret Manager** et filtrez par le nom du déploiement. Deux secrets sont pertinents :
- `app<listmonk><tenant><id>-admin-password` ou similaire — le secret associé à la variable d'environnement du conteneur `LISTMONK_ADMIN_PASSWORD`. Cliquez sur **View secret versions** (Afficher les versions du secret) pour confirmer qu'une version existe. **Ne cliquez pas sur View secret value** (Afficher la valeur du secret) en production.
- `app<listmonk><tenant><id>-db-password` — le secret du mot de passe PostgreSQL. Utilisé à la fois par le service Cloud Run et le job `db-init`.

Sélectionnez l'un ou l'autre secret et consultez l'onglet **Replication** (Réplication) pour confirmer que le secret est répliqué dans la région du déploiement.

**Cloud SQL**

Accédez à **SQL** et ouvrez l'instance Cloud SQL de Listmonk. Domaines clés :
- **Overview** (Vue d'ensemble) : confirme le moteur PostgreSQL 15, le palier de l'instance et la taille de stockage.
- **Databases tab** (Onglet Bases de données) : la base de données `listmonk` doit y figurer. Après le premier déploiement, les tables du schéma de Listmonk seront présentes.
- **Users tab** (Onglet Utilisateurs) : l'utilisateur applicatif `listmonk` doit y figurer.
- **Connections tab** (Onglet Connexions) : examinez **Authorized networks** (Réseaux autorisés) et confirmez que seul le proxy d'authentification Cloud SQL (via le compte de service Cloud Run) y a accès. Aucune adresse IP publique ne doit être requise.
- **Backups tab** (Onglet Sauvegardes) : confirme le planning des sauvegardes automatiques et répertorie les fichiers de sauvegarde récents.
- **Operations tab** (Onglet Opérations) : affiche les opérations récentes, y compris l'historique des connexions du job `db-init`.

**Cloud Build**

Accédez à **Cloud Build → History** (Cloud Build → Historique) pour examiner les builds récents. Le déploiement initial déclenche un build pour empaqueter l'image conteneur Listmonk. Chaque entrée de build affiche le tag de l'image, la durée du build et les logs de chaque étape. Cliquez sur un build pour afficher les étapes du Dockerfile et la poussée finale `docker push` vers Artifact Registry.

**Artifact Registry**

Accédez à **Artifact Registry** et ouvrez le dépôt `listmonk`. Le dépôt répertorie tous les tags d'images poussés avec leurs empreintes (digests), leurs horodatages de poussée et leurs tailles. Confirmez que la dernière image est présente.

**Cloud Monitoring**

Accédez à **Monitoring → Uptime checks** et recherchez le test de disponibilité Listmonk. Le test interroge `/api/health` depuis plusieurs emplacements mondiaux. Un statut vert confirme que le service est accessible et sain depuis le réseau mondial de GCP.

Accédez à **Monitoring → Alerting** (Monitoring → Alertes) pour afficher les règles d'alerte actives créées par le module. `support_users` sont automatiquement ajoutés en tant que destinataires des notifications.

---

## 10. Exploration avec gcloud {#10-exploring-with-gcloud}

Les commandes gcloud suivantes offrent une visibilité opérationnelle sur le déploiement Cloud Run de Listmonk. Remplacez `PROJECT_ID`, `REGION` et `SERVICE_NAME` par les valeurs de votre déploiement. Le nom du service suit le modèle `app<listmonk><tenant><id>` — récupérez-le depuis la sortie Terraform `service_name`.

**Récupérer l'URL et la configuration du service :**

```bash
# Get the Cloud Run service URL
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="value(status.url)"

# Describe the full service configuration
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format=yaml
```

**Vérifier la santé du service et les révisions :**

```bash
# List all revisions and their traffic allocations
gcloud run revisions list \
  --service=SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(metadata.name,status.conditions[0].status,spec.containers[0].image,status.observedGeneration)"

# Check revision traffic split
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="value(spec.traffic[].percent,spec.traffic[].revisionName)"
```

**Diffuser et filtrer les logs :**

```bash
# Tail live logs from the Listmonk service
gcloud logging read \
  "resource.type=cloud_run_revision AND resource.labels.service_name=SERVICE_NAME" \
  --project=PROJECT_ID \
  --limit=50 \
  --freshness=10m \
  --format="table(timestamp,severity,textPayload)"

# Filter for errors only
gcloud logging read \
  "resource.type=cloud_run_revision AND resource.labels.service_name=SERVICE_NAME AND severity>=ERROR" \
  --project=PROJECT_ID \
  --limit=20

# View db-init job logs
gcloud logging read \
  "resource.type=cloud_run_job AND resource.labels.job_name~db-init" \
  --project=PROJECT_ID \
  --limit=30 \
  --format="table(timestamp,severity,textPayload)"
```

**Inspecter les secrets :**

```bash
# List all Secret Manager secrets in the project (filter by deployment)
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name~listmonk" \
  --format="table(name,replication.automatic,createTime)"

# Check secret versions for the admin password
gcloud secrets versions list LISTMONK_ADMIN_PASSWORD_SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(name,state,createTime)"

# Access the admin password (use with caution — only in break-glass scenarios)
gcloud secrets versions access latest \
  --secret=LISTMONK_ADMIN_PASSWORD_SECRET_NAME \
  --project=PROJECT_ID
```

**Inspection de Cloud SQL :**

```bash
# List Cloud SQL instances
gcloud sql instances list \
  --project=PROJECT_ID \
  --format="table(name,databaseVersion,settings.tier,region,state)"

# Describe the Listmonk instance
gcloud sql instances describe SQL_INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="yaml(databaseVersion,settings.tier,settings.ipConfiguration,state)"

# List databases on the instance
gcloud sql databases list \
  --instance=SQL_INSTANCE_NAME \
  --project=PROJECT_ID

# List users on the instance
gcloud sql users list \
  --instance=SQL_INSTANCE_NAME \
  --project=PROJECT_ID
```

**Jobs Cloud Run (db-init) :**

```bash
# List all Cloud Run Jobs in the region
gcloud run jobs list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(metadata.name,status.conditions[0].status,metadata.creationTimestamp)"

# Describe the db-init job
gcloud run jobs describe JOB_NAME \
  --region=REGION \
  --project=PROJECT_ID

# Manually execute the db-init job (e.g., after a database recreation)
gcloud run jobs execute JOB_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --wait
```

**Disponibilité et surveillance :**

```bash
# List uptime checks
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,httpCheck.path,period,checkerType)"

# List Cloud Monitoring alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].displayName)"
```

**Artifact Registry :**

```bash
# List images in the Listmonk repository
gcloud artifacts docker images list REGION-docker.pkg.dev/PROJECT_ID/listmonk \
  --project=PROJECT_ID \
  --format="table(image,tags,createTime)" \
  --include-tags

# List all tags for the Listmonk image
gcloud artifacts docker tags list REGION-docker.pkg.dev/PROJECT_ID/listmonk/listmonk \
  --project=PROJECT_ID
```

---

## 11. Comportements gérés par la plateforme {#11-platform-managed-behaviours}

Les comportements suivants sont appliqués automatiquement par `Listmonk CloudRun`, quelles que soient les valeurs des variables.

| Comportement | Détail |
|---|---|
| **PostgreSQL 15 requis** | Valeur par défaut `database_type = "POSTGRES_15"`. Listmonk ne prend pas en charge MySQL ou d'autres moteurs. |
| **Mot de passe administrateur généré automatiquement** | Généré par `Listmonk Common` et injecté dans le conteneur sous la forme `LISTMONK_ADMIN_PASSWORD` (un seul underscore ; l'ancien nom déprécié de type config `LISTMONK_app__admin_password` a été supprimé). Stocké dans Secret Manager, jamais dans le state. |
| **Variable d'environnement du mot de passe de base de données préconfigurée** | `db_password_env_var_name = "LISTMONK_db__password"` est préconfigurée afin que `App CloudRun` injecte le mot de passe de la base de données sous le nom correct pour la configuration de Listmonk. |
| **Chemin de téléchargement GCS Fuse** | `LISTMONK_upload__provider=filesystem` et `LISTMONK_upload__filesystem__upload_path=/listmonk/uploads` sont injectés automatiquement. Le bucket de téléchargements est monté sur `/listmonk/uploads` par défaut, de sorte que les fichiers importés survivent à un redémarrage. Vos propres entrées `gcs_volumes` sont ajoutées à ce montage. |
| **Job db-init par défaut** | Fourni par `Listmonk Common` lorsque `initialization_jobs = []`. La base de données PostgreSQL et l'utilisateur sont créés automatiquement. |
| **Mise en miroir des images activée** | `enable_image_mirroring = true` par défaut. L'image de base Listmonk est mise en miroir dans Artifact Registry avant le déploiement. |
| **Redis désactivé par défaut** | `enable_redis = false`. Listmonk ne requiert pas Redis pour un fonctionnement standard. |
| **Répertoire de scripts** | `scripts_dir` est résolu en `Listmonk_Common/scripts` lors de l'apply. |

---

## 12. Référence des variables {#12-variable-reference}

Toutes les variables configurables par l'utilisateur exposées par `Listmonk CloudRun`, triées par groupe d'interface utilisateur (UI), puis par ordre.

| Variable | Groupe | Valeur par défaut | Description |
|---|---|---|---|
| `project_id` | 1 | — | ID du projet GCP. **Obligatoire.** |
| `region` | 1 | `'us-central1'` | Région GCP pour toutes les ressources. |
| `tenant_id` | 2 | `'demo'` | Suffixe court ajouté à tous les noms de ressources. |
| `support_users` | 2 | `[]` | Adresses e-mail pour les alertes de surveillance. |
| `resource_labels` | 2 | `{}` | Libellés appliqués à toutes les ressources provisionnées. |
| `application_name` | 3 | `'listmonk'` | Nom de ressource de base. Ne pas modifier après le déploiement initial. |
| `display_name` | 3 | `'Listmonk'` | Nom lisible par l'humain. |
| `description` | 3 | (Description de Listmonk) | Description du service. |
| `application_version` | 3 | `'v6.2.0'` | Tag de l'image conteneur Listmonk. |
| `admin_username` | 3 | `'admin'` | Nom de connexion du premier administrateur, utilisé uniquement lors de la configuration initiale d'un site. Au moins 3 caractères : lettres, chiffres, points, tirets ou underscores. Avant le 28 décembre 2026, ce paramètre n'avait aucun effet et le premier administrateur était toujours `admin`. Si votre déploiement comporte un autre type de valeur enregistrée, telle qu'une adresse e-mail, la mise à jour suivante s'interrompt avec un message et ne modifie rien : définissez-le sur `admin` et relancez la mise à jour. Cela ne renomme pas un compte. |
| `deploy_application` | 4 | `true` | Définissez `false` pour un déploiement uniquement d'infrastructure. |
| `cpu_limit` | 4 | `'1000m'` | CPU par instance. |
| `memory_limit` | 4 | `'512Mi'` | Mémoire par instance. |
| `min_instance_count` | 4 | `1` | Nombre minimal d'instances. Un conteneur s'exécute et est facturé 24 h/24, ce qui permet aux campagnes planifiées et à l'expéditeur de campagnes de continuer à fonctionner sur un site inactif. Définissez `0` avec `cpu_always_allocated = false` pour laisser le site se mettre en veille lorsqu'il est inactif : c'est plus économique, mais les campagnes planifiées patientent alors jusqu'à la visite suivante. Le conteneur permanent coûte environ 39 $ de plus par mois qu'un site qui se met en veille en cas d'inactivité (1 CPU, 512 Mio ; tarif public, calculé). |
| `max_instance_count` | 4 | `1` | Nombre maximal d'instances en cours d'exécution. |
| `cpu_always_allocated` | 4 | `true` | Le conteneur conserve son CPU entre les requêtes, permettant aux campagnes planifiées et à l'expéditeur de campagnes de fonctionner sans visiteur. Définissez `false` avec `min_instance_count = 0` pour ne payer que pendant l'utilisation du site ; les campagnes planifiées attendent la visite suivante. |
| `execution_environment` | 4 | `'gen2'` | Gen2 requis pour les montages GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Durée maximale des requêtes en secondes. |
| `enable_cloudsql_volume` | 4 | `true` | Proxy sidecar Auth Proxy pour les connexions par socket Unix à PostgreSQL. |
| `cloudsql_volume_mount_path` | 4 | `'/cloudsql'` | Chemin du conteneur pour le socket Unix du proxy d'authentification. |
| `container_port` | 4 | `9000` | Port HTTP natif de Listmonk. |
| `container_protocol` | 4 | `'http1'` | `'http1'` ou `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Met l'image Listmonk en miroir dans Artifact Registry. |
| `traffic_split` | 4 | `[]` | Allocation de trafic Canary/bleu-vert. |
| `max_revisions_to_retain` | 4 | `7` | Nombre maximal de révisions Cloud Run à conserver. |
| `service_annotations` | 4 | `{}` | Annotations Cloud Run avancées. |
| `service_labels` | 4 | `{}` | Libellés appliqués au service Cloud Run. |
| `ingress_settings` | 5 | `'all'` | `'all'`, `'internal'` ou `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` ou `'ALL_TRAFFIC'`. |
| `enable_iap` | 5 | `false` | Active IAP nativement sur le service Cloud Run. |
| `iap_authorized_users` | 5 | `[]` | Utilisateurs/SA autorisés à accéder à IAP. |
| `iap_authorized_groups` | 5 | `[]` | Groupes Google autorisés à accéder à IAP. |
| `environment_variables` | 6 | `{}` | Variables d'environnement en texte clair. |
| `secret_environment_variables` | 6 | `{}` | Références Secret Manager. |
| `secret_propagation_delay` | 6 | `30` | Secondes à attendre après la création du secret. |
| `secret_rotation_period` | 6 | `'2592000s'` | Fréquence de notification de rotation de Secret Manager. |
| `backup_schedule` | 7 | `'0 2 * * *'` | Expression Cron (UTC) pour les sauvegardes automatisées. |
| `backup_retention_days` | 7 | `7` | Jours de rétention des fichiers de sauvegarde dans GCS. |
| `enable_backup_import` | 7 | `false` | Déclenche une restauration unique lors de l'apply. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (le bucket des sauvegardes) ou `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Non utilisé. L'import lit `backup_file` : un nom de fichier dans le bucket de sauvegardes, ou l'ID de fichier lorsque `backup_source = "gdrive"`. |
| `backup_format` | 7 | `'sql'` | Format de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |
| `enable_cicd_trigger` | 8 | `false` | Provisionne un déclencheur GitHub Cloud Build. |
| `github_repository_url` | 8 | `""` | URL HTTPS complète du dépôt GitHub. |
| `github_token` | 8 | `""` | PAT GitHub. Requis lors du premier apply. Sensible. |
| `github_app_installation_id` | 8 | `""` | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Configuration avancée du déclencheur Cloud Build. |
| `enable_cloud_deploy` | 8 | `false` | Provisionne un pipeline de livraison progressive Cloud Deploy. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Étapes de promotion Cloud Deploy ordonnées. |
| `enable_binary_authorization` | 8 | `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestation. La politique s'applique à l'ensemble du projet et se configure dans `Services_GCP` (`binauthz_evaluation_mode`). |
| `enable_custom_sql_scripts` | 9 | `false` | Exécute des scripts SQL depuis GCS après le provisionnement. |
| `custom_sql_scripts_bucket` | 9 | `""` | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | 9 | `""` | Préfixe de chemin dans le bucket. |
| `custom_sql_scripts_use_root` | 9 | `false` | Exécute les scripts en tant qu'utilisateur root de la base de données. |
| `nfs_instance_name` | 9 | `""` | Nom d'une VM GCE NFS existante. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | 9 | `'app-nfs'` | Nom de base pour la VM NFS intégrée. L'identifiant de déploiement y est ajouté. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |
| `enable_cloud_armor` | 10 | `false` | Provisionne un équilibreur de charge HTTPS global + Cloud Armor WAF. |
| `admin_ip_ranges` | 10 | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | 10 | `[]` | Domaines personnalisés avec certificats SSL gérés par Google. |
| `enable_cdn` | 10 | `false` | Active Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` | 10 | `7` | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Supprime automatiquement les images non taguées d'Artifact Registry. |
| `image_retention_days` | 10 | `30` | Jours après lesquels les images sont éligibles à la suppression. |
| `create_cloud_storage` | 11 | `true` | Définissez `false` pour ignorer la création du bucket GCS. |
| `storage_buckets` | 11 | `[]` | Buckets GCS supplémentaires à provisionner. |
| `enable_nfs` | 11 | `false` | Provisionne un stockage partagé NFS. Non requis pour les déploiements Listmonk standard. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Chemin du conteneur où NFS est monté. |
| `gcs_volumes` | 11 | `[]` | Buckets GCS à monter via GCS Fuse. Le bucket des imports (uploads) est également toujours monté sur `/listmonk/uploads` ; vos entrées s'y ajoutent. Une entrée disposant de ce chemin de montage se substitue à lui. |
| `manage_storage_kms_iam` | 11 | `false` | Crée une clé CMEK KMS et active CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | 11 | `false` | Crée une clé KMS Artifact Registry pour le chiffrement des images au repos. |
| `database_type` | 12 | `'POSTGRES_15'` | Moteur Cloud SQL. Ne pas modifier — Listmonk requiert PostgreSQL. |
| `db_name` | 12 | `'listmonk'` | Nom de la base de données PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | 12 | `'listmonk'` | Utilisateur applicatif PostgreSQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, cette dernière et son utilisateur portent le nom du déploiement. |
| `db_password_env_var_name` | 12 | `'LISTMONK_db__password'` | Nom de la variable d'environnement pour l'injection du mot de passe de la base de données. Ne pas modifier. |
| `database_password_length` | 12 | `32` | Longueur du mot de passe auto-généré. Plage : 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Rotation automatisée du mot de passe sans interruption de service. |
| `rotation_propagation_delay_sec` | 12 | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |
| `initialization_jobs` | 13 | `[]` | Jobs Cloud Run ponctuels (one-shot). Laisser vide pour le job par défaut `db-init`. |
| `cron_jobs` | 13 | `[]` | Jobs Cloud Run planifiés récurrents. |
| `startup_probe` | 14 | `{ enabled=true, type="TCP", path="/api/health", initial_delay_seconds=30, failure_threshold=30, ... }` | Sonde de démarrage (startup). TCP — `/api/health` requiert une authentification de session. |
| `liveness_probe` | 14 | `{ enabled=false, type="HTTP", path="/api/health", initial_delay_seconds=30, failure_threshold=3, ... }` | Sonde de vivacité (liveness). Désactivée par défaut. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/api/health" }` | Test de disponibilité (uptime check) Cloud Monitoring. Désactivé par défaut. |
| `alert_policies` | 14 | `[]` | Politiques d'alerte métrique Cloud Monitoring. |
| `enable_redis` | 21 | `false` | Intégration Redis. Non requise pour Listmonk. |
| `redis_host` | 21 | `""` | Nom d'hôte / IP de Redis. |
| `redis_port` | 21 | `'6379'` | Port TCP Redis (chaîne). |
| `redis_auth` | 21 | `""` | Mot de passe d'authentification Redis. Sensible. |
| `enable_vpc_sc` | 22 | `false` | Enregistre les appels d'API dans le périmètre VPC-SC du projet. |
| `vpc_cidr_ranges` | 22 | `[]` | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | 22 | `true` | Enregistre les violations VPC-SC sans bloquer. Définissez `false` pour appliquer. |
| `organization_id` | 22 | `""` | ID de l'organisation GCP pour VPC-SC. Découvert automatiquement à partir du projet si vide. |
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
| `storage_buckets` | Buckets de stockage GCS créés. |
| `container_image` | Image de conteneur utilisée pour le déploiement. |
| `cicd_enabled` | Indique si le pipeline CI/CD est activé. |
| `github_repository_url` | URL du dépôt GitHub connecté pour le CI/CD. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, valeur par défaut admin). |

---

## 14. Pièges de configuration et valeurs par défaut judicieuses {#14-configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonction dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `project_id` | _(obligatoire)_ | **Critique** | Pas de valeur par défaut — le déploiement échoue immédiatement. |
| `database_type` | `"POSTGRES_15"` | **Critique** | Listmonk prend exclusivement en charge PostgreSQL. Le passage à MySQL ou SQL Server entraîne l'échec de Listmonk au démarrage. |
| `db_name` | `"listmonk"` | **Critique** | ment — sa modification amène Terraform à recréer la base de données, ce qui détruit tous les abonnés, campagnes et paramètres. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, cette dernière et son utilisateur portent le nom du déploiement. |
| `db_user` | `"listmonk"` | **Critique** | ment — sa modification recrée l'utilisateur Cloud SQL et invalide tous les identifiants stockés. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, cette dernière et son utilisateur portent le nom du déploiement. |
| `db_password_env_var_name` | `"LISTMONK_db__password"` | **Critique** | Listmonk lit ce nom exact de variable d'environnement pour son mot de passe de base de données. Le modifier empêche Listmonk de se connecter à PostgreSQL au démarrage. |
| `min_instance_count` | `1` (défaut) | **Moyen** | Avec `0`, défini conjointement avec `cpu_always_allocated = false`, le site se met en veille en cas d'inactivité et coûte moins cher, mais les campagnes planifiées attendent la visite suivante. L'identifiant API reste sûr dans les deux cas : l'utilisateur API auto-réparateur initialisé par la base de données garantit qu'une instance démarrée à froid recharge toujours un identifiant valide. |
| `memory_limit` | `"512Mi"` | **Moyen** | Suffisant pour les petites listes. Les listes comptant des millions d'abonnés ou un traitement de campagnes simultané peuvent saturer 512Mi sous charge. Augmentez à 1–2 Gi pour les déploiements de production avec un grand nombre d'abonnés. |
| `enable_cloudsql_volume` | `true` | **Critique** | Listmonk se connecte par défaut à PostgreSQL via le socket Unix Auth Proxy. La désactivation du volume sans fournir de chemin de connexion TCP entraîne l'échec de toutes les opérations de base de données. |
| `gcs_volumes` | `[]` | **Moyen** | Le bucket des imports est monté sur `/listmonk/uploads` que cette liste soit vide ou non. Une entrée personnalisée disposant de ce chemin de montage se substitue au montage par défaut ; les fichiers importés sont alors conservés dans votre bucket. |
| `ingress_settings` | `"all"` | **Moyen** | `"all"` expose l'interface d'administration de Listmonk à l'internet public. Pour les déploiements de bulletins d'information internes, envisagez `enable_iap = true` ou `ingress_settings = "internal"`. |
| `enable_cloud_armor` | `false` | **Moyen** | Sans Cloud Armor, l'API et l'interface d'administration de Listmonk sont exposées sans protection WAF. Les listes d'abonnés à grande échelle constituent des cibles de choix pour le web scraping. Recommandé pour tout déploiement en production. |
| `backup_retention_days` | `7` | **Moyen** | Sept jours sont insuffisants pour les bases de données d'abonnés en production. La perte de données d'abonnés, de l'historique des campagnes et des enregistrements de désabonnement représente un risque de conformité sérieux. Augmentez à 30 jours ou plus pour tout déploiement en production. |
| `enable_backup_import` | `false` | **Critique** | Requiert que `backup_file` désigne un fichier existant dans le bucket de sauvegardes (ou un ID de fichier sur Google Drive). L'activation avec une valeur `backup_file` erronée provoque l'échec du job Cloud Run de restauration lors de l'apply. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | **Moyen** | Listmonk doit joindre des fournisseurs SMTP/API externes pour l'envoi des campagnes. `PRIVATE_RANGES_ONLY` autorise l'accès sortant public direct. Le passage à `"ALL_TRAFFIC"` avec un pare-feu VPC restrictif bloquera les connexions SMTP/API sortantes et empêchera silencieusement la distribution des campagnes. |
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

- [Lab pratique : Listmonk sur Cloud Run](../labs/Listmonk_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Guide de configuration du module Listmonk GKE](Listmonk_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Module de configuration partagée commune de Listmonk](Listmonk_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Twenty CRM sur Google Cloud Run](Twenty_CloudRun.md), [Cal.com sur Google Cloud Run](CalCom_CloudRun.md), [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [Metabase sur Google Cloud Run](Metabase_CloudRun.md) dans la solution **CRM & Sales Operations**.
