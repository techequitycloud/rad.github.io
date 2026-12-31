---
title: "Jellystat sur Google Cloud Run"
description: "Référence de configuration pour déployer Jellystat sur Google Cloud Run avec le module RAD : variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Jellystat_CloudRun.md @ 3ab7d334 sha256:7f47c2865cf8 -->

# Jellystat sur Google Cloud Run {#jellystat-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Jellystat_CloudRun.png" alt="Jellystat sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Jellystat](https://github.com/CyferShepard/Jellystat) est un tableau de bord open-source de statistiques et d'analytique pour les serveurs multimédias [Jellyfin](https://jellyfin.org/). Il permet de suivre l'historique de lecture, les sessions actives, l'activité des utilisateurs, la croissance de la bibliothèque et les tendances de visionnage. Ce module déploie Jellystat sur **Cloud Run v2** par-dessus le module socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Jellystat ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run (identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement), consultez le [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Jellystat sur RAD, et comment cela se compare {#what-jellystat-costs-on-rad-and-how-that-compares}

**Jellystat sur le module Cloud Run de RAD coûte environ 68 $ US par mois dans votre propre projet, plus des frais de module de 40 crédits (4 $ US) une fois par déploiement.** La majeure partie de ce coût est due à la base de données PostgreSQL dont il a besoin pour conserver l'historique de lecture de Jellyfin. Si vous n'en avez besoin que lorsque vous réglez activement votre serveur multimédia, consultez la section "Mettez-le en pause gratuitement" ci-dessous pour arrêter de payer sans perdre cet historique. Jellystat est également livré sous forme de module GKE, qui coûte plus cher ici (environ 93 $ US/mois) — Cloud Run est le choix le moins cher, sauf si vous utilisez déjà GKE Autopilot pour d'autres applications.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 40 crédits (4,00 $ US) | 36 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **67,80 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **61 crédits par jour**, soit environ 1 830 par mois (environ 183 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge unique, moins sur un forfait. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 0,5 Gio (scaleToZero) | 10,78 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5,00 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ US |
| **Total** | **environ 67,80 $ US** |

### Comment cela se compare {#how-it-compares}

- Jellystat est un tableau de bord d'analyse complémentaire pour un serveur Jellyfin que vous exécutez déjà, et non un produit avec son propre plan hébergé, il n'y a donc rien à comparer directement.
- Son empreinte est légère (1 vCPU, 0,5–1 Gio), donc un droplet Hetzner CPX22 ou DigitalOcean 2 vCPU/4 Go (environ 24 $/mois) est plus que suffisant à lui seul — la majeure partie du coût de ce module est en fait la base de données PostgreSQL dont il a besoin pour conserver l'historique de lecture, qu'un VPS nu vous obligerait également à exécuter et à sauvegarder vous-même.
- Parce que Jellystat est généralement déployé aux côtés de Jellyfin dans le même projet, la base de données ici peut être le seul coût réellement nouveau de son ajout — il vaut la peine de vérifier si votre déploiement Jellyfin a déjà une base de données vers laquelle vous pourriez pointer celle-ci au lieu d'en provisionner une seconde.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Jellystat s'exécute dans un projet que RAD gère pour vous et que vous prévoyez d'y revenir (pause entre deux cours, accalmie saisonnière ou incertitude quant à son utilité le mois prochain), c'est la meilleure option, et elle ne coûte presque rien.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou de dysfonctionnement du projet restauré, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet : c'est la suppression logique (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression de Jellystat en tant que module unique, cela ne détruit pas le service Cloud Run/GKE, la base de données Cloud SQL et la mise en réseau un par un : tout le projet s'arrête simplement, et rien n'est facturé pendant cette période d'attente, la facturation étant déjà dissociée.

