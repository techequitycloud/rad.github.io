---
title: "EspoCRM on Google Cloud Run"
description: "Configuration de référence pour déployer EspoCRM sur Google Cloud Run avec le module RAD — variables, architecture, mise en réseau et exploitation."
---

<!-- translated-from: docs/modules/EspoCRM_CloudRun.md @ 2ea88681 sha256:582503ef3543 -->

# EspoCRM sur Google Cloud Run {#espocrm-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/EspoCRM_CloudRun.png" alt="EspoCRM on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

EspoCRM est une plateforme de gestion de la relation client (CRM) open source, sous licence GPLv3,
développée en PHP et Apache. Ce module déploie EspoCRM sur **Cloud Run v2** au-dessus
du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure
Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par EspoCRM et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce qu'EspoCRM coûte sur RAD, et comment cela se compare {#what-espocrm-costs-on-rad-and-how-that-compares}

**Dans un projet Google Cloud qui vous appartient, EspoCRM sur le module Cloud Run de RAD coûte environ 84 $ par mois, plus 7,50 $ une seule fois par déploiement et sans licence par utilisateur.** GKE Autopilot est l'alternative pour les charges de travail qui doivent rester opérationnelles en continu ou s'exécuter à côté d'autres applications Kubernetes ; consultez le [guide GKE](EspoCRM_GKE.md), environ 110 $ par mois. EspoCRM est un CRM gratuit et open source qui gère les comptes, les contacts, les prospects, les opportunités et les dossiers. Les chiffres sont arrêtés au 8 octobre 2026 ; les sources sont listées à la fin de cette section.

Si cette application s'exécute dans un projet géré par RAD, elle peut être supprimée et restaurée dans un délai de 30 jours sans frais supplémentaires au lieu de tourner en permanence — ainsi, un déploiement à usage occasionnel ne coûte que quelques dollars par mois, au lieu des 201 $ par mois nécessaires pour le maintenir actif. Consultez la section **Faites une pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud qui vous appartient | Dans un projet géré par RAD |
|---|---|---|
| Frais de module, une seule fois par déploiement | 75 crédits (7,50 $ au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et aucun coût en cas de suppression ou d'échec de build (jusqu'à 10 échecs de build par jour UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **84 $ par mois** pour la configuration par défaut (tableau ci-dessous) | Comptabilisé à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ au prix de la recharge) |
| Propriété | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes de budget ; vous obtenez un accès à la console, et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $ lors d'une recharge ponctuelle, et moins sur une formule mensuelle. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût de fonctionnement par défaut dans votre propre projet** (us-central1, prix publics de Google) :

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB, mise à l'échelle à zéro | 13 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go de SSD | 51 $ |
| Serveur de fichiers NFS/cache : une petite VM | 13 $ |
| Passerelle Cloud NAT et adresse IP | 5 $ |
| Cloud Storage pour les modules complémentaires et les sauvegardes | 1 $ |
| **Total** | **environ 84 $** |


### Comment cela se compare {#how-it-compares}

EspoCRM propose sa propre formule hébergée officielle, **EspoCRM Cloud** : les offres hébergées officielles d'EspoCRM sont à 11 £/utilisateur/mois (Basic, minimum 3 utilisateurs), 19 £/utilisateur/mois (Enterprise, minimum 5 utilisateurs) et 49 £/utilisateur/mois (Ultimate, minimum 10 utilisateurs) — relevé le 8 octobre 2026.

| Option | Par mois | Qui l'exécute |
|---|---|---|
| EspoCRM Cloud, Basic (3 utilisateurs min.) | 33 £/mois (3 × 11 £) | EspoCRM |
| EspoCRM Cloud, Enterprise (5 utilisateurs min.) | 95 £/mois (5 × 19 £) | EspoCRM |
| **RAD, Cloud Run, votre propre projet** | **84 $**, plus 7,50 $ une fois | L'automatisation de RAD, dans votre projet |
| **RAD, Cloud Run, un projet géré par RAD** | **environ 960 crédits (96 $)** | RAD |
| RAD, GKE Autopilot | environ 110 $ ; consultez le [guide GKE Autopilot](EspoCRM_GKE.md) | RAD |

