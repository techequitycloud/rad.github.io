---
title: "Mixpost sur Google Cloud Run"
description: "Référence de configuration pour déployer Mixpost sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Mixpost_CloudRun.md @ cd6b5825 sha256:39187e825bad -->

# Mixpost sur Google Cloud Run {#mixpost-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Mixpost_CloudRun.png" alt="Mixpost on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Mixpost est une plateforme open source d'hébergement autonome de planification et de gestion des réseaux sociaux — une alternative à Buffer/Hootsuite pour composer, planifier, publier et analyser des publications sur plusieurs comptes sociaux à partir d'un seul tableau de bord. Elle est fournie sous forme d'application Laravel unique (nginx + PHP-FPM + supervisord exécutant le worker de file d'attente et le planificateur dans un seul conteneur, l'image officielle `inovector/mixpost`). Ce module déploie Mixpost sur **Cloud Run v2** par-dessus le socle [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Mixpost et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, trafic entrant et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

> **Les publications programmées sortent aussi quand personne n'utilise le site, avec au plus environ 5 minutes de retard.** Cloud Run arrête
> le conteneur quand personne ne le visite, et le planificateur ainsi que le worker de file d'attente propres à Mixpost s'arrêtent avec lui. Un petit job
> Cloud Run lancé par Cloud Scheduler, `<service>-mixpost-publish`, publie par conséquent les posts arrivés à échéance
> toutes les 5 minutes. Le site continue de passer à l'échelle à zéro. Le job coûte environ 10 $US par mois à cet intervalle (tarif public,
> calculé, et non prélevé sur une facture) ; `scheduler_schedule` modifie l'intervalle ou désactive le job.
> Le job ne fait que publier. Mixpost ne rafraîchit les statistiques des comptes connectés que lorsque le site est utilisé.
> Pour que tout soit à l'heure, définissez `min_instance_count = 1` et `cpu_always_allocated = true`, ainsi que
> `scheduler_schedule = ""`. Une seule instance s'exécute alors et est facturée en permanence : environ 105 $ par mois pour 2 vCPU et
> 2 Go (tarif public, calculé, et non prélevé sur une facture).
>
> **Un site existant reçoit ce job planifié lors de sa prochaine mise à jour, sans intervention de votre part.** Il coûte environ 10 $US par mois
> (tarif public, calculé). Il existe deux façons de le désactiver, avant la mise à jour ou ultérieurement : définissez
> `scheduler_schedule` comme vide, ce qui supprime le job, ou sur `0 0 29 2 *`, ce qui le fait s'exécuter uniquement le 29 février.
>
> **Avant de mettre à jour un site plus ancien :** Mixpost publie également les posts dont l'heure prévue est passée depuis longtemps, tous lors de la prochaine
> exécution (lu dans son code, 3.0.1). Examinez d'abord les posts programmés et supprimez ou replanifiez les anciens, ou définissez
> `scheduler_schedule = ""` pour la mise à jour. Si le formulaire n'accepte pas de valeur
> vide (non testé), utilisez `0 0 29 2 *` : sa prochaine exécution aura lieu le 29 février 2028.

---

## Ce que coûte Mixpost sur RAD, et comparaison {#what-mixpost-costs-on-rad-and-how-that-compares}

**L'exécution de Mixpost dans votre propre projet GCP coûte environ 98,82 $/mois en frais Google Cloud ; les frais de module de RAD s'élèvent à un montant unique de 110 crédits (ou 99 crédits dans un projet géré par RAD), couvrant la configuration et le support — et non la facture cloud courante, que Google vous facture directement dans votre propre projet ou que RAD facture au prorata horaire en crédits dans un projet géré par RAD.**
Ou consultez le guide GKE pour connaître l'autre cible de déploiement ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez suspendre l'ensemble gratuitement lorsque vous ne l'utilisez pas — voir [Le suspendre gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 110 crédits, une fois | 99 crédits, une fois (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~98,82 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~67 crédits/jour, mesurés heure par heure par RAD au tarif public majoré d'une marge |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 2 vCPU / 2 Go (scaleToZero) | 28,37 $ |
| Cloud SQL pour MySQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| **Total** | **98,82 $** |

