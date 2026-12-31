---
title: "SimpleRisk sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de SimpleRisk sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/SimpleRisk_CloudRun.md @ cd6b5825 sha256:4a153afa9972 -->

# SimpleRisk sur Google Cloud Run {#simplerisk-on-google-cloud-run}

SimpleRisk est une plateforme de gouvernance, de gestion des risques et de conformité (GRC) gratuite et open source. Les équipes de sécurité et de conformité l'utilisent pour tenir un registre des risques, évaluer les risques, planifier et suivre les mesures d'atténuation, effectuer des revues de gestion et conserver un historique auditable pour les évaluateurs. Ce module déploie SimpleRisk sur **Cloud Run v2** au-dessus de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par SimpleRisk et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à chaque application Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte SimpleRisk sur RAD, et comment cela se compare {#what-simplerisk-costs-on-rad-and-how-that-compares}

**L'exécution de SimpleRisk dans votre propre projet GCP coûte environ 70,19 $/mois en frais Google Cloud ; les frais de module de RAD sont de 75 crédits uniques (ou 67,5 crédits dans un projet géré par RAD), couvrant la configuration et le support — pas la facture cloud continue, que Google vous facture directement dans votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré par RAD.**
Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une fois | 67,5 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | ~70,19 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~61 crédits/jour, facturé à l'heure par RAD au prix catalogue plus marge |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **70,19 $** |

### Comment cela se compare {#how-it-compares}

- L'édition hébergée de SimpleRisk commence à **5 000 $/an** (environ 417 $/mois, Starter Package, SaaS ou sur site ; source : https://www.simplerisk.com/pricing) pour un forfait d'extras à tarif fixe en plus du même noyau open source — tarifé pour une organisation qui licencie le support et les modules complémentaires, et non une simple comparaison des coûts d'exécution.
- L'exécuter vous-même sur un VPS nu reste l'option la moins chère en espèces — Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ **49 $/mois** — plus le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que le Cloud SQL géré par RAD, Secret Manager et la surveillance couvrent pour vous — mais le prix de RAD n'est jamais destiné à battre un VPS, seulement à remplacer le temps d'administration qu'un VPS nécessite encore.
- Un registre GRC est mis à jour périodiquement par une équipe de sécurité plutôt que interrogé en continu, de sorte que son propre coût d'exécution est plus important que le débit brut — et la base de données derrière est le principal coût fixe.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne démantèle pas Cloud SQL, aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture jamais à nouveau les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD ne gère que la facturation), vous devez le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier sandbox que la plupart des utilisations d'étude/démo conviennent). Google affirme que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant que vous l'utilisez, l'autre façon : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de restauration de 30 jours ci-dessus), l'alternative est de supprimer SimpleRisk purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — 75 crédits.

La suppression ne permet d'économiser de l'argent que si SimpleRisk restait inutilisé suffisamment longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution quotidien — par rapport au total du projet ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût d'exécution ici est généralement la base de données ; elle ne s'arrête que si rien d'autre dans le projet ne l'utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.

**Conserver les données en premier :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec celui-ci, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration ; https://www.simplerisk.com/pricing pour le prix du concurrent nommé.

## 1. Vue d'ensemble {#1-overview}

