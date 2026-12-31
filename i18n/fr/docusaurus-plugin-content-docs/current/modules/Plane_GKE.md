---
title: "Plane sur GKE Autopilot"
description: "Documentation de configuration pour le déploiement de Plane sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Plane_GKE.md @ 2ea88681 sha256:e73420485d32 -->

# Plane sur GKE Autopilot {#plane-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Plane_GKE.png" alt="Plane on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Plane est un outil open-source de gestion de projet et de suivi des tickets (une alternative à Jira / Linear / Asana) couvrant les tickets, les sprints, les cycles, les modules et les feuilles de route produit derrière une interface web moderne. Ce module déploie Plane sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Plane ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Plane sur RAD et comment cela se compare {#what-plane-costs-on-rad-and-how-that-compares}

**Exécuter Plane dans votre propre projet Google Cloud coûte environ 149,81 $US/mois en infrastructure, plus des frais de module uniques de 300 crédits RAD** (dimensionné à 2 vCPU / 4 GiB sur les pods GKE Autopilot). RAD facture les frais de module une seule fois, au moment du déploiement — plus jamais lors d'une mise à jour (Update) — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont comptabilisées en crédits à l'heure au tarif public majoré de la marge de RAD — environ 154 crédits/jour — et les frais de module sont réduits de 10 %, à 270 crédits. Voir la section « Mettre en pause gratuitement » ci-dessous pour savoir comment un déploiement de Plane géré par RAD peut être arrêté, sans coût d'exécution, jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide Cloud Run](Plane_CloudRun.md) pour l'option la moins coûteuse).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 300 crédits (une fois) | 270 crédits (une fois) |
| Builds | Inclus dans le prix : aucun frais de build pour la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou un build échoué, jusqu'à 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients font exception : le temps de build y est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | Environ 149,81 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | Environ 154 crédits/jour, comptabilisés à l'heure au tarif public + la marge de RAD |

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | $US/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2x vCPU / 4 GiB | 79,35 |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 |
| Serveur de fichiers NFS/cache (petite VM) | 13,43 |
| Cloud NAT et réseau | 5 |
| Cloud Storage (add-ons, sauvegardes) | 1 |
| Frais de gestion du cluster GKE\* | partagés entre chaque application GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon environ 73 |
| **Total** | **149,81 $** |

\* Non inclus dans le total ci-dessus — il est partagé entre toutes les applications GKE s'exécutant dans le même projet, il est donc de 0 $ s'il s'agit de votre seul cluster GKE.

### Comment cela se compare {#how-it-compares}

- Les créateurs de Plane vendent également **Plane Cloud**, dont la formule payante la moins chère (Pro) est de **8 $/utilisateur/mois** (6 $/utilisateur/mois en facturation annuelle) — vérifié sur leur page de tarification le 8 octobre 2026. Une équipe de 14 personnes paierait plus par mois rien qu'en licences Plane Cloud que l'ensemble de la facture d'infrastructure de ce déploiement, sans limite de sièges ; une équipe de 2 à 3 personnes paie moins sur Plane Cloud. L'auto-hébergement troque le plafond par siège contre un coût d'infrastructure fixe unique qui n'augmente pas avec l'effectif.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation et de la base de données, qui effectuez et testez les sauvegardes et qui renouvelez les certificats ; Cloud SQL géré par RAD, Secret Manager et la surveillance (monitoring) s'occupent de ces trois aspects pour vous.

### Mettre en pause gratuitement : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la pause. Supprimer un projet géré par RAD commence par dissocier sa facturation, puis demande à Google de supprimer le projet lui-même — ce qui correspond à la suppression logique récupérable (soft delete) de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne détruit pas la base de données, une VM ou la ressource de calcul une par une : tout le projet s'arrête simplement et, la facturation étant déjà dissociée, rien n'est facturé pendant l'attente.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; on ne peut donc pas compter sur la restauration comme moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans un délai de 30 jours, et uniquement par le propriétaire du projet — demande à Google d'annuler la suppression du projet et rattache son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu. Étant donné que rien n'a été individuellement détruit, cette mise à jour constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification, non d'un re-build, et une mise à jour ne facture plus jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Ce que cela requiert : vous devez être propriétaire du projet (et non vous contenter de confier sa facturation à RAD), vous devez le restaurer vous-même dans les 30 jours — passé ce délai, Google le supprime définitivement — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé pour la plupart des études et des démos). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression logique Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le seau de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde en dehors (sur Google Drive ou dans un seau extérieur au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est dépassée), consiste à supprimer complètement Plane et à le redéployer plus tard. Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) — **300 crédits** au total pour ce module.