Le tableau n'inclut pas le job de publication planifiée (`<service>-mixpost-publish`). À l'intervalle par défaut de 5 minutes, il ajoute environ 10 $ par mois (tarif public, calculé, et non prélevé sur une facture), car chaque exécution est facturée pour au moins une minute. Toutes les 15 minutes, cela coûte un tiers de ce montant. `scheduler_schedule` définit l'intervalle ; une valeur vide désactive le job.

### Comment cela se compare {#how-it-compares}

- Il n'existe pas de SaaS géré officiel vérifié pour Mixpost avec lequel comparer, donc la base de référence honnête est un VPS nu : Hetzner CPX22 (2 vCPU/4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean 2 vCPU/4 Go est également à **24 $/mois**, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) est à environ **49 $/mois** — plus le temps de l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, que Cloud SQL géré par RAD, Secret Manager et la surveillance couvrent pour vous.
- RAD n'est pas censé être moins cher qu'un VPS en termes monétaires, et ne l'est généralement pas — pour un outil de planification sociale d'une petite équipe, le véritable argument est ce que RAD gère pour vous (sauvegardes, correctifs, secrets, surveillance) plutôt que le prix affiché.
- Quoi qu'il en soit, il s'agit d'un outil de planification sociale pour une petite équipe, donc le coût d'exécution ci-dessus est ce qui génère réellement la facture, pas les frais de module — et ce coût d'exécution est celui que vous pouvez mettre en pause (voir ci-dessous).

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

Dans votre propre projet (ou une fois que vous avez dépassé la fenêtre de restauration de 30
jours ci-dessus), l'alternative est de supprimer Mixpost purement et simplement et de le
redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont
inclus) — 110 crédits.

La suppression ne permet de faire des économies que si Mixpost devait par ailleurs rester inutilisé assez longtemps pour amortir ce coût de redéploiement par rapport à son propre coût d'exécution journalier — par rapport au total dans son propre projet ci-dessus, cela représente environ 3 jours ou plus. La majeure partie du coût d'exécution provient généralement de la base de données et de la VM de fichiers/cache partagée ; elles ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, de sorte que supprimer cette application alors qu'une autre partage le projet ne permet d'économiser que la part de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Mixpost s'exécute sous la forme d'un conteneur web unique et autonome sur Cloud Run v2 — aucune
étape de build séparée, l'image officielle préconstruite étant déployée directement.

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur nginx + PHP-FPM + supervisord écoutant sur le port 80, 2 vCPU / 2 Go par défaut ; mise à l'échelle automatique serverless |
| Job de publication planifiée | Job Cloud Run + Cloud Scheduler | `<service>-mixpost-publish` publie les posts arrivés à échéance toutes les 5 minutes, y compris lorsque le site est mis à l'échelle à zéro ; configuré par `scheduler_schedule` |
| Base de données | Cloud SQL for MySQL 8.0 | Obligatoire et fixe — `Mixpost_Common` intègre en dur `MYSQL_8_0` |
| File d'attente, cache et sessions | Redis | Activé par défaut ; pilote `QUEUE_CONNECTION`/`CACHE_DRIVER`/`SESSION_DRIVER` ; utilise l'IP du serveur NFS co-localisé par défaut si aucun hôte externe n'est spécifié |
| Stockage d'objets | Cloud Storage | Un bucket `storage` provisionné automatiquement par `Mixpost_Common` |
| Secrets | Secret Manager | `APP_KEY` Laravel auto-généré ; mot de passe de la base de données |
| Trafic entrant (Ingress) | URL Cloud Run / Cloud Load Balancing | URL `run.app` par défaut ; équilibreur de charge HTTPS externe optionnel + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **MySQL 8.0 est obligatoire.** `Mixpost_Common` définit `database_type = "MYSQL_8_0"`
  et `DB_CONNECTION = "mysql"` de manière inconditionnelle ; la valeur
  nominale de la variable `database_type` n'est en fait pas transmise depuis le module d'application pour le
  choix du moteur Mixpost — seul MySQL est pris en charge.
