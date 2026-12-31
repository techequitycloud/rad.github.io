---
title: "Snipe-IT sur Google Cloud Run"
description: "Documentation de référence pour le déploiement de Snipe-IT sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/SnipeIT_CloudRun.md @ cd6b5825 sha256:3d4537b7c76c -->

# Snipe-IT sur Google Cloud Run {#snipe-it-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/SnipeIT_CloudRun.png" alt="Snipe-IT on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Snipe-IT est un système gratuit et open source de gestion des stocks et des actifs informatiques, utilisé pour suivre le matériel, les licences logicielles, les accessoires et les consommables, avec l'enregistrement des entrées/sorties d'actifs, les journaux d'audit, l'amortissement et une API REST complète. Il est développé sur Laravel/PHP et s'exécute derrière Apache. Ce module déploie Snipe-IT sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Snipe-IT et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Snipe-IT sur RAD, et comment cela se compare {#what-snipe-it-costs-on-rad-and-how-that-compares}

**Exécuter Snipe-IT dans votre propre projet GCP coûte environ 83,61 $/mois en frais Google Cloud ; les frais de module de RAD s'élèvent à un montant unique de 110 crédits (ou 99 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide GKE pour l'autre cible de déploiement ; dans les deux cas, si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement lorsque vous ne l'utilisez pas — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 110 crédits, une fois | 99 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~83,61 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~67 crédits/jour, comptabilisés heure par heure par RAD au tarif public majoré d'une marge |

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

- Les propres offres hébergées officielles de Snipe-IT débutent à **39,99 $/mois** (Basic Hosting, utilisateurs et actifs illimités ; source : https://snipeitapp.com/pricing) — une alternative proche et directement comparable à son auto-hébergement.
- L'exécuter vous-même sur un VPS nu reste l'option la moins chère en espèces — Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go est également à **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) est à environ **49 $/mois** — plus le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL, Secret Manager et la surveillance gérés par RAD couvrent pour vous — mais le prix de RAD n'est jamais destiné à battre un VPS, seulement à remplacer le temps d'administration qu'un VPS nécessite encore.
- Un registre d'actifs fait l'objet d'entrées et de sorties ponctuelles au cours de la journée de travail, sans interrogation continue ; par conséquent, le coût d'exécution ci-dessous est dicté par la base de données et le serveur de fichiers partagé, et non par le volume de requêtes.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est le titre pour un projet géré par RAD.** La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module, cela ne démantèle pas Cloud SQL, aucune VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet,
demande à Google de récupérer le projet et de rattacher son compte de
facturation, puis vous demande d'exécuter une mise à jour sur chaque
déploiement pour confirmer que tout est revenu. Comme rien n'a été détruit
individuellement, cette mise à jour trouve les mêmes ressources déjà présentes
— c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le
prix (5 par mois pour chaque déploiement), donc une restauration ne coûte
normalement aucun crédit.

Ce qu'il faut : vous devez être propriétaire du projet (pas un projet dont RAD
gère uniquement la facturation), vous devez le restaurer vous-même dans les 30
jours — après cela, Google le supprime définitivement — et la restauration est
admise comme la création d'un nouveau projet, donc votre solde de crédits
achetés doit toujours dépasser le seuil du palier (100 crédits pour le palier
sandbox qui convient à la plupart des utilisations d'étude/démo). Google
affirme que la plupart des services sont à nouveau pleinement fonctionnels dans
les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois dépassée la fenêtre de restauration de 30 jours ci-dessus), l'alternative consiste à supprimer purement et simplement Snipe-IT et à le redéployer plus tard. Un redéploiement entraîne à nouveau des frais de module (les builds sont inclus) — 110 crédits.

La suppression ne permet de faire des économies que si Snipe-IT risquait par ailleurs de rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût de fonctionnement journalier — par rapport au total dans votre propre projet ci-dessus, cela représente environ 4 jours ou plus. La majeure partie du coût de fonctionnement provient généralement de la base de données et de la machine virtuelle NFS/cache ; elles ne s'arrêtent que lorsque plus rien dans le projet ne les utilise, de sorte que la suppression de cette application alors qu'une autre partage le projet ne permet d'économiser que la partie calcul de cette application spécifique.