SimpleRisk s'exécute en tant qu'application PHP sous Apache sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Apache + PHP, 1 vCPU / 2 Gio par défaut ; mise à l'échelle à zéro par défaut |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — `SimpleRisk_Common` fixe le moteur ; contient le registre des risques, les utilisateurs et les sessions |
| Stockage d'objets | Cloud Storage (GCS FUSE) | Un bucket `storage` monté à `/var/www/simplerisk/files` pour les fichiers téléchargés ; un bucket générique `data` est également créé mais inutilisé |
| Secrets | Secret Manager | Le mot de passe de la base de données et le premier mot de passe administrateur |
| Ingress | URL Cloud Run / Équilibrage de charge Cloud | URL par défaut `run.app` ; équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **L'image du fournisseur n'est pas utilisée telle quelle.** `simplerisk/simplerisk` est une appliance tout-en-un qui exécute son propre serveur MySQL à l'intérieur du conteneur et conserve chaque élément d'état dans des volumes Docker — éphémères sur Cloud Run, de sorte que l'image standard reviendrait avec un registre des risques vide après chaque démarrage à froid, sans erreur. `SimpleRisk_Common` construit une image wrapper dont le point d'entrée pointe SimpleRisk vers Cloud SQL à la place (voir [SimpleRisk_Common](SimpleRisk_Common.md)).
- **MySQL 8.0 est obligatoire**, accessible via l'**IP privée** de l'instance (`DB_IP`) — `enable_cloudsql_volume = false`, pas de socket Auth Proxy.
- **L'administrateur est créé lors du déploiement.** SimpleRisk n'a pas de
  mot de passe par défaut ; tant qu'il n'a pas d'utilisateurs, il permet au premier visiteur de créer
  l'administrateur. Le job de configuration `create-admin` crée l'utilisateur `admin`, avec un
  mot de passe généré, avant que le site ne soit créé ou mis à jour.
- **La mise à l'échelle à zéro est activée par défaut** (`min_instance_count = 0`, `max_instance_count = 1`). Les sessions sont stockées dans la base de données, de sorte que l'augmentation de `max_instance_count` ne déconnecte pas les utilisateurs lorsque les requêtes arrivent sur différentes instances.
- **Épingler une balise d'image exacte.** Les balises SimpleRisk sont des identifiants de build datés (`20260909-001`, la valeur par défaut), pas semver.
- **NFS n'est pas utilisé** (`enable_nfs = false`) ; les fichiers téléchargés vont dans le volume GCS FUSE.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service SimpleRisk {#a-cloud-run--the-simplerisk-service}

SimpleRisk s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge de requêtes entre le nombre minimum et maximum d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Toutes les données SimpleRisk — risques, évaluations, atténuations, utilisateurs et sessions PHP — résident dans une instance Cloud SQL pour MySQL 8.0 gérée. Le service se connecte à l'**IP privée** de l'instance **via TCP**. Lors du premier déploiement, deux jobs s'exécutent dans l'ordre : `db-init` crée la base de données et l'utilisateur de l'application, puis `schema-load` charge le schéma de SimpleRisk (`/simplerisk.sql`, livré à l'intérieur de l'image du fournisseur).

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

