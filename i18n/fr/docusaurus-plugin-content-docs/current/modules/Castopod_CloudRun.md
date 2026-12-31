---
title: "Castopod sur Google Cloud Run"
description: "Référence de configuration pour déployer Castopod sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Castopod_CloudRun.md @ 2ea88681 sha256:1a219b107253 -->

# Castopod sur Google Cloud Run {#castopod-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Castopod_CloudRun.png" alt="Castopod sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Castopod est une plateforme d'hébergement de podcasts open-source native ActivityPub, conçue sur CodeIgniter 4 (PHP 8) et servie par FrankenPHP/Caddy. Ce module déploie Castopod sur **Cloud Run v2** au-dessus du socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Castopod ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et répartition de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du module socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Castopod sur RAD, et comment cela se compare {#what-castopod-costs-on-rad-and-how-that-compares}

**Castopod sur le module Cloud Run de RAD coûte environ 84 $US par mois dans votre propre projet Google Cloud, sans frais de licence supplémentaires** — Castopod étant open-source. Dans un projet géré par RAD pour vous, le même déploiement est facturé à hauteur de **67 crédits par jour** (environ 2 010 par mois, soit environ 201 $US au prix de la recharge). Vous pouvez également consulter le [guide GKE](Castopod_GKE.md) pour une capacité toujours active sur plusieurs pods. Si vous n'avez besoin de Castopod que de manière occasionnelle (études, démo, projet de courte durée), un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, ce qui ramène ce montant mensuel à quelques dollars. Voir **Le mettre en pause gratuitement**, ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

Castopod est open-source, il n'y a donc pas de frais de licence. Vous payez pour trois éléments :