**Conserver les données d'abord :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing ; radmodules.dev/pricing pour les frais propres de RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de mise en pause et de restauration ; https://snipeitapp.com/pricing pour le prix du concurrent nommé.

## 1. Vue d'ensemble {#1-overview}

Snipe-IT s'exécute sous la forme du conteneur PHP/Apache officiel `snipe/snipe-it` tiré
directement de Docker Hub — il n'y a pas d'étape de build personnalisée. Le déploiement relie
un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Image PHP/Apache préconstruite `snipe/snipe-it`, port 80, 1 vCPU / 2 GiB par défaut ; mise à l'échelle automatique serverless avec passage à zéro |
| Base de données | Cloud SQL pour MySQL 8.0 | Requis — fixé par `SnipeIT_Common` ; les autres moteurs ne sont pas pris en charge |
| Persistance des fichiers | Cloud Filestore (NFS) | Activé par défaut ; les images d'actifs importées, les signatures et les codes-barres persistent sous `/var/lib/snipeit` |
| Stockage d'objets | Cloud Storage | Un bucket `snipeit-uploads` provisionné automatiquement |
| Cache | Redis (optionnel) | Activé par défaut pour la prise en charge du cache et des sessions Laravel |
| Secrets | Secret Manager | Laravel `APP_KEY` généré automatiquement ; mot de passe de base de données géré par le module socle |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **Image officielle pré-construite uniquement.** `container_image_source = "prebuilt"` est
  la valeur par défaut — le module déploie `snipe/snipe-it:<application_version>`
  (tag par défaut `v8.8.7`) directement, mis en miroir dans Artifact Registry lorsque
  `enable_image_mirroring = true`. Il n'y a pas d'étape Cloud Build / Dockerfile.
- **MySQL 8.0 est obligatoire.** `SnipeIT_Common` force `database_type` à
  `MYSQL_8_0` quelle que soit la valeur de la variable ; les autres moteurs ne sont pas
  pris en charge.
- **Cloud SQL est joint via TCP par défaut, et non via un socket Unix.**
  `enable_cloudsql_volume` a pour valeur par défaut `false` ici — contrairement à la plupart des
  modules App_CloudRun. C'est voulu : Snipe-IT est un client Laravel/MySQL, et selon la
  convention de ce dépôt, les applications Laravel-mysql (Snipe-IT, Matomo) se connectent sur
  l'IP privée Cloud SQL plutôt que sur le socket Auth Proxy. `db-init.sh`
  prend toujours en charge le chemin du socket si vous activez `enable_cloudsql_volume = true`,
  mais la valeur par défaut éprouvée et testée est le TCP.
- **Les variables d'environnement de la base de données sont mappées directement sur les noms natifs de Laravel.** `main.tf`
  définit en dur `db_user_env_var_name = "DB_USERNAME"`, `db_name_env_var_name =
  "DB_DATABASE"` et `db_password_env_var_name = "DB_PASSWORD"` — les noms exacts
  que lit la configuration `env()` de Laravel — plus `DB_CONNECTION = "mysql"` et
  `DB_PORT = "3306"` définis par `SnipeIT_Common`. Il s'agit d'une
  convention déjà corrigée et éprouvée (reprise de la même correction appliquée à BookStack/Matomo), et
  non de quelque chose que vous devez configurer.
- **NFS est activé par défaut** (`enable_nfs = true`, monté sur
  `/var/lib/snipeit`) afin que les images d'actifs, les signatures et les codes-barres
  importés persistent et survivent à la mise à l'échelle à zéro (scale-to-zero) et aux démarrages à froid — contrairement aux applications telles
  qu'Activepieces où NFS est désactivé par défaut.
