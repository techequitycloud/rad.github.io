---
title: "WordPress sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de WordPress sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Wordpress_CloudRun.md @ cd6b5825 sha256:d2214eca295f -->

# WordPress sur Google Cloud Run {#wordpress-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wordpress_CloudRun.png" alt="WordPress on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

WordPress est le système de gestion de contenu le plus populaire au monde, alimentant plus de 43 % de tous les sites web à l'échelle mondiale. Ce module déploie WordPress sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par WordPress et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à chaque application Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — veuillez vous référer au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte WordPress sur RAD, et comment cela se compare {#what-wordpress-costs-on-rad-and-how-that-compares}

**L'exécution de WordPress sur Cloud Run dans votre propre projet Google Cloud coûte environ 83,61 $/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 110 crédits facturé une fois au moment du déploiement. WordPress a besoin d'une base de données MySQL et d'un serveur de fichiers NFS/cache partagé pour les téléchargements et les sessions, qui représentent ensemble la majeure partie des 83,61 $ ci-dessus. Dans un projet géré par RAD, les frais de module tombent à 99 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide GKE](Wordpress_GKE.md) si vous préférez l'exécuter sur Kubernetes.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 110 crédits | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 83,61 $/mois, facturé par Google au prix catalogue | ~67 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **83,61 $** |

### Comment cela se compare {#how-it-compares}