- **La base de données est accessible via un socket Unix Cloud SQL Auth Proxy, et non par TCP.**
  `enable_cloudsql_volume` active par défaut `false` sur ce module (contrairement à la plupart
  des modules Cloud Run MySQL/Laravel) — vérifiez la révision déployée si l'application
  ne parvient pas à joindre la base de données ; l'activer monte le socket sur
  `db-init.sh` et `/cloudsql` détecte automatiquement le type de connexion
  (`-S <socket>` vs `-h <host> --get-server-public-key`).
- **Redis est activé par défaut et pratiquement obligatoire.** `enable_redis = true`
  lie `QUEUE_CONNECTION`, `CACHE_DRIVER` et `SESSION_DRIVER` à `redis`
  (se repliant sur `sync`/`file` uniquement lorsqu'il est désactivé) — cette fusion s'effectue dans
  les variables locales `main.tf` du module Application, et non dans `Mixpost_Common`. Lorsque
  `redis_host` est vide, l'adresse IP de la VM serveur NFS est utilisée comme point de terminaison Redis
  (nécessite `enable_nfs = true`).
- **`min_instance_count = 0`, `cpu_always_allocated = false` — démarrage à froid,
  facturation basée sur les requêtes.** Contrairement à la variante GKE (qui active par défaut `min = 1` pour
  maintenir le planificateur dans le pod en fonctionnement continu), la variante Cloud Run
  passe à zéro entre les requêtes. Le planificateur et le worker de queue de Mixpost s'arrêtent
  avec elle, de sorte que le job programmé `<service>-mixpost-publish` publie les messages
  dus toutes les 5 minutes (`scheduler_schedule`). Les statistiques des
  comptes connectés ne sont actualisées que lorsque le site est utilisé. Pour que tout soit à
  l'heure, configurez `cpu_always_allocated = true` **et** `min_instance_count = 1`, et
  désactivez le job avec `scheduler_schedule = ""`.
- **Le service NFS est activé par défaut** (`enable_nfs = true`, `/mnt/nfs`) pour le stockage
  partagé de médias et de fichiers, et fait office d'hôte Redis par défaut lorsque `redis_host`
  est laissé vide.
- **`APP_KEY` est générée automatiquement** et stockée dans Secret Manager au
  format natif Laravel `base64:<value>` — ne la faites jamais pivoter après le premier démarrage.
- **Le mapping des variables d'environnement de la base de données Laravel est codé en dur dans `main.tf`.** `db_user_env_var_name =
  "DB_USERNAME"`, `db_name_env_var_name = "DB_DATABASE"` et
  `service_url_env_var_name = "APP_URL"` sont définis dans `main.tf` du module Application
  (ce n'est pas configurable par l'opérateur) afin que les éléments
  `DB_USER`/`DB_NAME`/URL de service à la portée du tenant du module socle correspondent aux noms des variables d'environnement
  que le fichier `env()` de Laravel lit réellement.
- **Les deux sondes de santé demandent la page `/`.** Mixpost y répond par une redirection vers
  sa page de connexion, ce que Cloud Run accepte. Le serveur web ouvre son port plusieurs
  secondes avant que l'application ne réponde, de sorte qu'une vérification du port seul envoyait les visiteurs vers une
  page d'erreur après chaque démarrage.
- **`container_image_source = "prebuilt"`** déploie `inovector/mixpost:<version>`
  directement ; il n'y a pas de build de Dockerfile personnalisé pour ce module.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Mixpost {#a-cloud-run--the-mixpost-service}

Mixpost s'exécute en tant que service Cloud Run v2 qui s'adapte à la charge des requêtes entre
les nombres d'instances minimal et maximal. Le maximum est d'une instance par défaut :
chaque conteneur exécute le planificateur et les workers de queue de Mixpost, de sorte qu'avec plus d'une instance, un post programmé peut être traité plus d'une fois. Chaque déploiement crée une révision immuable ;
le trafic peut être réparti entre les révisions pour des déploiements sécurisés.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour MySQL 8.0 {#b-cloud-sql-for-mysql-80}

Mixpost stocke toutes les données applicatives (comptes sociaux, posts, métadonnées de médias,
utilisateurs) dans une instance gérée Cloud SQL for MySQL 8.0. Lors du premier déploiement, le
job d'initialisation `db-init` crée la base de données applicative (`utf8mb4`) ainsi que
l'utilisateur et accorde les privilèges ; la méthode de connexion (socket ou TCP) est
détectée automatiquement à partir de `$DB_HOST`.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Cloud Storage {#c-cloud-storage}

Un bucket **Cloud Storage** dédié portant le suffixe `storage` est provisionné
automatiquement par `Mixpost_Common`. D'autres buckets peuvent être déclarés via
`storage_buckets`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<bucket-name>/        # bucket name is in the Outputs
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les options GCS Fuse et CMEK.

### D. Redis (queue, cache et sessions) {#d-redis-queue-cache--sessions}

Redis est **activé par défaut** (`enable_redis = true`) et alimente
`QUEUE_CONNECTION`, `CACHE_DRIVER` et `SESSION_DRIVER`. Aucune instance
Memorystore dédiée n'est provisionnée par ce module — à moins que `redis_host` ne soit
remplacé par une instance externe, Redis est attendu sur l'adresse IP de la machine virtuelle (VM) du serveur NFS (la même machine virtuelle Compute Engine qui sert le NFS exécute également Redis selon la convention d'infrastructure partagée de ce dépôt).

- **Console :** Memorystore → Redis (uniquement en cas de pointage vers une instance gérée) ;
  sinon, Compute Engine → Instances de VM pour l'hôte NFS/Redis.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -E 'QUEUE_CONNECTION|CACHE_DRIVER|SESSION_DRIVER'
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

### E. Secret Manager {#e-secret-manager}

Un secret spécifique à Mixpost est généré automatiquement : la clé `APP_KEY` de Laravel
(`secret-<resource_prefix>-<application_name>-app-key`), une valeur aléatoire de 32 caractères
encodée en base64 au format natif `base64:<value>` de Laravel. Le mot de passe de la base de données
est géré séparément par le module socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~mixpost"
  gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Cloud Filestore (NFS) {#f-cloud-filestore-nfs}

**Activé par défaut** (`enable_nfs = true`), monté sur `/mnt/nfs` pour la persistance
partagée des médias et des transferts, et — lorsque `redis_host` est laissé vide — constituant également
l'endpoint Redis par défaut.

- **Console :** Filestore → Instances ; ou Compute Engine → Instances de VM si l'hôte
  Redis/NFS est la machine virtuelle NFS autogérée du dépôt.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

### G. Réseau et ingress {#g-networking--ingress}

Le service est accessible via son URL `run.app` par défaut. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peut être superposé ; les paramètres de trafic entrant et le contrôle de sortie VPC (VPC egress) régissent la connectivité.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

Les journaux de conteneurs sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers
Cloud Monitoring, avec des tests de disponibilité et des politiques d'alerte facultatifs.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Mixpost {#3-mixpost-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job d'initialisation `db-init` exécute
  `db-init.sh` à l'aide de `mysql:8.0-debian`. Il détecte automatiquement si `$DB_HOST` est
  un chemin de socket Unix (`-S`) ou un hôte TCP (`-h ... --get-server-public-key`,
  nécessaire car la directive `caching_sha2_password` de MySQL 8 refuse d'envoyer un mot de passe
  via ce qui ressemble à une connexion non chiffrée), crée de manière idempotente la
  base de données applicative avec `utf8mb4`, crée l'utilisateur applicatif et
  accorde les privilèges. Le job peut être relancé en toute sécurité (`execute_on_apply = true`,
  `max_retries = 1`).
- **Pas de job de migration séparé.** Le point d'entrée supervisord intégré de l'image précompilée `inovector/mixpost`
  exécute `php artisan migrate --force` à chaque démarrage, il n'y a donc pas de job d'initialisation de migration distinct —
  la mise à niveau de `application_version` applique automatiquement les modifications de schéma au prochain démarrage.
- **`APP_KEY` est immuable après le premier démarrage.** Générée une seule fois par
  `Mixpost_Common` et écrite dans Secret Manager en tant que `base64:<32-char value>`.
  La faire pivoter invalide les données de session/cookie chiffrées ainsi que tous les champs de base de données chiffrés.
- **Le premier compte est créé pour vous.** Tant que Mixpost ne possède aucun compte, chaque visiteur accède à sa page d'installation et crée l'unique compte. Le job `first-account` le crée donc avant que le site ne soit public : e-mail de connexion `mixpost_admin_email`, mot de passe généré et conservé dans Secret Manager (sortie `admin_password_secret`). Le site ne démarre pas tant qu'il n'a pas de compte. Un site qui possède déjà un compte n'est pas modifié. Changez le mot de passe après la première connexion.
- **Travail sur un site inactif.** Cloud Run arrête le conteneur lorsque personne ne visite, et le propre planificateur de Mixpost
  s'arrête avec lui. Un job Cloud Run démarré par Cloud Scheduler, `<service-name>-mixpost-publish`, publie les posts dus
  toutes les 5 minutes (`scheduler_schedule`). Il ne démarre pas le site, de sorte que le site passe toujours à zéro.
  Le job démarre au milieu d'une minute, car le planificateur du site lui-même démarre à la minute pile. Cela
  réduit le risque que les deux gèrent le même élément, mais ne l'exclut pas. Une exécution peut prendre jusqu'à 4 minutes,
  par conséquent, ne choisissez pas d'intervalle inférieur à 5 minutes.
  Le job effectue uniquement des publications. Mixpost actualise les statistiques des comptes connectés uniquement lorsque le site est utilisé.
  Inspecter le job :
  ```bash
  gcloud scheduler jobs list --location "$REGION" --project "$PROJECT"
  gcloud run jobs executions list --job <service-name>-mixpost-publish --project "$PROJECT" --region "$REGION"
  ```
- **Chemin de santé.** La sonde de démarrage et la sonde de vivacité sont `HTTP` sur `/`, ce à quoi
  Mixpost répond par une redirection vers sa page de connexion.
- **Adresses avec `https`.** Cloud Run termine le chiffrement en amont du conteneur.
  Au démarrage, le module indique au serveur web de l'image de transmettre la manière dont le visiteur est arrivé, afin que
  Mixpost écrive ses propres adresses avec `https://`. Sans cela, les navigateurs bloquent le
  formulaire de connexion.
- **Inspecter l'exécution du job :**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **Inspecter la configuration en cours d'exécution :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -E 'DB_|APP_URL|QUEUE_CONNECTION'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Mixpost sont répertoriés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec leur comportement standard.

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
| `application_name` | `mixpost` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Mixpost` | Nom explicite affiché dans la console. |
| `application_description` | `Mixpost - Open-source social media management platform`. Non affiché dans le formulaire : ce paramètre n'a aucun effet et n'apparaît nulle part. | Description du service. |
| `application_version` | `latest` | Tag d'image `inovector/mixpost` déployé directement (pré-construit, pas de build personnalisé). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `prebuilt` | Déploie `inovector/mixpost` directement ; transféré explicitement afin que la fondation ne le traite pas comme un build personnalisé sans Dockerfile. |
| `container_image` | `""` | Surcharge vers une URI d'image mise en miroir ou personnalisée. |
| `cpu_limit` | `2000m` | 2 vCPU recommandés. |
| `memory_limit` | `2Gi` | Mixpost nécessite au moins 2 Gio pour le traitement des médias et les workers de file d'attente. |
| `cpu_always_allocated` | `false` | Facturation au démarrage à froid et aux requêtes. Définissez `true` (avec `min_instance_count >= 1`) pour que le planificateur Laravel / worker de file d'attente continue de tourner en continu ; sinon, le job planifié (`scheduler_schedule`) publie les publications échues toutes les 5 minutes. |
| `min_instance_count` | `0` | `0` active le passage à l'échelle à zéro ; définissez `1` pour éviter les démarrages à froid. Les publications planifiées n'en ont pas besoin (voir `scheduler_schedule`). |
| `max_instance_count` | `1` | Plafond de coûts. Par défaut 1 : chaque conteneur exécute le planificateur et les workers de file d'attente de Mixpost, donc avec plus d'un conteneur, une publication planifiée peut être traitée plusieurs fois. Ne l'augmentez que si vous l'acceptez. |
| `container_port` | `80` | nginx + PHP-FPM desservent du HTTP en clair sur le port 80. |
| `execution_environment` | `gen2` | Gen2 requis pour les montages NFS et GCS Fuse. |
| `timeout_seconds` | `300` | Durée maximale de la requête (0–3600 secondes). |
| `enable_cloudsql_volume` | `false` | Socket Unix Cloud SQL Auth Proxy. À activer pour les connexions basées sur les sockets ; `db-init.sh` détecte automatiquement le socket ou TCP dans les deux cas. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Mixpost dans Artifact Registry. |
| `traffic_split` | `[]` | Répartir le trafic entre les révisions pour des déploiements échelonnés. |
| `max_revisions_to_retain` | `7` | Déclaré pour la parité de convention ; non référencé par le déploiement de ce module. |
| `container_protocol` | `http1` | `h2c` disponible si l'application prend en charge HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Chemin de montage pour le socket Cloud SQL Auth Proxy. |

### Groupe 5 — Contrôle d'accès et d'ingress {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Ingress public pour l'interface Mixpost et tous les webhooks entrants des plateformes sociales. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Acheminer uniquement le trafic RFC 1918 via VPC. |
| `enable_iap` | `false` | Exiger la connexion Google. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Qui peut accéder via IAP. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. Les valeurs principales `APP_*`/`DB_*`/`MAIL_*` sont définies automatiquement. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `explicit_secret_values` | `{}` | Valeurs sensibles brutes écrites directement dans Secret Manager pendant le déploiement. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 7 — Sauvegarde et maintenance {#group-7--backup--maintenance}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron de sauvegarde automatisée (UTC). |
| `backup_retention_days` | `7` | Rétention ; augmenter pour la production/conformité. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | options de restauration | Restauration à partir d'une sauvegarde lors du déploiement. **Ne restaure que dans une base de données vide**, veillez donc à restaurer dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les logs du job indique l'autorisation unique requise pour remplacer intentionnellement les données. |
| `restore_data_keys` | `{}` | Uniquement lors du premier déploiement d'un site dans lequel vous restaurez : les clés du site qui a effectué la sauvegarde. Voir ci-dessous. |

**Clés après un restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` la nomme) — `APP_KEY` : les jetons d'accès des comptes sociaux connectés et les autres valeurs chiffrées dans Mixpost. Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en note une empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { APP_KEY = "..." }`. Une clé n'est prise qu'au moment de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

