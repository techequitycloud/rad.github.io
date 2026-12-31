---
title: "Plane sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Plane sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Plane_CloudRun.md @ cd6b5825 sha256:5e9a885b52ec -->

# Plane sur Google Cloud Run {#plane-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Plane_CloudRun.png" alt="Plane on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Plane est une plateforme open source de gestion de projet — une alternative à Jira / Linear pour les problèmes, les cycles, les modules et les feuilles de route. Ce module déploie Plane sur **Cloud Run v2** au-dessus de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Plane et sur la manière de les explorer et de les exploiter à partir de la console Google Cloud et de la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Plane sur RAD, et comparaison {#what-plane-costs-on-rad-and-how-that-compares}

**L'exécution de Plane dans votre propre projet Google Cloud coûte environ 109,88 $ US/mois en infrastructure, plus des frais de module uniques de 175 crédits RAD** (dimensionnés à 2 vCPU / 4 Gio sur une instance Cloud Run chaude toujours active). RAD facture les frais de module une seule fois, au moment du déploiement — jamais plus lors d'une mise à jour — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud elle-même est facturée à votre propre compte de facturation au prix catalogue de Google. Sur un projet **géré par RAD**, les mêmes ressources sont mesurées à l'heure en crédits au prix catalogue plus la marge de RAD — environ 82 crédits/jour — et les frais de module sont inférieurs de 10 %, soit 157,50 crédits. Voir "Mettez-le en pause gratuitement" ci-dessous pour savoir comment un déploiement Plane géré par RAD peut être arrêté, sans frais d'exécution, jusqu'à ce que vous en ayez à nouveau besoin. (ou voir le [guide GKE](Plane_GKE.md) si vous avez besoin de Kubernetes)

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits (une fois) | 157,50 crédits (une fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : le temps de build est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~109,88 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~82 crédits/jour, mesuré à l'heure au prix catalogue + marge de RAD |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $/mois (prix catalogue Google, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 Gio (chaud) | 39,43 |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 |
| **Total** | **109,88 $** |

### Comparaison {#how-it-compares}

- Les créateurs de Plane vendent également **Plane Cloud**, dont le niveau payant le moins cher (Pro) est de **8 $/utilisateur/mois** (6 $/utilisateur/mois facturé annuellement) — vérifié sur leur page de tarification le 8 octobre 2026. Une équipe de 14 personnes paierait plus par mois en sièges Plane Cloud seuls que la facture d'infrastructure totale de ce déploiement, sans limite de sièges ; une équipe de 2-3 personnes paie moins sur Plane Cloud. L'auto-hébergement échange le plafond par siège contre un coût d'infrastructure forfaitaire qui ne croît pas avec les effectifs.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation/de la base de données, effectuez et testez les sauvegardes, et renouvelez les certificats ; Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent les trois pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare d'un projet **géré par RAD**, et elle est gratuite pendant la pause. La suppression
d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer le projet lui-même —
la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un seul module, cela ne
détruit pas la base de données, une VM ou la ressource de calcul une par une : l'ensemble du projet s'arrête
simplement, et comme la facturation est déjà déliée, rien n'est facturé pendant qu'il attend.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans les 30 jours, et uniquement par le propriétaire du projet — demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter la mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Parce que rien n'a été détruit individuellement, cette mise à jour trouve les
mêmes ressources déjà présentes : c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement),
donc une restauration ne coûte normalement aucun crédit. Ce qu'il faut : vous devez être propriétaire du projet (pas
seulement faire gérer sa facturation par RAD), vous devez le restaurer vous-même dans les 30 jours — après quoi Google
le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, donc votre solde de
crédits achetés doit toujours dépasser le seuil du niveau (100 crédits pour le niveau sandbox qui convient à la plupart des
utilisations d'étude et de démonstration). Google indique que la plupart des services sont à nouveau pleinement
opérationnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le compartiment de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **projet propre** (ou un projet géré par RAD au-delà de sa fenêtre de restauration de 30 jours),
est de supprimer Plane purement et simplement et de le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — **175 crédits** au total pour ce module.

La suppression ne permet d'économiser de l'argent que si Plane reste inutilisé suffisamment longtemps pour compenser ce
coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 5 jours ou plus
d'inactivité, basé sur son coût d'exécution de 109,88 $ US/mois ci-dessus. La majeure partie de ce coût d'exécution est
généralement la base de données et toute VM de fichier/cache partagée, et elles ne s'arrêtent que lorsque rien d'autre dans le
projet ne les utilise, de sorte que la suppression de cette seule application n'économise que sa propre part de calcul si
quelque chose d'autre partage le projet.

**Conservez les données en premier :** les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec
celui-ci, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'
  application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le
  formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne.
  Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un
  portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible,
  la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le
  partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par
  carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits quotidiens ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. [https://plane.so/pricing](https://plane.so/pricing)

## 1. Vue d'ensemble {#1-overview}

La pile auto-hébergée en amont de Plane est multi-services : `web` / `space` / `admin` (frontends), `api` (Django/gunicorn), `worker` + `beat` (Celery), `live` (collaboration en temps réel), et un job `migrator`, plus PostgreSQL, Redis, RabbitMQ et un stockage d'objets compatible S3. Ce module déploie l'**image communautaire tout-en-un** publiée de Plane (`makeplane/plane-aio-community`), qui regroupe chaque sous-service derrière un **proxy inverse Caddy interne sur le port 80** via supervisord — ainsi un service Cloud Run expose toute l'application. Le déploiement relie :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | Cloud Run v2 | Conteneur tout-en-un (api + workers + frontends + migrator), 2 vCPU / 4 Gio par défaut |
| Broker de messages | RabbitMQ **sidecar in-pod** | `rabbitmq:3.13-management-alpine` à `127.0.0.1:5672` — obligatoire pour Celery |
| Base de données | Cloud SQL pour PostgreSQL 15 | PostgreSQL simple, aucune extension requise |
| Cache / backend de file d'attente de tâches | Redis | Activé par défaut ; co-hébergé sur la VM du serveur NFS si aucun hôte externe n'est donné |
| Fichiers partagés | Filestore / NFS autogéré | Requis pour la colocation Redis (environnement d'exécution gen2) |
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié pour les fichiers importés ; les imports sont désactivés tant que `enable_file_uploads = true` n'est pas configuré |
| Secrets | Secret Manager | `SECRET_KEY`, `LIVE_SERVER_SECRET_KEY`, le mot de passe RabbitMQ, le mot de passe du premier administrateur et le mot de passe de la base de données gérés automatiquement |
| Ingress | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut, équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur fixe.** Plane est une application Django ; `database_type = "POSTGRES_15"` et aucun autre moteur ne fonctionne.
- **RabbitMQ est obligatoire et s'exécute en tant que sidecar in-pod.** Le `start.sh` de Plane se termine avec un code d'erreur non nul si `AMQP_URL` est vide. AMQP (TCP 5672) est un protocole non-HTTP que le réseau de service à service de Cloud Run ne peut pas transporter, donc le broker partage le pod à `127.0.0.1:5672`. L'état du broker est **éphémère** (la durabilité de la file d'attente est un TODO documenté).
- **Build personnalisé.** Un Dockerfile d'enveloppe mince superpose un point d'entrée de plateforme sur l'image AIO ; le point d'entrée compose les chaînes de connexion `DATABASE_URL` / `REDIS_URL` / `AMQP_URL` que Plane attend des valeurs discrètes `DB_*` / `REDIS_*` / `RABBITMQ_*` que la fondation injecte.
- **`application_version` a pour valeur par défaut `v1.5.3`.** L'image amont ne possède pas de tag `latest` — une saisie `latest` est automatiquement convertie en `v1.5.3` au moment du build.
- **Une instance maintenue en vie, CPU sur demande.** `min_instance_count = 1` par défaut, car l'instance exécute également le worker et le beat Celery de Plane — à `0`, elle est récupérée environ 15 minutes après la dernière requête et chaque tâche périodique s'arrête. `cpu_always_allocated = false` (facturation basée sur les requêtes) continue de limiter le CPU de cette instance entre les requêtes, donc définissez `cpu_always_allocated = true` pour un traitement en arrière-plan continu.
- **Les secrets de l'application sont générés automatiquement** dans Secret Manager : `SECRET_KEY` de Django (50 caractères), `LIVE_SERVER_SECRET_KEY` (40 caractères, authentification pour la collaboration en temps réel) et le mot de passe RabbitMQ.
- **Mot de passe administrateur généré.** Le job d'installation `migrate` crée le compte avant la création ou la mise à jour du site. La sortie `admin_password_secret` indique le secret Secret Manager qui contient le mot de passe de `admin@example.com`.
- **Deux jobs s'exécutent à chaque apply, avant la mise à jour du service :** `db-init` crée de manière idempotente la base de données et l'utilisateur Plane ; `migrate` exécute les migrations de schéma et crée le premier administrateur.
- **Les imports de fichiers sont désactivés par défaut.** `enable_file_uploads = true` génère une clé de stockage qui n'expire pas, limitée au propre bucket de Plane. Sans cela, les pièces jointes et les images sont refusées ; tout le reste fonctionne. Voir [Cloud Storage](#d-cloud-storage).
- **Les sondes de santé ciblent `/health`** via le proxy Caddy interne sur le port 80.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que `PROJECT` et `REGION` sont définis. Les noms de services et de ressources sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. Cloud Run — le service Plane (avec le sidecar RabbitMQ) {#a-cloud-run--the-plane-service-with-the-rabbitmq-sidecar}

Plane s'exécute en tant que service Cloud Run v2 unique. Le conteneur principal est l'image tout-en-un (supervisord exécute migrator → api / frontends / live + worker/beat Celery derrière Caddy sur :80) ; un deuxième **conteneur sidecar `mq`** exécute RabbitMQ. Le démarrage du conteneur principal attend la sonde TCP 5672 du sidecar.

- **Console :** Cloud Run → sélectionnez le service pour les révisions, le trafic, les journaux et les métriques. Le sidecar apparaît sous l'onglet Conteneurs de la révision.
- **CLI :**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour la mise à l'échelle, la concurrence, l'environnement d'exécution et la répartition du trafic.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Plane stocke les espaces de travail, les projets, les problèmes, les cycles et les utilisateurs dans une instance Cloud SQL gérée pour PostgreSQL 15. Lors du premier déploiement, un job `db-init` crée la base de données et l'utilisateur de l'application ; l'étape `migrator` de l'image AIO applique ensuite les migrations Django à chaque démarrage de conteneur. Le point d'entrée de la plateforme se connecte via l'**IP TCP privée avec `sslmode=require`** (le volume de socket Cloud SQL est monté, mais Django/psycopg de Plane utilise le `DATABASE_URL` composé).

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (backend Celery et cache) {#c-redis-celery-backend-and-cache}

Redis prend en charge le cache de Plane et le magasin de résultats Celery. Lorsqu'aucun `redis_host` externe n'est configuré, la VM du serveur NFS co-héberge Redis et son IP est résolue au moment de l'exécution (le point d'entrée substitue l'espace réservé `$(NFS_SERVER_IP)` avant de composer `REDIS_URL`).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée) ; Compute Engine → Instances de VM (VM NFS/Redis).
- **CLI :**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50 | grep "Composed REDIS_URL"
  ```

### D. Cloud Storage {#d-cloud-storage}

Les fichiers importés (pièces jointes, images) vont dans le bucket `storage` (`gcs-<service-name>-storage`) via le protocole S3, ce qui nécessite une clé de stockage. **Les imports sont désactivés par défaut** et sont par conséquent refusés. Avec `enable_file_uploads = true`, le module crée un unique compte de service et une unique clé, qui peuvent utiliser ce bucket et rien d'autre.

- **La clé n'expire pas.** Elle se trouve dans Secret Manager (`…-files-access-key`, `…-files-secret-key`) et dans l'état du déploiement ; protégez les deux.
- **La remplacer :** désactivez le paramètre, mettez à jour, activez-le, mettez à jour. Aucun fichier ne peut être envoyé ou ouvert entre ces deux états.
- **Désactiver le paramètre ou supprimer le site** supprime le compte et la clé. Après la désactivation, les fichiers restent dans le bucket et s'ouvrent à nouveau lorsque le paramètre est réactivé.
- Une organisation qui interdit de telles clés (`iam.disableServiceAccountKeyCreation`) entraîne l'échec du déploiement si le paramètre est activé.
- Un stockage personnel fonctionne également : laissez le paramètre désactivé et fournissez `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` et `AWS_S3_ENDPOINT_URL` via `environment_variables`.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~plane"
  gcloud storage ls gs://<storage-bucket>/
  ```

### E. Secret Manager {#e-secret-manager}

Ces secrets sont gérés automatiquement : le `SECRET_KEY` de Django, le `LIVE_SERVER_SECRET_KEY` (authentification pour la collaboration en temps réel), le mot de passe RabbitMQ, le mot de passe du premier administrateur et le mot de passe Cloud SQL. Aucun texte en clair n'apparaît dans la configuration.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~plane"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md) pour les détails d'injection et de rotation.

### F. Réseau et entrée {#f-networking--ingress}

Le service est accessible par son URL `run.app` par défaut ; l'URL prédite est injectée comme `WEB_URL` / `DOMAIN_NAME` / `CORS_ALLOWED_ORIGINS` afin que les redirections OAuth, CORS et les liens e-mail fonctionnent immédiatement. Un équilibreur de charge HTTPS externe avec un domaine personnalisé, Cloud CDN et Cloud Armor peuvent être superposés — si vous le faites, le domaine doit correspondre à ces variables d'URL.

- **Console :** Cloud Run (URL du service) ; Services réseau → Équilibrage de charge.
- **CLI :**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les journaux de conteneurs (y compris la sortie de supervisord de chaque sous-service groupé et le sidecar `mq`) sont acheminés vers Cloud Logging ; les métriques Cloud Run et Cloud SQL sont acheminées vers Cloud Monitoring, avec une vérification de disponibilité facultative contre `/health` (désactivée par défaut) et des stratégies d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Vérifications de disponibilité.
- **CLI :**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Comportement de l'application Plane {#3-plane-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job `db-init` (`postgres:15-alpine`) crée de manière idempotente la base de données et l'utilisateur Plane, accorde les privilèges (y compris `GRANT <user> TO postgres` afin que la propriété puisse être définie), et arrête proprement son sidecar Cloud SQL Proxy. Il s'exécute à chaque apply et peut être réexécuté en toute sécurité.
- **Les migrations s'exécutent dans le job `migrate`.** Il exécute entièrement l'outil de migration de Plane avant le démarrage du service, puis crée le premier administrateur s'il n'en existe aucun. Le superviseur (supervisord) de l'image AIO exécute également un programme `migrator` à chaque démarrage. La sonde de vivacité alloue jusqu'à environ 5 minutes (30 s de délai initial + 30 échecs de 10 s) pour un premier démarrage à froid.
- **Les URL de connexion sont composées par le point d'entrée.** Le point d'entrée de la plateforme construit `DATABASE_URL` (IP privée TCP, `sslmode=require` ; bouclage avec `sslmode=disable` sur GKE), `REDIS_URL` (résolvant `$(NFS_SERVER_IP)`), et `AMQP_URL` (à partir de l'hôte injecté du sidecar), puis exécute le `/app/start.sh` intégré de Plane. Recherchez les lignes de journal `Composed DATABASE_URL / REDIS_URL / AMQP_URL` lors du débogage.
- **RabbitMQ est obligatoire.** Le `start.sh` de Plane valide `AMQP_URL` et se termine s'il est vide. L'état du broker du sidecar est éphémère — les tâches Celery en file d'attente sont perdues lors du recyclage de l'instance (durcissement documenté TODO).
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  Le job de configuration `migrate` crée le compte avant que le site ne soit créé ou mis à jour. Un site
  possédant déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y repérer
  les comptes que vous ne connaissez pas.
- **Mode Superutilisateur (God Mode).** Ce compte est l'administrateur de l'instance Plane : il se connecte sur `<web_url>/god-mode/` pour configurer l'instance (le point d'entrée modifie le Caddyfile interne avec une redirection 308 de `/god-mode` vers `/god-mode/`, ce qui contourne un problème de nom de base SPA Remix). Connectez-vous à l'URL racine pour créer votre premier espace de travail.
- **File uploads are refused until `enable_file_uploads = true`.** Everything else (issues, projects, cycles, modules) works (see §2D).
- **Compromis travail en arrière-plan.** Sous les valeurs par défaut `cpu_always_allocated = false` + `min = 1`, l'instance reste active mais son CPU est limité entre les requêtes, de sorte que le travail Celery en arrière-plan (notifications, webhooks, exportations) peut prendre du retard. Pour les équipes qui dépendent de notifications en temps opportun, définissez `cpu_always_allocated = true` ; ne réduisez jamais `min_instance_count` à `0`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité et la vérification de disponibilité ciblent `/health` sur le port 80 (le proxy Caddy interne).
- **Vérification :**
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
  gcloud run services logs read <service-name> --region "$REGION" --limit 100 | grep -E "Composed|Starting Plane"
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Plane sont listés ; toutes les autres entrées sont héritées de [App_CloudRun](App_CloudRun.md) avec son comportement standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour le service et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | E-mails auxquels sont accordés l'accès au projet et les alertes de surveillance. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `plane` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `display_name` | `Plane - Project Management` | Nom convivial affiché dans la console. |
| `application_version` | `v1.5.3` | Version de Plane à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.5.3`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans phase de test et n'est pas recommandé. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | L'image AIO exécute de nombreux processus (api, workers, frontends, Caddy) ; 2 vCPU minimum. |
| `memory_limit` | `4Gi` | 4 Gio recommandés — augmenter si le migrator ou le worker manque de mémoire. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes : le CPU est limité entre les requêtes, de sorte que les notifications Celery, les webhooks et les exportations peuvent prendre du retard ; définissez `true` pour un traitement en arrière-plan continu. |
| `min_instance_count` | `1` | Gardez `1` : l'instance héberge le worker et le beat Celery, donc à `0` les tâches périodiques s'arrêtent une fois qu'elle est récupérée. |
| `max_instance_count` | `1` | Plafond de coûts. Par défaut à 1 : chaque conteneur exécute le planificateur de tâches de Plane (beat). Avec plus d'un conteneur, chaque tâche périodique s'exécute donc une fois par conteneur. N'augmentez cette valeur que si vous l'acceptez. |
| `container_port` | `80` | Le port du proxy Caddy interne — le seul port exposé par le conteneur AIO. |
| `enable_cloudsql_volume` | `true` | Monte le volume de socket Cloud SQL (le point d'entrée se connecte toujours via TCP IP privée). |
| `execution_environment` | `gen2` | Requis pour les montages NFS. |
| `timeout_seconds` | `300` | Délai d'expiration de la requête. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 5 — Contrôle d'accès et d'entrée {#group-5--access--ingress-control}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `ingress_settings` | `all` | Accès Internet public (requis pour l'accès au navigateur à Plane). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Sortie de plage privée via le connecteur VPC (Cloud SQL, Redis, NFS). |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Remplace ou étend l'environnement de Plane. Utilisez ce paramètre pour fournir votre propre stockage (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL`) une fois que le stockage d'objets est configuré. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupes 7-10 — Sauvegarde, CI/CD, SQL personnalisé, Domaine et CDN {#groups-710--backup-cicd-custom-sql-domain--cdn}

Comportement standard d'App_CloudRun — voir [App_CloudRun](App_CloudRun.md). Notable pour Plane : si vous définissez `application_domains`, le domaine personnalisé devient l'hôte que les utilisateurs atteignent, et `WEB_URL` / `CORS_ALLOWED_ORIGINS` / `DOMAIN_NAME` doivent le résoudre (remplacer via `environment_variables`) ou les liens de connexion et d'e-mail seront rompus.

### Groupe 11 — Stockage et système de fichiers {#group-11--storage--filesystem}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Requis pour la colocation Redis sur la VM du serveur NFS (gen2). |
| `create_cloud_storage` | `true` | Provisionne le bucket `storage` déclaré par `Plane_Common`. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Plane nécessite PostgreSQL — ne pas changer pour MySQL. |
| `db_name` | `plane_db` | Nom de la base de données. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `plane_user` | Utilisateur de l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser les jobs `db-init` et `migrate` intégrés. Les jobs que vous ajoutez s'exécutent en même temps que les jobs intégrés ; un job portant le même nom remplace le job intégré. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 14 — Observabilité et santé {#group-14--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/health`, délai initial de 30 s, 30 échecs × 10 s | Fenêtre généreuse (~5 min) pour l'étape du migrator au premier démarrage. |
| `liveness_probe` | HTTP `/health`, délai de 30 s, période de 30 s | Vivacité par rapport au point d'extrémité de santé frontal Caddy. |
| `uptime_check_config` | désactivé, chemin `/health` | Vérification de disponibilité Cloud Monitoring ; désactivée par défaut. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis — la file d'attente de tâches Celery et le cache de Plane dépendent de Redis. |
| `redis_host` | `""` | Laissez vide pour utiliser le Redis hébergé sur la VM NFS. |
| `redis_port` | `6379` | Port Redis. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

Comportement standard d'App_CloudRun (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `enable_audit_logging`) — voir [App_CloudRun](App_CloudRun.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` l'indique) — `SECRET_KEY` : les paramètres d'instance que Plane conserve chiffrés (mot de passe de messagerie, clés des fournisseurs de connexion et des modèles d'IA). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en consigne une empreinte, et une restauration sur un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique la marche à suivre. Conservez la valeur là où vous conservez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_CloudRun, section « Keys after a restore ».

---

## 5. Sorties {#5-outputs}

Retournées lors d'un déploiement réussi — le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run. |
| `web_url` | URL de l'interface utilisateur web de Plane (le proxy Caddy interne sert web/space/admin/api sur cette URL unique). |
| `api_url` | URL de l'API Plane (même URL de service, routée par le proxy interne). |
| `service_location` | Région dans laquelle le service s'exécute. |
| `stage_services` | Détails du service spécifiques à l'étape (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | IP / URL de l'équilibreur de charge HTTPS externe (lorsqu'il est activé). |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point d'extrémité de la base de données (sensible) / port. |
| `storage_buckets` | Buckets Cloud Storage créés (inclut le bucket `storage`). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | État de la surveillance, canaux, vérifications de disponibilité. |
| `initialization_jobs` | Noms des jobs de configuration. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | État et détails CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

Les validations au moment de la planification en détectent plusieurs ; les autres n'apparaissent qu'au moment de l'exécution.

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Plane est une application Django/PostgreSQL ; MySQL ou `NONE` interrompt le migrator et le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| Sidecar RabbitMQ | laisser câblé | Critique | Le `start.sh` de Plane se termine si `AMQP_URL` est vide — le broker est obligatoire, et il doit être in-pod (Cloud Run ne peut pas router AMQP entre les services). |
| `container_port` | `80` | Critique | Le conteneur AIO n'expose que le proxy Caddy interne sur :80 ; tout autre port échoue toutes les sondes. |
| `application_version` | `v1.5.3` ou un autre tag exact | Élevé | Version (release) de Plane à exécuter, sous forme de tag exact de son image. `latest` désigne la version testée `v1.5.3`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez apply. Un tag mobile tel que `stable` suit chaque nouvelle version sans test et n'est pas recommandé. |
| `enable_redis` | `true` | Élevé | Sans Redis, Celery et le cache n'ont pas de backend ; les workers ne démarrent pas. |
| `enable_nfs` | `true` (quand `redis_host` vide) | Élevé | Le Redis par défaut réside sur la VM NFS ; la désactivation de NFS sans `redis_host` externe laisse Plane sans point d'extrémité Redis. |
| Fenêtre d'échec `startup_probe` | ≥ 30 × 10 s | Élevé | Le migrator au premier démarrage peut prendre des minutes ; une sonde trop serrée tue l'instance en pleine migration. |
| `cpu_always_allocated` / `min_instance_count` | `true` / `1` pour les équipes critiques en matière de notifications | Moyen | Sous les valeurs par défaut (`false` / `1`), le CPU de l'instance est limité entre les requêtes, de sorte que les notifications/webhooks/exportations Celery peuvent prendre du retard. |
| `enable_file_uploads` | `true` si des utilisateurs joignent des fichiers | Moyen | Off : les pièces jointes et les images sont refusées, le reste de Plane fonctionne. On : une clé de stockage n'expirant pas est créée ; protégez Secret Manager et l'état (state). |
| `application_domains` + variables d'environnement URL | maintenir la synchronisation | Moyen | Un domaine personnalisé qui ne correspond pas à `WEB_URL`/`CORS_ALLOWED_ORIGINS`/`DOMAIN_NAME` interrompt les redirections de connexion et les liens e-mail. |
| `memory_limit` | `4Gi` | Moyen | L'image AIO exécute de nombreux processus ; un sous-dimensionnement entraîne un manque de mémoire pour le migrator ou le worker Celery. |
| Durabilité RabbitMQ | accepter l'éphémère ou externaliser | Faible | L'état du broker sidecar est éphémère ; les tâches en file d'attente sont perdues lors du recyclage de l'instance. |

---

Pour le comportement de la fondation référencé tout au long — identité de service, mise à l'échelle et concurrence, entrée et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir **[App_CloudRun](App_CloudRun.md)**. La configuration d'application spécifique à Plane partagée avec la variante GKE est décrite dans **[Plane_Common](Plane_Common.md)**.

<!-- related-guides -->

## Guides associées {#related-guides}

- [Lab pratique : Plane sur Cloud Run](../labs/Plane_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Plane sur GKE Autopilot](Plane_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Plane Common — Configuration d'application partagée](Plane_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Planka sur Google Cloud Run](Planka_CloudRun.md), [Vikunja sur Google Cloud Run](Vikunja_CloudRun.md), [Kimai sur Google Cloud Run](Kimai_CloudRun.md) dans la solution **Gestion de projets et de tâches**.
