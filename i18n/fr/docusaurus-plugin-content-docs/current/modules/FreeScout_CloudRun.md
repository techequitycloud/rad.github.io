---
title: "FreeScout sur Google Cloud Run"
description: "Référence de configuration pour déployer FreeScout sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/FreeScout_CloudRun.md @ 3ab7d334 sha256:c2eccd0eb179 -->

# FreeScout sur Google Cloud Run {#freescout-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/FreeScout_CloudRun.png" alt="FreeScout sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

FreeScout est une plateforme de **centre d'assistance et de boîte de réception partagée** open source,
autobirgée et conçue sur Laravel (PHP) — elle transforme des boîtes mail partagées en une file d'attente
collaborative de tickets avec des conversations, des étiquettes, des réponses enregistrées, un profil client,
une API REST et un système de plugins. Ce module déploie FreeScout sur **Cloud Run v2** au-dessus du
socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par FreeScout et sur la manière de les explorer et de les exploiter
depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle
et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
sauvegardes et cycle de vie du déploiement — reportez-vous au
[guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

> **Les e-mails fonctionnent également lorsque personne n'utilise le site, avec un retard d'environ 5 minutes au maximum.** Cloud Run arrête le conteneur
> lorsque personne ne visite le site, et le planificateur et le worker de file d'attente propres à FreeScout s'arrêtent avec lui. Un petit job Cloud Run démarré
> par Cloud Scheduler, `<service>-freescout-mail`, récupère donc les nouveaux e-mails et envoie les e-mails en attente toutes les 5
> minutes. Le site continue de passer à l'échelle zéro. Le job coûte environ 10 $US par mois à cet intervalle (tarif public,
> calculé, et non prélevé sur une facture) ; `scheduler_schedule` modifie l'intervalle ou désactive le job.
> Pour recevoir des e-mails sans ce délai, définissez `min_instance_count = 1` et `cpu_always_allocated = true`, et
> `scheduler_schedule = ""`. Une seule instance s'exécute alors et est facturée en permanence : environ 58 $US par mois pour 1 vCPU et
> 2 Gio (tarif public, calculé, et non prélevé sur une facture).
>
> **Un site existant bénéficie de ce job planifié lors de sa prochaine mise à jour, sans que vous ayez à le choisir.** Il coûte environ 10 $US par mois
> (tarif public, calculé). Il y a deux façons de le désactiver, avant la mise à jour ou plus tard : définir
> `scheduler_schedule` sur vide, ce qui supprime le job, ou sur `0 0 29 2 *`, ce qui lui permet de s'exécuter uniquement le 29 février.
>
> **Avant de mettre à jour un ancien site :** la première exécution récupère les e-mails non lus des trois derniers jours, et non les plus anciens,
> et les clients reçoivent la réponse automatique correspondante si elle est activée (vérifié dans son code, 2.2.30). Les réponses qui étaient encore en
> attente sont également envoyées. Pour vérifier au préalable, définissez `scheduler_schedule = ""` pour la mise à jour. Si le formulaire n'accepte pas une
> valeur vide (non testé), utilisez `0 0 29 2 *` : la prochaine exécution aura lieu le 29 février 2028.

---

## Ce que coûte FreeScout sur RAD et comment cela se compare {#what-freescout-costs-on-rad-and-how-that-compares}

**Exécuter FreeScout dans votre propre projet Google Cloud coûte environ 83,61 $US/mois en frais Google Cloud, en plus d'une redevance de module RAD unique de 110 crédits** (99 crédits — soit 10 % de moins — dans un projet géré par RAD). FreeScout est une plateforme de boîte de réception partagée et de centre d'assistance gratuite et open source conçue sur Laravel. Si vous déooyez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir la section "Mettre en pause gratuitement" ci-dessous.