- **Une `APP_KEY` Laravel est générée automatiquement** et stockée dans Secret
  Manager (`secret-<prefix>-snipeit-app-key`), injectée en tant que variable d'environnement secrète
  `APP_KEY`. La régénérer après le premier démarrage invalide toutes les
  sessions actives et toutes les données d'application chiffrées avec l'ancienne clé.
- **Plafond à une seule instance par défaut.** `max_instance_count = 1` —
  le comportement multi-instance avec un stockage NFS partagé et le gestionnaire de sessions
  basé sur une base de données de Laravel n'a pas été vérifié pour Snipe-IT.
- **La mise à l'échelle à zéro (scale-to-zero) est activée par défaut** (`min_instance_count = 0`). Les démarrages
  à froid ajoutent de la latence à la première requête après une période d'inactivité.
- **Redis est activé par défaut** (`enable_redis = true`) pour le déchargement du cache et des sessions
  Laravel ; laisser `redis_host` vide utilise la résolution de point de terminaison
  Redis standard de la plateforme.
- **Deux jobs d'initialisation ordonnés s'exécutent à chaque apply.** `db-init` (crée la
  base de données et l'utilisateur via `mysql:8.0-debian`) s'exécute en premier, suivi de `migrate` (`php
  artisan migrate --force` sur l'image `snipe/snipe-it`) — les deux sont
  `execute_on_apply = true` et peuvent être relancés sans risque.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Snipe-IT {#a-cloud-run--the-snipe-it-service}

Snipe-IT s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes
entre le nombre minimal et maximal d'instances. Chaque déploiement crée une
révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Snipe-IT stocke toutes les données de l'application (actifs, licences, accessoires,
consommables, utilisateurs, piste d'audit) dans une instance gérée Cloud SQL pour MySQL 8.0. Par défaut, le service s'y connecte via **l'IP privée par TCP**
(`enable_cloudsql_volume = false`), et non via le socket Unix Cloud SQL Auth Proxy
utilisé par la plupart des autres modules App_CloudRun. Lors du premier déploiement, le job
d'initialisation `db-init` crée la base de données et l'utilisateur de l'application (en essayant d'abord le chemin du socket, puis en basculant sur TCP vers `DB_IP`), suivi du
job `migrate` qui exécute la commande `artisan migrate --force` de Laravel.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage et persistance des fichiers NFS {#c-cloud-storage--nfs-file-persistence}

Un compartiment (bucket) **Cloud Storage** dédié (suffixe `snipeit-uploads`) est provisionné
automatiquement. Par ailleurs, l'arborescence des téléversements d'exécution de Snipe-IT (images d'actifs, signatures, codes-barres) se trouve sur
**NFS (Cloud Filestore)** à l'emplacement `/var/lib/snipeit`, partagée entre les instances et
résistant aux redémarrages de conteneurs et aux démarrages à froid — ce qui est nécessaire car le système de fichiers
de conteneur local de Cloud Run est éphémère.

- **Console :** Cloud Storage → Buckets ; Filestore → Instances.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~snipeit-uploads"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les volumes GCS Fuse et les options CMEK.

### D. Redis (cache backend) {#d-redis-cache-backend}

Redis est **activé par défaut** (`enable_redis = true`) pour la couche de cache
de Laravel. Lorsque `redis_host` est laissé vide, la
résolution Redis standard de la plateforme s'applique (le serveur Redis colocalisé du serveur NFS, lorsque NFS est activé).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the injected value in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### E. Secret Manager {#e-secret-manager}

Un secret Snipe-IT est généré automatiquement et stocké dans Secret Manager :
la `APP_KEY` Laravel (`base64:<...>`, 32 octets aléatoires encodés en base64). Le
mot de passe de la base de données est géré séparément par le module socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~snipeit"
  gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et ingress {#f-networking--ingress}

Le service est accessible via son URL `run.app` par défaut (`ingress_settings =
"all"`). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et
de Cloud Armor peut être superposé ; les paramètres d'entrée (ingress) et le contrôle de sortie VPC
gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les logs des conteneurs affluent vers Cloud Logging ; les métriques Cloud Run et Cloud SQL affluent vers
Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des stratégies d'alerte facultatifs (désactivés
par défaut).

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Snipe-IT {#3-snipe-it-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job d'initialisation `db-init` s'exécute sur `mysql:8.0-debian`. Il vérifie d'abord la présence d'un socket Unix Cloud SQL monté (présent uniquement si `enable_cloudsql_volume = true`) et, lorsqu'il est absent, bascule sur TCP vers `DB_IP` (l'IP privée de l'instance) — le chemin par défaut du module. Il crée de manière idempotente la base de données et l'utilisateur de l'application, accorde les privilèges et vérifie que l'utilisateur de l'app peut réellement se connecter (ce qui préchauffe également le cache d'authentification côté serveur de MySQL 8 `caching_sha2_password`). Peut être relancé en toute sécurité.
- **Job de migration explicite, et non auto-migration uniquement au démarrage.** Un
  job `migrate` distinct exécute `php /var/www/html/artisan migrate --force`
  (`depends_on_jobs = ["db-init"]`, `max_retries = 2`) afin que le schéma existe
  avant que la première révision ne serve du trafic. L'auto-migration au démarrage de l'image officielle elle-même, le cas échéant, constitue un filet de sécurité secondaire.
- **Mappage des variables d'environnement de base de données vers les noms Laravel (déjà corrigé, pas un piège).**
  `main.tf` définit en dur `db_user_env_var_name = "DB_USERNAME"`,
  `db_name_env_var_name = "DB_DATABASE"` et `db_password_env_var_name =
  "DB_PASSWORD"`, et `SnipeIT_Common` définit `DB_CONNECTION = "mysql"` et
  `DB_PORT = "3306"`. Le module socle injecte les identifiants de base de données de la partition (tenant)
  directement sous ces noms natifs Laravel — aucun alias de point d'entrée n'est nécessaire.
  Les variables `db_user_env_var_name`/`db_name_env_var_name`/
  `db_password_env_var_name` déclarées dans `variables.tf` sont sans effet pour ce
  module (leurs valeurs sont ignorées en silence ; les valeurs littérales ci-dessus l'emportent toujours).
- **`APP_KEY` est immuable après le premier démarrage.** Généré une seule fois
  (`random_password` + encodage base64 avec le préfixe `base64:` attendu par
  Laravel) et écrit dans Secret Manager. Sa régénération invalide toutes
  les sessions actives ainsi que toutes les données chiffrées par Snipe-IT avec l'ancienne clé.
- **Persistance des sessions, du cache et des files d'attente.** `SnipeIT_Common` définit `SESSION_DRIVER =
  "database"`, `CACHE_DRIVER = "file"` et `QUEUE_DRIVER = "database"` de sorte
  que les sessions et les jobs en file d'attente survivent aux redémarrages d'instances, même avec
  `max_instance_count = 1`.
- **Le travail quotidien fait l'objet d'un job dédié.** Snipe-IT envoie ses alertes (licences et garanties sur le point d'expirer, stock faible,
  articles non restitués, audits prévus) et effectue un nettoyage une fois par jour, et réalise sa propre sauvegarde le dimanche. Il planifie tout cela
  pour une minute de la nuit, ce qu'un site endormi rate. Ici, un petit job Cloud Run s'en charge (`scheduler_schedule`,
  juste après minuit), et le minuteur propre au site est désactivé afin qu'aucun e-mail ne soit envoyé deux fois.
  - *Fuseau horaire :* le job utilise celui configuré sur le site : `APP_TIMEZONE` dans `environment_variables`, ou UTC par défaut.
  - *Les e-mails nécessitent un serveur de messagerie* (paramètres `MAIL_…`) et une adresse d'alerte (Admin > Settings > Notifications).
    Si un e-mail ne peut pas être envoyé, l'exécution du job se solde par un échec et son journal en indique la raison.
  - *Une fois par jour, c'est suffisant.* Snipe-IT répète une alerte à chaque exécution tant qu'elle s'applique, de sorte qu'un planning horaire envoie
  24 e-mails par jour.
  - *Coût :* une exécution prend une minute ou deux ; quelques centimes de dollar par mois. La sauvegarde du dimanche est stockée sur le disque partagé avec les
  fichiers du site ; Snipe-IT supprime lui-même les plus anciennes. Avec `enable_nfs = false`, une telle sauvegarde n'existe pas.
  - *Mise à jour d'un site existant :* la première nuit envoie un e-mail de chaque type, ainsi qu'un rappel à chaque utilisateur possédant un
  article en retard, quelle qu'en soit l'ancienneté. Pour éviter cela, désactivez les alertes dans le site ou configurez `scheduler_schedule = ""`,
  ce qui restitue au site son propre minuteur.
  - *Lancer l'exécution maintenant ou consulter la dernière exécution :*
    ```bash
    gcloud run jobs list --project "$PROJECT" --region "$REGION" --filter "metadata.name~snipeit-daily"
    gcloud run jobs execute <job-name> --project "$PROJECT" --region "$REGION" --wait
    ```
- **La propre sauvegarde de Snipe-IT** (Admin > Backups, et tous les dimanches) échouait ici, car son outil de dump refusait le
  certificat de la base de données Google. Le module configure désormais `DB_DUMP_SKIP_SSL`, si bien que le dump transite par le réseau privé
  exactement comme le fait la connexion à la base de données du site.
- **`APP_URL` est dérivé automatiquement.** L'URL de service Cloud Run prédite
  (construite à partir de `module.deployment_id.service_name` — le nom scopé à l'application, et non
  le nom réservé au tenant `resource_prefix`, conformément à un commentaire explicite dans `main.tf`
  qui prévient une boucle 404 liée à un mauvais hôte) est transmise en tant que `service_url` et
  injectée sous forme de `APP_URL` lorsqu'elle n'est pas vide.
- **Pas d'inscription en libre-service ouverte.** Contrairement aux applications dotées d'un parcours
  d'enregistrement public, une nouvelle installation de Snipe-IT redirige `/` vers l'assistant
  d'installation `/setup`, où le premier compte administrateur est créé de manière interactive.
  Se tromper sur `APP_URL` ou sur l'hôte du service perturbe cette redirection.
- **Chemin de santé.** La sonde de démarrage par défaut est **TCP** sur le port du conteneur
  (délai initial de 30 s, période de 15 s, seuil d'échec de 20 — généreux pour permettre la configuration de la base de données au premier démarrage). La sonde de vivacité par défaut est **HTTP** `GET /` (délai initial de 300 s, période de 60 s, seuil d'échec de 3) — Snipe-IT sert sa
  page de connexion/configuration à l'adresse `/` sans authentification, confirmant ainsi que l'application PHP et la connexion à la base de données fonctionnent correctement.
- **`php_memory_limit`, `upload_max_filesize`, `post_max_size` sont acceptées
  mais ne sont pas appliquées.** Ces variables sont déclarées pour assurer la parité des conventions d'interface, mais
  elles ne sont jamais référencées par la configuration de `SnipeIT_Common` — l'image précompilée
  conserve ses propres paramètres PHP figés, indépendamment de ces valeurs.
- **Inspection de l'exécution du job et de la configuration en cours :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Snipe-IT sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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
| `application_name` | `snipeit` | Nom de base pour les ressources. Ne pas modifier après le premier apply. |
| `display_name` | `Snipe-IT` | Nom explicite affiché dans la console. |
| `description` | `Snipe-IT IT asset management on Cloud Run`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; il n'apparaît nulle part. | Description du service. |
| `application_version` | `v8.8.7` | Version de Snipe-IT à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v8.8.7`, garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, indiquez le tag exact de cette version et lancez un apply. Un tag mobile tel que `v8-latest` suit chaque nouvelle version sans phase de test et est déconseillé. |
| `php_memory_limit` | `512M` | Accepté mais **non appliqué** — l'image précompilée conserve sa propre configuration PHP. |
| `upload_max_filesize` / `post_max_size` | `64M` / `64M` | Accepté mais **non appliqué** à l'image précompilée. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déploie directement l'image officielle ; `"custom"` n'est pas le parcours pris en charge pour Snipe-IT. |
| `cpu_limit` | `1000m` | 1 vCPU minimum recommandé avec MySQL. |
| `memory_limit` | `2Gi` | Minimum 512 Mio ; 2 Gio recommandés pour la production. |
| `min_instance_count` | `0` | `0` active la mise à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid. |
| `max_instance_count` | `1` | Conserver la valeur `1` sauf si le comportement multi-instance (session/NFS) a été vérifié. |
| `container_port` | `80` | Snipe-IT (Apache) écoute sur le port 80, et non sur le port 8080 traditionnellement utilisé par défaut sur Cloud Run. |
| `execution_environment` | `gen2` | Requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | **TCP par défaut** — un choix délibéré pour cette application Laravel-MySQL ; `true` monte à la place le socket du proxy d'authentification (Auth Proxy). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image de Docker Hub dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` est requis pour accéder à l'assistant de configuration public et à l'interface utilisateur. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger une connexion Google avant d'accéder à l'application. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires sans secret. Les valeurs principales `APP_*`/`DB_*` sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et restauration {#group-7--backup--restore}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après une restauration.** Une partie des données conservées par cette application est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `APP_KEY` : champs personnalisés chiffrés, mot de passe de l'annuaire (LDAP) et secrets d'authentification à deux facteurs des comptes Snipe-IT. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde consigne son empreinte, et une restauration sur un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit en indiquant la marche à suivre. Conservez la valeur là où vous gardez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est créée que lors de la génération du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, « Keys after a restore ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy pour App_CloudRun — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`. Généralement non utilisé, car Snipe-IT déploie l'image officielle précompilée plutôt qu'un build personnalisé.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Group 9 — Custom Initialization & SQL Scripts {#group-9--custom-initialization--sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécuter du SQL à partir d'un bucket GCS sur la base de données après le provisionnement. Voir
[App_CloudRun](App_CloudRun.md).

### Groupe 10 — Équilibreur de charge, CDN et rétention d'images {#group-10--load-balancer-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Politique de nettoyage des miroirs Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{name_suffix="data"}]` | Buckets GCS supplémentaires en plus du bucket `snipeit-uploads` provisionné automatiquement. |
| `enable_nfs` | `true` | Activé par défaut pour que les images d'actifs, signatures et codes-barres importés persistent et soient partagés entre les instances. Conservez cette option activée. |
| `nfs_mount_path` | `/var/lib/snipeit` | Emplacement où Snipe-IT stocke les fichiers importés et les données d'exécution. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixé par `SnipeIT_Common` quelle que soit la valeur — Snipe-IT nécessite MySQL. |
| `db_name` | `snipeit` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `snipeit` | Utilisateur de la base de données de l'application. Mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off / `90` | Rotation du mot de passe de la base de données. |
| `db_host_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Déclarées pour des raisons de parité de convention ; **inertes** pour ce module — `main.tf` code en dur le mapping natif Laravel `DB_USERNAME`/`DB_DATABASE`/`DB_PASSWORD` directement et ne transmet pas ces variables. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser la chaîne de jobs intégrée `db-init` → `migrate`. |
| `scheduler_schedule` | `5 0 * * *` | Heure d'exécution du job quotidien (§3), dans le fuseau horaire du site. Vide : aucun job ; le propre minuteur du site est utilisé, ce qui ne fonctionne que tant que le site est actif. |
| `cron_jobs` | `[]` | Vos propres jobs supplémentaires. Le job quotidien (§3) ne figure pas dans cette liste. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | TCP, 30s delay, 20 failure threshold | Généreux pour permettre la configuration de la base de données lors du premier démarrage. |
| `liveness_probe` | HTTP `/`, 300s delay, 3 failure threshold | Confirme que l'application PHP et la connexion à la base de données sont saines. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Activé par défaut pour le backend de cache de Laravel. |
| `redis_host` | `""` | Laissez vide pour utiliser la résolution de point de terminaison Redis standard de la plateforme. |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser
et d'explorer les ressources en cours d'exécution.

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
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration (`db-init`, `migrate`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier administrateur (nom d'utilisateur admin) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> par l'intermédiaire du moteur de socle [App_CloudRun](App_CloudRun.md), qui
> valide les valeurs *et les combinaisons* au moment du plan — un réplica en lecture sans
> sa base principale, IAP sans identités autorisées, un runtime `gen1`
> avec des montages NFS/GCS, un `redis_port`/`backup_retention_days` hors limites.
> Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant
> la création de la moindre ressource, de sorte que la plupart des erreurs ci-dessous sont détectées en amont
> plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` (fixed) | Critique | Snipe-IT nécessite MySQL ; `SnipeIT_Common` ignore les autres valeurs. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `APP_KEY` (auto-generated) | Never change after first boot | Critique | Sa régénération invalide toutes les sessions actives ainsi que toutes les données chiffrées avec l'ancienne clé. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `enable_cloudsql_volume` | `false` (TCP) | Élevé | Il s'agit de la valeur par défaut testée pour le client Laravel/MySQL de Snipe-IT ; basculer vers `true` monte le chemin du socket à la place, mais cela n'a pas été vérifié avec la configuration de la base de données Laravel de Snipe-IT pour ce module. |
| `enable_nfs` | `true` | Élevé | La désactivation de cette option rend les images d'actifs, signatures et codes-barres importés éphémères — isolés par instance et perdus lors d'un démarrage à froid. |
| `max_instance_count` | `1` | Élevé | Dépasser une mise à l'échelle de 1 sans comportement vérifié de partage NFS/gestionnaire de session risque d'entraîner des imports et une gestion des sessions incohérents. |
| `ingress_settings` | `all` | Élevé | Limiter à `internal` bloque l'assistant public `/setup` nécessaire à la création du premier compte administrateur. |
| `container_port` | `80` | Élevé | Apache de Snipe-IT écoute sur le port 80 ; modifier cela sans image personnalisée correspondante interrompt le routage. |
| `db_user_env_var_name` / `db_name_env_var_name` / `db_password_env_var_name` | Leave as-is | Faible | Ces variables sont inertes pour ce module — `main.tf` code en dur les noms natifs Laravel corrects quelle que soit leur valeur. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | N'importe quelle valeur | Faible | Accepté mais non appliqué à l'image précompilée — ne comptez pas sur ces éléments pour modifier le comportement de PHP. |
| `min_instance_count` | `1` pour la production | Moyen | Le passage à zéro (`0`) ajoute un délai de démarrage à froid lors de la première requête après une période d'inactivité. |
| `memory_limit` | `2Gi` | Moyen | Les valeurs proches du plancher de 512Mi risquent des arrêts OOM lors d'importations ou de transferts d'actifs simultanés. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_cloud_armor` | activer pour la production | Moyen | L'assistant d'installation et l'interface administrateur sont accessibles publiquement sans protection WAF. |

---

Pour le comportement du socle mentionné tout au long de ce guide — identité de service,
dimensionnement et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Snipe-IT
partagée avec la variante GKE (image, secret `APP_KEY`, jobs d'initialisation) est décrite
dans `modules/SnipeIT_Common/README.md` — aucun guide autonome `docs/modules/SnipeIT_Common.md`
n'existe pour l'instant.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : SnipeIT sur Cloud Run](../labs/SnipeIT_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Snipe-IT sur GKE Autopilot](SnipeIT_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Snipe-IT Common — Configuration d'application partagée](SnipeIT_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [NetBox sur Google Cloud Run](Netbox_CloudRun.md), [BookStack sur Google Cloud Run](BookStack_CloudRun.md) et [Homepage sur Google Cloud Run](Homepage_CloudRun.md) dans la solution **IT Asset & Infrastructure Records**.