La suppression ne fait économiser de l'argent qu'une fois que Plane resterait par ailleurs inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour ce module, cela représente environ 7 jours ou plus d'inactivité, sur la base de son coût d'exécution propre de 149,81 $US/mois mentionné ci-dessus. La plus grande partie de ce coût d'exécution correspond généralement à la base de données et à toute VM de fichiers/cache partagée, et celles-ci ne s'arrêtent que lorsque plus rien d'autre dans le projet ne les utilise ; par conséquent, supprimer cette application seule ne permet d'économiser que sa propre part de calcul si autre chose partage le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un seau situé à l'intérieur du déploiement et sont supprimées avec lui, copiez donc la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque place, soit chaque participant paie pour la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille faibli, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 monnaies, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte, virement bancaire ou mobile money.

**Sources (8 octobre 2026) :** prix de liste de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration. [https://plane.so/pricing](https://plane.so/pricing)

## 1. Vue d'ensemble {#1-overview}

La pile d'auto-hébergement amont de Plane comporte plusieurs services (frontends `web` / `space` / `admin`, `api`, workers Celery `worker` + `beat`, serveur temps réel `live` et job `migrator`). Ce module ne câble **pas** ces services séparément. Il déploie à la place **l'image communautaire tout-en-un** publiée par Plane (`makeplane/plane-aio-community`), qui regroupe api + worker + beat + space + admin + live + migrator derrière un **proxy inverse Caddy interne sur le port 80**, exécuté sous supervisord — de sorte qu'un unique déploiement GKE expose l'application entière. Un Dockerfile/point d'entrée (entrypoint) encapsulé très léger se superpose à cette image pour composer les chaînes de connexion attendues par Plane (`DATABASE_URL`, `REDIS_URL`, `AMQP_URL`) à partir des valeurs discrètes injectées par la plateforme.

| Capacité | Service Google Cloud | Remarques |
|---|---|---|
| Calcul | GKE Autopilot | Un seul Deployment exécutant l'image `plane-aio-community` (build personnalisé), port 80, 2 vCPU / 4 Go par défaut |
| Base de données | Cloud SQL pour PostgreSQL 15 | Fixé à `POSTGRES_15` par `Plane_Common` ; atteint via le conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy sur le bouclage (loopback) |
| Courtier de messages (broker) | RabbitMQ (`rabbitmq:3.13-management-alpine`) | Déployé en tant que Deployment `additional_services` intra-cluster (`INGRESS_TRAFFIC_INTERNAL_ONLY`), requis par le worker/beat Celery de Plane |
| M backend de cache / file d'attente | Redis | `enable_redis = true` par défaut ; résout vers l'IP de la VM NFS partagée lorsqu'aucun `redis_host` explicite n'est défini |
| Persistance de fichiers | Cloud Filestore (NFS) | Activé par défaut principalement pour héberger l'instance Redis partagée, et non les données applicatives de Plane |
| Stockage d'objets | Cloud Storage | Un seau `storage` pour les fichiers importés ; les imports sont désactivés jusqu'à `enable_file_uploads = true` |
| Secrets | Secret Manager | Django `SECRET_KEY` et `LIVE_SERVER_SECRET_KEY` générés automatiquement ; mot de passe RabbitMQ ; mot de passe du premier administrateur ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec une IP statique réservée ; domaine personnalisé optionnel (activé par défaut) avec un certificat géré |

**Valeurs par défaut judicieuses bonnes à savoir d'emblée :**

- **L'image tout-en-un est un build personnalisé, et non préconstruite.** `Plane_Common` définit `image_source = "custom"` et construit un Dockerfile wrapper léger `FROM
  makeplane/plane-aio-community:<version>` ; l'entrypoint compose `DATABASE_URL`/`REDIS_URL`/`AMQP_URL` avant de passer le relais au propre `/app/start.sh` de Plane.
- **`application_version` utilise par défaut `"v1.5.3"`, et non `"latest"`.** L'image amont `plane-aio-community` ne publie aucune balise `latest`, de sorte que la valeur par défaut de la variable propre à `Plane_GKE` est déjà épinglée ; si `latest` est fourni malgré tout, le mappage des arguments de build dans `Plane_Common` substitue `"v1.5.3"` afin que la récupération de l'image de base ne génère pas d'erreur 404.
- **RabbitMQ est obligatoire, et non optionnel.** Le `start.sh` groupé de Plane valide `AMQP_URL` et s'arrête avec un code d'erreur non nul s'il est vide, de sorte que le service additionnel `mq` est toujours ajouté à la liste `additional_services` de `Plane_GKE/plane.tf` — il ne peut pas être désactivé via une variable.
- **Mot de passe administrateur généré.** Le job de configuration `migrate` crée le compte avant que le site ne soit créé ou mis à jour. La sortie `admin_password_secret` nomme le secret Secret Manager qui détient le mot de passe de `admin@example.com`.
- **Le mot de passe RabbitMQ est généré par déploiement** et stocké dans Secret Manager (`secret-<prefix>-<app>-rabbitmq-password`) ; l'application (`RABBITMQ_PASSWORD`) et le courtier (`RABBITMQ_DEFAULT_PASS`) le lisent tous deux par référence secrète. L'utilisateur et le vhost sont `plane`. Le stockage de RabbitMQ est éphémère (aucun PVC/NFS attaché) — un redémarrage de pod supprime les jobs en file d'attente, et le courtier réapplique le mot de passe à chaque démarrage.
- **Redis est hébergé sur une VM NFS par défaut**, exactement comme les autres applications RAD qui définissent `enable_redis = true` sans `redis_host` — le serveur NFS co-héberge Redis et son IP est injectée via l'espace réservé (placeholder) d'exécution `$(NFS_SERVER_IP)`, résolu par l'entrypoint wrapper.
- **Les imports de fichiers sont désactivés par défaut.** `enable_file_uploads = true` crée une clé de stockage qui n'expire pas, limitée au propre seau de Plane. Sans cela, les pièces jointes et les images sont refusées ; tout le reste fonctionne. Voir la section E ci-dessous.
- **Le nom DNS de RabbitMQ est calculé au moment du plan (plan time), et non injecté au moment de l'apply.** Contrairement à la variante Cloud Run (qui injecte un espace réservé `$(PLANE_MQ_HOST)` via le mécanisme de service additionnel), `Plane_GKE` remplace directement `RABBITMQ_HOST` par le nom DNS intra-cluster prévisible `<application_name><resource_prefix>-mq.<namespace>.svc.cluster.local` avant même qu'il n'atteigne l'entrypoint.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail tout-en-un Plane {#a-gke-autopilot--the-plane-all-in-one-workload}

Les pods `plane-aio-community` s'exécutent sur Autopilot, facturés pour le CPU et la mémoire que le pod demande réellement. Tous les sous-services de Plane (api, worker, beat, web, space, admin, live) s'exécutent à l'intérieur de ce conteneur unique sous supervisord, frontalés par Caddy sur le port 80.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Plane pour les pods, révisions et événements.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE" --field-selector=status.phase=Running
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- supervisorctl status
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Plane stocke toutes les données applicatives (espaces de travail, projets, tickets, cycles, modules, utilisateurs) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods l'atteignent par l'intermédiaire du conteneur d'accompagnement **Cloud SQL Auth Proxy** ; l'entrypoint wrapper compose `DATABASE_URL` à partir des valeurs injectées `DB_*`, en utilisant `sslmode=disable` vers le proxy de bouclage. Lors du premier déploiement, le job `db-init` crée le rôle applicatif et la base de données ; l'étape groupée `migrator` de Plane (à l'intérieur du supervisord de l'image AIO) applique ensuite les migrations de schéma Django au démarrage du conteneur.

- **Console :** SQL → sélectionnez l'instance pour les connexions, sauvegardes, indicateurs (flags) et métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Redis (hébergé sur VM NFS) {#c-redis-nfs-vm-hosted}

Plane utilise un unique `REDIS_URL` à la fois pour le cache Django et le backend de résultats Celery. Avec `enable_redis = true` et sans `redis_host` explicite, le Socle résout Redis vers l'IP de la VM NFS partagée (service co-localisé), injectée au moment de l'exécution via `$(NFS_SERVER_IP)` et résolue par l'entrypoint wrapper avant qu'il ne compose `REDIS_URL`.

- **Console :** Compute Engine → Instances de VM (la VM NFS/Redis) ; Filestore → Instances.
- **CLI :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'REDIS_HOST|REDIS_URL'
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment la résolution `enable_redis`/`redis_host` et la VM NFS/Redis partagée sont gérées.

### D. Courtier RabbitMQ (service additionnel intra-cluster) {#d-rabbitmq-broker-in-cluster-additional-service}

Les processus Celery `worker` et `beat` de Plane nécessitent un courtier AMQP. Ce module déploie RabbitMQ en tant que **Deployment** intra-cluster séparé (via `additional_services`, nom `mq`, image `rabbitmq:3.13-management-alpine`), accessible uniquement à l'intérieur du cluster (`INGRESS_TRAFFIC_INTERNAL_ONLY`) sur le port 5672. App_GKE nomme le service Kubernetes `<service_name>-mq` ; l'entrypoint wrapper compose `AMQP_URL` à partir des identifiants statiques `plane`/`plane`/vhost-`plane` et de ce nom DNS.

- **Console :** Kubernetes Engine → Workloads / Services et Ingress → filtrez sur le suffixe `-mq`.
- **CLI :**
  ```bash
  kubectl get deploy,svc -n "$NAMESPACE" -l component=mq
  kubectl logs -n "$NAMESPACE" deploy/<service-name>-mq --tail=50
  kubectl exec -n "$NAMESPACE" deploy/<service-name>-mq -- rabbitmqctl list_queues
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment `additional_services` provisionne les Deployments et Services d'accompagnement.

### E. Cloud Storage et stockage d'objets {#e-cloud-storage--object-storage}

Les fichiers importés (pièces jointes, images) vont dans le seau `storage` (`gcs-<service-name>-storage`) via le protocole S3, ce qui nécessite une clé de stockage. **Les imports sont désactivés par défaut** et sont alors refusés. Avec `enable_file_uploads = true`, le module crée un compte de service et une clé unique, qui peuvent utiliser ce seau et rien d'autre.

- **La clé n'expire pas.** Elle réside dans Secret Manager (`…-files-access-key`, `…-files-secret-key`) et dans l'état du déploiement ; protégez les deux.
- **La remplacer :** désactivez le paramètre, mettez à jour, activez-le, mettez à jour. Aucun fichier ne peut être envoyé ou ouvert entre les deux.
- **Désactiver le paramètre ou supprimer le site** supprime le compte et la clé. Après désactivation, les fichiers restent dans le seau et s'ouvrent à nouveau lorsque le paramètre est réactivé.
- Une organisation qui interdit de telles clés (`iam.disableServiceAccountKeyCreation`) provoque l'échec du déploiement si le paramètre est activé.
- Un stockage qui vous appartient fonctionne également : laissez le paramètre désactivé et fournissez `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` et `AWS_S3_ENDPOINT_URL` via `environment_variables`.

- **Console :** Cloud Storage → Buckets → filtrez sur `-storage`.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep AWS_S3
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### F. Secret Manager {#f-secret-manager}

Les secrets de Plane sont générés automatiquement et stockés dans Secret Manager : `SECRET_KEY` (Django, 50 caractères), `LIVE_SERVER_SECRET_KEY` (authentification du serveur live temps réel, 40 caractères), le mot de passe RabbitMQ et le mot de passe du premier administrateur. Le mot de passe de la base de données est géré séparément par le socle. Sur GKE, les secrets sont projetés dans les pods via le pilote CSI Secret Store.

- **Console :** Sécurité (Security) → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~plane"
  gcloud secrets versions access latest --secret=<secret-key-secret-name> --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation CSI Secret Store.

### G. Réseau et ingress {#g-networking--ingress}

Par défaut, la charge de travail est exposée par l'intermédiaire d'une adresse IP externe Cloud Load Balancing (`service_type = LoadBalancer`, `reserve_static_ip = true`), et un domaine personnalisé avec un certificat géré par Google est activé par défaut (`enable_custom_domain = true`) dès que `application_domains` est renseigné.

- **Console :** Services réseau (Network services) → Équilibrage de charge (Load balancing) ; Réseau VPC (VPC network) → Adresses IP.
- **CLI :**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### H. Cloud Logging et Monitoring {#h-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE et Cloud SQL affluent vers Cloud Monitoring. Des tests de disponibilité et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Explorateur de journaux (Logs Explorer) ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Plane {#3-plane-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` (`postgres:15-alpine`). Il attend que Cloud SQL accepte les connexions, crée de manière idempotente le rôle applicatif et la base de données (accorde des privilèges `GRANT` au rôle vers `postgres` afin que la propriété puisse être définie), octroie les privilèges sur le schéma, puis signale au conteneur d'accompagnement Cloud SQL Auth Proxy de s'arrêter (`quitquitquit`).
- **La migration de schéma s'exécute dans le job `migrate`.** Il exécute le propre migrateur de Plane jusqu'à son terme, puis crée le premier administrateur s'il n'y en a pas ; le Deployment Plane est créé ou mis à jour après cela. L'image AIO exécute également son étape groupée `migrator` sous supervisord à chaque démarrage.
- **La composition de la chaîne de connexion se fait dans l'entrypoint wrapper, et non dans Django lui-même.** Le composant `start.sh` de l'image AIO attend des URL uniques (`DATABASE_URL`, `REDIS_URL`, `AMQP_URL`) ; la plateforme injecte à la place des valeurs discrètes `DB_*`/`REDIS_*`/`RABBITMQ_*`, de sorte que `scripts/entrypoint.sh` compose ces trois URL (en gérant la réaffectation socket vs TCP de Cloud SQL et les cas d'espaces réservés `$(NFS_SERVER_IP)`/`$(PLANE_MQ_HOST)`) avant d'exécuter un `exec` de `/app/start.sh`.
- **La route d'administration `/god-mode` nécessite un correctif Caddyfile.** Le nom de base (basename) du routeur de la SPA d'administration groupée (« mode divin » ou god-mode) est `/god-mode/` (avec une barre oblique finale) ; l'entrypoint insère de manière idempotente une redirection 308 de la route sans barre oblique `/god-mode` vers `/app/proxy/Caddyfile` afin que le lien « Get started » de l'application web n'affiche pas un indicateur de chargement vide.
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu par `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le job de configuration `migrate` crée le compte avant que le site ne soit créé ou mis à jour. Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y déceler des comptes que vous ne connaissez pas. Le compte est l'administrateur de l'instance Plane : il se connecte à `/god-mode/` pour configurer l'instance, et à l'URL racine pour créer le premier espace de travail.
- **Chemin de santé (Health path).** Les sondes de démarrage et de vivacité utilisent par défaut le chemin **HTTP** `GET /health` (démarrage : délai initial de 30s, délai d'expiration de 10s, période de 10s, 30 échecs autorisés — soit jusqu'à 5 minutes pour le premier démarrage ; vivacité : délai initial de 30s, délai d'expiration de 10s, période de 30s, 3 échecs), configuré via les variables `startup_probe`/`liveness_probe` consommées par `Plane_Common`.
  {/* TODO: verify /health is served without auth on the AIO image's Caddy proxy */}
- **Mise à l'échelle.** `min_instance_count = 1`, `max_instance_count = 1` par défaut — un seul pod. Le worker/beat Celery s'exécute en processus à l'intérieur de chaque pod, de sorte qu'avec plus d'un pod, chaque tâche périodique s'exécute une fois par pod. Augmentez `max_instance_count` uniquement si vous l'acceptez. {/* TODO: verify whether beat is singleton-guarded across replicas */}
- **Inspecter le job d'initialisation et les chaînes de connexion composées :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DATABASE_URL|REDIS_URL|AMQP_URL'
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la plateforme de déploiement (UIMeta `group=N`). Seuls les paramètres spécifiques ou notables pour Plane sont répertoriés ; chaque autre entrée est héritée de [App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `plane` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `v1.5.3` | Version (release) de Plane à exécuter, sous forme de balise exacte de son image. `latest` désigne la version testée `v1.5.3`, de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez la balise exacte de cette version et appliquez. Une balise mobile telle que `stable` suit chaque nouvelle version sans test et n'est pas recommandée. |
| `display_name` / `description` | `Plane - Project Management` / `Plane - Open-source project management tool ...` | Métadonnées d'affichage de la plateforme. |

### Groupe 4 — Exécution et mise à l'échelle (Runtime & Scaling) {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | 2 vCPU — l'image AIO exécute api + worker + beat + web + space + admin + live dans un seul pod. |
| `memory_limit` | `4Gi` | 4 Go minimum recommandés compte tenu du nombre de processus groupés. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Plage HPA. Un pod par défaut : chaque pod exécute le planificateur de tâches de Plane (beat) ; voir l'avertissement sur la mise à l'échelle de Celery-beat dans la [Section 3](#3-plane-application-behaviour). |
| `container_port` | `80` | Port d'écoute du proxy inverse Caddy interne — le seul port à exposer. |
| `enable_cloudsql_volume` | `true` | Conteneur d'accompagnement Cloud SQL Auth Proxy (bouclage / loopback) — requis sur GKE. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | IP externe pour l'interface Plane. |
| `workload_type` | `null` → `Deployment` | Deployment (pas de PVC StatefulSet par défaut). |
| `session_affinity` | `ClientIP` | Routage avec affinité (sticky routing) pour qu'un client atteigne le même pod. |

### Groupe 11 — Automatisation des charges de travail (Workload Automation) {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `additional_services` | `[]` (fourni par l'utilisateur) | Fusionné avec le service RabbitMQ `mq` injecté par le module — l'entrée RabbitMQ elle-même **n'est pas** configurable par l'utilisateur via cette variable ; elle est toujours ajoutée dans `plane.tf`. |
| `initialization_jobs` | `[]` → les jobs intégrés `db-init` et `migrate` | Les jobs que vous ajoutez s'exécutent en même temps que les jobs intégrés ; un job portant le même nom remplace le job intégré. |

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `true` | Requis lorsque `enable_redis = true` sans `redis_host` explicite — la VM NFS co-héberge Redis. N'est pas utilisé pour le stockage de fichiers applicatifs de Plane. |
| `nfs_mount_path` | `/mnt/nfs` | Uniquement pertinent si vous montez NFS dans un autre but ; Plane lui-même n'y lit ni n'y écrit. |

### Groupe 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `storage_buckets` | un seau suffixé par `storage` | Créé automatiquement pour les fichiers importés ; utilisé lorsque `enable_file_uploads = true`. |
| `enable_file_uploads` | `false` | Crée un compte de service et une clé de stockage qui n'expire pas, limitée à ce seau, afin que les utilisateurs puissent joindre des fichiers et des images. |
| `gcs_volumes` | `[]` | Aucun volume GCS Fuse n'est monté par défaut. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | fixé à `POSTGRES_15` par `Plane_Common` | Non sélectionnable par l'utilisateur ; `database_type` sur ce module est une variable de socle mise en miroir et inerte. |
| `db_name` | `plane_db` | Nom de la base de données, transmis à `Plane_Common` puis au Socle. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `plane_user` | Utilisateur de la base de données applicative ; mot de passe généré automatiquement dans Secret Manager. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Activé par défaut (contrairement à la plupart des modules) ; prend effet dès que `application_domains` est renseigné. |
| `application_domains` | `[]` | Noms d'hôtes personnalisés + certificat géré. |
| `reserve_static_ip` | `true` | IP externe stable d'un redéploiement à l'autre. |
| `network_tags` | `["nfsserver"]` | Requis pour la connectivité NFS/VM-Redis — ne pas supprimer. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises (tags) de ses machines. |

### Groupe 21 — Cache Redis {#group-21--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `true` | Requis pour la file d'attente de tâches Celery et le cache de Plane ; ne peut pas être désactivé de manière effective (l'entrypoint construit toujours un `REDIS_URL`). |
| `redis_host` | `""` | Laisser vide pour utiliser la VM NFS/Redis partagée. |
| `redis_port` | `6379` | Port Redis standard. |

{/* TODO: verify — the Redis variables above and the Cloud Armor variables
(enable_cloud_armor, admin_ip_ranges, cloud_armor_policy_name, enable_cdn)
both carry UIMeta group=21 with overlapping order numbers in
Plane_GKE/variables.tf; this looks like an unresolved group-numbering
collision rather than an intentional shared group. */}

Toutes les autres entrées suivent le comportement standard d'[App_GKE](App_GKE.md).

**Clés après une restauration.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (la sortie `data_key_secrets` le nomme) — `SECRET_KEY` : les paramètres d'instance que Plane conserve chiffrés (mot de passe de messagerie, clés des fournisseurs de connexion et des modèles d'IA). Elle ne se trouve pas dans une sauvegarde. Chaque sauvegarde consigne une empreinte (fingerprint) de celle-ci, et une restauration dans un site doté d'une autre clé s'arrête avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez des copies de vos sauvegardes (`gcloud secrets versions access latest --secret=NAME`) et fournissez-la au site dans lequel vous restaurez lors de son premier déploiement : `restore_data_keys = { SECRET_KEY = "..." }`. Une clé n'est créée que lorsque le secret du site est généré ; sur un site existant, le paramètre ne modifie rien. Détails : le guide App_GKE, « Clés après une restauration ».

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen
le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIPs pour les services spécifiques à l'environnement. |
| `service_external_ip` | IP externe du LoadBalancer (quand une IP statique est réservée). |
| `web_url` | URL de l'interface web de Plane — IP externe du LoadBalancer si disponible, sinon l'URL interne du cluster. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe de `admin@example.com`. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut de la surveillance et canaux. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`, `migrate`) et (optionnels) d'import. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> par le biais du moteur de socle [App_GKE](App_GKE.md), qui valide
> les valeurs *et les combinaisons* au moment du plan — un `StatefulSet` forcé en même
> temps qu'un paramètre sans état, IAP sans identités autorisées,
> `quota_memory_*` fournis sous forme d'entiers bruts, un
> `container_port`/`backup_retention_days` hors plage. Une configuration non valide provoque l'échec
> du **plan** avec une erreur claire et explicite avant la création de la moindre ressource, de sorte que
> la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment du apply ou à l'exécution.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| Présence de RabbitMQ | Ne jamais supprimer le service additionnel `mq` | Critique | Le `start.sh` de Plane refuse de démarrer avec un `AMQP_URL` vide ; toute l'application entre dans une boucle de plantage (crash-loop). |
| `enable_redis` | `true` | Critique | Le backend de cache / file d'attente Celery de Plane n'a aucune connexion sans URL Redis — les workers, beat et le cache échouent. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `SECRET_KEY` / `LIVE_SERVER_SECRET_KEY` (générés automatiquement) | Ne jamais modifier | Critique | Les modifier après le premier démarrage invalide les sessions signées et les jetons d'authentification du serveur actif. |
| `enable_file_uploads` | `true` si des utilisateurs joignent des fichiers | Moyen | Désactivé : les pièces jointes et les images sont refusées, le reste de Plane fonctionne. Activé : une clé de stockage qui n'expire pas est créée ; protégez Secret Manager et le state. |
| Stockage RabbitMQ | Attacher un PVC/NFS si la durabilité importe | Élevé | Le service `mq` par défaut utilise le stockage éphémère du pod ; un redémarrage de pod ou une préemption de nœud supprime les jobs Celery en file d'attente. |
| `max_instance_count` | `1` (par défaut) | Moyen | Comme beat s'exécute à l'intérieur de chaque pod, avec plus d'un pod, chaque tâche périodique s'exécute une fois par pod. N'augmentez cette valeur que si vous l'acceptez. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité à la base de données sur GKE ; le désactiver rompt la composition `DATABASE_URL`. |
| `network_tags` | Conserver `nfsserver` | Élevé | Le supprimer rompt la connectivité vers la machine virtuelle NFS/Redis, faisant basculer silencieusement Redis vers un hôte inaccessible. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `quota_memory_requests` / `_limits` | Unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont traités comme des octets et bloquent toute planification de pods dans l'espace de noms. |
| `reserve_static_ip` | `true` | Moyen | Sans cela, l'IP externe peut changer lors des redéploiements, ce qui rompt le DNS et `WEB_URL`/`DOMAIN_NAME`. |
| `backup_retention_days` | `7` (augmenter pour la prod) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload
Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Plane partagée
avec la variante Cloud Run (configuration de l'image tout-en-un, secrets, identifiants
RabbitMQ, stockage) est décrite dans
**[Plane_Common](Plane_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Plane sur GKE Autopilot](../labs/Plane_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Plane sur Google Cloud Run](Plane_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Plane Common — Configuration d'application partagée](Plane_Common.md) — la configuration partagée par les deux cibles de déploiement.
