---
title: "Twenty CRM sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Twenty CRM sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Twenty_CloudRun.md @ cd6b5825 sha256:404919841e53 -->

# Twenty CRM sur Google Cloud Run {#twenty-crm-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Twenty_CloudRun.png" alt="Twenty CRM on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Twenty est un CRM open source avec plus de 25 000 étoiles sur GitHub, conçu comme
une alternative moderne et conviviale pour les développeurs à Salesforce et HubSpot.
Ce module déploie Twenty sur **Cloud Run v2** au-dessus de la fondation
[App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Twenty et sur la façon de
les explorer et de les exploiter depuis la console Google Cloud et la ligne de
commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité
de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de
vie du déploiement — veuillez vous référer au
[guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Twenty sur RAD, et comment cela se compare {#what-twenty-costs-on-rad-and-how-that-compares}

**L'exécution de Twenty sur Cloud Run dans votre propre projet Google Cloud coûte environ 83,61 $ US/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 110 crédits (11 $ US) facturé une seule fois au moment du déploiement. Twenty est un CRM moderne et open source positionné comme une alternative à Salesforce et HubSpot, donc la comparaison honnête se fait par rapport aux prix SaaS par utilisateur plutôt qu'à un simple serveur. Dans un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous — ou voir le [guide GKE](Twenty_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 83,61 $ US/mois, facturé par Google au prix catalogue | ~67 crédits/jour (environ 2 010/mois, 201 $ US au prix de la recharge), mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | 13,16 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **83,61 $ US** |


### Comment cela se compare {#how-it-compares}

- Le cloud hébergé de Twenty facture **par utilisateur, par mois** : Pro est à 9 $/utilisateur/mois et Organization à 19 $/utilisateur/mois, tous deux facturés annuellement, avec Enterprise à partir de 50 000 $/an pour une isolation à locataire unique — vérifié sur la page de tarification de Twenty, le 8 octobre 2026. Une équipe de vente de cinq personnes sur le plan Pro coûte 45 $/mois et continue de croître avec les effectifs ; le coût d'exécution du projet propre à RAD est un forfait d'environ 84 $ US/mois, que l'équipe compte 5 ou 50 utilisateurs.
- Salesforce et HubSpot, les acteurs historiques que Twenty est conçu pour remplacer, commencent leurs niveaux CRM payants bien au-dessus de 25-50 $/utilisateur/mois, ce qui est l'écart que Twenty (et RAD qui l'exécute) vise à combler.
- Une comparaison avec un VPS autogéré, dimensionné selon les valeurs par défaut de Twenty (1 vCPU / 2 GiB) : un Hetzner CPX22 ou un Droplet DigitalOcean de 2 vCPU/4 Go coûte environ 24 $/mois — moins cher en termes de trésorerie, plus votre propre temps pour les sauvegardes et les correctifs Postgres, ce que Cloud SQL et Secret Manager gérés par RAD couvrent.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et cela ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de
supprimer purement et simplement le projet — la suppression logique récupérable de 30 jours de
Google. Contrairement à la suppression d'un seul module, cela ne **détruit pas** Cloud SQL,
aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement,
et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. La restauration ne peut donc pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google
de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter
une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été
détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est
une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de
module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque
déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement
la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le
supprime définitivement — et la restauration est admise comme la création d'un nouveau projet,
donc votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour
le palier sandbox qui convient à la plupart des utilisations d'étude/démo). Google indique que
la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une
restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression différée Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Twenty et que vous souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime les ressources définitivement, et ramener Twenty signifie redéployer à partir de zéro. Cela coûte environ 113-116 crédits dans votre propre projet, ou environ 102-105 crédits dans un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si Twenty reste inutilisé assez longtemps pour que le coût de redéploiement soit inférieur à son propre coût d'exécution — environ 4 jours ou plus dans votre propre projet (environ 2,79 $ US par jour), ou environ 2 jours ou plus dans un projet géré par RAD (67 crédits par jour).

Données d'abord : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à extraire la dernière sauvegarde avant la suppression si vous souhaitez la conserver. Les fichiers importés se trouvent dans le bucket `gcs-<application_name><prefix>-storage`, qui est également supprimé avec le déploiement. Extrayez-les également si vous souhaitez les conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits non utilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [tarification de Twenty](https://twenty.com/pricing).

## 1. Vue d'ensemble {#1-overview}

Twenty s'exécute comme un conteneur Node.js sur Cloud Run v2. Le déploiement relie un
ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 2 vCPU / 2 GiB par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Twenty ne prend pas en charge MySQL |
| Stockage objet | Cloud Storage | Un bucket dédié, toujours créé et monté par défaut pour les fichiers importés |
| Jobs en arrière-plan | Redis (optionnel) | bull-mq lorsqu'activé ; pg-boss (basé sur PostgreSQL) par défaut sans infrastructure supplémentaire |
| Secrets | Secret Manager | Secret d'application généré automatiquement (`APP_SECRET` / `ENCRYPTION_KEY`), mot de passe du premier administrateur et mot de passe de la base de données |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app`, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** La sélection de MySQL ou `NONE` empêche le démarrage.
- **Redis est activé par défaut.** Twenty v0.4+ code en dur Redis pour le stockage de session et de cache — sans une connexion Redis valide, Twenty ne démarre pas. Lorsque `redis_host` est laissé vide, l'IP de la VM NFS de la plateforme est utilisée (nécessite `enable_nfs = true` ou un `redis_host` explicite).
- **pg-boss est la file d'attente de jobs lorsque Redis est désactivé.** Il ne nécessite aucune infrastructure supplémentaire et utilise directement la base de données PostgreSQL.
- **Les fichiers importés sont conservés dans un bucket Cloud Storage.** Le bucket `gcs-<application_name><prefix>-storage` est monté sur `/app/packages/twenty-server/.local-storage` par défaut, de sorte que les photos de profil et les pièces jointes survivent à un redémarrage.
- **Quatre jobs d'initialisation s'exécutent avant le démarrage du serveur.** `db-init` crée la base de données et l'utilisateur ; `twenty-migrate` exécute les migrations de schéma TypeORM ; `twenty-verify` est un job de garde qui fait échouer l'apply si le schéma `core` ne comporte aucune table, permettant de détecter de manière explicite une migration en concurrence ou en échec au lieu de livrer un service sain sur une base de données vide ; `create-admin` crée le premier administrateur. Les migrations de base de données sont désactivées dans le conteneur principal (`DISABLE_DB_MIGRATIONS=true`) afin de garantir des démarrages à froid rapides après le premier démarrage.
- **`SERVER_URL` et `FRONT_BASE_URL` doivent être définis manuellement.** Sans eux, les liens d'API, CORS et les invitations par e-mail sont rompus.
- Le **APP_SECRET / ENCRYPTION_KEY** est généré automatiquement et stocké dans Secret Manager ; vous ne le définissez jamais en texte clair.
- **Mot de passe administrateur généré.** Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` indique le secret Secret Manager qui contient le mot de passe de `admin@example.com`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont
rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Twenty {#a-cloud-run--the-twenty-service}

Twenty s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre minimum et maximum d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Twenty stocke toutes les données applicatives (contacts, pipelines, objets personnalisés) dans une instance gérée Cloud SQL for PostgreSQL 15. Le service se connecte de manière privée via le **Cloud SQL Auth Proxy** sur une socket Unix (pas d'IP publique). Lors du premier déploiement, quatre Jobs d'initialisation s'exécutent en séquence : `db-init` crée la base de données et l'utilisateur, `twenty-migrate` exécute les migrations de schéma en utilisant le point d'entrée propre à Twenty, `twenty-verify` protège contre un schéma vide en faisant échouer l'apply si les migrations n'ont créé aucune table en réalité, et `create-admin` crée le premier administrateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le
modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage (stockage de fichiers) {#c-cloud-storage-file-storage}

Le bucket **Cloud Storage** `gcs-<application_name><prefix>-storage` est toujours créé. Par défaut, il est monté dans le conteneur sur `/app/packages/twenty-server/.local-storage` avec GCS Fuse. Twenty conserve `STORAGE_TYPE=local` et écrit les fichiers importés (photos de profil, pièces jointes) dans ce chemin, de sorte qu'ils sont stockés dans le bucket et survivent à un redémarrage. Testé sur un site réel le 25 décembre 2026 : avec l'ancien code, un fichier importé disparaissait après un redémarrage (HTTP 404) ; avec le montage, il était toujours présent, identique, après un redémarrage et après un nouvel apply.

Vos propres `gcs_volumes` sont ajoutés au montage par défaut. Le montage par défaut est omis uniquement dans les cas suivants :

- `enable_gcs_storage = true`. Twenty utilise alors l'API compatible S3 de GCS (`STORAGE_TYPE=s3`) sur le même bucket. Cela nécessite des clés HMAC (voir la remarque ci-dessous).
- L'une de vos entrées `gcs_volumes` possède le même `mount_path`.
- Le disque partagé : `enable_nfs = true` avec `nfs_mount_path` à cet emplacement.

Dans les deux derniers cas, les fichiers importés résident sur ce montage à la place. Ces règles ont été vérifiées lors d'un plan, et non sur un site en cours d'exécution.

Avec `create_cloud_storage = false`, le module ne crée aucun bucket mais monte tout de même
`gcs-<application_name><prefix>-storage`. Créez d'abord un bucket portant ce nom, sinon
le site ne démarre pas (d'après le code, non testé).
Sur Cloud Run, le point de montage nécessite `execution_environment = "gen2"`, ce qui correspond à la valeur par défaut (d'après le
code, non testé).

**Mise à jour d'un déploiement existant :** les fichiers importés avant la mise à jour se trouvent dans le
conteneur, et non dans le bucket. La mise à jour remplace le conteneur et ces fichiers sont perdus.
Rien ne les copie. Téléchargez-les depuis Twenty avant d'appliquer la mise à jour.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/       # bucket name is in the Outputs
  ```

Note : lorsque `enable_gcs_storage = true`, vous devez fournir les clés HMAC GCS via
`secret_environment_variables` (`STORAGE_S3_ACCESS_KEY_ID` et
`STORAGE_S3_SECRET_ACCESS_KEY`). Générez-les dans la Console sous Cloud Storage →
Paramètres → Interopérabilité.

### D. Redis (jobs en arrière-plan) {#d-redis-background-jobs}

Redis prend en charge le stockage de session et de cache de Twenty dans la v0.4+ et, lorsqu'il est activé, bascule le traitement en arrière-plan vers **bull-mq**. Sans Redis, Twenty utilise **pg-boss** (une file d'attente de jobs basée sur PostgreSQL) sans infrastructure supplémentaire. Lorsque `redis_host` est vide et `enable_nfs = true`, l'IP de la VM NFS est utilisée comme hôte Redis.

Le worker d'arrière-plan s'exécute aux côtés du serveur dans le même conteneur et consomme la file d'attente bull-mq ;
aucun service supplémentaire n'est nécessaire.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le secret de l'application Twenty (`APP_SECRET` / `ENCRYPTION_KEY`), le mot de passe du premier administrateur
(utilisé uniquement par le job `create-admin`) et le mot de passe de la base de données
sont stockés dans Secret Manager et injectés dans le service au moment de l'exécution ; le texte en clair n'apparaît
jamais dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et de contrôle d'egress VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des vérifications de disponibilité et des stratégies d'alerte optionnelles.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Twenty {#3-twenty-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Quatre jobs d'initialisation s'exécutent séquentiellement avant
  que le service ne démarre :
  1. `db-init` — se connecte à Cloud SQL via le socket Unix du proxy d'authentification, crée la base de données et l'utilisateur PostgreSQL, accorde les privilèges et installe l'extension `uuid-ossp`. Il est idempotent et peut être réexécuté en toute sécurité.
  2. `twenty-migrate` — exécute le point d'entrée de Twenty (`twenty-entrypoint.sh`) avec
     `DISABLE_DB_MIGRATIONS=false`, en effectuant les migrations de schéma TypeORM. `max_retries = 3` car l'instance Cloud SQL d'un nouveau tenant
     peut encore être en phase de stabilisation lorsque ce job s'exécute en concurrence.
  3. `twenty-verify` — un job de garde (`depends_on_jobs = ["twenty-migrate"]`) qui vérifie
     que le schéma `core` contient bien des tables et **provoque l'échec de l'apply** si ce n'est pas le cas. Cela
     existe parce qu'un échec de job d'initialisation ne provoque PAS en soi l'échec de l'apply du module — sans
     cette garde, un job `twenty-migrate` en concurrence ou en échec pourrait silencieusement déployer un
     service apparemment sain pointant vers une base de données VIDE (chaque requête backend échoue alors avec
     `relation "core.keyValuePair" does not exist"`, et l'interface affiche "Unable to Reach
     Back-end").
  4. `create-admin` — s'exécute après `twenty-verify`. Si Twenty n'a aucun utilisateur, il crée
     `admin@example.com` et un espace de noms nommé "Twenty", que vous pouvez renommer.
     L'espace de noms n'est finalisé que lorsque ce propriétaire se connecte pour la première fois et
     confirme son nom. Jusqu'alors, chaque appel d'enregistrement de l'API répond par l'erreur 500
     "No data sources found", connectez-vous donc une fois avant de connecter quoi que ce soit à l'API.
  Inspectez-les après le déploiement :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le job de configuration `create-admin` crée le compte avant que le site ne soit créé ou mis à jour. Un site qui contient déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour repérer les comptes que vous ne connaissez pas.
- **Migrations désactivées au démarrage normal.** Le conteneur principal s'exécute avec
  `DISABLE_DB_MIGRATIONS=true` afin que les migrations ne s'exécutent que via le job `twenty-migrate`.
  Cela réduit le temps de démarrage à froid de plusieurs minutes à quelques secondes lors des démarrages ultérieurs.
- **Jobs d'arrière-plan.** Lorsque Redis est désactivé (mode pg-boss), les jobs d'arrière-plan — envoi
  d'e-mails, distribution de webhooks, synchronisation de données — sont traités par le service principal. Lorsque Redis
  Le worker d'arrière-plan s'exécute aux côtés du serveur dans le même conteneur et est
  redémarré s'il s'arrête.
  Inspecter les jobs :
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **Chemin de santé.** La sonde de démarrage interroge `/healthz` avec un délai initial de 120 secondes et jusqu'à 40 échecs (~10 minutes) pour accommoder les migrations au premier démarrage. La sonde de vivacité interroge `/healthz` avec un délai initial de 30 secondes.
- **`SERVER_URL` est requis.** Sans cela, Twenty génère des liens d'API brisés, des erreurs CORS se produisent sur tous les appels d'API et les invitations par e-mail échouent. Définissez-le via `environment_variables` :
  ```bash
  environment_variables = {
    SERVER_URL     = "https://crm.example.com"
    FRONT_BASE_URL = "https://crm.example.com"
  }
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Twenty sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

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
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `twenty` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Twenty CRM` | Nom convivial affiché dans la Console. |
| `description` | _(défini)_ | Description du service. |
| `application_version` | `latest` | Tag de version de l'image Twenty. **Épinglez à une version spécifique pour la production** (par exemple, `0.50.0`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. 2 vCPU recommandés pour la production. |
| `memory_limit` | `2Gi` | Mémoire par instance. Augmentez à `4Gi` pour les grands ensembles de données. |
| `min_instance_count` | `0` | Instances minimales. Avec `0`, les jobs d'arrière-plan attendent qu'un utilisateur visite le site. |
| `max_instance_count` | `3` | Instances maximales. |
| `cpu_always_allocated` | `false` | Le worker d'arrière-plan s'exécute dans ce conteneur. Définissez `true` avec `min_instance_count = 1` pour maintenir les workflows, les webhooks et la synchronisation des e-mails actifs entre les visites. |
| `container_port` | `3000` | Twenty écoute sur le port 3000. Ne pas modifier sauf si vous utilisez une image personnalisée. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour les connexions de socket Unix. |
| `execution_environment` | `gen2` | Gen2 requis pour le réseau VPC. |
| `container_image_source` | `custom` | `custom` (Cloud Build) ou `prebuilt` (URI d'image existant). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Twenty dans Artifact Registry. |
| `traffic_split` | `[]` | Allocation de trafic Canary/bleu-vert entre les révisions. |
| `max_revisions_to_retain` | `7` | Nombre d'anciennes révisions à conserver. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. Utile pour l'accès CRM interne. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service (tous / interne / LB uniquement). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres en texte clair. **Définissez `SERVER_URL` et `FRONT_BASE_URL` ici.** |
| `secret_environment_variables` | `{}` | Mappage de var d'env → nom de secret Secret Manager. Utilisez pour `STORAGE_S3_ACCESS_KEY_ID` et `STORAGE_S3_SECRET_ACCESS_KEY` lorsque le stockage GCS est activé. |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer le service. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmentez pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `ENCRYPTION_KEY` : les identifiants des comptes connectés à Twenty (e-mail et calendrier) et d'autres valeurs qu'il maintient chiffrées. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la lors du premier déploiement du site sur lequel vous restaurez : `restore_data_keys = { ENCRYPTION_KEY = "..." }`. Une clé n'est générée que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

### Groupe 8 — CI/CD et autorisation binaire {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. Doit correspondre à `SERVER_URL`. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend LB. Nécessite `enable_cloud_armor = true`. |
| `enable_cloud_armor` / `admin_ip_ranges` | désactivé | Attacher une politique WAF / restreindre l'accès privilégié. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Bascule Twenty vers l'API compatible S3 (`STORAGE_TYPE=s3`) sur le bucket de stockage. Nécessite des clés HMAC. Le point de montage des uploads par défaut n'est alors pas ajouté. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Buckets supplémentaires / points de montage GCS Fuse. Vos propres `gcs_volumes` sont ajoutés au point de montage des uploads par défaut. |
| `enable_nfs` | `false` | Volume NFS (Filestore). Non requis pour Twenty ; activer uniquement si l'IP NFS est utilisée comme hôte Redis. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe — ne pas modifier. Options : `POSTGRES_15`, `POSTGRES_14`, `POSTGRES_13`. |
| `db_name` | `twenty` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `twenty` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires facultatifs sous lesquels les détails de connexion sont injectés. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs intégrés `db-init`, `twenty-migrate`, `twenty-verify` et `create-admin`. Les jobs que vous ajoutez s'exécutent en parallèle ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents supplémentaires déclenchés par Cloud Scheduler. |
| `additional_services` | `[]` | Services Cloud Run supplémentaires. Non nécessaire pour les jobs d'arrière-plan. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `/healthz`, délai de 120 s, 40 échecs | Sondes `/healthz` ; autorise jusqu'à 12 minutes au total, dont les 120 premières secondes constituent une attente fixe à chaque démarrage. Les migrations s'exécutent avant le démarrage dans le job `twenty-migrate`. |
| `liveness_probe` / `health_check_config` | HTTP `/healthz`, délai 30s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/healthz` | Vérification de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Activer Redis. Requis pour Twenty v0.4+ ; la désactivation force pg-boss. |
| `redis_host` | `""` | Point de terminaison Redis. Lorsqu'il est vide, l'IP de la VM NFS est utilisée (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — Contrôles de service VPC et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id` explicite). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, vérifications de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails du dépôt CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence si incorrect |
|---|---|---|---|
| `SERVER_URL` / `FRONT_BASE_URL` (dans `environment_variables`) | URL publique du déploiement | Critique | Les liens d'API sont rompus, les erreurs CORS bloquent toutes les requêtes, les invitations par e-mail échouent. Définir avant la première utilisation. |
| `database_type` | `POSTGRES_15` | Critique | Twenty nécessite PostgreSQL ; MySQL ou `NONE` interrompt les migrations de schéma et le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_cloudsql_volume` | `true` | Critique | Twenty se connecte via le socket Unix du proxy d'authentification ; la désactivation supprime le socket et interrompt toutes les connexions à la base de données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans `backup_file` valide fait échouer le job d'importation. Ne restaure que dans une base de données vide. Sur un site en cours d'exécution, l'importation s'arrête, rien n'est modifié et la mise à jour échoue. |
| `APP_SECRET` / `ENCRYPTION_KEY` (auto-généré) | ne pas faire pivoter manuellement | Critique | La rotation du secret invalide toutes les sessions JWT actives, déconnectant immédiatement chaque utilisateur. |
| `enable_redis` | `true` (requis dans v0.4+) | Élevé | Sans Redis, Twenty v0.4+ ne démarre pas ; le stockage de session et de cache est codé en dur pour Redis. |
| `redis_host` | hôte explicite ou `enable_nfs = true` | Élevé | Lorsque `enable_redis = true` et `redis_host` est vide sans VM NFS, l'URL Redis est vide et Twenty ne parvient pas à se connecter. |
| `create_cloud_storage` | `true` | Critique | Avec `false`, le module ne crée aucun bucket mais monte tout de même `gcs-<application_name><prefix>-storage` pour les fichiers importés. Sans bucket portant ce nom, le site ne démarre pas (d'après le code, non testé). |
| `STORAGE_S3_ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` | via `secret_environment_variables` | Élevé | Lorsque le stockage GCS est activé, les clés HMAC ne sont pas auto-générées ; toutes les opérations de fichiers échouent sans elles. |
| `memory_limit` | `2Gi` | Élevé | En dessous de 1 GiB, le processus Node.js est tué par manque de mémoire sous charge. |
| `application_version` | version épinglée (par exemple, `0.50.0`) | Élevé | `latest` se résout en une image différente à chaque exécution de Cloud Build, rendant les retours arrière imprévisibles. |
| `container_port` | `3000` | Élevé | Le serveur de Twenty écoute sur le port 3000 ; toute autre valeur entraîne l'échec permanent des vérifications de santé. |
| `startup_probe` | HTTP `/healthz`, délai généreux | Critique | Une fenêtre trop courte arrête le serveur avant qu'il ne soit prêt. Les migrations s'exécutent dans le job `twenty-migrate` au préalable. |
| `min_instance_count` | `1` | Critique | `0` arrête les jobs d'arrière-plan tant que personne n'utilise le site, et génère des démarrages à froid (cold starts). |
| `cpu_always_allocated` | `true` si vous dépendez de workflows ou de la synchronisation des e-mails | Élevé | Avec la valeur par défaut `false`, les workflows, les webhooks et la synchronisation des e-mails s'arrêtent entre les visites de pages. |
| `enable_iap` / `enable_cloud_armor` | activer pour les déploiements non publics | Moyen | L'interface CRM est autrement accessible publiquement. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Moyen | Lorsque Memorystore Redis est utilisé, son IP privée peut nécessiter `ALL_TRAFFIC` pour le routage. |
| `organization_id` | défini explicitement pour VPC-SC | Moyen | Le périmètre VPC-SC n'est pas activé sans cela — `enable_vpc_sc = true` n'a aucun effet. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**. La configuration
d'application spécifique à Twenty partagée avec la variante GKE est décrite dans
**[Twenty_Common](Twenty_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : Twenty sur Cloud Run](../labs/Twenty_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Twenty CRM sur GKE Autopilot](Twenty_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Twenty Common — Configuration d'application partagée](Twenty_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Cal.com sur Google Cloud Run](CalCom_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [Metabase sur Google Cloud Run](Metabase_CloudRun.md) dans la solution **CRM & Sales Operations**.