*FreeScout est également disponible sur GKE — consultez le [guide GKE](FreeScout_GKE.md) si vous avez besoin d'une orchestration basée sur Kubernetes ; ce guide couvre l'option Cloud Run, plus économique.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (en une seule fois) | **99 crédits** (en une seule fois, 10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build pour créer, 5 mises à jour par mois (mois civils UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent l'exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût de fonctionnement Google Cloud | ~83,61 $US/mois, facturé sur votre propre compte de facturation Google au tarif public | ~67 crédits/jour (~6,70 $US/jour), mesurés à l'heure au tarif public majoré de la marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première à réussir ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | $US/mois (tarif public Google, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 Gio (scaleToZero) | 13,16 $US |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $US |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $US |
| Cloud NAT et réseau | 5 $US |
| Cloud Storage (add-ons, sauvegardes) | 1 $US |
| **Total** | **83,61 $US** |

Le tableau n'inclut pas le job de messagerie planifié (`<service>-freescout-mail`). À l'intervalle par défaut de 5 minutes, il ajoute environ 10 $US par mois (tarif public, calculé, et non prélevé sur une facture), car chaque exécution est facturée pour au moins une minute. Toutes les 15 minutes, cela coûte un tiers de ce montant. `scheduler_schedule` définit l'intervalle ; une valeur vide désactive le job.

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de version hébergée ou cloud officielle de FreeScout à laquelle comparer, la comparaison honnête se fait donc avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 2 Gio — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $US/mois), un Droplet DigitalOcean 2 vCPU/4 Go (24 $US/mois), ou le propre e2-standard-2 de Compute Engine de GCP (2 vCPU/8 Go, ~49 $US/mois) — est généralement moins cher que le prix affiché par RAD ; un VPS d'une ou deux tailles en dessous le serait encore plus.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : appliquer des correctifs au système d'exploitation, faire tourner les sauvegardes de base de données, renouveler les certificats TLS et surveiller les temps d'arrêt. Les services managés Cloud SQL, Secret Manager et la surveillance de RAD font cela pour vous, ce qui constitue le véritable compromis et non le prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes pécuniaires — ce n'est généralement pas le cas. L'intérêt de RAD réside dans ce qui est géré pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si FreeScout s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — bénéficiant de la suppression douce récupérable de 30 jours propre à Google. Contrairement à la suppression du module FreeScout de manière isolée, cela ne supprime pas Cloud SQL, une VM ou la ressource de calcul une par une : le projet entier s'arrête simplement, et rien n'est facturé pendant son attente, car la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir pris des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les délais de 30 jours et effectuée uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous demande d'exécuter un Update sur chaque déploiement pour confirmer que tout est revenu. Étant donné qu'aucun élément n'a été individuellement détruit, cet Update constate que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'un rebuild, et un Update ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 99 crédits ne sont pas facturés à nouveau.

Ce que cela implique : vous devez posséder le projet (et non un projet pour lequel RAD gère uniquement la facturation), vous devez le restaurer vous-même dans un délai de 30 jours — après quoi Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier sandbox utilisé pour la plupart des études et démos conviennent). Google indique que la plupart des services fonctionnent de nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé FreeScout et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut sans élément irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si FreeScout se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la méthode pour arrêter de payer consiste à supprimer le déploiement et à le redéployer ultérieurement lorsque vous en avez à nouveau besoin.

Un nouveau déploiement facture à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet de faire des économies que si FreeScout serait resté inactif assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût de fonctionnement : environ **5 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 83,61 $ US/mois), ou environ **4 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~67 crédits/jour).

La majeure partie du coût de fonctionnement de FreeScout provient de la base de données et de la VM de fichiers/cache partagée. Celles-ci ne s'arrêtent que lorsque plus rien dans le projet ne les utilise ; par conséquent, supprimer cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application par rapport au total ci-dessus.

Pensez d'abord aux données : les sauvegardes nocturnes vont dans un bucket situé à l'intérieur du déploiement et sont supprimées avec lui. Veillez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab (lab sessions) pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur construit un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour le sien. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés (managed environments) pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix de la liste de l'API Billing Catalog de Google Cloud ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; [documentation Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de suspension/restauration.

## 1. Vue d'ensemble {#1-overview}