La restauration, dans un délai de 30 jours et réalisable uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattaché son compte de facturation, puis vous demande d'exécuter Update sur chaque déploiement pour confirmer que tout est bien revenu. Comme rien n'a été individuellement détruit, cet Update constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez le restaurer vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil minimum du palier (100 crédits pour le palier sandbox, que la plupart utilisent, conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune importante : les sauvegardes nocturnes sont écrites dans un compartiment (bucket) situé à l'intérieur du projet, et ce compartiment ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois que vous avez supprimé le projet, même si le projet lui-même est récupérable pendant 30 jours. L'exportation nocturne propre à Jellystat de sa base de données est conservée dans ce compartiment ; pour une installation par défaut, c'est la seule copie de vos données d'historique de visionnage qui vaille la peine d'être conservée.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de 30 jours ci-dessus est passée, la solution de repli consiste à supprimer Jellystat purement et simplement et à le redéployer plus tard.

- **Ce que coûte un redéploiement :** les frais de module à nouveau (les builds sont inclus) — les frais de module indiqués ci-dessus.
- **Quand cela en vaut la peine :** la suppression ne permet d'économiser de l'argent que si Jellystat devait rester inutilisé pendant environ 2 jours ou plus dans votre propre projet (environ 2 jours ou plus dans un projet géré par RAD). La base de données PostgreSQL représente la majeure partie du coût d'exécution ici, donc la suppression de Jellystat seul permet d'économiser la totalité de la facture ci-dessus, à moins que quelque chose d'autre dans le projet ne la partage.
- **Conservez d'abord les données.** Les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du déploiement, et ce bucket est supprimé avec lui — copiez la dernière sauvegarde (vers Google Drive, ou un bucket que vous conservez) avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés retournent au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Google Cloud : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.

---

## 1. Vue d'ensemble {#1-overview}

Jellystat s'exécute sous la forme d'un conteneur Node.js/Express unique (avec une interface React intégrée) sur Cloud Run v2. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service Node.js, 1 vCPU / 512 Mio par défaut, autoscaling sans serveur ; passage à zéro pris en charge |
| Base de données | Cloud SQL for PostgreSQL 15 | Obligatoire — noms de variables d'environnement `POSTGRES_*` non standard |
| Stockage d'objets | Cloud Storage | Un petit compartiment `backups` optionnel pour les archives d'export de base de données |
| Secrets | Secret Manager | Clé `JWT_SECRET` et mot de passe d'installation générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée.
- **Noms de variables d'environnement de base de données non standard.** Jellystat lit `POSTGRES_IP`, `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD` et `POSTGRES_DATABASE` — et **non** `POSTGRES_DB` (nom dont le dysfonctionnement a été confirmé par la communauté), ni les noms génériques `DB_*` de la plateforme. Les deux ensembles sont injectés côte à côte via l'aliasing `db_*_env_var_name` de `main.tf`.
- **`container_port = 3000` est fixe.** Le serveur de Jellystat intègre ce port en dur ; il n'est pas configurable via une variable d'environnement (voir le problème amont n° 314). La variable n'existe que pour la parité avec la convention du module socle.
- **`JWT_SECRET` est généré automatiquement** et stocké dans Secret Manager. Il signe les jetons de session/d'authentification de Jellystat.
- **Un mot de passe protège la page d'installation.** Tant que Jellystat ne dispose pas d'un compte et d'un serveur multimédia connecté, le navigateur demande le nom d'utilisateur `setup` et un mot de passe généré (sortie `setup_password_secret`). Un site déjà configuré ne pose pas la question.
- **Pas de prise en charge de Redis.** Jellystat ne possède pas d'intégration Redis native ; `enable_redis` et les variables associées sont inactives.
- **Le passage à zéro est activé par défaut** (`min_instance_count = 0`). Les démarrages à froid ajoutent quelques secondes de latence à la première requête après une période d'inactivité.
- **Aucune variable d'environnement ne associe Jellystat à un serveur Jellyfin.** C'est le fait opérationnel le plus important concernant ce module : la connexion Jellyfin de Jellystat (URL du serveur + clé API) s'effectue entièrement via sa propre interface Web après le premier démarrage, et n'a aucun équivalent automatisable par Terraform. Voir le §3 ci-dessous.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms
de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du
déploiement.

### A. Cloud Run — le service Jellystat {#a-cloud-run--the-jellystat-service}

Jellystat s'exécute en tant que service Cloud Run v2 qui s'adapte
automatiquement en fonction de la charge des requêtes entre le nombre
minimum et maximum d'instances.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le
  trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la
concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Jellystat stocke toutes les données de lecture et d'analyse dans une instance Cloud SQL for PostgreSQL 15 managée. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur. Jellystat applique ensuite automatiquement ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans la section [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un petit bucket **Cloud Storage** facultatif (`backups`) est provisionné pour
la fonctionnalité d'archivage d'exportation/sauvegarde de base de données de
Jellystat.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : `JWT_SECRET` (utilisé pour signer les jetons de session/d'authentification Jellystat) et le mot de passe de configuration (sortie `setup_password_secret`). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### E. Réseau et ingress {#e-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de
charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor
peuvent être ajoutés.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de
  charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

Voir [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les journaux des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud
Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des tests de
disponibilité et des stratégies d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Jellystat {#3-jellystat-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation s'exécute `db-init.sh`
  en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et
  crée de manière idempotente le rôle et la base de données de l'application. Ce job peut être relancé sans risque.
- **Migrations de base de données au démarrage.** Jellystat applique automatiquement ses propres
  migrations de schéma à chaque démarrage — il n'existe pas de job de migration distinct
  dans ce module.
- **`JWT_SECRET` est généré une seule fois et stocké dans Secret Manager.** Sa rotation
  invalide toutes les sessions utilisateur actives (les utilisateurs doivent se reconnecter), mais n'entraîne aucune
  perte de données.
- **Chemin de santé.** Les sondes de démarrage, de vivacité et les tests de disponibilité ciblent
  `GET /auth/isConfigured` — un point de terminaison public et non authentifié qui renvoie
  200 dès que le serveur est opérationnel.
- **L'association manuelle avec Jellyfin est requise après le premier démarrage — cela ne peut pas être
  automatisé par Terraform.** Jellystat ne dispose d'aucun canal ni d'aucune variable d'environnement pour l'URL ou la clé API du serveur Jellyfin compagnon ; l'association s'effectue entièrement via l'interface utilisateur :
  1. Ouvrez l'URL de Jellystat déployée. Le navigateur demande un nom d'utilisateur et un
     mot de passe : saisissez `setup` et le mot de passe provenant du secret nommé par la
     sortie `setup_password_secret`. Créez ensuite le premier compte administrateur.
  2. Dans le tableau de bord (Dashboard) → Clés d'API (API Keys) de votre serveur Jellyfin, générez une nouvelle clé API
     pour Jellystat.
  3. Dans les paramètres de Jellystat, saisissez l'URL de votre serveur Jellyfin et collez
     cette clé API. Dès lors, le mot de passe de configuration ne sera plus demandé, et
     la propre authentification de Jellystat protégera le site.
  Si vous ne possédez pas encore de serveur Jellyfin déployé, déployez-en un au préalable avec
  le module jumeau **Jellyfin_CloudRun** (ou **Jellyfin_GKE**) — consultez son guide de configuration dédié.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
Jellystat sont listés ; toutes les autres entrées sont héritées de
[App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `jellystat` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Jellystat` | Nom lisible par l'homme affiché dans la console. |
| `application_version` | `latest` | Tag de version de l'image du conteneur — transmis au tag d'image `cyfershepard/jellystat`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Déploie directement l'image officielle `cyfershepard/jellystat`. Ne pas définir `custom` — il n'y a pas de Dockerfile pour cette application. |
| `container_image` | `""` | Laisser vide pour utiliser l'image par défaut. |
| `container_port` | `3000` | Fixe — correspond au port interne codé en dur de Jellystat. La modification de cette variable n'a aucun effet sur l'application. |
| `cpu_limit` / `memory_limit` | `1000m` / `512Mi` | Ressources du conteneur. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Mise à l'échelle à zéro par défaut. |
| `enable_cloudsql_volume` | `true` | Proxy d'authentification Cloud SQL pour les connexions socket. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé — Jellystat n'a pas besoin de stockage de fichiers partagés. |
| `create_cloud_storage` | `true` | Crée le petit bucket `backups`. |
| `gcs_volumes` | `[]` | Non utilisé par défaut. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixe. |
| `application_database_name` | `jellystat_db` | Injecté à la fois comme `DB_NAME` et `POSTGRES_DATABASE`. Immuable après le premier déploiement. |
| `application_database_user` | `jellystat_user` | Injecté à la fois comme `DB_USER` et `POSTGRES_USER`. |
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/auth/isConfigured` | Point de terminaison de santé public, non authentifié. |
| `uptime_check_config` | `{ enabled = false, path = "/auth/isConfigured" }` | Activer explicitement pour activer. |

### Groupe 21 — Redis (non consommé) {#group-21--redis-not-consumed}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | désactivé / vide | **Non consommé.** Jellystat n'a pas d'intégration Redis native. |

Toutes les autres entrées sont héritées de [App_CloudRun.md](App_CloudRun.md)
avec un comportement standard.

---

## 5. Sorties {#5-outputs}

| Sorties | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (`backups`). |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `uptime_check_names` | Statut de surveillance et tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `setup_password_secret` | Secret Secret Manager contenant le mot de passe d'installation. Le navigateur le demande (nom d'utilisateur `setup`) tant que Jellystat n'est pas configuré. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur par défaut | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Défini une seule fois | Critique | Immuable après le premier apply ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `JWT_SECRET` (généré automatiquement) | Ne pivoter qu'en connaissance de cause | Moyen | Sa rotation invalide toutes les sessions actives — les utilisateurs doivent se reconnecter — mais n'entraîne aucune perte de données. |
| `container_image_source` | `prebuilt` | Critique | Configurer `custom` fait échouer l'étape Cloud Build — il n'y a pas de Dockerfile pour Jellystat dans ce catalogue. |
| `container_port` | `3000` (informatif) | Faible | Le serveur de Jellystat force en dur le port 3000 quelle que soit la valeur de cette variable. |
| Association URL / clé API Jellyfin | Manuelle, post-déploiement | Élevé | Aucune variable d'environnement ne permet de le faire — ignorer l'étape manuelle dans l'interface laisse Jellystat sans données affichées, même si le déploiement est sain. |
| `NODE_OPTIONS` dans `environment_variables` | Laisser non défini ou ajouter vos propres options | Faible | Le module ajoute sa vérification du mot de passe d'installation via `NODE_OPTIONS` ; vos options sont conservées et y sont ajoutées. |
| `enable_redis` | Laisser `false` | Faible | Jellystat n'intègre pas Redis ; configurer `true` n'a aucun effet. |
| Chemin `startup_probe`/`liveness_probe` | `/auth/isConfigured` | Élevé | Pointer les sondes vers un point de terminaison authentifié provoque des erreurs 401/403 et la révision n'atteint jamais l'état Ready. |
| `min_instance_count` | `1`, avec `cpu_always_allocated = true`, pour tout enregistrer | Élevé | Jellystat demande chaque seconde à Jellyfin qui regarde quoi et écrit l'historique à partir des réponses. Pendant que le site est en veille, personne ne demande et ce visionnage n'est jamais enregistré. Les synchronisations avec Jellyfin attendent que le site soit à nouveau réveillé. Un conteneur toujours actif coûte plus cher. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du
service, mise à l'échelle et concurrence, trafic entrant et équilibrage de
charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et
mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**.
La configuration de l'application spécifique à Jellystat partagée avec la
variante GKE est décrite dans **[Jellystat_Common](Jellystat_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Jellystat sur Cloud Run](../labs/Jellystat_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Jellystat sur GKE Autopilot](Jellystat_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [Jellystat Common — Configuration d'application partagée](Jellystat_Common.md) — la configuration partagée par les deux cibles de déploiement.
