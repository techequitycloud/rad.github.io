---
title: "BookStack sur Google Cloud Run"
description: "Référence de configuration pour déployer BookStack sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/BookStack_CloudRun.md @ 3ab7d334 sha256:7c31a998adb8 -->

# BookStack sur Google Cloud Run {#bookstack-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/BookStack_CloudRun.png" alt="BookStack sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

BookStack est une plateforme de wiki et de documentation gratuite, open-source et sous licence MIT, construite sur Laravel (PHP). Elle organise le contenu sous forme de Bibliothèques → Livres → Chapitres → Pages, avec des modes d'édition WYSIWYG et Markdown, une recherche textuelle, des révisions de pages et des permissions granulaires. Ce module déploie BookStack sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par BookStack ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte BookStack sur RAD et comment cela se compare {#what-bookstack-costs-on-rad-and-how-that-compares}

**BookStack sur le module Cloud Run de RAD coûte environ 84 US$ par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — BookStack est open source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à **67 crédits par jour** (environ 2 010 par mois, soit environ 201 US$ au prix de la recharge). Ou consultez le [guide GKE](BookStack_GKE.md) pour une capacité toujours active sur les pods. Si vous n'avez besoin de BookStack qu'occasionnellement — pour des études, une démo, un projet de courte durée — un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel ne représente que quelques dollars. Voir **Mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

BookStack est open source, il n'y a donc pas de frais de licence. Vous payez pour trois choses :

| | Dans un projet Google Cloud que vous possédez | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 US$ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés au temps de build à la minute | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **84 US$ par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie **67 crédits par jour**, environ 2 010 par mois (environ 201 US$ au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ en recharge unique, et moins sur un forfait mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par chaque application du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (module par défaut) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 Gio (scaleToZero) | 13,16 US$ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 US$ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 US$ |
| Cloud NAT et réseau | 5 US$ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 US$ |
| **Total** | **environ 84 US$** |

Le prix de Cloud SQL et des pods Cloud Run/GKE est le même en africa-south1 (Johannesburg) ; la petite VM coûte environ 10 % de plus là-bas.

- **La mise à l'échelle à zéro est la valeur par défaut sur Cloud Run.** Le chiffre ci-dessus suppose une utilisation quotidienne modeste ; définissez `min_instance_count ≥ 1` pour le maintenir toujours actif (et éviter les démarrages à froid), ce qui augmente la ligne Cloud Run mais pas le reste du tableau.

### Comment cela se compare, pour le wiki d'une petite équipe {#how-it-compares-for-a-small-teams-wiki}

Le projet BookStack lui-même ne vend pas d'hébergement ; une poignée de fournisseurs tiers répertorient l'hébergement BookStack sur la page des sponsors de bookstackapp.com, mais RAD n'a pas obtenu de prix actuel de leur part, donc aucun n'est cité ici. La comparaison qui peut être vérifiée est un serveur nu :

- Un droplet Hetzner CPX22 ou DigitalOcean (2 vCPU/4 Go, environ 24 US$/mois) ou un GCP e2-standard-2 (2 vCPU/8 Go, environ 49 US$/mois) ferait fonctionner BookStack et sa base de données MySQL.
- Sur un VPS nu, vous gérez vous-même MySQL, les sauvegardes, les correctifs de sécurité et les mises à niveau. Le module de RAD vous offre Cloud SQL géré, Secret Manager et Cloud Monitoring pour les frais de module plus l'utilisation de Google Cloud ci-dessus.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si BookStack s'exécute dans **un projet géré par RAD**, supprimer l'intégralité du projet — plutôt que de supprimer
uniquement ce module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google
le conserve, récupérable, pendant 30 jours et, comme la facturation est déjà dissociée, aucun frais n'est appliqué pendant cette
période d'attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une
à une : l'ensemble du projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; vous ne pouvez donc pas compter sur cette méthode pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des backups appropriés des données et de la configuration de l'application, et de les avoir stockés en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

- **La restauration est une vérification, pas un re-build.** Dans un délai de 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression
  du projet et de rattaché son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer
  que tout est revenu. Étant donné qu'aucun élément n'a été détruit individuellement, cet Update retrouve les mêmes ressources
  déjà présentes, et un Update ne facture plus jamais les frais de module. Les Updates sont compris dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer
  vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et respecter à nouveau
  le seuil d'admission du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos suffisent). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Une réelle lacune : les backups nocturnes ne survivent pas.** Les backups sont écrits dans un bucket situé à l'intérieur du
  projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression réversible Cloud Storage, telle que configurée par le
  module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet
  lui-même reste récupérable pendant 30 jours. Copiez un backup à l'extérieur (sur Google Drive ou dans un bucket hors du
  projet) avant la suppression s'il y a dedans des éléments qui valent la peine d'être conservés ; pour une installation par défaut
  ne contenant rien d'irremplaçable, cela n'a aucune importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Payer uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que la fenêtre de restauration de 30 jours ci-dessus est passée, la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) : 75 crédits (7,50 US$) au prix de la recharge. La suppression ne permet d'économiser de l'argent que si BookStack reste inutilisé pendant environ **3 jours ou plus** — dans votre propre projet, cela représente environ 2,79 US$ par jour, et dans un projet géré par RAD, c'est 67 crédits par jour.