### Groupe 8 — CI/CD et Binary Authorization {#group-8--cicd--binary-authorization}

Intégration standard App_CloudRun Cloud Build / Cloud Deploy — voir
[App_CloudRun](App_CloudRun.md). Entrées clés : `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 9 — Instance NFS et SQL personnalisé {#group-9--nfs-instance--custom-sql}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Instance NFS existante / nom de base pour une instance intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | désactivé | Exécuter du SQL à partir d'un bucket GCS après le provisionnement. Voir [App_CloudRun](App_CloudRun.md). |

### Groupe 10 — Cloud Armor, CDN et rétention d'images {#group-10--cloud-armor-cdn--image-retention}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provisionner un équilibreur de charge HTTPS global + WAF Cloud Armor. |
| `admin_ip_ranges` | `[]` | Plages CIDR exemptées des règles WAF. |
| `application_domains` | `[]` | Noms de domaine personnalisés pour l'équilibreur de charge HTTPS. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend de l'équilibreur de charge HTTPS. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "storage" }]` | Le bucket provisionné automatiquement ainsi que tout bucket supplémentaire. |
| `enable_nfs` | `true` | Activé par défaut pour les médias partagés et les imports, et sert également de source d'hôte Redis par défaut. |
| `nfs_mount_path` | `/var/www/html/storage/app/public` | Chemin de montage à l'intérieur du conteneur. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse (nécessite gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixé par `Mixpost_Common` ; non modifiable pour un autre moteur. |
| `application_database_name` | `mixpost` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `mixpost` | Utilisateur de la base de données de l'application ; mot de passe auto-généré dans Secret Manager. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | désactivé | Rotation du mot de passe de la base de données. |

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `scheduler_schedule` | `*/5 * * * *` | Fréquence à laquelle le job `<service>-mixpost-publish` publie les publications échues, sous forme d'expression cron. Une publication planifiée part avec un retard d'au maximum environ 5 minutes. Coûte environ 10 $ par mois à cet intervalle (chaque exécution est facturée pour au moins une minute) ; toutes les 15 minutes, cela coûte un tiers. Un champ vide désactive cette fonction, par exemple lorsqu'un conteneur tourne en permanence. Le job se charge uniquement de la publication ; les statistiques des comptes connectés sont actualisées pendant l'utilisation du site. |
| `cron_jobs` | `[]` | Vos propres jobs planifiés (jobs Cloud Run démarrés par Cloud Scheduler). Ils sont ajoutés après le job de publication intégré, qui ne nécessite aucune saisie ici. |

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 90 s | Aucun effet : `main.tf` définit la sonde de démarrage (startup probe) (HTTP `/`, délai de 60 s, `failure_threshold=36`). |
| `liveness_probe` | HTTP `/`, délai de 120 s, `failure_threshold=3` | Sonde de vivacité ; Mixpost répond par `/` avec une redirection vers sa page de connexion. |
| `startup_probe_config` | HTTP `/`, délai de 90 s | Sonde structurée alternative (valeur par défaut de l'objet de configuration ; remplacée par la surcharge `startup_probe` ci-dessus pour la révision Cloud Run effective). |
| `health_check_config` | HTTP `/`, délai de 120 s | Sonde de vivacité structurée alternative. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Politiques d'alerte métrique. |

### Groupe 21 — Cache et file d'attente Redis {#group-21--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Relie `QUEUE_CONNECTION`/`CACHE_DRIVER`/`SESSION_DRIVER` à `redis` ; bascule sur `sync`/`file` lorsqu'il est désactivé. |
| `redis_host` | `""` | Laissez vide pour utiliser l'IP du serveur NFS (nécessite `enable_nfs = true`). |
| `redis_port` | `6379` | Port Redis. |
| `redis_auth` | `""` | Mot de passe d'authentification Redis facultatif (sensible). |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (nécessite `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

### Groupe 23 — Paramètres de l'application Mixpost {#group-23--mixpost-application-settings}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `mixpost_admin_email` | `admin@example.com` | E-mail de connexion du premier compte. Le job `first-account` le crée avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`) avant que le site ne soit public. Utilisé uniquement tant que le site n'a pas de compte. |
| `mail_from_name` | `Mixpost` | Nom d'affichage de l'expéditeur sur les e-mails sortants (`MAIL_FROM_NAME`). |
| `mail_from_address` | `mixpost@example.com` | Adresse de l'expéditeur sur les e-mails sortants (`MAIL_FROM_ADDRESS`) ; `MAIL_MAILER = "smtp"` est défini automatiquement. |

Toutes les autres entrées suivent le comportement standard de [App_CloudRun](App_CloudRun.md).

---

## 5. Sorties {#5-outputs}

Retourné lors d'un déploiement réussi — le moyen le plus rapide de localiser et
d'explorer les ressources en cours d'exécution.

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
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le mot de passe généré du premier compte (e-mail de connexion : mixpost_admin_email) |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_CloudRun](App_CloudRun.md), qui valide les valeurs *et les combinaisons* au moment du plan — une réplique de lecture sans son primaire, IAP sans identités autorisées, un runtime `gen1` avec des montages NFS/GCS, un `redis_port`/`backup_retention_days` hors limites. Une configuration non valide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` (fixe) | Critique | Non modifiable pour un autre moteur ; `Mixpost_Common` code en dur MySQL quelle que soit la valeur nominale de cette variable. |
| `application_database_name` / `application_database_user` | Défini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données / l'utilisateur et isole toutes les données. |
| `APP_KEY` (généré automatiquement) | Ne jamais pivoter après le premier démarrage | Critique | Faire pivoter la clé Laravel invalide les données de session/cookie chiffrées ainsi que tous les champs de base de données chiffrés. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans un `backup_file` valide fait échouer le job d'importation. **Restauration uniquement dans une base de données vide**, restaurez donc dans un nouveau site. Sur un site contenant des données, l'importation s'arrête, rien n'est modifié et la mise à jour échoue ; l'erreur dans les journaux du job nomme l'autorisation ponctuelle qui remplace intentionnellement les données. |
| `scheduler_schedule` | `*/5 * * * *` ; vide uniquement avec `cpu_always_allocated = true` et `min_instance_count = 1` | Élevé | S'il est vide alors que le site passe à l'échelle à zéro, les publications planifiées ne partent que lorsque quelqu'un utilise le site, sans message d'erreur. |
| `enable_redis` + `redis_host` / `enable_nfs` | `true` + NFS activé ou `redis_host` explicite | Élevé | Activer Redis sans source d'hôte (pas de `redis_host`, pas de NFS) laisse la connexion Redis vide et l'application ne parvient pas à gérer correctement les files d'attente, le cache ou les sessions. |
| `enable_cloudsql_volume` | Correspondre aux attentes de connexion à la base de données de l'application | Élevé | Ce module utilise par défaut `false` (TCP/IP privé) ; si `db-init` ou l'application ne peut pas atteindre la base de données, vérifiez si un socket (`true`) ou un chemin TCP est réellement utilisé sur la révision déployée. |
| `memory_limit` | `2Gi` | Élevé | Mixpost nécessite au moins 2 Gi pour le traitement des médias et les workers de file d'attente ; des valeurs inférieures risquent des arrêts dus au manque de mémoire (OOM kills) sous une charge concurrente. |
| `mixpost_admin_email` | Définissez votre propre adresse avant le premier déploiement | Moyen | Il s'agit de l'e-mail de connexion du premier compte. Récupérez le mot de passe dans le secret indiqué par la sortie `admin_password_secret` et changez-le après la première connexion. |
| `min_instance_count` | `0` pour le coût, `1` pour la latence | Moyen | Le passage à zéro (`0`) ajoute un délai de démarrage à froid sur la première requête après une période d'inactivité. Les publications programmées continuent de s'exécuter via le job planifié. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `enable_cloud_armor` | activer pour la production | Moyen | L'interface d'administration et la connexion sont accessibles publiquement sans protection WAF. |

---

Pour le comportement du socle référencé partout — identité de service, mise à l'échelle et concurrence, trafic entrant et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration de l'application spécifique à Mixpost (le secret `APP_KEY`, le script `db-init` et les variables d'environnement fusionnées dans le conteneur) est partagée avec la variante GKE via le module interne `Mixpost_Common`, qui n'est pas déployé directement et ne dispose pas encore de son propre guide de configuration.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Mixpost sur Cloud Run](../labs/Mixpost_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Mixpost sur GKE Autopilot](Mixpost_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Mixpost Common — Configuration d'application partagée](Mixpost_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé avec [Mautic sur Google Cloud Run](Mautic_CloudRun.md), [Listmonk sur Google Cloud Run](Listmonk_CloudRun.md), [Matomo sur Google Cloud Run](Matomo_CloudRun.md), [Shlink sur Google Cloud Run](Shlink_CloudRun.md) dans la solution **Marketing Automation Suite**.