`SimpleRisk_Common` déclare un bucket `storage` (prévention de l'accès public appliquée) et, avec `enable_gcs_storage_volume = true`, le monte avec GCS FUSE à `/var/www/simplerisk/files`, où SimpleRisk conserve les fichiers téléchargés. Le bucket générique `data` de la fondation (`storage_buckets`) est également créé mais SimpleRisk ne l'utilise pas. Les deux ne sont créés que lorsque `create_cloud_storage = true`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket-name>/
  ```

### D. Secret Manager {#d-secret-manager}

Le module génère un secret, le premier mot de passe de l'utilisateur `admin` (nommé
par la sortie `admin_password_secret`). Le mot de passe de la base de données est créé par le
socle et injecté en tant que `DB_PASSWORD` ; le nom de son secret est
la sortie `database_password_secret`. Le chiffrement des données au repos (une extension SimpleRisk)
n'est délibérément pas activé : il introduirait un fichier de clés sur le système
de fichiers du conteneur, qui est éphémère sur Cloud Run.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~simplerisk"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible à son URL `run.app` par défaut (`ingress_settings =
"all"`, `allUsers` invoker). Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés avec `enable_cloud_armor`.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring. Un test de disponibilité n'est créé que lorsque `uptime_check_config` est activé **et** `min_instance_count >= 1` — un service à mise à l'échelle à zéro n'est pas sondé.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application SimpleRisk {#3-simplerisk-application-behaviour}

- **Ce que fait le point d'entrée du wrapper à chaque démarrage.** Il rend `/var/www/simplerisk/includes/config.php` à partir du `config.sample.php` du fournisseur, en substituant les `DB_IP`, `DB_PORT`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` injectés par la fondation avec PHP `str_replace` (un mot de passe généré contenant `/`, `&` ou `\` casserait une substitution `sed`), et définit `USE_DATABASE_FOR_SESSIONS` à `true`. Il démarre ensuite Apache. Si `DB_IP`, `DB_NAME`, `DB_USER` ou `DB_PASSWORD` est manquant, le conteneur se ferme plutôt que de démarrer sans rien.
- **Le port 80 sert l'application.** L'image du fournisseur sert SimpleRisk uniquement sur le port 443 et transforme le port 80 en une redirection HTTP vers HTTPS, ce qui, derrière la terminaison TLS de Cloud Run, est une boucle de redirection infinie. Le wrapper réécrit l'hôte virtuel du port 80 pour servir `/var/www/simplerisk` directement (en conservant les en-têtes de sécurité du fournisseur, en abandonnant délibérément HSTS) et supprime l'hôte virtuel 443.
- **Chaîne d'initialisation en deux étapes.** `db-init` (`mysql:8.0-debian`, jusqu'à 3 tentatives) crée l'utilisateur et la base de données, accorde les privilèges et vérifie que l'utilisateur de l'application peut se connecter. `schema-load` (image de l'application, dépend de `db-init`, jusqu'à 2 tentatives) compte les tables de la base de données et charge `/simplerisk.sql` uniquement s'il n'y en a pas, puis compte à nouveau pour confirmer que le chargement a eu lieu. Les deux jobs sont créés avec `execute_on_apply = true` et peuvent être réexécutés en toute sécurité. Un nouveau chargement produit environ 154 tables.
- **Comportement des sondes de santé.** Les sondes de démarrage et de vivacité sont de type HTTP `GET /`
  (démarrage : délai initial de 30 s, période de 15 s, 20 échecs autorisés). Notez que la
  page s'affiche avant que SimpleRisk n'ait besoin de la base de données, de sorte qu'une sonde qui réussit ne
  prouve pas que la connexion à la base de données fonctionne — utilisez une connexion pour le vérifier.
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
  ```
- **Premier administrateur.** Le job `create-admin` (image de l'application, après
  `schema-load`) crée l'utilisateur `admin`, avec `admin_email` comme adresse et
  un mot de passe généré. Lisez le mot de passe avec
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Un site qui possède déjà des utilisateurs n'est pas modifié, de sorte qu'un mot de passe que vous choisissez n'est jamais
  modifié. Si la vérification n'est pas claire, le déploiement s'arrête avec une erreur.
- **Tâches planifiées.** Le wrapper exécute uniquement Apache — le composant 
  `cron` géré par supervisord de l'éditeur n'est pas démarré dans le conteneur. Le module exécute
  plutôt le planificateur de SimpleRisk sous forme de job planifié : `simplerisk-cron` (un job
  Cloud Run déclenché par Cloud Scheduler) exécute `cron-once.php` à partir de l'image
  via le script de démarrage selon la planification définie dans `scheduler_schedule` (par défaut
  `*/15 * * * *`). Il lance le travail chronométré de SimpleRisk, tel que les e-mails de notification et
  les rapports planifiés. Définissez `scheduler_schedule = ""` pour le désactiver. Vos propres
  `cron_jobs` sont ajoutés après celui-ci ; une entrée sans `image` exécute l'image de l'application.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour SimpleRisk sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `tenant_id` | `demo` | Suffixe court (1 à 7 caractères alphanumériques minuscules) qui rend les noms de ressources uniques par environnement. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. Une clé `module` est réservée par la fondation et est écrasée. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `simplerisk` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `SimpleRisk` | Nom lisible par l'homme affiché dans la console. |
| `description` | `SimpleRisk IT asset management on Cloud Run` | Description du service Cloud Run ; la formulation fournie est un vestige et purement cosmétique. |
| `application_version` | `20260909-001` | Balise `simplerisk/simplerisk`, passée au build en tant que `SIMPLERISK_VERSION`. Identifiants de build datés, pas semver. |
| `php_memory_limit` | `512M` | Injecté en tant que variable d'environnement `memory_limit` en minuscules. Le point d'entrée du fournisseur qui la lisait est remplacé par celui du module, qui ne le fait pas. |
| `admin_email` | `admin@example.com` | Adresse e-mail de l'administrateur `admin`. Utilisé uniquement lorsque le job `create-admin` crée le compte. |
| `enable_gcs_storage_volume` | `true` | Monte le bucket `storage` avec GCS-FUSE à `/var/www/simplerisk/files`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Construit l'image wrapper via Cloud Build. `prebuilt` ignore le wrapper — l'image standard ne peut pas utiliser Cloud SQL. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro. |
| `max_instance_count` | `1` | Limite supérieure de l'autoscaling. |
| `container_port` | `80` | Apache sert SimpleRisk sur le port 80. |
| `execution_environment` | `gen2` | Requis pour le montage GCS FUSE. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600). |
| `enable_cloudsql_volume` | `false` | Conserver `false` — l'application se connecte à `DB_IP` via TCP. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image dans Artifact Registry. |
| `container_protocol` | `http1` | HTTP/1.1. |
| `service_annotations` | `{}` | Clés d'espace de noms personnalisées uniquement ; les clés `run.googleapis.com/*` sont rejetées par l'API Cloud Run v2 au moment de l'application. |

### Groupe 5 — Accès et contrôle d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `internal-and-cloud-load-balancing` ferme l'URL publique `run.app`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Valeurs en majuscules (`ALL_TRAFFIC`), contrairement à `ingress_settings`. |
| `enable_iap` | `false` | Exiger la connexion Google ; supprime également la liaison d'invocateur `allUsers`. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Fusionné sur les valeurs par défaut du module (`DB_PORT = "3306"`, `memory_limit`) ; les variables `DB_*` de la fondation sont conservées. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Déplace les `environment_variables` ressemblant à des identifiants dans Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde de base de données automatisée (UTC), exécuté par Cloud Scheduler. |
| `backup_retention_days` | `7` | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |

### Groupe 8 — CI/CD et autorisation binaire {#group-8--cicd--binary-authorization}

Intégration standard de Cloud Build / Cloud Deploy d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés et instance NFS {#group-9--custom-sql-scripts--nfs-instance}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Ne les utilisez pas pour modifier les propres tables de SimpleRisk. `nfs_instance_name` et `nfs_instance_base_name` s'appliquent uniquement lorsque `enable_nfs = true`. Voir [App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner l'équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR autorisées pour l'accès privilégié. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | S'appliquent uniquement à un référentiel Artifact Registry créé en ligne — aucun effet lorsque les images vont au référentiel partagé `Services_GCP`. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket `storage` et le bucket générique `data`. |
| `enable_nfs` | `false` | Non nécessaire pour SimpleRisk. |
| `nfs_mount_path` | `/var/lib/simplerisk` | Utilisé uniquement lorsque `enable_nfs = true` ; SimpleRisk n'y écrit pas. |
| `gcs_volumes` | `[]` | Montages GCS FUSE supplémentaires (le montage `storage` est ajouté automatiquement). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixé par `SimpleRisk_Common`. |
| `db_name` / `db_user` | `simplerisk` | Passé à `SimpleRisk_Common`. Ne pas modifier après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). Le modifier sur un déploiement en cours rompt l'authentification (voir §6). |
| `enable_auto_password_rotation` | `false` | Rotation automatique du mot de passe. |
| `db_host_env_var_name` | `DB_IP` | Conserver `DB_IP` — le point d'entrée et `schema-load` le lisent. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la chaîne intégrée `db-init` → `schema-load` → `create-admin`. Les jobs que vous ajoutez s'exécutent en même temps que les jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `scheduler_schedule` | `*/15 * * * *` | Fréquence d'exécution du travail chronométré de SimpleRisk, en tant que job `simplerisk-cron` : e-mails de notification, rapports planifiés. Chaque exécution est facturée pour au moins une minute, un intervalle plus court coûte donc plus cher. Laisser vide le désactive. |
| `cron_jobs` | `[]` | Vos propres tâches planifiées, ajoutées après `simplerisk-cron`. Une entrée sans `image` exécute l'image de l'application. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `GET /`, délai de 30 s, période de 15 s, 20 tentatives | Le chemin de santé propre à l'image du fournisseur. |
| `liveness_probe` | HTTP `GET /`, délai de 60 s, période de 30 s, 3 tentatives | Même chemin. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Créé uniquement lorsqu'il est activé et `min_instance_count >= 1`. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Redis {#group-21--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | SimpleRisk n'a pas d'intégration Redis. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite une organisation). |
| `vpc_sc_dry_run` | `true` | Journaliser les violations sans bloquer. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données / utilisateur de l'application. |
| `database_password_secret` | Secret Manager secret contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (sensible) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et référentiel Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`, `schema-load`, `create-admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de l'utilisateur admin. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de fondation [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment de la planification. Une configuration invalide fait échouer le **plan** avec une erreur claire et nommée avant la création de toute ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'application ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Mot de passe du premier administrateur (`admin`) | Généré (`admin_password_secret`) | Moyen | Une base de données restaurée qui ne contient aucun utilisateur affiche le formulaire de création d'administrateur à tout visiteur jusqu'à ce que le déploiement suivant crée `admin`. Une base de données restaurée contenant des utilisateurs conserve ses propres mots de passe. |
| `container_image_source` | `custom` | **Critique** | `prebuilt` déploie une image sans le point d'entrée du wrapper ; l'image standard ignore Cloud SQL, exécute son propre MySQL dans le conteneur et perd toutes les données à chaque démarrage à froid, silencieusement. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | Laisser inchangé après le premier déploiement | **Élevé** | Le modifier écrit un nouveau mot de passe dans Secret Manager sans mettre à jour l'utilisateur Cloud SQL, de sorte que le service et les deux jobs ne parviennent pas à s'authentifier. Les sondes HTTP restent vertes car `/` se rend sans la base de données. Réexécutez le job `db-init` (il exécute `ALTER USER`) pour resynchroniser. |
| `application_version` | Une balise datée exacte | **Élevé** | Une reconstruction sous une balise inchangée ne produit pas de différence Terraform et pas de nouvelle révision — le service en cours d'exécution conserve l'ancienne image. |
| `initialization_jobs` | `[]` | **Élevé** | L'un de vos jobs nommé `db-init` ou `schema-load` remplace celui intégré ; sans `schema-load`, une base de données fraîche n'a pas de schéma. |
| `db_host_env_var_name` | `DB_IP` | **Élevé** | Le point d'entrée nécessite `DB_IP` ; sans cela, le conteneur se ferme au démarrage. |
| `enable_backup_import` | `false` sauf en cas de restauration | **Critique** | L'activation sans `backup_file` valide provoque l'échec du job d'import. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'import s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique la permission unique qui remplace intentionnellement les données. |
| `min_instance_count` | `1` pour la production | Moyen | La mise à l'échelle à zéro ajoute une latence de démarrage à froid, et aucun test de disponibilité n'est créé tant qu'il est `0`. |
| `enable_cloud_armor` | activer pour la production | Moyen | Le service est publiquement accessible sans protection WAF par défaut. |
| `service_annotations` | clés d'espace de noms personnalisées uniquement | Faible | Les clés `run.googleapis.com/*` passent le plan et échouent à l'application ("les annotations système ne sont pas prises en charge"). |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**. La couche d'application spécifique à SimpleRisk est décrite dans **[SimpleRisk_Common](SimpleRisk_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : SimpleRisk sur Cloud Run](../labs/SimpleRisk_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [SimpleRisk Common — Configuration d'application partagée](SimpleRisk_Common.md) — la couche d'application sur laquelle ce module s'appuie.
