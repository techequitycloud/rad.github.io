---
title: "WordPress on GKE Autopilot"
description: "Configuration reference for deploying WordPress on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Wordpress_GKE.md @ cd6b5825 sha256:9f5f2ae4b3ee -->

# WordPress sur GKE Autopilot {#wordpress-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wordpress_GKE.png" alt="WordPress on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

WordPress est le système de gestion de contenu le plus populaire au monde, propulsant plus de 43 % de tous les sites Web à travers le globe. Ce module déploie WordPress sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par WordPress et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte WordPress sur RAD, et comment cela se compare {#what-wordpress-costs-on-rad-and-how-that-compares}

**L'exécution de pods WordPress sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 110,13 $/mois en frais Google Cloud**, en plus de frais de module RAD uniques de 175 crédits prélevés une seule fois au moment du déploiement. WordPress nécessite une base de données MySQL et un serveur de fichiers NFS/cache partagé pour les uploads et les sessions, qui représentent à eux deux l'essentiel des 110,13 $ ci-dessus. Dans un projet géré par RAD, les frais de module tombent à 157,5 crédits (soit 10 % de moins) et le coût d'exécution est facturé à l'heure en crédits au lieu d'être facturé directement par Google — consultez la section [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour découvrir l'avantage unique d'un projet géré par RAD qu'un VPS auto-hébergé ne peut égaler —, ou consultez le [guide Cloud Run](Wordpress_CloudRun.md) pour l'option la plus économique.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 175 crédits | 157,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 110,13 $/mois, facturé par Google au prix catalogue | ~129 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 2 Gio | 39,68 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **110,13 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- WordPress.com, géré par Automattic, est la version hébergée officielle du même logiciel : sa [page de tarification](https://wordpress.com/pricing/) (vérifiée le 8 octobre 2026) indique des tarifs de 4 $/mois pour Personal, 8 $/mois pour Premium, 25 $/mois pour Business et 45 $/mois pour Commerce en facturation mensuelle (plus économique en formule annuelle) — tous inférieurs au coût d'exécution de RAD de 110,13 $/mois, mais sur une plateforme mutualisée multi-tenant présentant des restrictions sur les plugins et les thèmes en deçà du palier Business.
- Le module de RAD vous offre plutôt un service Cloud Run dédié, votre propre base de données Cloud SQL et une liberté totale de plugins/thèmes dès le départ, ce que le coût supplémentaire par rapport à WordPress.com permet d'obtenir.
- Une alternative VPS nu fonctionne également : une machine DigitalOcean ou Hetzner 2 vCPU/4 Go à environ 24 $/mois, ou une instance GCP Compute Engine e2-standard-2 à environ 49 $/mois, peut auto-héberger WordPress et MySQL ensemble — moins cher que RAD ou WordPress.com en termes monétaires, sans aucune des sauvegardes gérées, des correctifs ou de la surveillance que l'un ou l'autre fournit.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne détruit **pas** Cloud SQL, aucune VM, ni la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une faille réelle : les sauvegardes nocturnes sont écrites dans un bucket au sein du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée Cloud Storage, telle que configurée par le module). Par conséquent, ne comptez pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé WordPress et souhaitez conserver ce travail, extrayez une sauvegarde (vers Google Drive ou un bucket situé en dehors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois 30 jours écoulés sur un projet géré par RAD, il n'y a pas de mise en pause gratuite — la suppression efface définitivement les ressources, et réactiver WordPress implique un nouveau déploiement complet. Cela coûte 175 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si WordPress devait rester inutilisé assez longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour WordPress, c'est environ 5 jours ou plus.
La majeure partie de ce coût d'exécution est généralement la base de données et toute VM de fichier/cache partagée — celles-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration. Prix des plans WordPress.com depuis [wordpress.com/pricing](https://wordpress.com/pricing/), vérifiés le 8 octobre 2026.

## 1. Vue d'ensemble {#1-overview}

WordPress s'exécute en tant que charge de travail web PHP/Apache. Le déploiement orchestre un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache, 1 vCPU / 2 Go par défaut, mise à l'échelle horizontale automatique |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — WordPress ne prend pas en charge PostgreSQL |
| Fichiers partagés | Filestore (NFS) | Répertoire `wp-content` (uploads, extensions, thèmes) partagé entre tous les réplicas |
| Stockage d'objets | Cloud Storage | Un bucket média `wp-uploads` dédié |
| Cache | Redis | Point de terminaison fourni par défaut ; utilisé uniquement après l'installation d'un plugin de cache d'objets |
| Secrets | Secret Manager | Mot de passe de base de données auto-généré et huit clés et sels d'authentification WordPress |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est fixe ; sélectionner PostgreSQL ou `NONE` entraîne un échec au démarrage.
- **NFS est requis pour un site fonctionnel.** WordPress stocke les médias téléversés, les extensions installées et les thèmes actifs sous `wp-content/`. Sans volume NFS partagé, chaque pod dispose d'un espace `wp-content` isolé et éphémère — les extensions sont perdues au redémarrage et les réplicas servent différentes versions du site.
- **Mettez à niveau WordPress avec `application_version` et non depuis sa page d'administration.** Le cœur de WordPress réside sur le propre disque du conteneur ; seule la partie `wp-content` se trouve sur le volume partagé. Une mise à niveau du cœur effectuée depuis l'interface de WordPress serait annulée au redémarrage suivant, tandis que sa base de données resterait mise à jour. Le module désactive donc les mises à niveau du cœur dans WordPress, qu'elles soient automatiques ou manuelles, et l'indique dans **Tableau de bord → Mises à jour**. Les mises à jour de plugins, de thèmes et de traductions continuent de fonctionner et sont conservées.
- **Vous êtes responsable des correctifs de sécurité de WordPress.** Ils ne s'installent plus automatiquement. Lorsqu'une annonce est publiée sur [wordpress.org](https://wordpress.org/news/category/releases/), définissez `application_version` sur cette version exacte (par exemple `7.2`) et effectuez un apply ; l'image est reconstruite et le site redémarre avec celle-ci. Ne définissez jamais une version antérieure à celle que le site exécute déjà. Pour revenir au comportement de mise à jour natif de WordPress, définissez `WORDPRESS_ALLOW_CORE_UPDATES = "true"` dans `environment_variables`, tout en sachant que les mises à jour ne dureront alors que jusqu'au prochain redémarrage.
- **Redis : veillez à ce qu'il reste accessible une fois qu'un plugin de cache est activé.** Lorsque *Redis Object Cache* est activé, WordPress affiche une page d'erreur si Redis devient injoignable. Désactivez le cache dans le plugin, ou supprimez `wp-content/object-cache.php`, avant de supprimer Redis. Les clés comportent un préfixe par installation et la fonction *Flush Cache* efface uniquement les clés de ce site ; ainsi, plusieurs sites et applications peuvent partager une même instance Redis. D'autres plugins de cache d'objets n'ont pas été testés et risquent d'effacer l'intégralité du cache.
- **La mise à niveau de la base de données relève de WordPress.** Après le déploiement d'une nouvelle version, WordPress met à niveau ses tables lorsqu'un administrateur ouvre `/wp-admin` pour la première fois et confirme *Update WordPress Database*. Le job `db-init` crée uniquement la base de données et l'utilisateur.
- **Huit clés d'authentification et sels WordPress sont générés automatiquement** et stockés dans Secret Manager ; vous ne les définissez jamais en clair.
- **Un point de terminaison Redis est configuré par défaut, mais la mise en cache nécessite une extension.** Installez et activez une extension de cache d'objets pour l'utiliser. Nécessite qu'un hôte Redis soit accessible (par défaut, l'IP du serveur NFS lorsque `redis_host` est laissé vide).
- **L'affinité de session est `ClientIP`.** WordPress utilise des sessions PHP pour le panneau d'administration ; les requêtes d'un navigateur doivent être épinglées à un seul pod.
- **La sonde de démarrage est TCP, pas HTTP.** WordPress peut ne pas encore répondre aux requêtes HTTP pendant l'initialisation de la base de données au premier démarrage ; une sonde TCP vérifie uniquement que le port d'Apache est ouvert.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail WordPress {#a-gke-autopilot--the-wordpress-workload}

Les pods WordPress sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement demandés par les pods. L'autoscaling horizontal (Horizontal Pod Autoscaling) dimensionne le déploiement entre le nombre minimal et maximal de réplicas.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail WordPress pour afficher les pods, révisions et événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

WordPress stocke toutes les données du site (articles, utilisateurs, paramètres, commentaires) dans une instance Cloud SQL pour MySQL 8.0 gérée. Les pods s'y connectent de manière privée via le conteneur secondaire (sidecar) **Cloud SQL Auth Proxy** sur un socket Unix, de sorte qu'aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous exposés dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Filestore (NFS) et Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Le répertoire `wp-content` de WordPress est mappé sur un partage **Filestore (NFS)** monté dans chaque pod, afin que tous les réplicas partagent les mêmes extensions, thèmes et médias téléversés. Un compartiment (bucket) **Cloud Storage** dédié (`wp-uploads`) est également provisionné pour les assets multimédias ; le compte de service de la charge de travail se voit accorder l'accès automatiquement.

- **Console :** Filestore → Instances pour le partage NFS ; Cloud Storage → Buckets (Compartiments) pour le compartiment de médias.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/          # bucket name is in the Outputs
  # Confirm the NFS share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  # Confirm PHP limits (useful for diagnosing upload failures):
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- php -r "
    echo 'memory_limit: ' . ini_get('memory_limit') . PHP_EOL;
    echo 'upload_max_filesize: ' . ini_get('upload_max_filesize') . PHP_EOL;
    echo 'post_max_size: ' . ini_get('post_max_size') . PHP_EOL;
  "
  ```

Voir [App_GKE](App_GKE.md) pour le provisionnement NFS, GCS Fuse et les options CMEK.

### D. Cache d'objets Redis {#d-redis-object-cache}

Le module fournit un point de terminaison Redis (`WP_REDIS_HOST`, `WP_REDIS_PORT`) ainsi que l'extension PHP `redis`, mais **WordPress ne met rien en cache dans Redis tant que vous n'avez pas installé et activé un plugin de cache d'objets**, par exemple *Redis Object Cache*. Lorsque `redis_host` est laissé vide et que NFS est activé, l'adresse IP du serveur NFS est utilisée comme point de terminaison Redis (modèle de déploiement partagé par défaut).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # From inside a WordPress pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    sh -c 'redis-cli -h $WP_REDIS_HOST -p $WP_REDIS_PORT ping'
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe de la base de données WordPress et les huit clés d'authentification et sels WordPress sont stockés sous forme de secrets Secret Manager et injectés dans les pods à l'exécution ; les valeurs en clair n'apparaissent jamais dans la configuration ou l'état Terraform.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # List all secrets belonging to this deployment:
  gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir [App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud Load Balancing. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring. Des tests de disponibilité et des règles d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application WordPress {#3-wordpress-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation utilisant l'image `mysql:8.0-debian` crée la base de données et l'utilisateur WordPress et accorde les privilèges avant le démarrage de l'application. Il s'exécute à **chaque** `tofu apply` car il est idempotent — il ignore sans risque les étapes déjà terminées.
- **Clés et sels d'authentification.** Huit secrets de sécurité WordPress de 64 caractères (clé d'authentification, clé d'authentification sécurisée, clé de connexion, clé nonce et leurs sels correspondants) sont générés automatiquement lors du premier déploiement et stockés dans Secret Manager. La rotation de ces secrets invalide immédiatement toutes les sessions de navigateur actives — chaque utilisateur connecté sera déconnecté.
- **Configuration PHP figée au moment du build.** `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont appliqués à l'image conteneur au moment du build Cloud Build. Les modifier déclenche un nouveau build d'image et une mise à jour propagée (rolling update).
- **Préfixe de table WordPress.** `WORDPRESS_TABLE_PREFIX` est défini sur `wp_` automatiquement. Ne le remplacez via `environment_variables` que lors de la migration d'une base de données existante dotée d'un préfixe non standard.
- **Comportement des sondes.** La sonde de démarrage (startup probe) utilise TCP (vérification d'ouverture de port) plutôt que HTTP afin d'éviter les échecs pendant la phase d'initialisation de la base de données de WordPress. La sonde de vivacité interroge `/wp-admin/install.php` — qui renvoie HTTP 200 que WordPress soit fraîchement installé ou déjà configuré — avec un délai initial de 300 secondes pour permettre au job `db-init` de se terminer. Ne réduisez pas `failure_threshold` en dessous de 10 pour la sonde de démarrage sur les déploiements de production.
- **WP_HOME et WP_SITEURL.** Ces deux constantes sont définies à l'exécution à partir de la valeur `GKE_SERVICE_URL` injectée par la plateforme, de sorte qu'elles priment sur les lignes `siteurl`/`home` enregistrées par WordPress lors de l'installation. Si l'adresse de la passerelle change, le site la suit au lieu de rediriger vers un hôte obsolète.
- **Tâches planifiées.** Le pseudo-cron intégré `wp-cron` de WordPress dépend du trafic du site pour s'déclencher. Pour les sites de production soumis à des exigences de disponibilité constante, désactivez `wp-cron` dans `wp-config.php` et planifiez `wp cron event run --due-now` en tant qu'entrée `cron_jobs`.

  Inspecter les tâches planifiées :
  ```bash
  kubectl get cronjobs -n "$NAMESPACE"
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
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

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour WordPress sont répertoriés ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `wordpress` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Wordpress` | Nom convivial affiché dans la Console. |
| `application_description` | `Wordpress CMS on GKE` | Annotation de description de la charge de travail. |
| `application_version` | `latest` | Version de WordPress à builder. `latest` installe la version avec laquelle ce module est testé (7.2) ; indiquez une version exacte (par ex. `7.2`) pour choisir la vôtre. |
| `php_memory_limit` | `512M` | PHP `memory_limit` intégré dans l'image conteneur au moment du build. À augmenter pour les charges de travail lourdes en extensions (ex. WooCommerce, Elementor). |
| `upload_max_filesize` | `64M` | Taille maximale d'un seul fichier téléchargé. Doit être ≤ `post_max_size`. |
| `post_max_size` | `64M` | Taille maximale de toutes les données POST dans une seule requête HTTP. Doit être supérieure ou égale à `upload_max_filesize`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par pod ; 1 vCPU suffit pour les sites types. |
| `memory_limit` | `2Gi` | Mémoire par pod ; 2 Go recommandés pour WordPress avec des extensions. |
| `min_instance_count` | `1` | Nombre minimal de réplicas. Maintenir à ≥ 1 pour éviter la latence de démarrage à froid (cold-start). |
| `max_instance_count` | `1` | Nombre maximal de réplicas. À augmenter uniquement après avoir vérifié que toutes les extensions installées gèrent correctement l'accès concurrent aux pods. |
| `container_port` | `80` | WordPress/Apache écoute sur le port 80. |
| `enable_cloudsql_volume` | `true` | Conteneur secondaire (sidecar) Cloud SQL Auth Proxy pour les connexions par socket. Requis. |
| `enable_vertical_pod_autoscaling` | `false` | Laisser Autopilot ajuster automatiquement les requêtes de ressources. |

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires non secrets. `WORDPRESS_TABLE_PREFIX`, `WORDPRESS_DEBUG` et les variables Redis sont définis automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. Huit secrets d'authentification WordPress sont injectés automatiquement. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service est exposé. |
| `session_affinity` | `ClientIP` | Routage persistant (sticky) requis pour les sessions PHP de WordPress dans le panneau d'administration. |
| `workload_type` | `null` | Se résout automatiquement en StatefulSet lorsque le stockage par pod est activé. |
| `network_tags` | `['nfsserver']` | Tags des nœuds/réplicas (pods) ; `nfsserver` est requis pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Activez les PVC par réplica (per-pod PVC) lors de l'utilisation de StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Taille de stockage par PVC. Les bibliothèques de médias WordPress grossissent rapidement — prévoyez 50 à 200 GiB pour les sites actifs. |
| `stateful_pvc_mount_path` | `/data` | Chemin du conteneur pour le PVC par pod. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass pour les PVC. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Plafonner les comptes de CPU/mémoire/objets de l'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Doit utiliser des unités binaires (`4Gi`, `8192Mi`)** — les entiers nus sont lus comme des octets et bloquent toute planification. |

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protégez la disponibilité lors des mises à niveau de nœuds. La valeur par défaut est `false` car la valeur par défaut de `max_instance_count` est 1 ; n'activez cette option que lors de l'exécution de plusieurs réplicas. |
| `pdb_min_available` | `1` | Augmentez `min_instance_count` au-dessus de 1 pour conserver une marge d'éviction. |
| `enable_topology_spread` | `false` | Répartissez les pods entre les zones pour les déploiements à plusieurs réplicas. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, 30s delay, threshold 20 | Sonde TCP sur le port 80 — évite les échecs HTTP lors de l'initialisation de la base de données au premier démarrage. Ne réduisez pas `failure_threshold` en dessous de 10. |
| `liveness_probe` | HTTP `/wp-admin/install.php`, 300s delay | Sonde HTTP ; le délai initial de 300 secondes permet d'exécuter le job `db-init`. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. |
| `cron_jobs` | `[]` | Tâches planifiées récurrentes. À utiliser pour remplacer `wp-cron` par un planning dédié garantissant l'exécution fiable du cron WordPress. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard App_GKE Cloud Build / Cloud Deploy — voir
[App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour `wp-content` de WordPress (garder activé). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Chemin de montage à l'intérieur du conteneur. WordPress y lit et écrit directement `wp-content`. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisionnez le bucket de médias `wp-uploads`. |
| `storage_buckets` | `[{name_suffix="data"}]` | Buckets supplémentaires. |
| `gcs_volumes` | `[]` | Montages GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Utiliser Redis pour le cache d'objets WordPress. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS (modèle partagé par défaut) ; définissez explicitement pour une instance Memorystore dédiée. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `null` (résolu en `MYSQL_8_0` par Wordpress_Common) | Fixe — ne pas modifier. WordPress nécessite MySQL. |
| `application_database_name` | `wp` | Nom de la base de données. **Immuable après le premier déploiement.** |
| `application_database_user` | `wp` | Utilisateur de l'application. **Immuable après le premier déploiement.** |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. Remarque : ce module utilise `backup_file` (nom du fichier dans le bucket de sauvegarde GCS), et non `backup_uri`. **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux (logs) du job indique la permission unique permettant de remplacer intentionnellement les données. |

### Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exigez la connexion Google en amont de WordPress. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |
| `iap_support_email` | `""` | Affiché sur l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Associez une règle Cloud Armor (WAF) au backend de l'Ingress. Fortement recommandé — les pages de connexion WordPress sont des cibles privilégiées pour les attaques par force brute. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `cloud_armor_policy_name` | `default-waf-policy` | Nom de la politique. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services d'étape Cloud Deploy. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à WordPress. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `setup_password_secret` | Secret contenant le mot de passe d'installation, nécessaire une seule fois pour configurer un nouveau site. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). Lors d'un premier apply d'un nouveau cluster intégré, cette valeur est `false` — exécutez apply une seconde fois pour finaliser le déploiement. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` (défini automatiquement) | Critique | WordPress nécessite MySQL ; PostgreSQL / `NONE` provoque des échecs au démarrage. |
| `enable_nfs` | `true` | Critique | Sans stockage partagé, les plugins/thèmes/fichiers téléchargés sont isolés par pod et perdus lors d'un redémarrage ; les déploiements à plusieurs réplicas servent des versions de site incohérentes. |
| `application_database_name` / `_user` | défini une seule fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données WordPress. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans un élément `backup_file` valide dans le bucket GCS provoquera l'échec du job d'importation. **Ne restaure que dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux (logs) du job indique la permission unique permettant de remplacer intentionnellement les données. |
| `quota_memory_requests` / `_limits` | unités binaires | Critique | Les entiers bruts sont des octets et bloquent toute planification. |
| `container_image_source` | `custom` | Élevé | L'image WordPress personnalisée configure le socket Cloud SQL, les paramètres de la base de données et les limites PHP. Utiliser `prebuilt` avec l'image WordPress standard rompt la connectivité au socket Cloud SQL. |
| `nfs_mount_path` | `/var/www/html/wp-content` (ne pas modifier) | Élevé | Le partage est monté directement sur `wp-content`. Tout autre chemin laisse les dossiers uploads, plugins et themes sur le propre disque du conteneur, et ils sont perdus en cas de redémarrage. |
| `memory_limit` | `2Gi` | Élevé | WordPress avec des plugins populaires (WooCommerce, Elementor) nécessite au moins 2 Gio ; une mémoire insuffisante provoque des erreurs fatales PHP. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité de session (stickiness), les administrateurs sont déconnectés à chaque requête dirigée vers un pod différent. |
| `enable_redis` | `true` | Moyen | Avec plusieurs réplicas, des caches en mémoire isolés par pod entraînent des requêtes de base de données redondantes. |
| `redis_host` | `""` (IP NFS) ou explicite | Élevé | Pas de point de terminaison Redis valide si Redis est activé, NFS est désactivé et aucun hôte n'est défini. |
| `enable_cloud_armor` | activer pour les sites publics | Élevé | Les pages de connexion WordPress (`/wp-login.php`, `xmlrpc.php`) sont des cibles privilégiées pour les attaques par force brute. |
| `php_memory_limit` | `512M` | Moyen | Doit être compris dans `memory_limit` ; une valeur trop basse provoque des échecs d'activation de plugins et des écrans blancs de la mort. |
| `min_instance_count` | `1` | Moyen | `0` provoque des démarrages à froid de 30 à 60 secondes et d'éventuelles erreurs visibles pour le premier visiteur après une période d'inactivité. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour les sites e-commerce ou à fort contenu ; une semaine de publications/commandes perdue. |
| `stateful_pvc_size` | `10Gi` (augmenter pour la production) | Moyen | Les bibliothèques de médias WordPress grossissent rapidement ; prévoyez 50 à 200 GiB pour les sites actifs. |
| `enable_network_segmentation` | à activer pour les clusters partagés | Moyen | Sans NetworkPolicy, n'importe quel pod du cluster peut accéder directement aux pods WordPress. |
| `pdb_min_available` vs `min_instance_count` | laisser de la marge | Moyen | `1`/`1` peut bloquer les mises à niveau de nœuds (un seul pod ne peut pas être évincé). |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à WordPress partagée avec la variante Cloud Run est décrite dans **[Wordpress_Common](Wordpress_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : WordPress sur GKE Autopilot](../labs/Wordpress_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [WordPress sur Google Cloud Run](Wordpress_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [WordPress Common — Configuration d'application partagée](Wordpress_Common.md) — la configuration partagée par les deux cibles de déploiement.