- WordPress.com, géré par Automattic, est la version hébergée officielle du même logiciel : sa [page de tarification](https://wordpress.com/pricing/) (vérifiée le 8 octobre 2026) liste Personnel à 4 $/mois, Premium à 8 $/mois, Business à 25 $/mois et Commerce à 45 $/mois en facturation mensuelle (moins cher en termes annuels) — tous inférieurs au coût d'exécution de 83,61 $/mois de RAD, mais sur une plateforme mutualisée avec des restrictions de plugins/thèmes en dessous du niveau Business.
- Le module de RAD vous offre plutôt un service Cloud Run dédié, votre propre base de données Cloud SQL et une liberté totale de plugins/thèmes dès le départ, ce que le coût supplémentaire par rapport à WordPress.com permet d'obtenir.
- Une alternative VPS nu fonctionne également : une machine DigitalOcean ou Hetzner 2 vCPU/4 Go à environ 24 $/mois, ou une instance GCP Compute Engine e2-standard-2 à environ 49 $/mois, peut auto-héberger WordPress et MySQL ensemble — moins cher que RAD ou WordPress.com en termes monétaires, sans aucune des sauvegardes gérées, des correctifs ou de la surveillance que l'un ou l'autre fournit.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — la suppression logique récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne démantèle **pas** Cloud SQL, aucune VM, ni la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration. La restauration ne peut donc pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce qu'il faut pour cela : vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits achetés doit toujours dépasser
le seuil du palier (100 crédits pour le palier sandbox qui convient à la plupart des utilisations d'étude/démo). Google affirme que la plupart
des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.

Une faille réelle : les sauvegardes nocturnes sont écrites dans un bucket au sein du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module). Par conséquent, ne comptez pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé WordPress et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket situé en dehors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite —
la suppression supprime les ressources définitivement, et ramener WordPress signifie redéployer à partir de
zéro. Cela coûte 110 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si WordPress devait rester inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour WordPress, c'est environ 5 jours ou plus.
La majeure partie de ce coût d'exécution est généralement la base de données et toute VM de fichier/cache partagée — celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'
application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un
portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le
partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR,
par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration. Prix des plans WordPress.com depuis [wordpress.com/pricing](https://wordpress.com/pricing/), vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

WordPress s'exécute en tant que conteneur PHP/Apache sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache, 1 vCPU / 2 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — WordPress ne prend pas en charge PostgreSQL |
| Fichiers partagés | Filestore (NFS) | Répertoire `wp-content` (téléchargements, plugins, thèmes) partagé entre toutes les instances |
| Stockage d'objets | Cloud Storage | Un bucket média `wp-uploads` dédié |
| Cache | Redis | Point de terminaison fourni par défaut ; utilisé uniquement après l'installation d'un plugin de cache d'objets |
| Secrets | Secret Manager | Mot de passe de base de données auto-généré et huit clés et sels d'authentification WordPress |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** La sélection de PostgreSQL ou `NONE` empêche le démarrage.
- **NFS est requis pour un site fonctionnel.** WordPress stocke les médias téléchargés, les plugins installés et les thèmes actifs sous `wp-content/`. Sans volume NFS partagé, chaque révision Cloud Run efface tous les plugins, thèmes et téléchargements — rendant WordPress sur Cloud Run non fonctionnel pour tout site réel.
- **La sonde de démarrage est TCP, pas HTTP.** WordPress peut ne pas encore répondre aux requêtes HTTP pendant l'initialisation de la base de données au premier démarrage ; une sonde TCP vérifie uniquement que le port d'Apache est ouvert.
- **`WP_HOME` et `WP_SITEURL` sont définis automatiquement** à partir de l'URL de service Cloud Run prédite (`CLOUDRUN_SERVICE_URL`), de sorte que WordPress génère des liens absolus corrects et évite les boucles de redirection.
- **Mettez à niveau WordPress avec `application_version` et non depuis sa page d'administration.** Le cœur de WordPress réside sur le propre disque du conteneur ; seule la partie `wp-content` se trouve sur le volume partagé. Une mise à niveau du cœur effectuée depuis l'interface de WordPress serait annulée au redémarrage suivant, tandis que sa base de données resterait mise à jour. Le module désactive donc les mises à niveau du cœur dans WordPress, qu'elles soient automatiques ou manuelles, et l'indique dans **Tableau de bord → Mises à jour**. Les mises à jour de plugins, de thèmes et de traductions continuent de fonctionner et sont conservées.
- **Vous êtes responsable des correctifs de sécurité de WordPress.** Ils ne s'installent plus automatiquement. Lorsqu'une annonce est publiée sur [wordpress.org](https://wordpress.org/news/category/releases/), définissez `application_version` sur cette version exacte (par exemple `7.2`) et effectuez un apply ; l'image est reconstruite et le site redémarre avec celle-ci. Ne définissez jamais une version antérieure à celle que le site exécute déjà. Pour revenir au comportement de mise à jour natif de WordPress, définissez `WORDPRESS_ALLOW_CORE_UPDATES = "true"` dans `environment_variables`, tout en sachant que les mises à jour ne dureront alors que jusqu'au prochain redémarrage.
- **Redis : veillez à ce qu'il reste accessible une fois qu'un plugin de cache est activé.** Lorsque *Redis Object Cache* est activé, WordPress affiche une page d'erreur si Redis devient injoignable. Désactivez le cache dans le plugin, ou supprimez `wp-content/object-cache.php`, avant de supprimer Redis. Les clés comportent un préfixe par installation et la fonction *Flush Cache* efface uniquement les clés de ce site ; ainsi, plusieurs sites et applications peuvent partager une même instance Redis. D'autres plugins de cache d'objets n'ont pas été testés et risquent d'effacer l'intégralité du cache.
- **La mise à niveau de la base de données relève de WordPress.** Après le déploiement d'une nouvelle version, WordPress met à niveau ses tables lorsqu'un administrateur ouvre `/wp-admin` pour la première fois et confirme *Update WordPress Database*. Le job `db-init` crée uniquement la base de données et l'utilisateur.
- Les **clés et sels d'authentification** WordPress sont auto-générés et stockés dans Secret Manager ; vous ne les définissez jamais en texte clair.
- **Cloud Run gen2 est requis** pour les montages de volume NFS.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service WordPress {#a-cloud-run--the-wordpress-service}

WordPress s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement à la charge des requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les logs et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

WordPress stocke toutes les données du site (articles, utilisateurs, paramètres, commentaires) dans une instance Cloud SQL pour MySQL 8.0 gérée. Le service se connecte en privé via le **Cloud SQL Auth Proxy** sur un socket Unix (pas d'IP publique). Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Le répertoire `wp-content` de WordPress est mappé sur un partage **Filestore (NFS)** monté dans le service afin que toutes les instances partagent les mêmes plugins, thèmes et médias téléchargés. Un bucket **Cloud Storage** dédié (`wp-uploads`) est également provisionné pour les ressources multimédias.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Cache d'objets Redis {#d-redis-object-cache}

Le module fournit un point de terminaison Redis (`WP_REDIS_HOST`, `WP_REDIS_PORT`) ainsi que l'extension PHP `redis`, mais **WordPress ne met rien en cache dans Redis tant que vous n'avez pas installé et activé un plugin de cache d'objets**, par exemple *Redis Object Cache*. Lorsque `redis_host` est laissé vide et que NFS est activé, l'adresse IP du serveur NFS est utilisée comme point de terminaison Redis (modèle de déploiement partagé par défaut).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe de la base de données WordPress et les huit clés et sels d'authentification WordPress sont stockés dans Secret Manager et injectés dans le service au moment de l'exécution ; les valeurs en texte clair n'apparaissent jamais dans l'état Terraform.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # List all secrets belonging to this deployment:
  gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être ajoutés ; les paramètres d'ingress et de contrôle d'egress VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des tests de disponibilité et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de logs ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application WordPress {#3-wordpress-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation utilisant l'image `mysql:8.0-debian` crée la base de données et l'utilisateur WordPress avant le démarrage du service. Il s'exécute à chaque `tofu apply` car il est idempotent — il ignore en toute sécurité les étapes déjà terminées.
- **Clés et sels d'authentification.** Huit secrets de sécurité WordPress de 64 caractères (clé d'authentification, clé d'authentification sécurisée, clé de connexion, clé nonce et leurs sels correspondants) sont générés automatiquement lors du premier déploiement et stockés dans Secret Manager. La rotation de ces secrets invalide immédiatement toutes les sessions de navigateur actives — chaque utilisateur connecté sera déconnecté.
- **Résolution automatique de l'URL du site.** `CLOUDRUN_SERVICE_URL` est toujours injecté par le socle avec l'URL Cloud Run correcte. `wp-config-docker.php` lit ceci pour définir `WP_HOME` et `WP_SITEURL` afin que WordPress génère des liens absolus corrects et évite les boucles de redirection derrière Cloud Run.
- **Configuration PHP intégrée au moment du build.** `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont appliqués à l'image du conteneur au moment du build Cloud Build. Les modifier déclenche un nouveau build d'image et une nouvelle révision.
- **Conception de la sonde de santé.** La sonde de démarrage TCP confirme qu'Apache écoute avant que les vérifications HTTP ne commencent ; le `failure_threshold` élevé (20 × 15 s = 300 s) prend en compte le job `db-init` et la phase d'initialisation de WordPress. La sonde de vivacité interroge `/wp-admin/install.php` — qui renvoie HTTP 200 que WordPress soit fraîchement installé ou déjà configuré — avec un délai initial de 300 secondes.
- **Tâches planifiées WordPress.** Cloud Run est invoqué à la demande, donc le pseudo-cron `wp-cron` peut ne pas se déclencher à l'heure si il n'y a pas de trafic. Pour une exécution planifiée fiable, désactivez `wp-cron` via `environment_variables` et configurez une entrée `cron_jobs` :

  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

### Après une restauration sur un nouveau site : images et liens dans les anciens posts {#after-a-restore-into-a-new-site-pictures-and-links-in-old-posts}

En l'absence de domaine personnel, un nouveau site se voit attribuer une nouvelle adresse. Le site restauré l'utilise directement, mais WordPress stocke des adresses complètes au sein des articles. Par conséquent, les images et les liens des articles rédigés avant la restauration continuent de pointer vers l'**ancien** site. Tout fonctionne correctement tant que l'ancien site reste actif. Le jour de sa suppression, ces images disparaissent, bien que les fichiers soient également présents sur le nouveau site. Si vous utilisez votre propre domaine configuré sur le nouveau site, aucune action n'est requise.

Avant de supprimer l'ancien site :

1. Effectuez une sauvegarde du nouveau site.
2. Dans ses pages d'administration, ajoutez le plugin **Better Search Replace** et activez-le.
3. Ouvrez **Tools (Outils) → Better Search Replace**. Recherchez l'ancienne adresse, par exemple `https://OLD-ADDRESS`, et remplacez-la par la nouvelle, toutes deux sans barre oblique (slash) à la fin. Sélectionnez toutes les tables.
4. Exécutez l'opération une première fois en cochant **Run as dry run** (Mode simulation) et vérifiez le nombre d'occurrences trouvées, puis exécutez-la sans cette option.
5. Ouvrez quelques anciens articles et vérifiez d'où proviennent leurs images.

Ne remplacez pas l'adresse à l'aide de requêtes SQL brutes : WordPress conserve certains paramètres sous forme de listes incluant la longueur de chaque texte, et cette structure est corrompue lorsque la longueur change. Le plugin réécrit ces données correctement.

### Configurer un nouveau site : le mot de passe de configuration {#setting-up-a-new-site-the-setup-password}

WordPress ne dispose d'aucun administrateur tant qu'un utilisateur n'a pas complété sa page de configuration, et la première personne à le faire devient propriétaire du site. Par conséquent, ce module demande d'abord un **mot de passe de configuration**. Vous en avez besoin une seule fois :

1. Lisez le secret nommé par la sortie `setup_password_secret` (il se termine par `-setup-password`), par exemple dans la console Google Cloud sous **Secret Manager**.
2. Ouvrez `/wp-admin/install.php` sur votre site, saisissez le mot de passe de configuration et choisissez votre propre nom d'administrateur et mot de passe.

Les sites déjà configurés n'ont besoin de rien et ne remarquent rien. La page demande également le mot de passe si la base de données est vide un instant, par exemple lors d'un retour arrière. Cette protection fait partie de l'image que ce module build ; une image personnelle ne l'a pas.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour WordPress sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `wordpress` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Wordpress` | Nom convivial affiché dans la Console. Note : ce module utilise `display_name` (pas `application_display_name`). |
| `description` | `Wordpress CMS on Cloud Run`. Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'apparaît nulle part. | Description du service. |
| `application_version` | `latest` | Version de WordPress à builder. `latest` installe la version avec laquelle ce module est testé (7.2) ; indiquez une version exacte (par ex. `7.2`) pour choisir la vôtre. |
| `php_memory_limit` | `512M` | `memory_limit` PHP intégré au moment du build. Augmenter pour les charges de travail de plugins lourdes. |
| `upload_max_filesize` | `64M` | Taille maximale d'un seul fichier téléchargé. Doit être ≤ `post_max_size`. |
| `post_max_size` | `64M` | Taille maximale de toutes les données POST. Doit être ≥ `upload_max_filesize`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance. |
| `memory_limit` | `2Gi` | Mémoire par instance ; 2 Gio recommandés pour WordPress avec des plugins. |
| `min_instance_count` | `0` | Instances minimales (mise à l'échelle à zéro par défaut). Définissez sur `1` pour éliminer les démarrages à froid. |
| `max_instance_count` | `1` | Instances maximales. Augmentez uniquement après avoir vérifié que tous les plugins gèrent correctement l'accès concurrent et que NFS est activé. |
| `container_port` | `80` | WordPress/Apache écoute sur le port 80. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy pour les connexions socket. Requis. |
| `execution_environment` | `gen2` | Cloud Run gen2 est requis pour les montages NFS. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements progressifs. |
| `max_revisions_to_retain` | `7` | Combien d'anciennes révisions conserver. |

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. Considérez `internal-and-cloud-load-balancing` lors de l'utilisation de Cloud Armor. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Comment le trafic sortant est acheminé via le connecteur VPC. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. `WORDPRESS_TABLE_PREFIX`, `WORDPRESS_DEBUG` et les variables Redis sont définis automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. Huit secrets d'authentification WordPress sont injectés automatiquement. |
| `secret_propagation_delay` / `secret_rotation_period` | _(défini)_ | Attente de réplication / cadence de rotation. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Domaine, CDN, Cloud Armor et rétention d'images {#group-10--domain-cdn-cloud-armor--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_domains` | `[]` | Noms d'hôtes personnalisés pour l'équilibreur de charge externe. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend LB. Nécessite `enable_cloud_armor = true`. |
| `enable_cloud_armor` / `admin_ip_ranges` | désactivé | Attacher une politique WAF / restreindre l'accès privilégié. Fortement recommandé pour les sites WordPress publics. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour `wp-content` de WordPress (garder activé). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Chemin de montage à l'intérieur du conteneur. WordPress y lit et écrit directement `wp-content`. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(défini)_ | Bucket média / buckets supplémentaires / montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixe — ne pas modifier. WordPress nécessite MySQL. |
| `db_name` | `wp` | Nom de la base de données. Remarque : ce module utilise `db_name` (et non `application_database_name`). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `wp` | Utilisateur de l'application. Remarque : ce module utilise `db_user` (et non `application_database_user`). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Noms de variables d'environnement supplémentaires pour les détails de connexion. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | Jobs Cloud Run récurrents. À utiliser pour remplacer `wp-cron` pour une exécution fiable des tâches planifiées. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, délai 30s, seuil 20 | Sonde de démarrage TCP — évite les échecs HTTP pendant l'initialisation de la base de données. Ne pas réduire `failure_threshold` en dessous de 10. |
| `liveness_probe` | HTTP `/wp-admin/install.php`, délai 300s | Le délai initial de 300 secondes permet la configuration de la base de données au premier démarrage. |
| `uptime_check_config` | désactivé, chemin `/` | Test de disponibilité Cloud Monitoring. |
| `alert_policies` | `[]` | Règles d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Utiliser Redis pour le cache d'objets WordPress. |
| `redis_host` | `""` | Laisser vide pour utiliser l'IP du serveur NFS ; définir explicitement pour une instance Memorystore dédiée. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis optionnel (sensible). |

### Groupe 22 — VPC Service Controls et Audit Logging {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Logs d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `setup_password_secret` | Secret contenant le mot de passe d'installation, nécessaire une seule fois pour configurer un nouveau site. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données (sensible). |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence si incorrect |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critique | WordPress nécessite MySQL ; PostgreSQL/`NONE` empêche le démarrage. |
| `enable_nfs` | `true` | Critique | Sans NFS, chaque nouvelle révision Cloud Run efface tous les plugins, thèmes et téléchargements de médias — WordPress est non fonctionnel pour tout site réel. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS nécessitent Cloud Run gen2 ; le passage à gen1 provoque une erreur de montage de volume et un échec de démarrage du service. |
| `container_image_source` | `custom` | Élevé | L'image WordPress personnalisée configure le socket Cloud SQL, les paramètres de la base de données et les limites PHP. Utiliser `prebuilt` avec l'image WordPress standard rompt la connectivité au socket Cloud SQL. |
| `nfs_mount_path` | `/var/www/html/wp-content` (ne pas modifier) | Élevé | Le partage est monté directement sur `wp-content`. Tout autre chemin laisse les dossiers uploads, plugins et themes sur le propre disque du conteneur, et ils sont perdus en cas de redémarrage. |
| `startup_probe` | TCP (par défaut) | Élevé | Une sonde HTTP peut échouer lors de l'initialisation de la base de données au premier démarrage. Ne pas réduire `failure_threshold` en dessous de 10. |
| `memory_limit` | `2Gi` | Élevé | WordPress avec des plugins populaires (WooCommerce, Elementor) nécessite au moins 2 Gio ; une mémoire insuffisante provoque des erreurs fatales PHP. |
| `enable_redis` | `true` | Moyen | Plusieurs instances avec des caches en mémoire isolés provoquent des requêtes de base de données redondantes. |
| `redis_host` | `""` (IP NFS) ou explicite | Élevé | Pas de point de terminaison Redis valide si Redis est activé, NFS est désactivé et aucun hôte n'est défini. |
| `enable_cloud_armor` | activer pour les sites publics | Élevé | Les pages de connexion WordPress (`/wp-login.php`, `xmlrpc.php`) sont des cibles privilégiées pour les attaques par force brute. |
| `php_memory_limit` | `512M` | Moyen | Doit être dans `memory_limit` ; le définir plus haut que la limite du conteneur provoque un OOM kill au lieu d'une erreur PHP. |
| `min_instance_count` | `1` | Moyen | `0` provoque des retards de démarrage à froid et peut entraîner des erreurs visibles pour le premier visiteur après l'inactivité. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour les sites de commerce électronique ou à fort contenu. |
| `enable_iap` / `enable_cloud_armor` | activer pour l'accès administrateur | Moyen | Le panneau d'administration WordPress est autrement accessible publiquement. |

---

Pour le comportement du socle référencé tout au long — identité de service, mise à l'échelle et
concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à WordPress partagée
avec la variante GKE est décrite dans **[Wordpress_Common](Wordpress_Common.md)**.

<!-- related-guides -->

## Guides connexes {#related-guides}

- [Lab pratique : WordPress sur Cloud Run](../labs/Wordpress_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [WordPress sur GKE Autopilot](Wordpress_GKE.md) — la même application sur Kubernetes, pour quand vous avez besoin de l'autre cible de déploiement.
- [WordPress Common — Configuration d'application partagée](Wordpress_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Shlink sur Google Cloud Run](Shlink_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md) dans la solution **Site web et blog d'entreprise**.