- La majeure partie du coût d'exécution ici est généralement la base de données et/ou la VM ou le cluster de fichiers/cache partagé. Ils ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de BookStack alors qu'une autre application partage le projet n'économise que la partie calcul de BookStack.
- **Conserver les données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant reçoit l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la mise en garde sur le bucket de sauvegarde ; les prix changent, vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

BookStack s'exécute sous la forme d'un conteneur PHP sur Cloud Run v2. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur PHP (LinuxServer), 1 vCPU / 2 Go par défaut, autoscaling sans serveur (serverless) ; scale-to-zero pris en charge |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — BookStack ne prend pas en charge PostgreSQL ou d'autres moteurs |
| Stockage d'objets | Cloud Storage | Un bucket `data` dédié (`gcs-bookstack<tenant>-data`) provisionné automatiquement |
| Fichiers persistants | Filestore / NFS | Images et pièces jointes importées conservées sur `/config/www` |
| Cache et sessions | Redis (optionnel) | Désactivé par défaut ; BookStack utilise le pilote de cache/session local |
| Secrets | Secret Manager | `APP_KEY` Laravel généré automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses utiles à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est imposé par la couche applicative partagée (`database_type = "MYSQL_8_0"`) ; PostgreSQL n'est pas pris en charge et la sélection d'un autre moteur provoque une erreur au démarrage.
- **L'image préconstruite `linuxserver/bookstack` est utilisée directement.** Il n'y a pas de Cloud Build personnalisé pour le déploiement par défaut ; l'image officielle LinuxServer.io est mise en miroir dans Artifact Registry (`enable_image_mirroring = true`) et déployée telle quelle.
- **Le conteneur écoute sur le port 80** (`container_port = 80`, `container_protocol = "http1"`).
- **La persistance NFS des imports est activée par défaut.** `enable_nfs = true` monte le système NFS sur `/config/www` afin que les images et pièces jointes importées survivent aux redémarrages, redéploiements et événements de scaling. Sa désactivation entraîne la perte des fichiers importés.
- **Le scale-to-zero est activé par défaut** (`min_instance_count = 0`, `max_instance_count = 1`). Les démarrages à froid ajoutent quelques secondes de latence à la première requête après une période d'inactivité ; BookStack est un wiki pur basé sur le modèle requête/réponse sans worker en arrière-plan, la facturation à la requête (`cpu_always_allocated = false`) est donc adaptée.
- **`APP_KEY` est immuable après le premier démarrage.** La clé d'application Laravel est générée une seule fois et stockée dans Secret Manager ; la rotation de cette clé rend illisible l'ensemble des valeurs chiffrées de la base de données (secrets d'authentification à deux facteurs, certains paramètres).
- **L'image exécute `php artisan migrate --force` automatiquement au démarrage**, de sorte que le schéma est créé dès le premier démarrage après que `db-init` a provisionné la base de données et l'utilisateur — il n'y a pas de job de migration séparé.
- **Premier administrateur.** L'administrateur est `admin@admin.com`. Chaque déploiement remplace le mot de passe par défaut publiquement connu `password` par un mot de passe généré, conservé dans le secret nommé par la sortie `admin_password_secret`. Un mot de passe que vous avez choisi vous-même n'est jamais modifié.
- **Cloud Run se connecte à Cloud SQL via TCP sur IP privée.** `enable_cloudsql_volume = false` par défaut, `DB_HOST` correspond donc à l'IP privée de l'instance ; MySQL sur TCP avec IP privée ne nécessite pas de SSL.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de
services et de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service BookStack {#a-cloud-run--the-bookstack-service}

BookStack s'exécute comme un service Cloud Run v2 qui s'adapte automatiquement en fonction de la
charge de requêtes entre le nombre minimum et maximum d'instances. Chaque déploiement crée une
révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence,
l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

BookStack stocke toutes les données de l'application (livres, pages, utilisateurs, révisions, autorisations) dans une instance Cloud SQL for MySQL 8.0 gérée. Le service se connecte via l'**IP privée** Cloud SQL par le biais d'une sortie VPC (egress) (`enable_cloudsql_volume = false`) ; `DB_HOST` est défini sur l'IP privée de l'instance et aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation (initialization Job) crée la base de données de l'application et l'utilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les flags, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié (`storage_buckets` par défaut : `name_suffix = "data"`,
résultant en `gcs-bookstack<tenant>-data`) est provisionné automatiquement. Des buckets
supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<uploads-bucket>/       # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (optional cache & sessions) {#d-redis-optional-cache--sessions}

Redis est **désactivé par défaut** (`enable_redis = false`) ; BookStack utilise ses
pilotes de cache et de session locaux. Lorsque `enable_redis = true` est défini, la couche
partagée injecte `REDIS_HOST` et `REDIS_PORT` pour que BookStack puisse utiliser Redis
pour le cache et les sessions. Lorsque `redis_host` est laissé vide et que `enable_nfs`
est vrai, l'IP du Redis co-hébergé sur la VM du serveur NFS est utilisée.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the DB wiring in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | tr ',' '\n' | grep -E 'DB_|REDIS_'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager : la
**`APP_KEY`** Laravel (`base64:<44-char base64>`), utilisée pour chiffrer toutes les données
d'application que BookStack stocke chiffrées. Le mot de passe de la base de données est géré
séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut (`ingress_settings = "all"`),
ce qui permet l'accès public attendu d'un wiki partagé. Un équilibreur de charge HTTPS
externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ;
les paramètres d'entrée et l'égresse VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL
sont envoyées à Cloud Monitoring, avec des vérifications de disponibilité et des politiques
d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application BookStack {#3-bookstack-application-behaviour}

- **Configuration initiale de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `mysql:8.0-debian`. Il détecte la socket ou l'adresse TCP Cloud SQL, attend que MySQL soit accessible, crée la base de données et l'utilisateur de l'application, accorde les privilèges, vérifie que l'utilisateur de l'app peut se connecter, puis arrête proprement le conteneur secondaire (sidecar) Cloud SQL Auth Proxy. Le job est idempotent et peut être relancé en toute sécurité (`max_retries = 3`).
- **Migration automatique du schéma au démarrage.** L'image LinuxServer de BookStack exécute `php artisan migrate --force` automatiquement à chaque démarrage de conteneur. Le schéma est ainsi créé au premier démarrage et mis à jour lors des démarrages ultérieurs — il n'y a **pas de job de migration séparé**.
- **`APP_KEY` est immuable après le premier démarrage.** La clé d'application Laravel est générée une seule fois et enregistrée dans Secret Manager. Sa rotation rend définitivement indéchiffrables toutes les valeurs chiffrées de la base de données (secrets d'authentification à deux facteurs, certains paramètres). N'effectuez une rotation que lors d'une fenêtre de maintenance planifiée et accompagnée d'un plan de rechiffrement.
- **Administrateur du premier lancement.** Connectez-vous en tant que `admin@admin.com` avec le mot de passe récupéré dans le secret nommé par la sortie `admin_password_secret`, puis remplacez l'adresse e-mail par la vôtre.
- **Les fichiers importés résident sur NFS.** Les images, pièces jointes et autres fichiers importés sont stockés sur le système de fichiers sous `/config/www`, qui utilise NFS par défaut afin de persister après les redémarrages, les redéploiements et la mise à l'échelle à zéro (scale-to-zero).
- **Chemin de santé.** La sonde de vivacité cible `/status`, le point de terminaison JSON de santé non authentifié de BookStack qui renvoie l'état de l'application, de la base de données, du cache et des sessions. La sonde de démarrage est un test TCP sur le port 80. Prévoyez une large marge pour le premier démarrage : la sonde de vivacité dispose d'un délai initial de 300 secondes pour laisser le temps aux migrations automatiques de s'exécuter.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de
déploiement. Seuls les paramètres spécifiques ou notables pour BookStack sont listés ;
toute autre entrée est héritée de [App_CloudRun](App_CloudRun.md) avec son
comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails auxquels sont accordés l'accès au projet et les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `bookstack` | Nom de base des ressources. Ne le modifiez pas après le premier apply. |
| `display_name` | `BookStack` | Nom lisible affiché dans la console. |
| `description` | `BookStack wiki on Cloud Run`. Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'apparaît nulle part. | Description du service. |
| `application_version` | `latest` | Tag de l'image `linuxserver/bookstack` ; épinglez-le (par exemple `version-v24.10`) en production. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | `512M` / `64M` / `64M` | Limites PHP pour une requête de page, un fichier importé et une requête d'import globale, dans cet ordre. Sur Cloud Run, 32 Mio maximum par requête. |

> **Les limites PHP sont configurées ici.** `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont écrits dans
> `/config/php/php-local.ini` à chaque démarrage. Les limites que vous auriez écrites manuellement dans ce fichier sont écrasées : saisissez-les plutôt dans ces paramètres.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déployer directement l'image LinuxServer mise en miroir — pas de build personnalisé. |
| `container_image` | `""` | Remplacer la référence de l'image ; laisser vide pour utiliser la valeur par défaut mise en miroir. |
| `cpu_limit` | `1000m` | CPU par instance ; 1 vCPU par défaut. |
| `memory_limit` | `2Gi` | Mémoire par instance. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro. |
| `max_instance_count` | `1` | Garder à 1 — BookStack n'a pas de coordination de file d'attente multi-instances. |
| `container_port` | `80` | BookStack écoute sur le port 80. |
| `container_protocol` | `http1` | HTTP/1.1. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Se connecter via TCP IP privée Cloud SQL (correct pour MySQL sur Cloud Run). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image LinuxServer dans Artifact Registry. |
| `max_revisions_to_retain` | `7` | Combien d'anciennes révisions conserver. |

### Groupe 5 — Entrée et VPC {#group-5--ingress--vpc}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` permet l'accès public pour le wiki. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. **Bloque les lecteurs anonymes.** |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets (par exemple `APP_URL`, configuration de la messagerie). Ne pas définir `APP_KEY` ou `DB_*` ici. |
| `secret_environment_variables` | `{}` | Mappage de var d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; à augmenter pour la production ou la conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement du site dans lequel vous restaurez : les clés du site qui a réalisé la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `APP_KEY` : les secrets d'authentification à deux facteurs des utilisateurs et d'autres valeurs que BookStack stocke de manière chiffrée. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde note son empreinte digitale, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Clés après une restauration » (Keys after a restore).

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Cloud Armor, CDN et domaine personnalisé {#group-10--cloud-armor-cdn--custom-domain}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Cloud Storage et NFS {#group-11--cloud-storage--nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer le bucket `data` par défaut et tout autre bucket dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix="data" }]` | Buckets GCS à provisionner. |
| `enable_nfs` | `true` | Persister les images/pièces jointes importées sur NFS. |
| `nfs_mount_path` | `/config/www` | Chemin de montage où BookStack stocke les imports. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (requiert gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Base de données {#group-12--database}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixe — BookStack requiert MySQL 8.0. |
| `db_name` | `bookstack` | Nom de la base de données MySQL (préfixé par le tenant). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `bookstack` | Utilisateur de la base de données de l'application (préfixé par le tenant). Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | `false` / `90` | Rotation du mot de passe de la base de données. |

### Groupe 13 — Automatisation des charges de travail {#group-13--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | BookStack n'a pas de tâches récurrentes planifiées par la plateforme. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | Port TCP 80, délai 30s | Sonde de démarrage (vérification d'écoute de port). |
| `liveness_probe` | HTTP `/status`, délai 300s | Sonde de vivacité contre le point de terminaison de santé non authentifié. |
| `uptime_check_config` | `{ enabled=false, path="/status" }` | Vérification de disponibilité Cloud Monitoring facultative. |
| `alert_policies` | `[]` | Politiques d'alerte métriques. |

### Groupe 21 — Cache et sessions Redis {#group-21--redis-cache--sessions}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Injecter `REDIS_HOST`/`REDIS_PORT` afin que BookStack puisse utiliser Redis pour le cache/les sessions. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URLs du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du balanceur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (IP privée, sensible) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut du VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de admin@admin.com. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas au moteur requis par BookStack, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide échoue au **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Le faire pivoter rend toutes les valeurs de base de données chiffrées (secrets à double facteur, certains paramètres) définitivement indéchiffrables. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `database_type` | `MYSQL_8_0` | Critique | BookStack nécessite MySQL ; tout autre moteur perturbe le démarrage. |
| `APP_URL` (via `environment_variables`) | URL de service réelle | Élevé | Une URL de base erronée perturbe le chargement des ressources, les liens et les redirections de connexion. |
| `enable_nfs` | `true` | Élevé | La désactivation entraîne la perte de toutes les images et pièces jointes téléchargées lors d'un redéploiement ou d'une mise à l'échelle à zéro. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs plus faibles risquent des arrêts OOM (Out Of Memory) lors d'éditions simultanées et d'indexation de texte intégral. |
| `enable_cloudsql_volume` | `false` (TCP en IP privée) | Élevé | Sur Cloud Run, BookStack se connecte via TCP en IP privée ; forcer le chemin de la socket est inutile et peut rompre la connectivité à la base de données. |
| `ingress_settings` | `all` | Élevé | Définir sur `internal` bloque tous les lecteurs externes du wiki. |
| `enable_iap` | uniquement lorsque les lecteurs doivent s'authentifier | Élevé | IAP bloque tout accès anonyme, y compris les lecteurs de documentation publique. |
| `max_instance_count` | `1` | Moyen | BookStack n'a pas de coordination multi-instance ; la mise à l'échelle horizontale risque d'entraîner des incohérences de cache/session. |
| `min_instance_count` | `0` (CR) | Moyen | La mise à l'échelle à zéro ajoute un délai de démarrage à froid sur la première requête après une inactivité. |
| `admin@admin.com` mot de passe | Généré (`admin_password_secret`) | Moyen | Une sauvegarde restaurée à partir d'un ancien site peut réintroduire le `password` publiquement connu ; déployez à nouveau pour le remplacer. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la rétention réglementaire. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à BookStack partagée avec la variante GKE est décrite dans **[BookStack_Common](BookStack_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : BookStack sur Cloud Run](../labs/BookStack_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [BookStack sur GKE Autopilot](BookStack_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [BookStack Common — Configuration d'application partagée](BookStack_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [FreeScout sur Google Cloud Run](FreeScout_CloudRun.md), [Fider sur Google Cloud Run](Fider_CloudRun.md), [Gotify sur Google Cloud Run](Gotify_CloudRun.md) dans la solution **Customer Support Desk**.
