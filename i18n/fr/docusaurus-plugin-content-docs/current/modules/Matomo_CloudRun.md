---
title: "Matomo sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Matomo sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Matomo_CloudRun.md @ cd6b5825 sha256:a74559c0a84d -->

# Matomo sur Google Cloud Run {#matomo-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Matomo_CloudRun.png" alt="Matomo on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Matomo est la principale plateforme d'analyse web open source — une alternative auto-hébergée à Google Analytics, axée sur la confidentialité, utilisée par plus d'un million de sites web. Ce module déploie Matomo sur **Cloud Run v2** au-dessus de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Matomo et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, ingress et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Matomo sur RAD, et comment cela se compare {#what-matomo-costs-on-rad-and-how-that-compares}

**Le module Cloud Run de Matomo sur RAD coûte environ 84 $ US par mois dans votre propre projet, sans frais par page vue.** RAD facture 75 crédits une fois par déploiement dans votre propre projet (67,5 crédits, soit 10 % de moins, dans un projet géré par RAD). Les builds sont inclus dans le prix. Matomo se déploie également sur GKE Autopilot pour environ 110 $ US par mois — consultez le [guide GKE](Matomo_GKE.md) si vous avez besoin qu'il y soit exécuté à la place. Si vous n'en avez besoin qu'occasionnellement, un projet géré par RAD peut être supprimé et restauré dans les 30 jours sans frais supplémentaires, de sorte que ce chiffre mensuel ne représente que quelques dollars — voir **Mettez-le en pause gratuitement**, ci-dessous.


### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Dans un projet Google Cloud que vous possédez | Dans un projet que RAD gère pour vous |
|---|---|---|
| Frais de module, une fois par déploiement | 75 crédits (7,50 $ US au prix de la recharge) | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | Facturé par Google à votre propre compte de facturation, environ **84 $ US par mois** pour la configuration par défaut (tableau ci-dessous) | Mesuré à l'heure en crédits ; RAD publie **67 crédits par jour**, soit environ 2 010 par mois (environ 201 $ US au prix de la recharge) |
| Qui possède quoi | Vous possédez le projet et sa facturation ; RAD le déploie et le met à jour | RAD possède le projet, avec des garde-fous, des quotas et des alertes budgétaires ; vous avez accès à la console, et un solde minimum acheté est conservé en réserve |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant des frais : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 $ US pour une recharge ponctuelle, et moins pour un plan mensuel. Dans un projet géré par RAD, la base de données, le serveur de fichiers et le réseau sont partagés par toutes les applications du projet, de sorte qu'une deuxième application n'ajoute pas une deuxième base de données.

**Coût d'exécution par défaut dans votre propre projet** (us-central1, prix catalogue Google) :

| Ressource (par défaut du module) | Par mois |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13 $ US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51 $ US |
| Serveur de fichiers NFS/cache (petite VM) | 13 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **environ 84 $ US** |

### Comment cela se compare {#how-it-compares}