FreeScout s'exécute sous la forme d'un conteneur PHP unique (nginx + php-fpm) sur Cloud Run v2, construit sous la forme d'une image personnalisée légère `FROM nfrastack/freescout`. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Fonctionnalité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur PHP sur le port 80, 1 vCPU / 2 Go par défaut, mise à l'échelle automatique serverless ; mise à l'échelle à zéro prise en charge |
| Job d'e-mail planifié | Job Cloud Run + Cloud Scheduler | `<service>-freescout-mail` récupère les nouveaux e-mails et envoie les e-mails en attente toutes les 5 minutes, y compris lorsque le site est mis à l'échelle à zéro ; défini par `scheduler_schedule` |
| Base de données | Cloud SQL pour MySQL 8.0 | Obligatoire — FreeScout ne prend pas en charge PostgreSQL ou d'autres moteurs |
| Fichiers persistants | Cloud Filestore (NFS) | Activé par défaut ; monté sur `/var/lib/freescout` pour les pièces jointes et les données d'exécution (le `DATA_PATH` de l'image pointe ici) |
| Stockage d'objets | Cloud Storage | Un bucket de téléchargements (`gcs-freescout<tenant-prefix>-freescout-uploads`) provisionné automatiquement |
| Cache (optionnel) | Redis | Non utilisé par FreeScout actuellement ; désactivé par défaut |
| Secrets | Secret Manager | `APP_KEY` Laravel et premier démarrage `ADMIN_PASS` générés automatiquement ; mot de passe de base de données |
| Trafic entrant | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée (`MYSQL_8_0`) ; la sélection de tout autre moteur entraîne l'échec du démarrage.
- **La `APP_KEY` Laravel est générée automatiquement** et stockée dans Secret Manager. Elle chiffre les données de session ainsi que toutes les colonnes de base de données chiffrées (informations d'identification de boîtes aux lettres stockées, jetons OAuth). **Ne la faites jamais pivoter après le premier démarrage** — cela rendrait définitivement inaccessibles toutes les données précédemment chiffrées.
- **Un administrateur de premier démarrage est créé automatiquement.** `ADMIN_EMAIL` (par défaut
  `admin@example.com`) avec le secret généré `ADMIN_PASS` crée le premier
  administrateur lors du premier démarrage. Modifiez le mot de passe dans l'interface utilisateur après la première connexion.
- **Les `APP_URL` sont définies sur l'URL du service.** FreeScout construit des liens absolus et son flux `/` → tableau de bord/connexion à partir de `APP_URL` ; le point d'entrée du conteneur
  le résout à partir du véritable `CLOUDRUN_SERVICE_URL` à l'exécution.
- **Cloud SQL est atteint via TCP (IP privée), et non via un socket.** `enable_cloudsql_volume`
  utilise par défaut `false` sur Cloud Run ; l'application se connecte au `DB_IP` injecté sur le port
  3306. MySQL sur l'IP privée ne nécessite pas de SSL client.
- **NFS est activé par défaut** afin que les pièces jointes et les fichiers d'exécution survivent au recyclage des conteneurs et aux démarrages à froid après une mise à l'échelle à zéro. Nécessite l'environnement d'exécution `gen2`.
- **La mise à l'échelle à zéro est activée** (`min_instance_count = 0`, `max_instance_count = 1`).
  Les démarrages à froid ajoutent plusieurs secondes à la première requête après une période d'inactivité ; définissez
  `min_instance_count = 1` pour maintenir le service constamment chaud.
- **Un job planifié gère les e-mails pendant que le site est en veille.** `<service>-freescout-mail` récupère les nouveaux e-mails et envoie
  les e-mails en attente toutes les 5 minutes. `scheduler_schedule` définit l'intervalle ; une valeur vide le désactive.
- **L'état de santé est indiqué sur `GET /`.** Il n'y a pas de point de terminaison de santé JSON dédié ;
  la sonde de démarrage est `GET /login` et la sonde de vivacité est `GET /`.

> Un site qui a été installé pour la première fois avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez
> saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms des services et des ressources sont
indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service FreeScout {#a-cloud-run--the-freescout-service}

FreeScout s'exécute en tant que service Cloud Run v2 qui s'adapte automatiquement en fonction de la charge des requêtes entre les nombres d'instances minimal et maximal. Chaque déploiement crée une révision immuable ; le trafic peut être réparti entre les révisions pour des déploiements progressifs en toute sécurité.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les
  métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~freescout"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour en savoir plus sur la mise à l'échelle, la concurrence, l'environnement d'exécution
et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

FreeScout stocke toutes les données applicatives (conversations, boîtes aux lettres, utilisateurs, clients,
paramètres) dans une instance Cloud SQL pour MySQL 8.0 gérée. Sur Cloud Run, le service
se connecte via l'**IP privée de l'instance (TCP, port 3306)** — `enable_cloudsql_volume`
utilise par défaut `false`. Lors du premier déploiement, le job `db-init` crée la base de données
de l'application, l'utilisateur et les privilèges ; l'application exécute ensuite ses propres migrations de schéma au démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~freescout"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les
[Sorties](#5-outputs). Consultez [App_CloudRun](App_CloudRun.md) pour connaître le modèle de connexion,
les sauvegardes et la rotation des mots de passe.

### C. Cloud Filestore (NFS) {#c-cloud-filestore-nfs}

Les pièces jointes et les fichiers d'exécution FreeScout sont persistés sur un volume NFS monté à l'emplacement `/var/lib/freescout` (activé par défaut). Cela garantit la durabilité des fichiers téléchargés lors des changements de révision et du passage à l'échelle à zéro (scale-to-zero). NFS nécessite l'environnement d'exécution `gen2`.

- **Console :** Filestore → Instances (une instance gérée par Services_GCP ou intégrée).
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # Confirm the mount in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.volumes)'
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour le modèle de découverte du NFS partagé.

### D. Cloud Storage {#d-cloud-storage}

Un bucket Cloud Storage dédié aux téléchargements (`gcs-freescout<tenant-prefix>-freescout-uploads`) est provisionné automatiquement. Des buckets supplémentaires peuvent être déclarés via `storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~freescout"
  gcloud storage ls gs://<bucket-name>/        # bucket name is in the Outputs
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### E. Redis (cache d'objets facultatif) {#e-redis-optional-object-cache}

Redis est **désactivé par défaut**. Son activation ne modifie pas le fonctionnement actuel de FreeScout : l'image conserve son cache de fichiers et n'active aucun client PHP Redis. Lorsque `enable_redis = true`, `REDIS_HOST`/`REDIS_PORT` sont injectés dans le conteneur en tant que backend de cache d'objets. Lorsque `redis_host` est laissé vide et que `enable_nfs` est à true, l'IP de la VM du serveur NFS est utilisée comme point de terminaison Redis.

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Secret Manager {#f-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager : la clé Laravel `APP_KEY` (qui chiffre les données de session et les colonnes de base de données chiffrées) et `ADMIN_PASS` (le mot de passe administrateur initial généré automatiquement). Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~freescout"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md) pour plus de détails sur l'injection et la rotation.

### G. Réseau et entrée {#g-networking--ingress}

Le service est accessible par défaut via son URL `run.app` (`ingress_settings = "all"`), ce qui permet un accès public à l'interface du service d'assistance (help-desk). Un équilibreur de charge HTTPS externe doté d'un domaine personnalisé, de Cloud CDN et de Cloud Armor peut être ajouté par-dessus ; les paramètres d'entrée (ingress) et le contrôle de la sortie (egress) VPC gèrent la connectivité.

- **Console :** Cloud Run (URL du service) ; Network services → Load balancing.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_CloudRun](App_CloudRun.md).

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les logs des conteneurs sont acheminés vers Cloud Logging ; les métriques de Cloud Run et Cloud SQL vont vers Cloud Monitoring, avec des tests de disponibilité (uptime checks) et des règles d'alerte optionnels.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application FreeScout {#3-freescout-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `db-init.sh` à l'aide de `mysql:8.0-debian`. Il se connecte à Cloud SQL (via un socket s'il est monté, sinon en TCP via `DB_IP`), crée de manière idempotente la base de données de l'application et l'utilisateur, attribue les privilèges et vérifie que l'utilisateur de l'application peut se connecter. Ce job s'exécute lors du apply et peut être relancé en toute sécurité.
- **Les migrations s'exécutent au démarrage du conteneur.** Il n'y a pas de job de migration séparé — l'image nfrastack exécute `php artisan migrate --force` à chaque démarrage de conteneur, de sorte que la mise à niveau de `application_version` applique les modifications de schéma au prochain démarrage.
- **L'administrateur initial est généré.** Au premier démarrage, l'image crée l'administrateur défini par `ADMIN_EMAIL` / `ADMIN_FIRST_NAME` / `ADMIN_LAST_NAME` avec le secret `ADMIN_PASS`. Connectez-vous et changez immédiatement le mot de passe.
- **`APP_KEY` est immuable après le premier démarrage.** La clé Laravel est générée une seule fois et écrite dans Secret Manager. Sa modification invalide définitivement toutes les données précédemment chiffrées (identifiants de boîte aux lettres chiffrés, jetons OAuth, cookies chiffrés). Effectuez une rotation uniquement lors d'une fenêtre de maintenance planifiée avec une re-configuration complète.
- **`APP_URL` doit correspondre à l'hôte du navigateur.** FreeScout construit les liens absolus et son routage `/` à partir de `APP_URL` ; le point d'entrée le configure à partir de la variable injectée `CLOUDRUN_SERVICE_URL`. Si vous placez un domaine personnalisé devant le service, définissez `APP_URL` (via `environment_variables`) sur cet hôte afin que les liens et les redirections se résolvent correctement. Inspectez la révision en cours d'exécution :
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  ```
- **Travailler sur un site inactif.** Cloud Run arrête le conteneur lorsque personne ne le visite, et le propre planificateur (scheduler) de FreeScout s'arrête avec lui. Un job Cloud Run démarré par Cloud Scheduler, `<service-name>-freescout-mail`, récupère les nouveaux e-mails et envoie les e-mails en attente toutes les 5 minutes (`scheduler_schedule`). Il ne démarre pas le site, ce qui permet au site de continuer à passer à l'échelle à zéro. Le job démarre au milieu d'une minute, car le propre planificateur du site démarre au début de la minute. Cela réduit la probabilité que les deux gèrent le même élément, mais ne l'exclut pas. Une exécution pouvant prendre jusqu'à 4 minutes, ne choisissez pas un intervalle inférieur à 5 minutes.
  Inspectez le job :
  ```bash
  gcloud scheduler jobs list --location "$REGION" --project "$PROJECT"
  gcloud run jobs executions list --job <service-name>-freescout-mail --project "$PROJECT" --region "$REGION"
  ```
- **Chemin de santé (health path).** La sonde de démarrage (startup probe) est HTTP `GET /login`. Ne la changez pas en TCP : nginx ouvre le port avant que PHP ne démarre, ce qui fait qu'une sonde TCP réussit trop tôt, Cloud Run bride le CPU et chaque page renvoie une erreur 502. Cela laisse le temps de démarrer (délai de 30 s, 20 échecs) et la sonde de vivacité est HTTP `GET /` (délai initial de 300 s). Prévoyez plusieurs minutes lors du premier démarrage pendant que les migrations s'exécutent avant que le service ne se déclare sain.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour FreeScout sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `freescout` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `FreeScout` | Nom explicite affiché dans la Console. |
| `application_version` | `latest` | Tag de l'image de base pour le build léger (`latest` épingle vers `2.2.30-php8.5`) ; définissez un tag explicite tel que `2.2.30-php8.5` en production. |
| `php_memory_limit` | `512M` | Limite de mémoire PHP ; à augmenter en cas de traitement lourd de pièces jointes. |
| `upload_max_filesize` / `post_max_size` | `64M` | Taille maximale de téléchargement / POST pour les pièces jointes. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | FreeScout se déploie en tant que build personnalisé léger ; laissez à `custom`. |
| `cpu_limit` | `1000m` | CPU par instance ; minimum 1 vCPU. |
| `memory_limit` | `2Gi` | Mémoire par instance ; minimum 512 Mio (plancher gen2), 2 Gio recommandés. |
| `min_instance_count` | `0` | `0` active le passage à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid (cold starts). |
| `max_instance_count` | `1` | Conserver à 1 à moins que le NFS partagé et la gestion des sessions ne soient confirmés comme compatibles avec le multi-instance. |
| `container_port` | `80` | FreeScout (nginx/php-fpm) écoute sur le port 80. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes. Le planificateur et le worker de file d'attente propres à FreeScout se mettent en pause entre les requêtes ; le job planifié (`scheduler_schedule`) gère les e-mails toutes les 5 minutes à la place. Pour traiter les e-mails sans ce délai, définissez `true` avec `min_instance_count = 1`, et `scheduler_schedule = ""`. |
| `enable_cloudsql_volume` | `false` | Cloud Run se connecte à MySQL en TCP (IP privée) ; laissez `false`. |

### Groupe 5 — Accès et contrôle des entrées {#group-5--access--ingress-control}

| Variable | Par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès public à l'interface du service d'assistance. |
| `enable_iap` | `false` | Exiger une connexion Google devant FreeScout (IAP natif de Cloud Run). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via l'IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (par exemple, un `APP_URL` personnalisé pour un domaine personnalisé). Les valeurs de base de la base de données et de l'administrateur sont définies automatiquement. Les serveurs de messagerie ne sont pas définis ici : saisissez-les dans FreeScout lui-même, par boîte aux lettres (Manage > Mailboxes) et pour les e-mails système (Manage > Settings > Mail Settings). FreeScout ignore les paramètres `MAIL_*`. |
| `secret_environment_variables` | `{}` | Association de variable d'environnement → nom de secret Secret Manager. `APP_KEY` et `ADMIN_PASS` sont configurés automatiquement — ne les définissez pas ici. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS est **activé** par défaut — conserve les pièces jointes et les fichiers d'exécution. |
| `nfs_mount_path` | `/var/lib/freescout` | Chemin de montage à l'intérieur du conteneur. |
| `create_cloud_storage` | `true` | Créer les buckets GCS déclarés. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets GCS supplémentaires au-delà du bucket de téléchargements approvisionné automatiquement. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse (nécessite gen2). |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | MySQL 8.0 fixe ; ne modifiez pas le moteur. |
| `db_name` | `freescout` | Nom de la base de données MySQL (injecté en tant que `DB_DATABASE`). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `freescout` | Utilisateur de la base de données de l'application (injecté en tant que `DB_USERNAME`). Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Par défaut | Description |
|---|---|---|
| `scheduler_schedule` | `*/5 * * * *` | Fréquence à laquelle le job `<service>-freescout-mail` récupère les nouveaux e-mails et envoie les e-mails en attente, sous forme d'expression cron. Les e-mails arrivent et partent avec un retard d'environ 5 minutes au maximum. Environ 10 $ par mois à cet intervalle (chaque exécution est facturée pour au moins une minute) ; toutes les 15 minutes coûte un tiers. Laisser vide désactive cette fonction, par exemple lorsqu'un conteneur s'exécute en permanence. |
| `cron_jobs` | `[]` | Vos propres jobs planifiés (jobs Cloud Run démarrés par Cloud Scheduler). Ils sont ajoutés après le job de messagerie intégré. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `GET /login`, délai de 30 s, 20 échecs | Réussi uniquement une fois que PHP dessert les requêtes. Une sonde TCP réussit dès que nginx ouvre le port, avant le démarrage de PHP, et fait renvoyer 502 au service. |
| `liveness_probe` | HTTP `GET /` délai de 300 s | `GET /` renvoie 200 une fois démarré ; pas de point de terminaison de santé dédié. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Test de disponibilité Cloud Monitoring facultatif. |
| `alert_policies` | `[]` | Politiques d'alerte sur les métriques. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Aucun effet sur FreeScout actuellement : il injecte `REDIS_HOST`/`REDIS_PORT`, mais l'image conserve son cache de fichiers. Laissez `false`. |
| `redis_host` | `""` | Point de terminaison Redis. Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |

Tous les autres inputs suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Renvoyés en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `service_url` | URL `run.app` par défaut du service. |
| `service_location` | Région où s'exécute le service. |
| `stage_services` | URL de service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL du répartiteurs de charge (load balancer) HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison / port de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Statut de surveillance, canaux, tests de disponibilité. |
| `initialization_jobs` | Noms des jobs d'installation (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | Statut et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin@example.com). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — un `gen1` d'exécution avec des montages NFS/GCS, un `database_type` qui ne correspond pas à l'application, un `container_port`/`backup_retention_days` hors limites, l'IAP sans aucune identité autorisée. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `APP_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide définitivement toutes les données précédemment chiffrées — les identifiants de boîte aux lettres chiffrés et les jetons OAuth ne peuvent plus être déchiffrés. |
| `database_type` | `MYSQL_8_0` | Critique | FreeScout utilise exclusivement MySQL ; un moteur Postgres ou autre empêche le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans `backup_file` valide fait échouer le job d'importation. **Les restaurations s'effectuent uniquement dans une base de données vide**, effectuez donc la restauration sur un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job indique l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `restore_data_keys` | `{}` | map de nom de clé à valeur | Uniquement lors du premier déploiement d'un site sur lequel vous effectuez une restauration : les clés du site qui a généré la sauvegarde. Voir ci-dessous. |
| `APP_URL` | URL réelle du service/domaine | Élevé | Un hôte incorrect rompt les liens absolus, le routage `/` et les liens de réinitialisation de mot de passe / d'e-mail. |
| `enable_nfs` | `true` | Élevé | La désactivation entraîne la perte de toutes les pièces jointes et fichiers d'exécution lors du recyclage du conteneur / de la mise à l'échelle à zéro. |
| `enable_cloudsql_volume` | `false` (Cloud Run) | Élevé | Forcer le socket sans fichier de socket réel laisse l'application sans hôte TCP — la connexion échoue. |
| `memory_limit` | `2Gi` (≥ 512 Mi) | Élevé | En dessous du plancher gen2 de 512 Mio, la configuration est rejetée au moment du plan ; une valeur trop basse provoque des arrêts sur OOM sous charge. |
| `max_instance_count` | `1` | Élevé | Mettre à l'échelle au-delà de 1 sans gestion confirmée du stockage partagé / des sessions peut entraîner un état incohérent entre les instances. |
| `enable_iap` | uniquement pour les déploiements privés | Élevé | L'IAP bloque toutes les requêtes non authentifiées, y compris les intégrations entrantes de type webhook de messagerie. |
| `ADMIN_PASS` (généré automatiquement) | À modifier dans l'interface après la première connexion | Moyen | Le mot de passe généré se trouve dans Secret Manager ; faites-le pivoter dans l'application pour obtenir un identifiant appartenant à un utilisateur. |
| `scheduler_schedule` | `*/5 * * * *` ; vide uniquement avec `min_instance_count = 1` et `cpu_always_allocated = true` | Élevé | S'il est vide alors que le site passe à l'échelle à zéro, FreeScout récupère les boîtes aux lettres et envoie les e-mails en file d'attente uniquement lorsqu'une personne utilise le site. Les nouveaux e-mails des clients peuvent donc rester non récupérés jusqu'à ce que quelqu'un ouvre l'application. |
| `application_version` | Fixer la version en production | Moyen | `latest` peut modifier l'image de base sous vos pieds entre les déploiements. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la conformité en matière de conservation. |

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (l'output `data_key_secrets` l'indique) — `APP_KEY` : les mots de passe des boîtes aux lettres (leurs serveurs de messagerie) et d'autres valeurs que FreeScout stocke de manière chiffrée. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde enregistre son empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit tout en expliquant la marche à suivre. Conservez la valeur là où vous conservez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est créée que lors de la création du secret du site ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_CloudRun, section « Clés après une restauration » (Keys after a restore).

---

Pour le comportement du socle référencé tout au long de ce document — identité du service, mise à l'échelle et concurrence, entrée (ingress) et répartition de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images — consultez **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à FreeScout partagée avec la variante GKE est décrite dans **[FreeScout_Common](FreeScout_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : FreeScout sur Cloud Run](../labs/FreeScout_CloudRun.md) — déployez l'application étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [FreeScout sur GKE Autopilot](FreeScout_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [FreeScout Common — Configuration d'application partagée](FreeScout_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Chatwoot sur Google Cloud Run](Chatwoot_CloudRun.md), [BookStack sur Google Cloud Run](BookStack_CloudRun.md), [Fider sur Google Cloud Run](Fider_CloudRun.md), [Gotify sur Google Cloud Run](Gotify_CloudRun.md) dans la solution **Customer Support Desk**.