Le prix d'EspoCRM Cloud a été relevé sur sa propre page de tarification le 8 octobre 2026 et a pu changer depuis — vérifiez la source avant de vous fier à ce chiffre.

- **EspoCRM Cloud est la comparaison fixe ; un serveur autogéré est l'option flexible.** Sur votre propre instance Hetzner ou DigitalOcean (2 vCPU/4 Go, environ 24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, environ 49 $/mois), vous paieriez moins en espèces que l'une ou l'autre option, mais vous gérez vous-même le système d'exploitation, la base de données, les sauvegardes, les correctifs de sécurité et les mises à niveau — exactement ce que font pour vous les services Cloud SQL, Secret Manager et la surveillance gérés par RAD.
- **Un serveur bon marché ne l'est que jusqu'à ce qu'un problème survienne.** Sur RAD, les sauvegardes, la récupération à un instant précis (point-in-time recovery), la rotation des mots de passe via Secret Manager, ainsi que la journalisation et la surveillance sont assurées par défaut par Google Cloud. Sur votre propre serveur, ou sur une formule hébergée à prix fixe sans contrôle de l'infrastructure, chacune de ces tâches reste à la charge de quelqu'un ou constitue une limite inchangeable.

### Faites une pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si EspoCRM s'exécute dans **un projet géré par RAD**, vous disposez d'une option qui va au-delà de la réduction d'échelle : **supprimer l'entier du projet et le restaurer dans un délai de 30 jours pour un coût quasi nul.** Cette approche convient bien mieux à un déploiement dont vous n'avez besoin que de manière occasionnelle — préparation à une certification, démonstration, besoin saisonnier — que de le laisser tourner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode infaillible pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment cela fonctionne.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet. Google ne le supprime pas immédiatement : il le conserve, récupérable, pendant 30 jours. La facturation étant déjà dissociée, aucun frais n'est généré pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas tour à tour Cloud SQL, la VM ou Cloud Run — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut le restaurer. RAD demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à lancer une **Update** (mise à jour) sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été individuellement détruit, cette mise à jour constate que les ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Un mois d'utilisation occasionnelle peut donc ne coûter que quelques dollars, au lieu des 201 $ par mois nécessaires pour le maintenir actif.** Déployez EspoCRM, utilisez-le pour une session, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin, confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez que les frais de module une seule fois ainsi que les heures où l'application a réellement été en ligne.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet personnel pour lequel RAD gère uniquement la facturation), et vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet. La restauration est soumise aux mêmes règles que la création d'un nouveau projet : votre solde de crédits achetés doit toujours couvrir le plancher du palier (le palier sandbox utilisé pour la plupart des études et démos, fixé à 100 crédits, convient). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.
- **Un réel manque : les sauvegardes nocturnes ne surviennent pas.** Les sauvegardes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module) ; ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (vers Google Drive ou un bucket externe) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payez uniquement pendant que vous l'utilisez, autrement : supprimez et redéployez {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Cloud Run se réduit déjà automatiquement à zéro entre les requêtes, de sorte que la majeure partie de son coût de calcul propre s'interrompt d'elle-même lorsque personne ne l'utilise. L'option ci-dessus ne s'applique qu'aux projets gérés par RAD ; **dans votre propre projet, ou une fois la fenêtre de 30 jours passée, la solution pour cesser de payer est de supprimer le déploiement et de le redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 75 crédits (7,50 $). La suppression permet de réaliser des économies si EspoCRM devait autrement rester inutilisé pendant environ 3 jours ou plus dans votre propre projet (environ 2,79 $ par jour), ou environ 2 jours ou plus dans un projet géré par RAD (67 crédits par jour).
- **Supprimez tout ce qu'EspoCRM utilise.** La majeure partie du coût de fonctionnement provient généralement de la base de données et de la VM de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.
- **Conservez vos données au préalable.** Les sauvegardes nocturnes sont envoyées dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui ; veillez donc à copier la dernière sauvegarde en dehors avant la suppression si vous souhaitez la conserver.
- **Notez vos paramètres.** RAD ne recrée pas un déploiement supprimé pour vous ; vous devrez à nouveau saisir les paramètres lors du déploiement.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour un groupe. Chaque participant obtient EspoCRM dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance toutes les places, soit chaque participant paie pour sa propre utilisation. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent la propriété exclusive de ce dernier.

Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** Prix publics de Google Cloud issus de l'API Cloud Billing Catalog ; tarifs propres de RAD et estimation des crédits journaliers issus de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour le mécanisme de pause/restauration ; [Tarification d'EspoCRM Cloud](https://www.espocrm.com/pricing/). Les prix sont sujets à modification ; vérifiez chaque source avant de vous fier à un chiffre.

## 1. Vue d'ensemble {#1-overview}

EspoCRM s'exécute sous la forme d'un conteneur PHP/Apache sur Cloud Run v2. Le déploiement orchestre un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service Apache/PHP, 1 vCPU / 2 GiB par défaut, mise à l'échelle automatique serverless ; mise à l'échelle à zéro prise en charge |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — EspoCRM ne prend pas en charge PostgreSQL ; connexion via TCP sur IP privée |
| Stockage d'objets | Cloud Storage + Filestore (NFS) | Un bucket GCS dédié `gcs-espocrm<tenant-prefix>-espocrm-data` est provisionné mais **non monté** par défaut ; un volume NFS partagé est monté sur `/var/www/html/data` pour les téléversements (`enable_nfs = true` par défaut) |
| Cache | Redis (optionnel) | Non utilisé par EspoCRM ; désactivé par défaut |
| Secrets | Secret Manager | Généré automatiquement `ESPOCRM_ADMIN_PASSWORD` ; mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL par défaut `run.app` ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée (`database_type = "MYSQL_8_0"`) ; EspoCRM ne prend pas en charge PostgreSQL.
- **La base de données est accessible via TCP sur IP privée, et non via un socket.** `enable_cloudsql_volume` pointe par défaut sur `false` sur Cloud Run. La connexion PDO MySQL d'EspoCRM nécessite un hôte TCP réel ; `cloud-entrypoint.sh` se connecte donc à l'adresse IP privée de Cloud SQL (`DB_IP`). Cloud SQL MySQL n'impose pas SSL sur le TCP en IP privée, aucune configuration TLS supplémentaire n'est donc requise.
- **Le compte administrateur est initialisé automatiquement.** Le programme d'installation amont crée l'utilisateur `admin` avec le mot de passe généré automatiquement `ESPOCRM_ADMIN_PASSWORD` lors du premier démarrage — récupérez-le dans Secret Manager pour vous connecter.
- **Le schéma est créé au premier démarrage, et non par un job de migration.** `db-init` crée la base de données et l'utilisateur ; le composant amont `docker-entrypoint.sh` exécute ensuite automatiquement l'action d'installation/migration au démarrage du conteneur.
- **La mise à l'échelle à zéro est activée par défaut** (`min_instance_count = 0`, `max_instance_count = 1`). Les démarrages à froid ajoutent plusieurs secondes de latence à la première requête après une période d'inactivité. Configurez `min_instance_count = 1` pour éviter les démarrages à froid.
- **NFS est activé par défaut.** `enable_nfs = true` monte un volume Filestore partagé sur `/var/www/html/data`, de sorte que les pièces jointes téléversées, la configuration, les personnalisations de l'Entity Manager (`custom`) et les fichiers d'extension (`client/custom`) persistent entre les redémarrages du conteneur et sont partagés entre les instances — contrairement à un déploiement Cloud Run nu disposant uniquement d'un disque éphémère. Le bucket GCS auto-provisionné `gcs-espocrm<tenant-prefix>-espocrm-data` n'est **pas** monté par défaut.
- **Instance unique par défaut.** `max_instance_count = 1` — Cloud Run ne dispose pas d'affinité de session intégrée, maintenez donc le service sur une seule instance à moins d'avoir vérifié le comportement d'EspoCRM sous des sessions PHP concurrentes réparties sur plusieurs réplicas.
- **`ESPOCRM_SITE_URL` est dérivé de l'URL de service prédite** au moment du plan et résolu par le point d'entrée, de sorte que les liens absolus et les vérifications du programme d'installation d'EspoCRM utilisent le véritable hôte Cloud Run plutôt que `localhost`.
- **Trafic entrant public par défaut.** `ingress_settings = "all"` de sorte que l'interface utilisateur du CRM soit accessible ; l'activation d'IAP intercale une authentification Google en amont.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service EspoCRM {#a-cloud-run--the-espocrm-service}

EspoCRM s'exécute en tant que service Cloud Run v2 dont la mise à l'échelle s'effectue automatiquement en fonction de la charge des requêtes, entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour accéder aux révisions, au trafic, aux journaux et aux métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

EspoCRM stocke toutes les données applicatives (contacts, prospects, opportunités, activités, utilisateurs) dans une instance gérée Cloud SQL pour MySQL 8.0. Étant donné que `enable_cloudsql_volume` pointe par défaut sur `false`, le service se connecte via l'**adresse IP privée** (`DB_IP`) par le biais d'une sortie VPC sur le port `3306` ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour accéder aux connexions, aux sauvegardes, aux indicateurs (flags) et aux métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe figurent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et NFS {#c-cloud-storage--nfs}

Un bucket **Cloud Storage** dédié (`gcs-espocrm<tenant-prefix>-espocrm-data`) est provisionné automatiquement, mais il n'est **monté nulle part** par défaut (`gcs_volumes` vaut `[]` par défaut). Le véritable espace de stockage persistant pour les pièces jointes et les données d'exécution d'EspoCRM est un volume **NFS (Filestore)** partagé, monté sur `/var/www/html/data` car `enable_nfs = true` par défaut. Des buckets GCS supplémentaires peuvent être déclarés via `storage_buckets` et montés via `gcs_volumes` (nécessite l'environnement d'exécution gen2) si vous souhaitez utiliser ce bucket.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse, NFS et CMEK.

### D. Redis (cache d'objets) {#d-redis-object-cache}

Redis est **désactivé par défaut**. Lorsque `enable_redis = true` est défini, `REDIS_HOST` et `REDIS_PORT` sont injectés, mais **EspoCRM ne les utilise pas** : aucune configuration de cache Redis ne lit ces variables. Laissez cette option désactivée. Lorsque `redis_host` est laissé vide et que `enable_nfs` est défini sur true, l'adresse IP de la VM du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (en cas d'utilisation d'une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the Redis env injected into the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe administrateur du premier démarrage (`ESPOCRM_ADMIN_PASSWORD`) est généré automatiquement et stocké dans Secret Manager, puis injecté dans le service sous forme de variable d'environnement secrète. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~espocrm-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### F. Réseau et trafic entrant {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app`. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être ajouté en amont ; les paramètres de trafic entrant (ingress) et le contrôle de la sortie VPC régissent la connectivité. EspoCRM se connecte à Cloud SQL via le VPC, la sortie VPC doit donc pouvoir atteindre l'adresse IP privée.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL sont transmises à Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de logs (Logs Explorer) ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

La commande `cloud-entrypoint.sh` affiche les valeurs résolues de `ESPOCRM_DATABASE_*` et `ESPOCRM_SITE_URL` au démarrage — un moyen rapide de confirmer l'hôte de la base de données et l'URL du site utilisés par le conteneur.

---

## 3. Comportement de l'application EspoCRM {#3-espocrm-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il résout la connexion Cloud SQL (socket Auth Proxy le cas échéant, sinon TCP sur IP privée), crée de manière idempotente la base de données et l'utilisateur de l'application, accorde les privilèges et vérifie que l'utilisateur applicatif peut se connecter (en préchauffant le cache d'authentification MySQL 8 `caching_sha2_password`). Ce job s'exécute lors de l'apply et peut être relancé en toute sécurité.
- **Schéma créé au premier démarrage.** Il n'y a pas de job de migration séparé. Une fois que `db-init` a provisionné la base de données, le composant amont EspoCRM `docker-entrypoint.sh` exécute automatiquement l'action d'installation/migration au démarrage du conteneur, créant le schéma ainsi que l'utilisateur `admin`.
- **La connexion administrateur est générée automatiquement.** Le mot de passe de l'utilisateur `admin` provient du secret `ESPOCRM_ADMIN_PASSWORD`. Récupérez-le avant votre première connexion :
  ```bash
  gcloud secrets versions access latest \
    --secret="secret-<resource_prefix>-espocrm-admin-password" --project "$PROJECT"
  ```
  Modifiez-le dans l'interface d'EspoCRM (Administration → Utilisateurs) une fois connecté.
- **L'URL du site doit correspondre à l'hôte accessible.** EspoCRM génère des liens absolus à partir de `ESPOCRM_SITE_URL` ; le point d'entrée la définit à partir de l'URL `run.app` prédite (ou `CLOUDRUN_SERVICE_URL` à l'exécution). Si vous placez un domaine personnalisé devant le service, définissez l'URL du site sur cet hôte afin que les liens et les redirections OAuth soient corrects.
- **Chemin de santé.** Le démarrage utilise une sonde TCP sur le port `80` ; la sonde de vivacité est `HTTP GET /` — EspoCRM y sert sa page de connexion de manière non authentifiée (`200`). Prévoyez plusieurs minutes lors du premier démarrage pour l'étape d'installation/migration (la sonde de vivacité par défaut dispose d'un délai initial de 300 secondes).
- **Les téléversements persistent sur NFS.** Avec `enable_nfs = true` (par défaut), les pièces jointes et les données d'exécution d'EspoCRM résident sous le point de montage Filestore partagé `/var/www/html/data`, les personnalisations se trouvant dans `data/customizations`, ce qui garantit leur persistance lors des redémarrages du conteneur et leur partage entre les instances. Le bucket GCS `gcs-espocrm<tenant-prefix>-espocrm-data` est provisionné mais non monté par défaut.
- **Inspecter l'exécution des jobs :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour EspoCRM sont listés ; tous les autres paramètres sont hérités d'[App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `espocrm` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `EspoCRM` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag d'image pour `espocrm/espocrm` ; `latest` est épinglé en interne sur `10.1.8`. Éinglez sur une version spécifique en production. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP ; à augmenter pour les plugins lourds ou les médias volumineux. |
| `upload_max_filesize` | `64M` | Taille maximale d'un fichier unique téléversé (≤ `post_max_size`). |
| `post_max_size` | `64M` | Taille maximale des requêtes POST ; doit être ≥ `upload_max_filesize`. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; minimum 1 vCPU pour EspoCRM + MySQL. |
| `memory_limit` | `2Gi` | Mémoire par instance ; minimum 512Mi (PHP 8.x). |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Conserver à `1` sauf si le stockage partagé et l'affinité de session sont confirmés. |
| `container_port` | `80` | Apache écoute sur le port 80. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3 600 secondes). |
| `enable_cloudsql_volume` | `false` | EspoCRM se connecte à MySQL via TCP sur IP privée, et non via le socket. |

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public à l'interface utilisateur du CRM. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminez le trafic RFC 1918 (y compris l'IP privée Cloud SQL) via le VPC. |
| `enable_iap` | `false` | Exiger une connexion Google en amont d'EspoCRM. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder via IAP. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Crée le bucket `gcs-espocrm<tenant-prefix>-espocrm-data`. Non monté, sauf si vous ajoutez une entrée `gcs_volumes` correspondante. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Définitions de buckets provisionnées lorsque `create_cloud_storage` est à true. |
| `enable_nfs` | `true` | Monte un volume Filestore partagé pour les pièces jointes téléversées et les données d'exécution d'EspoCRM — persistant entre les redémarrages par défaut. |
| `nfs_mount_path` | `/var/www/html/data` | Chemin de montage du conteneur pour le volume NFS. |
| `gcs_volumes` | `[]` | Pas de montage GCS Fuse par défaut ; le bucket `gcs-espocrm<tenant-prefix>-espocrm-data` reste non monté à moins d'ajouter une entrée ici. |

### Groupe 12 — Base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Moteur Cloud SQL. EspoCRM nécessite MySQL — ne sélectionnez pas PostgreSQL. |
| `db_name` | `espocrm` | Nom de la base de données MySQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `db_user` | `espocrm` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe de la BD généré (plage valide : 16 à 64). |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Aucun effet sur EspoCRM : cela injecte `REDIS_HOST`/`REDIS_PORT`, qu'EspoCRM ne lit pas. Laissez `false`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

Tous les autres paramètres suivent le comportement standard d'[App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région d'exécution du service. |
| `stage_services` | URLs de service spécifiques aux environnements (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de la surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un paramètre `redis_port`/`backup_retention_days` hors limites, un environnement d'exécution `gen1` avec des montages NFS/GCS, IAP sans identités autorisées. Une configuration invalide fait échouer le **plan** en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critique | EspoCRM ne prend en charge que MySQL ; sélectionner PostgreSQL empêche le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci ainsi que son utilisateur portent le nom du déploiement. |
| `ESPOCRM_ADMIN_PASSWORD` (généré auto.) | Récupérer depuis Secret Manager ; modifier dans l'UI | Critique | Définit uniquement le mot de passe admin lors de la **première** installation ; le perdre vous bloque jusqu'à une réinitialisation via la base de données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer cette option sans URI de sauvegarde valide fait échouer le job d'importation. **La restauration s'effectue uniquement dans une base de données vide**, effectuez-la donc sur un nouveau site. Sur un site contenant déjà des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |
| `enable_nfs` | `true` | Élevé | La désactivation de cette option réduit le stockage des pièces jointes d'EspoCRM au disque éphémère du conteneur — les téléversements sont perdus lorsqu'une instance est réduite à zéro ou recyclée. |
| `max_instance_count` | `1` sauf si vérifié comme sûr | Moyen | Les téléversements sont hébergés sur NFS par défaut, mais Cloud Run ne dispose pas d'affinité de session intégrée — vérifiez le comportement d'EspoCRM sous des sessions PHP concurrentes avant de dépasser une seule instance. |
| `enable_cloudsql_volume` | `false` (TCP en IP privée) | Élevé | Forcer l'utilisation du socket sans chemin de point d'entrée correspondant peut rompre la connexion MySQL ; EspoCRM se connecte par conception à l'adresse IP privée. |
| `ESPOCRM_SITE_URL` (dérivé auto.) | URL réelle du service / domaine personnalisé | Élevé | Une URL de site incorrecte perturbe les liens absolus, la vérification du programme d'installation et les redirections OAuth. |
| `memory_limit` | `2Gi` | Élevé | En deçà de 512Mi, PHP 8.x déclenche des erreurs OOM (Out Of Memory) lors de l'installation/migration et sous la charge. |
| `cpu_limit` | `1000m` | Moyen | En deçà d'1 vCPU, l'installation au premier démarrage et le traitement des plugins lourds sont ralentis. |
| `enable_iap` | Uniquement lorsque l'UI publique n'est pas requise | Moyen | IAP exige une connexion Google pour chaque requête, y compris pour les intégrations par API. |
| `min_instance_count` | `1` pour la production | Moyen | La mise à l'échelle à zéro (`0`) ajoute un délai de démarrage à froid et, en l'absence de volume partagé, supprime les téléversements locaux lors de la réduction d'échelle. |
| `application_version` | Épingler en production | Moyen | `latest` pointe en interne sur un tag épinglé, mais un épinglage explicite évite les mises à niveau surprises lors d'un redéploiement. |

---

Pour tout ce qui concerne le comportement du socle mentionné tout au long de ce document — identité de service, mise à l'échelle et concurrence, trafic entrant et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez le guide **[App_CloudRun](App_CloudRun.md)**.
La configuration applicative spécifique à EspoCRM et partagée avec la variante GKE est décrite dans **[EspoCRM_Common](EspoCRM_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : EspoCRM sur Cloud Run](../labs/EspoCRM_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [EspoCRM sur GKE Autopilot](EspoCRM_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [EspoCRM Common — Configuration applicative partagée](EspoCRM_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Cyclos sur Google Cloud Run](Cyclos_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Metabase sur Google Cloud Run](Metabase_CloudRun.md), [Vaultwarden sur Google Cloud Run](Vaultwarden_CloudRun.md) dans la solution **Financial Inclusion & Community Banking**.