- Le "Matomo Cloud" hébergé par Matomo propose des plans payants, mais son prix dépend d'un
  sélecteur de niveau de trafic sans chiffre fixe publié, de sorte qu'aucun chiffre unique ne peut être cité
  de manière fiable ici — vérifiez [matomo.org/pricing](https://matomo.org/pricing) pour votre propre volume de trafic
  avant de comparer.
- **Google Analytics est gratuit**, ce qui est la véritable alternative par laquelle la plupart des sites commencent. Le
  module Matomo de RAD coûte environ 84 $ US par mois dans votre propre projet, et la raison de
  le payer n'est pas le prix — c'est la possession à 100 % de vos données de visiteurs, sans échantillonnage et sans
  données partagées avec Google, ce qui est important pour les sites sensibles au RGPD/CCPA.
- Comparaison auto-gérée : avec 1 vCPU / 2 Gio et une base de données MySQL,
  un Hetzner CPX22 ou un DigitalOcean 2 vCPU/4 Go (~24 $ US/mois) est dans la fourchette, et vous gérez
  MySQL, les sauvegardes et les mises à niveau vous-même.


### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si Matomo s'exécute dans **un projet que RAD gère pour vous**, vous avez une deuxième option qui va
bien au-delà de la mise à l'échelle à zéro : **supprimez l'ensemble du projet et restaurez-le dans les 30 jours pour
presque rien.** Cela convient bien mieux à Matomo dont vous n'avez besoin qu'occasionnellement — évaluation, environnement de démonstration, charge de travail saisonnière ou intermittente — que de le faire fonctionner en continu.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

- **Comment ça marche.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google
  de supprimer le projet. Google ne supprime pas le projet immédiatement : il le conserve,
  récupérable, pendant 30 jours. Comme la facturation est déjà déliée, rien n'est facturé pendant qu'il
  attend. Contrairement à la suppression d'un module, cela ne détruit pas la base de données, aucune VM ou la
  ressource de calcul une par une — l'ensemble du projet, et tout ce qu'il contient, s'arrête simplement.
- **La restauration est une vérification, pas une reconstruction.** Dans les 30 jours, le propriétaire du projet peut
  le restaurer. RAD demande à Google de récupérer le projet et de rattacher son compte de facturation, puis
  vous demande d'exécuter **Update** sur chaque déploiement pour confirmer que tout est revenu. Parce que
  rien n'a été détruit individuellement, cette mise à jour trouve les mêmes ressources déjà présentes — c'est
  une vérification, pas une reconstruction, et une mise à jour ne facture jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.
- **Ainsi, un mois d'utilisation occasionnelle peut coûter quelques dollars, et non les 201 $ US par mois pour le maintenir en fonctionnement.**
  Déployez Matomo, utilisez-le un certain temps, supprimez le projet. Restaurez-le la prochaine fois que vous en avez besoin,
  confirmez avec Update, et supprimez-le à nouveau lorsque vous avez terminé. Vous ne payez les frais de module qu'une seule fois et le temps qu'il a été réellement actif.
- **Ce que cela nécessite.** Vous devez être propriétaire du projet (pas un projet dont RAD gère uniquement la facturation), et
  vous le restaurez vous-même dans les 30 jours — après cela, Google le supprime définitivement.
  La restauration est admise comme la création d'un nouveau projet : votre solde de crédits achetés doit toujours
  dépasser le seuil du niveau (100 crédits pour le niveau sandbox que la plupart des utilisations d'évaluation conviennent). Google
  indique que la plupart des services sont de nouveau pleinement fonctionnels dans les 36 heures suivant une restauration.
- **Une lacune réelle : les sauvegardes nocturnes ne survivent pas.** Les sauvegardes et autres fichiers générés sont écrits dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression différée (soft delete) Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé Matomo et que vous souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (vers Google Drive ou un bucket extérieur au projet) avant de supprimer. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.


### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'option ci-dessus ne s'applique qu'à un projet géré par RAD ; **dans votre propre projet, ou une fois la
fenêtre de 30 jours passée, la façon d'arrêter de payer est de supprimer le déploiement et de le
redéployer lorsque vous en avez besoin.**

- **Ce que coûte un redéploiement.** Les frais de module à nouveau (les builds sont inclus) — 75 crédits (7,50 $ US) au total. La suppression permet d'économiser de l'argent
  seulement une fois que Matomo resterait inutilisé assez longtemps pour compenser ce coût de redéploiement
  par rapport à son propre coût d'exécution — environ **3 jours ou plus**, à la fois dans votre propre projet
  (environ 2,79 $ US par jour) et dans un projet géré par RAD (67 crédits par jour).
- **La majeure partie du coût d'exécution est généralement partagée.** Pour Matomo, il s'agit de la base de données et de la VM de fichier/cache partagée. Elles ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que la partie calcul de cette application.
- **Conservez vos données en premier.** Les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont
  supprimées avec lui, alors copiez la dernière sauvegarde avant de la supprimer si vous voulez la conserver.


### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation.** Un formateur anime une session pour une classe. Chaque participant obtient
  l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par
  le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil.** Un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est interrompue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
carte, virement bancaire ou argent mobile.


**Sources (8 octobre 2026) :** Prix catalogue Google Cloud de l'API Cloud Billing Catalog ; frais RAD et estimation des crédits quotidiens de [radmodules.dev/pricing](https://radmodules.dev/pricing) ; [Supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration et ce qu'il dit sur les objets Cloud Storage sans suppression logicielle. Les prix changent ; vérifiez chaque source avant de vous fier à un chiffre.


## 1. Vue d'ensemble {#1-overview}

Matomo s'exécute en tant que conteneur PHP/Apache (l'image officielle Matomo avec le script de démarrage de ce module) sur Cloud Run v2. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Service PHP/Apache, 1 vCPU / 2 Gio par défaut, autoscaling basé sur les requêtes |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — Matomo ne prend en charge que MySQL/MariaDB |
| Fichiers partagés | Filestore (NFS) | Persiste la racine de documents Matomo `/var/www/html` (gen2 requis) |
| Stockage d'objets | Cloud Storage | Un bucket `matomo-data` dédié provisionné automatiquement |
| Cache | Redis | Adresse transmise au conteneur uniquement ; Matomo ne l'utilise pas à moins que vous ne le configuriez |
| Secrets | Secret Manager | Mot de passe de la base de données, mot de passe du premier propriétaire et clé de configuration, tous générés |
| Ingress | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut, équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Matomo nécessite MySQL/MariaDB ; PostgreSQL n'est pas pris en charge.
- **L'image est buildée par Cloud Build** à partir de l'image officielle `matomo:<application_version>`. Elle ajoute un script de démarrage qui installe, met à jour et répare le site, et maintient l'installateur web fermé.
- **La connexion à la base de données est TCP sur le VPC, pas un socket.** `enable_cloudsql_volume = false` par défaut : la Fondation injecte l'IP privée de l'instance Cloud SQL comme `MATOMO_DATABASE_HOST`, et le client PHP de Matomo se connecte directement sur le réseau privé. Il n'y a pas de sidecar de socket Auth Proxy.
- **Les variables d'environnement `MATOMO_DATABASE_*` contiennent les paramètres de la base de données.** L'hôte, le nom d'utilisateur, le nom de la base de données et le mot de passe sont injectés par le socle ; `MATOMO_DATABASE_ADAPTER=mysql` et `MATOMO_DATABASE_TABLES_PREFIX=matomo_` sont définis par `Matomo_Common`.
- **NFS assure la persistance de la racine des documents.** `nfs_mount_path` utilise par défaut `/var/www/html`, où Matomo conserve `config.ini.php`, les plugins installés et les ressources générées. Le script de démarrage copie Matomo vers un volume vide.
- **Un job `db-init` s'exécute à chaque apply** pour créer de manière idempotente la base de données et l'utilisateur MySQL de Matomo.
- **Mise à l'échelle à zéro par défaut.** `min_instance_count = 0` et `max_instance_count = 1` ; les démarrages à froid prennent 10 à 30 secondes. Définissez `min_instance_count = 1` pour une production toujours active.
- Le mot de passe de la base de données, le mot de passe du premier propriétaire et la clé de la copie de configuration sont générés automatiquement et stockés dans Secret Manager.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Matomo {#a-cloud-run--the-matomo-service}

Matomo s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre le nombre minimal et maximal d'instances. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements sûrs.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Matomo stocke toutes les données analytiques (visites, rapports, utilisateurs, configuration du site) dans une instance Cloud SQL pour MySQL 8.0 gérée. Le service se connecte via l'**IP privée** de l'instance à travers le VPC (pas d'IP publique, pas de socket proxy) : la Fondation injecte l'IP privée comme `MATOMO_DATABASE_HOST`. Lors du premier déploiement, un Job `db-init` crée la base de données et l'utilisateur de l'application.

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

La racine de documents de Matomo `/var/www/html` — configuration (`config.ini.php`), plugins installés et actifs générés — est écrite sur un partage **Filestore (NFS)** monté dans le service afin qu'elle survive aux redémarrages et à la mise à l'échelle à partir de zéro. Un bucket **Cloud Storage** dédié (`matomo-data`) est également provisionné automatiquement. L'environnement d'exécution gen2 est requis pour les montages NFS.

- **Console :** Filestore → Instances ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour le montage NFS, GCS Fuse et CMEK.

### D. Cache Redis {#d-redis-cache}

Le module transmet `REDIS_HOST` et `REDIS_PORT` au conteneur, mais Matomo ne les utilise pas de lui-même. Pour utiliser Redis comme cache de Matomo, configurez la section `[Cache]` de `config.ini.php`.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager {#e-secret-manager}

Le mot de passe de la base de données, le mot de passe du premier propriétaire (`-admin-password`) et la clé de la copie de configuration (`-config-key`) sont stockés dans Secret Manager et injectés à l'exécution.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés ; les paramètres d'ingress et de contrôle d'egress VPC contrôlent la connectivité. L'extrait de suivi que vous intégrez dans vos sites web pointe vers cette URL (ou votre domaine personnalisé).

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs sont envoyés à Cloud Logging ; les métriques Cloud Run et Cloud SQL sont envoyées à Cloud Monitoring, avec des vérifications de disponibilité et des politiques d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Matomo {#3-matomo-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un Job `db-init` (image `mysql:8.0-debian`) se connecte à Cloud SQL — préférant le socket Unix Auth Proxy lorsqu'il est monté, revenant à une connexion TCP via l'IP privée — et crée de manière idempotente la base de données Matomo, crée l'utilisateur de l'application et accorde tous les privilèges. Il vérifie également que l'utilisateur de l'application peut se connecter, ce qui permet à la fois de détecter rapidement les problèmes d'authentification et de réchauffer le cache d'authentification `caching_sha2_password` de MySQL 8 afin que les connexions TCP ultérieures du client PHP utilisent le chemin d'authentification rapide. Le job s'exécute à chaque apply et peut être réexécuté en toute sécurité.
- **Installation sans l'installeur Web.** Le job `matomo-setup` crée les tables, le premier propriétaire et un premier site Web nommé "My website". Connectez-vous en tant que `admin` avec le mot de passe provenant du secret Secret Manager se terminant par `-admin-password`, puis modifiez le mot de passe, l'adresse e-mail ainsi que le nom et l'adresse du site Web. Pour choisir d'autres valeurs avant le premier déploiement, définissez `MATOMO_ADMIN_USER`, `MATOMO_ADMIN_EMAIL`, `MATOMO_FIRST_SITE_NAME` et `MATOMO_FIRST_SITE_URL` dans `environment_variables`. Le mot de passe généré n'est utilisé que pour une base de données sans tables. Un site qui possède déjà un propriétaire conserve ses utilisateurs et ses mots de passe.
- **L'installeur Web est toujours fermé.** L'image renvoie 503 tant que `config/config.ini.php` est absent ou incomplet. Sans cela, Matomo affiche son installeur à chaque visiteur, avec un lien qui supprime toutes les tables.
- **Une configuration perdue est restaurée.** Chaque démarrage conserve une copie chiffrée de `config.ini.php` dans la base de données ; sa clé se trouve dans le secret se terminant par `-config-key`. Si le fichier ou l'ensemble du disque partagé est perdu, le démarrage suivant copie à nouveau le programme et restaure le fichier. S'il n'y a pas encore de copie, un nouveau fichier est écrit : toutes les données demeurent, mais les jetons (tokens) d'API doivent être créés à nouveau, et les paramètres qui n'étaient présents que dans l'ancien fichier (serveur de messagerie, hôtes de confiance, plugins supplémentaires) doivent être paramétrés à nouveau.
- **Lorsque le démarrage s'arrête.** Si la base de données est injoignable, qu'une requête échoue ou que la base de données est vide bien que le site ait déjà été installé auparavant, le conteneur s'arrête et ne modifie rien. La raison se trouve dans les journaux, sur les lignes commençant par `[matomo-setup]`.
- **Mises à jour.** L'application d'une version `application_version` plus récente met à jour le programme sur le disque partagé, puis la base de données. Pendant la mise à jour, qui prend quelques minutes, le site renvoie l'erreur 503 et ne comptabilise pas les visites. Un site mis à jour pour la dernière fois avant le 26 décembre 2026 peut renvoyer 500 au lieu de 503 lors de sa prochaine mise à jour ; les données stockées ne sont pas affectées. Les plugins, logos et paramètres que vous avez ajoutés sont conservés. Une ancienne version n'est jamais installée par-dessus une version plus récente. La version majeure suivante (5 à 6) nécessite `allow_matomo_major_upgrade = true` ; vérifiez vos plugins et effectuez d'abord une sauvegarde. Les journaux affichent l'heure juste avant chaque mise à niveau de la base de données, pour une restauration à un moment précis (point-in-time) de Cloud SQL.
- **Adresses des visiteurs.** Matomo stocke l'adresse signalée par le frontal (front end) de Google. Un visiteur ne peut pas la choisir avec un en-tête `X-Forwarded-For` falsifié. N'ajoutez pas `proxy_client_headers` à `config.ini.php`.
- **La connexion à la base de données est en TCP simple.** Avec `enable_cloudsql_volume = false`, le client PHP MySQL de Matomo se connecte à l'IP privée de Cloud SQL via le VPC. Les variables d'environnement `MATOMO_DATABASE_ADAPTER=mysql` et `MATOMO_DATABASE_TABLES_PREFIX=matomo_` sont définies par `Matomo_Common`.
- **Archivage des rapports.** Par défaut, Matomo traite les rapports lors de la consultation de la page (archivage déclenché par le navigateur), ce qui convient aux trafics faibles à moyens et à la mise à l'échelle à zéro par défaut du module. Pour les sites à fort trafic, planifiez `console core:archive` via l'entrée `cron_jobs` afin que le traitement des rapports s'exécute en tant que Job Cloud Run au lieu de s'exécuter dans les requêtes des visiteurs.
- **Chemin de santé.** La sonde de démarrage (startup probe) attend jusqu'à environ 10 minutes pour le port, ce qui couvre la première copie du programme. La sonde de vivacité demande `/`, qui répond 200 une fois Matomo installé.
- **Paramètres PHP.** `php_memory_limit`, `upload_max_filesize` et `post_max_size` sont appliqués à chaque démarrage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Matomo sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `matomo` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Matomo` | Nom convivial affiché dans la console. |
| `application_version` | `6-apache` | Tag de l'image officielle Matomo sur laquelle baser le build. `6-apache` est le Matomo 6 le plus récent, `5-apache` le Matomo 5 le plus récent. |
| `allow_matomo_major_upgrade` | `false` | Permet à un site existant de passer à la version majeure suivante de Matomo. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | `512M` / `64M` / `64M` | Arguments de build de réglage PHP — efficaces uniquement avec `container_image_source = "custom"`. |

Toutes les autres entrées de ce groupe suivent le comportement standard de App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Construit l'image de ce module. `prebuilt` déploie l'image dans `container_image` ; avec une valeur vide ou l'image officielle Matomo, l'image de ce module est tout de même utilisée. |
| `container_image` | `""` | Laissez vide pour utiliser `matomo:<application_version>`. |
| `cpu_limit` | `1000m` | CPU par instance ; 1 vCPU minimum pour Matomo. |
| `memory_limit` | `2Gi` | Mémoire par instance ; 2 Gio recommandés pour la génération de rapports. |
| `min_instance_count` | `0` | Mise à l'échelle à zéro ; définissez `1` pour une production toujours active. |
| `max_instance_count` | `1` | Gardez à 1 sauf si NFS partagé + affinité de session sont confirmés comme sûrs pour plusieurs instances. |
| `container_port` | `80` | Matomo s'exécute sur Apache, qui écoute sur le port 80. |
| `enable_cloudsql_volume` | `false` | Matomo se connecte via IP privée TCP (`MATOMO_DATABASE_HOST`) — pas de socket proxy. |
| `execution_environment` | `gen2` | Requis pour le montage NFS. |
| `enable_image_mirroring` | `true` | Mettez l'image en miroir dans Artifact Registry pour éviter les limites de débit de Docker Hub. |

Toutes les autres entrées suivent le comportement standard de App_CloudRun.

### Groupe 5 — Accès et contrôle d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger la connexion Google via Identity-Aware Proxy. Remarque : IAP devant Matomo bloque également le point de terminaison de suivi public. |
| `ingress_settings` | `all` | Quels réseaux peuvent atteindre le service. Les traqueurs sur les sites web publics nécessitent `all` (ou avec LB). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Le trafic IP privé (y compris Cloud SQL) est acheminé via le VPC. |

Toutes les autres entrées suivent le comportement standard de App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Variables d'environnement supplémentaires en clair. `MATOMO_DATABASE_ADAPTER` et `MATOMO_DATABASE_TABLES_PREFIX` sont injectées automatiquement ; l'ensemble `MATOMO_DATABASE_HOST/USERNAME/DBNAME/PASSWORD` provient de la Fondation. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |

Toutes les autres entrées suivent le comportement standard de App_CloudRun.

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restaurer à partir d'une sauvegarde lors du déploiement. `backup_file` est un nom de fichier dans le bucket de sauvegardes ; `backup_uri` n'est pas utilisé. **Restauration uniquement dans une base de données vide**, effectuez donc la restauration dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation unique qui permet de remplacer intentionnellement les données. |

### Groupes 8-10 — CI/CD, SQL personnalisé, domaine et Cloud Armor {#groups-810--cicd-custom-sql-domain--cloud-armor}

Comportement standard de App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`, `enable_cloud_deploy`, `enable_binary_authorization`, `enable_custom_sql_scripts`, `application_domains`, `enable_cdn`, `enable_cloud_armor`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Volume Filestore partagé pour la racine de documents Matomo. Nécessite gen2. |
| `nfs_mount_path` | `/var/www/html` | Racine de documents de Matomo — la configuration, les plugins et les actifs y persistent. |
| `create_cloud_storage` / `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets supplémentaires ; le bucket `matomo-data` est toujours provisionné automatiquement. |

Toutes les autres entrées suivent le comportement standard de App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Matomo nécessite MySQL — ne pas changer pour PostgreSQL. |
| `db_name` | `matomo` | Nom de la base de données MySQL. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `matomo` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation automatique du mot de passe de la base de données. |

Toutes les autres entrées suivent le comportement standard de App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré (`mysql:8.0-debian`). |
| `cron_jobs` | `[]` | Jobs récurrents — l'emplacement naturel pour un `console core:archive` planifié sur les sites à fort trafic. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, première vérification immédiate, puis chaque seconde, 600 tentatives | Seuil généreux pour la copie de la racine des documents au premier démarrage. |
| `liveness_probe` | HTTP `/`, délai initial de 300s, période de 60s, 3 échecs | Matomo sert 200/302 sur `/` une fois PHP et Apache démarrés. |
| `uptime_check_config` | désactivé, chemin `/` | Vérification de disponibilité Cloud Monitoring — désactivée par défaut ; activer pour la production. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Transmet l'adresse Redis au conteneur. Matomo ne l'utilise pas de lui-même. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP de l'hôte NFS. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC. |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `matomo-data`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, vérifications de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence si incorrect |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critique | Matomo ne prend en charge que MySQL/MariaDB ; tout autre moteur compromet l'installation. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Sans racine de documents persistante, les plugins et les fichiers que vous avez ajoutés sont perdus à chaque redémarrage. Seul `config.ini.php` est restauré à partir de la base de données. |
| `nfs_mount_path` | `/var/www/html` | Critique | Monter ailleurs laisse la racine de document sur un disque éphémère. |
| `container_port` | `80` | Critique | Apache écoute sur le port 80 ; une non-concordance échoue toutes les sondes de santé. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS nécessitent gen2 ; gen1 ne peut pas monter Filestore. |
| `enable_cloudsql_volume` | `false` | Élevé | Matomo est configuré pour TCP via `MATOMO_DATABASE_HOST` (IP privée) ; basculer sur le socket sans reconfigurer l'environnement de l'hôte laisse Matomo pointer vers un hôte injoignable. |
| `application_version` | Tag de variante Apache (ex. `6-apache`) | Élevé | Les variantes fpm/alpine n'ont pas d'Apache et ne servent pas de HTTP sur le port 80. |
| `max_instance_count` | `1` | Élevé | Plusieurs instances sur la même racine de document NFS ne sont pas validées pour la sécurité de la session/configuration Matomo. |
| `memory_limit` | `2Gi` | Élevé | Trop peu de mémoire échoue la génération de rapports PHP et le traitement des archives. |
| `min_instance_count` | `0` (dev) / `1` (prod) | Moyen | `0` ajoute un démarrage à froid de 10 à 30 s pour la première page vue suivie après l'inactivité. |
| `cron_jobs` (core:archive) | défini pour un trafic élevé | Moyen | L'archivage déclenché par le navigateur ralentit les requêtes côté visiteur sur les sites occupés. |
| `enable_iap` | `false` pour les traqueurs publics | Moyen | IAP devant le service bloque le point de terminaison de suivi que vos sites web appellent. |
| `uptime_check_config.enabled` | `true` pour la prod | Faible | Pas de signal de disponibilité externe ; les échecs ne remontent que via les rapports d'utilisateurs. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et concurrence, ingress et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Matomo partagée avec la variante GKE est décrite dans **[Matomo_Common](Matomo_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : Matomo sur Cloud Run](../labs/Matomo_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Matomo sur GKE Autopilot](Matomo_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Matomo Common — Configuration d'application partagée](Matomo_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Mautic sur Google Cloud Run](Mautic_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Shlink sur Google Cloud Run](Shlink_CloudRun.md), [Mixpost sur Google Cloud Run](Mixpost_CloudRun.md) dans la solution **Marketing Automation Suite**.
