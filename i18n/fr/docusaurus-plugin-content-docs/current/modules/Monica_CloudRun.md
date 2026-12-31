---
title: "Monica sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Monica sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Monica_CloudRun.md @ 2ea88681 sha256:d7357dd5d281 -->

# Monica sur Google Cloud Run {#monica-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Monica_CloudRun.png" alt="Monica sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Monica est une application open-source de gestion des relations personnelles (PRM) — un « CRM personnel » pour organiser vos contacts avec vos amis, votre famille et vos relations. Ce module déploie Monica sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Monica ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Monica sur RAD, et comment cela se compare {#what-monica-costs-on-rad-and-how-that-compares}

**Exécuter Monica dans votre propre projet GCP coûte environ 83,61 $/mois en frais Google Cloud ; les frais de module de RAD consistent en un paiement unique de 75 crédits (ou 67,5 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide GKE pour l'autre cible de déploiement alternative ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 75 crédits, une seule fois | 67,5 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou en cas d'échec de build, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût d'exécution Google Cloud | ~83,61 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~67 crédits/jour, comptabilisés heure par heure par RAD au tarif public majoré d'une marge |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant de ces frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Go (scaleToZero) | 13,16 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS / cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **83,61 $** |

### Comment cela se compare {#how-it-compares}

- La version hébergée officielle de Monica coûte **9 $/mois** (90 $/an facturés annuellement) (source : https://www.monicahq.com/en/pricing), gérée par le projet lui-même sans infrastructure à opérer — la comparaison importante ici n'est pas tant le prix affiché que de savoir si vous préférez le cloud propre de l'éditeur ou votre propre projet GCP géré par RAD.
- L'exécuter vous-même sur un VPS nu reste l'option financière la moins chère — un Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go coûte également **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ **49 $/mois** — sans compter le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance prennent en charge pour vous — mais le prix de RAD n'est jamais destiné à battre un VPS, seulement à remplacer le temps d'administration dont un VPS a toujours besoin.
- Quoi qu'il en soit, il s'agit d'un CRM personnel à utilisateur unique, de sorte que le coût d'exécution ci-dessus est ce qui pèse réellement sur la facture, et non les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument massue pour un projet géré par RAD.** Supprimer un projet géré par RAD commence par dissocier sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une machine virtuelle ou les ressources de calcul une par une : l'ensemble du projet s'arrête tout simplement, et aucun frais n'est prélevé pendant cette attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de rétablir le projet et rattache son compte de facturation, puis vous invite à exécuter Update (Mettre à jour) sur chaque déploiement pour confirmer que tout est bien revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification, non d'une reconstruction, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google le supprime définitivement —, et la restauration est traitée comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le minimum requis pour le palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et démonstrations conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la fenêtre de restauration de 30 jours dépassée), l'alternative consiste à supprimer purement et simplement Monica et à la redéployer plus tard. Un redéploiement facture à nouveau les frais de module (les builds sont inclus) — soit 75 crédits.

La suppression ne permet de réaliser des économies que si Monica devait autrement rester inutilisée assez longtemps pour compenser ce coût de redéploiement par rapport à son coût d'exécution quotidien — par rapport au total dans son propre projet mentionné ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût d'exécution provient généralement de la base de données et de la machine virtuelle partagée de fichiers/cache ; celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui ; par conséquent, copiez la dernière sauvegarde à l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (pour la formation) :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés (pour les cabinets de conseil) :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** tarifs publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de mise en pause et de restauration ; https://www.monicahq.com/en/pricing pour le prix du concurrent mentionné.

## 1. Vue d'ensemble {#1-overview}

Monica s'exécute sous la forme d'un conteneur PHP/Laravel (image officielle Apache) sur Cloud Run v2. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Apache/PHP, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; prise en charge de la réduction à zéro (scale-to-zero) |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — Monica est strictement liée à MySQL |
| Stockage d'objets | Cloud Storage | Un bucket `monica-uploads` dédié pour les photos de contacts et les documents |
| Persistance | NFS (activé par défaut) | Permet de conserver les dossiers de téléchargement Laravel `storage/` durables face aux démarrages à froid et aux révisions |
| Cache | Redis (optionnel) | Désactivé par défaut ; utilisé pour le cache/session lorsqu'il est activé |
| Secrets | Secret Manager | Clé de chiffrement Laravel `APP_KEY` générée automatiquement ; mot de passe de base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est le moteur imposé.** `database_type = "MYSQL_8_0"` est défini par la couche d'application partagée ; Monica ne s'exécute pas sur PostgreSQL ici.
- **L'image est l'image préconstruite officielle `monica:<version>`.** Aucune étape Cloud Build — `container_image_source = "prebuilt"` extrait la variante Apache de Docker Hub, qui dessert le trafic sur le **port 80**.
- **`APP_KEY` est généré automatiquement** et stocké dans Secret Manager. Il s'agit d'une clé de chiffrement Laravel qui ne doit jamais être pivotée après le premier démarrage — la pivoter corrompt définitivement chaque champ de base de données chiffré et invalide toutes les sessions.
- **Les migrations s'exécutent automatiquement au démarrage.** Le point d'entrée de l'image exécute `php artisan migrate --force` à chaque démarrage de conteneur, de sorte que le schéma est créé et mis à niveau au démarrage (après que le job `db-init` a provisionné la base de données et l'utilisateur).
- **TCP en IP privée directe vers Cloud SQL par défaut.** `enable_cloudsql_volume = false` sur Cloud Run — Monica se connecte à MySQL sur l'adresse IP privée de l'instance (le modèle SnipeIT/Matomo Laravel-sur-MySQL), sans socket Auth Proxy ni SSL requis.
- **NFS est activé par défaut** (`enable_nfs = true`) afin que les fichiers téléchargés dans le répertoire Laravel `storage/` survivent aux démarrages à froid et aux nouvelles révisions.
- **La réduction à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`, `max = 1`). Les démarrages à froid ajoutent quelques secondes de latence ainsi que le temps de démarrage d'Apache et des migrations sur la première requête après une période d'inactivité ; définissez `min_instance_count = 1` pour maintenir une instance active (warm).
- **`APP_URL` est défini à partir de l'URL de service prédite** afin que Laravel construise des liens absolus corrects et que la redirection `/` → configuration/inscription se résolve sur le bon hôte.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Monica {#a-cloud-run--the-monica-service}

Monica s'exécute en tant que service Cloud Run v2 qui adapte automatiquement sa capacité en fonction de la charge de requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en douceur.

- **Console :** Cloud Run → sélectionner le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" --filter="metadata.name~monica"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Monica stocke toutes les données applicatives (contacts, activités, rappels, entrées de journal, utilisateurs) dans une instance gérée Cloud SQL pour MySQL 8.0. Sur Cloud Run, le service se connecte par défaut sur l'**adresse IP privée de l'instance** (`enable_cloudsql_volume = false`) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données de l'application ainsi que l'utilisateur et accorde les privilèges ; le point d'entrée du conteneur exécute ensuite les migrations Laravel.

- **Console :** SQL → sélectionner l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (suffixe `monica-uploads`) est provisionné automatiquement pour les fichiers téléchargés de Monica (photos de contacts, documents). Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<uploads-bucket>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (cache facultatif) {#d-redis-optional-cache}

Redis est **désactivé par défaut** (`enable_redis = false`). Lorsqu'il est activé, le socle injecte `REDIS_HOST`/`REDIS_PORT` ; laisser `redis_host` vide alors que NFS est activé utilise l'adresse IP de la machine virtuelle du serveur NFS comme point de terminaison Redis (la machine virtuelle NFS hébergeant également Redis).

- **Console :** Memorystore → Redis (en cas d'utilisation d'une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the injected Redis env in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager : la clé Laravel **`APP_KEY`** (utilisée pour le chiffrement AES-256-CBC des colonnes chiffrées et pour la signature des sessions/cookies). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~monica-app-key"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres de trafic entrant (ingress) et la sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Monica {#3-monica-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il se connecte via le socket Cloud SQL (lorsqu'il est monté) ou l'adresse IP privée, et crée de manière idempotente la base de données et l'utilisateur de l'application, accorde les privilèges et vérifie que l'utilisateur de l'application peut se connecter. Le job peut être relancé en toute sécurité.
- **Les migrations s'exécutent automatiquement au démarrage.** Le point d'entrée de l'image officielle de Monica exécute `php artisan migrate --force` à chaque démarrage de conteneur — il n'y a pas de job de migration séparé. Le schéma est créé au premier démarrage (après `db-init`) et mis à niveau automatiquement lorsque vous mettez à jour `application_version`.
- **Le programmateur (scheduler) de Monica s'exécute en tant que tâche planifiée.** L'image officielle ne lance qu'Apache, c'est pourquoi le module crée le job `monica-scheduler` (un job Cloud Run déclenché par Cloud Scheduler), qui exécute `php artisan schedule:run` selon la planification définie dans `scheduler_schedule` (par défaut `0 * * * *`). Il envoie les e-mails de rappel et de prise de contact (stay-in-touch) et exécute le nettoyage quotidien de Monica. Définissez `scheduler_schedule = ""` pour le désactiver.
- **`APP_KEY` est immuable après le premier démarrage.** Il est généré une seule fois et écrit dans Secret Manager. Le modifier corrompt définitivement tous les champs de base de données chiffrés et invalide chaque session — ne procédez à une rotation que pendant une fenêtre de maintenance planifiée avec un plan complet de rechiffrement des données.
- **Compte propriétaire.** Le job de configuration le crée avant que le site ne soit en ligne ; il n'y a rien à enregistrer. Connectez-vous avec l'adresse indiquée dans la sortie `owner_email` et le mot de passe provenant du secret dans `owner_password_secret` (`gcloud secrets versions access latest --secret=<name>`), puis modifiez le mot de passe dans les paramètres de Monica.
- **Comptes de démonstration sur les sites installés avant le 27 décembre 2026.** Ces sites ont également reçu deux comptes de démonstration dont les mots de passe sont publics. La prochaine mise à jour attribue à chacun d'eux un mot de passe aléatoire, à moins que quelqu'un ne l'ait déjà modifié. Les comptes restent dans la base de données ; personne ne peut s'y connecter. Si quelqu'un avait enregistré des contacts avec un compte de démonstration, le propriétaire ne les voit pas : la personne qui gère le projet Google Cloud peut définir un nouveau mot de passe pour ce compte dans la base de données de Monica, s'y connecter et copier les contacts.
- **Le téléchargement de fichiers nécessite la persistance.** Les photos et documents téléchargés résident dans le répertoire Laravel `storage/`. Le service NFS est activé par défaut afin qu'ils survivent aux démarrages à froid et aux révisions ; le bucket GCS `monica-uploads` est également provisionné. Désactiver NFS risque d'entraîner la perte des fichiers téléchargés lors du prochain démarrage à froid.
- **Chemin de santé (Health path).** La sonde de vivacité (liveness probe) est de type **TCP** sur `/` (validée dès qu'Apache lie le port) et la sonde de santé est de type **HTTP** `GET /` (la page d'accueil de Monica renvoie `200`). Prévoyez une large fenêtre pour le premier démarrage afin d'absorber le lancement d'Apache ainsi que le job `php artisan migrate --force` initial.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement de la même manière que sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Monica sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `monica` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | _(défini)_ | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag de l'image Monica ; épinglez une version spécifique en production. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Extrait l'image officielle `monica` directement — ne pas remplacer par `custom`. |
| `cpu_limit` | `1000m` | CPU par instance (1 vCPU). |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active la réduction à zéro (scale-to-zero) ; définissez `1` pour éviter la latence liée au démarrage à froid et aux migrations. |
| `max_instance_count` | `1` | Une seule instance suffit pour un CRM personnel. |
| `container_port` | `80` | L'image Apache de Monica écoute sur le port 80. |
| `enable_cloudsql_volume` | `false` | Cloud Run se connecte à MySQL en TCP sur IP privée ; le socket Auth Proxy est désactivé. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des éléments conservés par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `APP_KEY` : les secrets d'authentification multifacteur des utilisateurs et les mots de passe des abonnements aux carnets d'adresses. Cette clé ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit tout en expliquant la marche à suivre. Conservez cette valeur là où vous stockez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site dans lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est récupérée qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration ».

### Groupe 10 — Stockage et système de fichiers {#group-10--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Activé par défaut — conserve les téléchargements Laravel `storage/` à travers les démarrages à froid et les révisions. |
| `nfs_mount_path` | `/var/www/html/storage` | Chemin de montage à l'intérieur du conteneur. |
| `create_cloud_storage` | `true` | Provisionne le bucket `monica-uploads` (ainsi que tout bucket présent dans `storage_buckets`). |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse optionnels (nécessite gen2). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixé à MySQL 8.0. |
| `db_name` | `monica` | Nom de base de la base de données (préfixé par le locataire lors du déploiement). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `monica` | Nom de base de l'utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `scheduler_schedule` | `0 * * * *` | Fréquence d'exécution du programmateur de Monica (`php artisan schedule:run`) : e-mails de rappel et de prise de contact, nettoyage quotidien. Laisser vide pour désactiver. |
| `cron_jobs` | `[]` | Vos propres tâches planifiées, ajoutées après le programmateur de Monica. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP `/` 30s de délai, 20 essais | Valide lorsqu'Apache lie le port ; large fenêtre pour la migration du premier démarrage. |
| `liveness_probe` | HTTP `/` 300s de délai | La page d'accueil de Monica renvoie `200`. |

### Group 21/22 — Redis Cache {#group-2122--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Activer pour ajouter un support de cache/session ; injecte `REDIS_HOST`/`REDIS_PORT`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

Toutes les autres entrées suivent le comportement standard d'[App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (IP privée) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (`monica-uploads`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation au moment du plan (plan-time) héritée.** Ce module transmet sa configuration au moteur du socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un runtime `gen1` avec des montages NFS/GCS, des valeurs hors limites `redis_port`/`backup_retention_days`, un `database_type` en dehors de l'ensemble pris en charge, IAP sans identités autorisées. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Le pivoter corrompt définitivement chaque champ de base de données chiffré et invalide toutes les sessions. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_type` | `MYSQL_8_0` | Critique | Monica est une application MySQL ; un moteur autre que MySQL casse le pilote et les migrations. |
| `enable_nfs` | `true` | Élevé | La désactivation entraîne la perte des photos de contacts et des documents téléchargés lors du prochain démarrage à froid ou de la prochaine révision. |
| `container_image_source` | `prebuilt` | Élevé | Définir `custom` pointe le service vers une image Artifact Registry non construite (`Image not found`). |
| `container_port` | `80` | Élevé | L'image Apache écoute sur le port 80 ; un port non concordant fait échouer la sonde de démarrage. |
| `APP_URL` (défini automatiquement) | URL de service réelle | Élevé | Une URL erronée rompt les liens absolus et la redirection `/` → configuration/inscription (erreur 404 sur le mauvais hôte). |
| `enable_cloudsql_volume` | `false` (Cloud Run) | Moyen | Monica se connecte en TCP sur IP privée ; forcer le socket est inutile et peut laisser `DB_HOST` sous la forme d'un chemin de socket mal géré par le client. |
| `min_instance_count` | `0` (ou `1` pour le mode warm) | Moyen | La réduction à zéro (scale-to-zero) ajoute une latence de démarrage à froid + Apache/migration sur la première requête après une période d'inactivité. |
| `memory_limit` | `2Gi` | Moyen | Une réduction excessive risque de provoquer une erreur PHP OOM lors des migrations du premier démarrage et des pages lourdes. |
| `enable_redis` | désactivé sauf besoin | Faible | Support optionnel de cache/session ; lorsqu'il est activé sans hôte et avec NFS désactivé, le point de terminaison Redis est vide. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Monica partagée avec la variante GKE est décrite dans **[Monica_Common](Monica_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Monica sur Cloud Run](../labs/Monica_CloudRun.md) — déployez-la étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Monica sur GKE Autopilot](Monica_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Monica Common — Configuration applicative partagée](Monica_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployée aux côtés de [Radicale sur Google Cloud Run](Radicale_CloudRun.md), [Cal.diy sur Google Cloud Run](CalDiy_CloudRun.md), [ActualBudget sur Google Cloud Run](ActualBudget_CloudRun.md) dans la solution **Personal Organiser**.