| | Dans un projet Google Cloud dont vous êtes propriétaire | Dans un projet géré par RAD pour vous |
|---|---|---|
| Frais de module, par déploiement | 110 crédits (11 $US au prix de la recharge) | 99 crédits (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et aucun frais en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Facturé par Google sur votre propre compte de facturation, environ **84 $US par mois** pour la configuration par défaut (tableau ci-dessous) | Facturé à l'heure en crédits ; RAD publie un tarif de **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $US au prix de la recharge) |
| Qui possède quoi | Vous êtes propriétaire du projet et de sa facturation ; RAD le déploie et le met à jour | RAD est propriétaire du projet, avec des garde-fous, des quotas et des alertes de budget ; vous disposez d'un accès à la console et un solde minimum acheté est maintenu en réserve |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quels qu'ils soient : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

10 crédits coûtent 1 $US lors d'une recharge ponctuelle, et moins avec un abonnement mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas de seconde base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix publics Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB (scaleToZero) | 13,16 $US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (add-ons, sauvegardes) | 1 $US |
| **Total** | **environ 84 $US** |

La tarification de Cloud SQL et des pods Cloud Run/GKE est la même dans africa-south1 (Johannesburg) ; la petite VM y coûte environ 10 % de plus.

- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut sur Cloud Run.** Le chiffre ci-dessus suppose une utilisation quotidienne modeste ; configurez `min_instance_count ≥ 1` pour le maintenir toujours actif (et éviter les démarrages à froid), ce qui augmente la ligne Cloud Run mais pas le reste du tableau.

### Comment cela se compare, pour un podcast indépendant {#how-it-compares-for-an-independent-podcast}

L'équipe de Castopod vend un hébergement officiel sur castopod.com :

| Formule | Par mois | Stockage |
|---|---|---|
| Starter | 9,96 € (environ 11 $US) | 5 Go |
| Podcaster | 24 € (environ 26 $US) | Plus de stockage et de bande passante |
| Network | 96 € (environ 104 $US) | Jusqu'à 500 Go, plusieurs émissions |

(Les montants en USD sont une conversion approximative ; les formules sont facturées en euros.) Les offres d'hébergement de Castopod se basent sur le stockage et la bande passante plutôt que sur la taille de calcul, il ne s'agit donc pas d'une comparaison directe avec le tableau ci-dessus — le module RAD vous fournit le même Castopod open-source sur une infrastructure facturée selon l'utilisation réelle de Google Cloud, avec en plus Cloud SQL géré, Secret Manager et Cloud Monitoring.

### Le mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Castopod s'exécute dans **un projet géré par RAD pour vous**, la suppression de l'ensemble du projet — plutôt que la simple suppression de ce module — dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet. Google le conserve, de manière récupérable, pendant 30 jours et, la facturation étant déjà dissociée, aucun frais n'est appliqué pendant cette attente. Contrairement à la suppression d'un seul module, cela ne détruit pas Cloud SQL, une éventuelle machine virtuelle ou la ressource de calcul une par une : tout le projet s'arrête simplement.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, sera utilisable après sa restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si la restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **La restauration est une vérification, pas un rebuild.** Dans les 30 jours, le propriétaire du projet peut demander à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Rien n'ayant été détruit individuellement, cette mise à jour (Update) retrouve les mêmes ressources déjà présentes, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), le restaurer vous-même dans un délai de 30 jours — passé ce délai, Google le supprime définitivement — et satisfaire de nouveau au seuil d'admission du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études/démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.
- **Un vrai manque : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois le projet supprimé — même si le projet lui-même reste récupérable pendant 30 jours. Copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant la suppression s'il s'y trouve quelque chose d'important ; pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

Source : [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Ne payer que pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois la fenêtre de restauration de 30 jours dépassée, la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redeployer lorsque vous en avez besoin.

- **Ce que coûte un redéploiement.** À nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $US) au prix de la recharge. La suppression ne fait faire des économies que si Castopod devait autrement rester inutilisé pendant environ **4 jours ou plus** — dans votre propre projet, cela représente environ 2,79 $US par jour, et dans un projet géré par RAD, cela représente 67 crédits par jour.
- La majeure partie du coût d'exécution est généralement constituée par la base de données et/ou le fichier/cache partagé (VM ou cluster). Ils ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise, de sorte que supprimer Castopod alors qu'une autre application partage le projet ne permet d'économiser que la part de calcul propre à Castopod.
- **Conservez d'abord les données.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pour une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits non utilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil.** Un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il alimente, et règle les comptes directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.

Les crédits peuvent être achetés dans plus de 20 devises, dont le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou monnaie mobile.

**Sources (8 octobre 2026) :** Tarifs publics Google Cloud issus de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits journaliers tirés de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour la fenêtre de pause/restauration et la réserve concernant le bucket de sauvegarde ; [Hébergement Castopod](https://castopod.com/) ; les prix changent, vérifiez chaque source avant de vous fier à un montant.

## 1. Vue d'ensemble {#1-overview}

Castopod s'exécute sous la forme d'un conteneur PHP/FrankenPHP sur Cloud Run v2, à l'écoute sur le port 8080. Le déploiement connecte un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | Cloud Run v2 | Service FrankenPHP/Caddy, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique sans serveur ; scale-to-zero pris en charge |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — Castopod ne prend pas en charge PostgreSQL ou d'autres moteurs |
| Stockage média | Cloud Storage + Cloud Filestore (NFS) | Un bucket `media` est provisionné ; NFS est activé par défaut pour persister les imports au fil des redémarrages |
| Cache | Redis (optionnel) | Le cache de fichiers (`CP_CACHE_HANDLER = file`) est configuré par défaut ; Redis est optionnel (opt-in) |
| Secrets | Secret Manager | `CP_ANALYTICS_SALT` généré automatiquement ; mot de passe généré du premier administrateur ; mot de passe de la base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé (`database_type = "MYSQL_8_0"`) par le module ; sélectionner PostgreSQL ou tout autre moteur entraîne l'échec du démarrage.
- **La configuration de la base de données est écrite dans le fichier `.env` de Castopod, et non dans des variables d'environnement.** Castopod (CodeIgniter 4) lit des clés en notation pointée (`database.default.hostname` ...) qui ne peuvent pas être des noms de variables d'environnement Cloud Run. Le point d'entrée du conteneur les matérialise dans `.env` à partir des variables `DB_*` injectées, et résout un hôte TCP (`DB_IP`) car le pilote `mysqli` de CI4 ne peut pas utiliser le répertoire de sockets Cloud SQL.
- **`CP_ANALYTICS_SALT` est généré automatiquement** et stocké dans Secret Manager. Conservez-le tel quel — il anonymise les analyses d'écoute, et le modifier rompt la continuité de la déduplication pour les auditeurs enregistrés précédemment.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`). Les démarrages à froid ajoutent quelques secondes de latence à la première requête après une période d'inactivité. Configurez `min_instance_count = 1` pour que Castopod reste toujours chaud.
- **Les tâches planifiées s'exécutent chaque minute.** L'envoi de publications aux abonnés sur d'autres serveurs, les notifications aux hubs de podcasts, les clips vidéo, les imports de podcasts et les chiffres de téléchargement ne sont pas effectués lorsqu'une page est ouverte, mais par un minuteur. Un conteneur Cloud Run ne disposant d'aucun temps de calcul entre les requêtes, Cloud Scheduler appelle le site chaque minute (`scheduler_schedule`), et l'appel reste ouvert tant qu'il y a du travail. Un import long ou un clip se poursuit d'un appel à l'autre. Un appel inactif prend une fraction de seconde ; l'ensemble des appels d'un mois coûte environ 1 $US (estimation basée sur 0,15 seconde de temps de calcul par appel). En raison de ces appels, le site est presque toujours chaud. Ces appels atteignent également un site disposant d'un trafic entrant interne. Ils ne peuvent pas passer l'IAP : avec `enable_iap = true`, il n'y a pas de job Scheduler, et vous avez besoin de `cpu_always_allocated = true` et `min_instance_count = 1` pour que le minuteur à l'intérieur du conteneur effectue le travail seul. Voyez-le en action : `gcloud logging read 'textPayload:"[timed]"' --project "$PROJECT" --freshness 1h --format 'value(textPayload)'` (il n'écrit une ligne que lorsque quelque chose était dû).

  **Mise à jour d'un site existant.** Jusqu'à cette mise à jour, aucun de ces travaux ne s'exécutait. Afin que les abonnés ne reçoivent pas des mois de publications en une seule fois, la première exécution ignore chaque publication aux abonnés qui était due depuis plus d'un jour ; le journal indique le nombre de publications concernées. Elles restent visibles sur votre propre site. Les réponses à une seule personne sont envoyées, y compris les plus anciennes. Les clips vidéo en attente sont créés et les imports de podcasts en attente démarrent, ce qui peut prendre des heures et saturer le disque des médias : examinez-les (Admin > Imports) avant de procéder à la mise à jour et supprimez ce dont vous n'avez plus besoin. Un import en cours ne s'interrompt pas lorsque vous appuyez sur Annuler. Pour tout bloquer, configurez `scheduler_schedule = ""`. Les publications en attente pendant que le travail planifié est désactivé seront envoyées ultérieurement lorsque vous le réactiverez.
- **`max_instance_count = 1` par défaut.** Ne montez pas à plus d'une instance à moins que le système de fichiers média partagé (NFS/GCS) et un cache partagé ne soient certifiés compatibles avec les environnements multi-instances.
- **NFS est activé par défaut** (`enable_nfs = true`) pour persister les médias téléchargés au fil des redémarrages des conteneurs. Castopod stocke l'audio des épisodes et les illustrations sur le système de fichiers, et non dans la base de données.
- **L'URL de base est dérivée automatiquement.** Le point d'entrée définit `CP_BASEURL` à partir de l'élément d'exécution `CLOUDRUN_SERVICE_URL`, de sorte que les flux de podcasts et les URL des médias reflètent l'adresse réelle du service.
- **L'administrateur existe avant que le site ne soit accessible.** Un nouveau site démarre avec l'administrateur `admin_email` et un mot de passe généré dans Secret Manager (sortie `admin_password_secret`). Il n'y a pas d'assistant d'installation : ses pages sont supprimées à chaque démarrage.
- **Vérifiez un site existant après la mise à jour.** Dans les versions antérieures de ce module, les pages d'installation de Castopod restaient ouvertes sur chaque site, y compris après la configuration, permettant ainsi à quiconque d'ajouter un administrateur. La mise à jour ferme ces pages mais ne supprime pas les comptes. Parcourez la liste des utilisateurs dans la zone d'administration de Castopod et supprimez tous les administrateurs que vous ne connaissez pas.
- **Les migrations CodeIgniter s'exécutent au démarrage du conteneur** — il n'y a pas de job de migration séparé, car le point d'entrée de l'enveloppe de la plateforme (`Castopod_Common/scripts/entrypoint.sh`) exécute explicitement `php spark migrate --all` à chaque démarrage ; l'image de base `castopod/castopod` ne le fait **pas** automatiquement. Le schéma est créé au premier démarrage après que le job `db-init` a provisionné la base de données et l'utilisateur (voir la section 3 ci-dessous).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — Le service Castopod {#a-cloud-run--the-castopod-service}

Castopod s'exécute en tant que service Cloud Run v2 qui ajuste automatiquement ses instances en fonction de la charge des requêtes, entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~castopod"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Castopod stocke toutes les données de l'application (podcasts, épisodes, utilisateurs, analyses) dans une instance gérée Cloud SQL pour MySQL 8.0. Le service se connecte de manière privée — le point d'entrée compose l'adresse IP privée de Cloud SQL via TCP (le pilote `mysqli` de CodeIgniter ne peut pas utiliser le répertoire de sockets du proxy d'authentification) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données de l'application et l'utilisateur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~castopod"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et persistance des médias {#c-cloud-storage--media-persistence}

Un bucket **Cloud Storage** `media` dédié est provisionné automatiquement. Étant donné que Castopod écrit l'audio et les illustrations téléchargés dans le système de fichiers du conteneur sous `/var/www/html/public/media`, **Cloud Filestore (NFS)** est activé par défaut (`enable_nfs = true`, monté sur `nfs_mount_path`) afin que ces fichiers survivent aux redémarrages.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~media"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse, NFS et CMEK.

### D. Redis (cache d'objets) {#d-redis-object-cache}

Redis est **désactivé par défaut** — Castopod utilise un cache système de fichiers (`CP_CACHE_HANDLER = file`). Lorsque `enable_redis = true`, le module injecte `REDIS_HOST` et `REDIS_PORT` pour le cache d'objets de Castopod. Lorsque `redis_host` est laissé vide et que `enable_nfs` est défini sur true, l'adresse IP de la VM du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the injected cache/redis env in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret Manager : `CP_ANALYTICS_SALT` (utilisé pour anonymiser les analyses des auditeurs de podcasts). Le mot de passe généré du premier administrateur (`admin_email`) constitue un second secret, nommé par la sortie `admin_password_secret`. Il est lu uniquement tant que le site n'a pas d'administrateur : un mot de passe modifié ultérieurement dans Castopod n'est pas réécrit. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~castopod"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et trafic entrant {#f-networking--ingress}

Le service est accessible par défaut via son URL `run.app`, ce qui permet l'accès public requis pour les flux de podcasts publics et les téléchargements de médias. Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être superposé ; les paramètres de trafic entrant et la sortie VPC contrôlent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau (Network services) → Équilibrage de charge (Load balancing).
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux des conteneurs affluent vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL affluent vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux (Logs Explorer) ; Monitoring → Tableaux de bord (Dashboards) / Alertes (Alerting).
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Castopod {#3-castopod-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` en utilisant `mysql:8.0-debian`. Il se connecte via le socket du proxy d'authentification Cloud SQL (ou via le repli TCP sur IP privée) et crée de manière idempotente la base de données de l'application ainsi que l'utilisateur, accorde les privilèges et vérifie que l'utilisateur de l'application peut se connecter. Le job peut être réexécuté sans risque.
- **Les migrations s'exécutent au démarrage du conteneur — via le point d'entrée de la plateforme, et non via l'image de base.** L'image `castopod/castopod` (construite sur `serversideup/php`) ne dispose d'aucun mécanisme propre de migration CodeIgniter ; son seul comportement de migration automatique est spécifique à Laravel (`php artisan migrate`, soumis à la condition `AUTORUN_ENABLED`, par défaut `false`) et n'exécuterait pas la commande `spark migrate` de CI4 même s'il était activé. Le point d'entrée de l'enveloppe de la plateforme (`Castopod_Common/scripts/entrypoint.sh`) exécute explicitement `php
  spark migrate --all` — de manière idempotente, sans danger à chaque démarrage — dès que la connectivité `.env`/BDD est établie, de sorte que le schéma est créé au premier démarrage et que la mise à niveau de la version de l'application applique les modifications de schéma au démarrage suivant, sans nécessiter de job de migration séparé. Si cet appel explicite venait à être supprimé, chaque requête renverrait une erreur 500 avec `Table '...' doesn't exist` alors même que `db-init` a réussi — vérifiez `entrypoint.sh` en premier lors du débogage de ce symptôme.
- **La configuration de la base de données réside dans `.env`, injectée à l'exécution.** Le point d'entrée écrit `database.default.hostname|database|username|password|port` et `app.baseURL` dans le fichier `.env` de Castopod à partir des valeurs `DB_*` et `CLOUDRUN_SERVICE_URL` injectées par le socle. Il résout l'hôte de la base de données vers l'adresse IP privée TCP car le pilote `mysqli` de CI4 ne peut pas utiliser le répertoire de sockets Cloud SQL.
- **`CP_ANALYTICS_SALT` doit rester stable après le premier démarrage.** Il est généré une seule fois et stocké dans Secret Manager ; le modifier rompt la continuité de la déduplication pour les auditeurs enregistrés précédemment. Ne procédez à une rotation qu'en tout connaissance de cause.
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) est de type **TCP** sur le port du conteneur et la sonde de vivacité (liveness probe) est **HTTP `GET /`** — la page d'accueil non authentifiée de Castopod renvoie 200 une fois démarrée et connectée à MySQL. Prévoyez plusieurs minutes lors du premier démarrage pour que les migrations CodeIgniter se terminent (la sonde de démarrage offre un délai initial de 30 secondes ainsi qu'une fenêtre de 20 essais).
- **Première connexion.** Ouvrez `/cp-admin` sur l'URL du service et connectez-vous avec `admin_email` et le mot de passe provenant du secret nommé par la sortie `admin_password_secret`. Modifiez le mot de passe, puis définissez le nom de l'instance dans la zone d'administration. Les téléchargements de médias persistent dans le répertoire de médias adossé à NFS.
- **Le site ne s'ouvre qu'avec un administrateur.** À chaque démarrage, le point d'entrée vérifie la présence d'un administrateur dans la base de données et en crée un sur un nouveau site. Il supprime ensuite les pages d'installation. Si l'une de ces étapes échoue, le conteneur s'arrête et redémarre.
- **Inspecter l'exécution des jobs :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Castopod sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `castopod` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Castopod` | Nom explicite affiché dans la console. |
| `application_version` | `latest` | Tag de l'image Castopod ; `latest` est épinglé à la version stable actuelle (`1.15.5`). Épinglez explicitement en production. |
| `admin_email` | `admin@example.com` | E-mail de connexion du premier administrateur. Utilisé uniquement tant que le site n'a pas d'utilisateur. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `cpu_limit` | `1000m` | CPU par instance ; Castopod requiert un minimum de 1 vCPU. |
| `memory_limit` | `2Gi` | Mémoire par instance ; 512 Mio minimum, 2 Gio recommandés pour les bibliothèques de médias volumineuses. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro (scale-to-zero) ; définissez `1` pour que Castopod reste toujours chaud. |
| `max_instance_count` | `1` | Conserver à 1 à moins que le stockage média/cache partagé ne soit certifié compatible avec les environnements multi-instances. |
| `container_port` | `8080` | FrankenPHP/Caddy est à l'écoute sur le port 8080. |
| `enable_cloudsql_volume` | `false` | Laisser désactivé — le point d'entrée se connecte via TCP sur IP privée pour MySQL, et non via le socket du proxy d'authentification Cloud SQL. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Accès et contrôle du trafic entrant {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est requis pour les flux de podcasts publics et les téléchargements de médias. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisionne Cloud Filestore pour persister les médias téléchargés au fil des redémarrages ; requis pour un stockage média durable. |
| `nfs_mount_path` | `/var/www/html/public/media` | Chemin de montage du conteneur pour le volume NFS. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse optionnels (nécessite la génération gen2). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Moteur MySQL 8.0 fixe. Ne pas modifier — Castopod ne prend pas en charge PostgreSQL. |
| `db_name` | `castopod` | Nom de la base de données MySQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |
| `db_user` | `castopod` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur sont nommés d'après le déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `scheduler_schedule` | `* * * * *` | Fréquence à laquelle Cloud Scheduler appelle le site pour exécuter le travail planifié (§3) : publications aux abonnés, clips, imports, chiffres de téléchargement. Laisser vide désactive cette fonction. Avec `enable_iap`, aucun appel de ce type n'a lieu (§3). |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, délai de 30 s | Sonde de démarrage TCP sur le port du conteneur ; la fenêtre de 20 essais couvre les migrations du premier démarrage. |
| `liveness_probe` | HTTP `/`, délai de 300 s | Sonde de vivacité (liveness) ciblant la page d'accueil non authentifiée de Castopod (renvoie 200 une fois démarrée). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Bascule le cache d'objets de Castopod vers Redis ; injecte `REDIS_HOST`/`REDIS_PORT`. |
| `redis_host` | `""` | Point de terminaison Redis. Laisser vide pour utiliser l'adresse IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

---

## 5. Sorties {#5-outputs}

Renvoyées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `media`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (`admin_email`). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un réplica de lecture sans sa base principale, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas au moteur, un `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant la création de la moindre ressource. La plupart des erreurs ci-dessous sont donc interceptées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | **Ne restaure que dans une base de données vide.** Effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation ponctuelle qui permet de remplacer intentionnellement les données. |
| `database_type` | `MYSQL_8_0` | Critique | Castopod utilise exclusivement MySQL ; tout autre moteur perturbe le démarrage et les migrations. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Si NFS est désactivé, les fichiers audio des épisodes et les visuels importés résident sur le disque éphémère et sont perdus à chaque redémarrage ou nouveau déploiement. |
| Premier administrateur | Connectez-vous en tant que `admin_email` et modifiez le mot de passe généré | Moyen | Le mot de passe reste lisible dans Secret Manager pour toute personne ayant accès aux secrets du projet tant qu'il n'est pas modifié dans Castopod. |
| Administrateurs d'un site issu d'une version antérieure | Vérifiez la liste des utilisateurs après la mise à jour | Critique | Les pages d'installation étaient ouvertes sur chaque site ; un administrateur qui y a été ajouté conserve un accès complet tant que vous ne supprimez pas son compte. |
| `CP_ANALYTICS_SALT` (généré automatiquement) | Ne pas modifier après le premier démarrage | Élevé | Le modifier rompt la continuité de la déduplication des écoutes pour les statistiques enregistrées précédemment. |
| `max_instance_count` | `1` sauf si l'état partagé est confirmé | Élevé | Un scaling supérieur à 1 sans système de fichiers multimédia et cache partagés entraîne des médias et un cache incohérents entre les instances. |
| `memory_limit` | `2Gi` | Élevé | En deçà de 512Mi, Castopod (PHP 8) ne parvient pas à démarrer ; les bibliothèques multimédias volumineuses nécessitent davantage de marge. |
| `ingress_settings` | `all` | Élevé | `internal` bloque le flux de podcast public et l'accès aux médias. |
| `enable_iap` | uniquement pour les instances privées | Élevé | IAP bloque tous les accès non authentifiés, y compris les flux RSS publics et les téléchargements de médias. |
| `CP_BASEURL` (dérivé automatiquement) | URL de service réelle | Élevé | Une URL de base incorrecte génère des liens de flux ou de médias rompus ; le point d'entrée la dérive de `CLOUDRUN_SERVICE_URL`. |
| `min_instance_count` | `1` pour la production | Moyen | Le scaling à zéro (`0`) ajoute une latence de démarrage à froid pour la première requête après une inactivité. |
| `enable_cloud_armor` | activer pour la production | Moyen | L'interface publique et l'administration sont accessibles sans la protection d'un WAF. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité de service, scaling et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**.
La configuration de l'application spécifique à Castopod et partagée avec la variante GKE est décrite dans **[Castopod_Common](Castopod_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Castopod sur Cloud Run](../labs/Castopod_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Castopod sur GKE Autopilot](Castopod_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Castopod Common — Shared Application Configuration](Castopod_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Ghost sur Google Cloud Run](Ghost_CloudRun.md), [PeerTube sur Google Cloud Run](PeerTube_CloudRun.md), [WriteFreely sur Google Cloud Run](WriteFreely_CloudRun.md), [GoToSocial sur Google Cloud Run](GoToSocial_CloudRun.md) dans la solution **Créateurs & Publication de contenus multimédias**.
