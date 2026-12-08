---
title: "Plane sur Google Cloud Run"
description: "Référence de configuration pour le déploiement de Plane sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Plane_CloudRun.md @ d8297b62 sha256:46e906f192fc -->

# Plane sur Google Cloud Run {#plane-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Plane_CloudRun.png" alt="Plane sur Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Plane est une plateforme open source de gestion de projet — une alternative à Jira / Linear pour les problèmes, les cycles, les modules et les feuilles de route. Ce module déploie Plane sur **Cloud Run v2** au-dessus de la fondation [App_CloudRun](App_CloudRun.md), qui provisionne et gère l'infrastructure Google Cloud partagée.

Ce guide se concentre sur les services cloud utilisés par Plane et sur la manière de les explorer et de les exploiter à partir de la console Google Cloud et de la ligne de commande. Pour les mécanismes communs à toutes les applications Cloud Run — identité de service, entrée et équilibrage de charge, mise à l'échelle et concurrence, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide de la fondation App_CloudRun](App_CloudRun.md) plutôt que de les répéter ici.

---

## Ce que coûte Plane sur RAD, et comparaison {#what-plane-costs-on-rad-and-how-that-compares}

**L'exécution de Plane dans votre propre projet Google Cloud coûte environ 109,88 $ US/mois en infrastructure, plus des frais de module uniques de 175 crédits RAD** (dimensionnés à 2 vCPU / 4 Gio sur une instance Cloud Run chaude toujours active). RAD facture les frais de module une seule fois, au moment du déploiement — jamais plus lors d'une mise à jour — et les builds sont inclus dans le prix ; l'utilisation de Google Cloud elle-même est facturée à votre propre compte de facturation au prix catalogue de Google. Sur un projet **géré par RAD**, les mêmes ressources sont mesurées à l'heure en crédits au prix catalogue plus la marge de RAD — environ 79 crédits/jour — et les frais de module sont inférieurs de 10 %, soit 157,50 crédits. Voir "Mettez-le en pause gratuitement" ci-dessous pour savoir comment un déploiement Plane géré par RAD peut être arrêté, sans frais d'exécution, jusqu'à ce que vous en ayez à nouveau besoin. (ou voir le [guide GKE](Plane_GKE.md) si vous avez besoin de Kubernetes)

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits (une fois) | 157,50 crédits (une fois) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites, puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : le temps de build est toujours facturé à la minute | Identique |
| Coût d'exécution Google Cloud | ~109,88 $/mois, facturé à votre propre compte de facturation au prix catalogue de Google | ~79 crédits/jour, mesuré à l'heure au prix catalogue + marge de RAD |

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

**Un véritable manque :** les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket a
la suppression logicielle de Cloud Storage explicitement désactivée, de sorte que le bucket de sauvegarde est très
probablement supprimé dès que vous supprimez le projet — même si le projet lui-même est récupérable pendant 30 jours. Si
vous avez personnalisé ce déploiement et que vous souhaitez conserver ce travail, copiez une sauvegarde (vers Google
Drive, ou un bucket en dehors du projet) avant de supprimer. Pour une installation par défaut sans rien
d'irremplaçable, cela n'a pas d'importance.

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
| Stockage d'objets | Cloud Storage | Un bucket `storage` dédié est provisionné — le câblage de téléchargement S3 est un TODO documenté |
| Secrets | Secret Manager | `SECRET_KEY`, `LIVE_SERVER_SECRET_KEY` et le mot de passe de la base de données gérés automatiquement |
| Ingress | URL Cloud Run / Équilibrage de charge Cloud | URL `run.app` par défaut, équilibreur de charge HTTPS externe facultatif + domaine personnalisé |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est le moteur fixe.** Plane est une application Django ; `database_type = "POSTGRES_15"` et aucun autre moteur ne fonctionne.
- **RabbitMQ est obligatoire et s'exécute en tant que sidecar in-pod.** Le `start.sh` de Plane se termine avec un code d'erreur non nul si `AMQP_URL` est vide. AMQP (TCP 5672) est un protocole non-HTTP que le réseau de service à service de Cloud Run ne peut pas transporter, donc le broker partage le pod à `127.0.0.1:5672`. L'état du broker est **éphémère** (la durabilité de la file d'attente est un TODO documenté).
- **Build personnalisé.** Un Dockerfile d'enveloppe mince superpose un point d'entrée de plateforme sur l'image AIO ; le point d'entrée compose les chaînes de connexion `DATABASE_URL` / `REDIS_URL` / `AMQP_URL` que Plane attend des valeurs discrètes `DB_*` / `REDIS_*` / `RABBITMQ_*` que la fondation injecte.
- **`application_version` par défaut à `stable`.** L'image en amont n'a pas de tag `latest` — une entrée `latest` est automatiquement mappée à `stable` au moment du build.
- **Une instance maintenue en vie, CPU sur demande.** `min_instance_count = 1` par défaut, car l'instance exécute également le worker et le beat Celery de Plane — à `0`, elle est récupérée environ 15 minutes après la dernière requête et chaque tâche périodique s'arrête. `cpu_always_allocated = false` (facturation basée sur les requêtes) continue de limiter le CPU de cette instance entre les requêtes, donc définissez `cpu_always_allocated = true` pour un traitement en arrière-plan continu.
- **Deux secrets d'application sont auto-générés** dans Secret Manager : Django `SECRET_KEY` (50 caractères) et `LIVE_SERVER_SECRET_KEY` (40 caractères, authentification de collaboration en temps réel).
- **Un job `db-init` s'exécute à chaque apply** pour créer de manière idempotente la base de données et l'utilisateur Plane ; les migrations de schéma sont exécutées par l'étape `migrator` de l'image AIO au démarrage.
- **Les téléchargements de fichiers sont un TODO.** Plane a besoin d'un point d'extrémité compatible S3 ; le bucket GCS `storage` existe mais les clés HMAC d'interopérabilité GCS S3 ne sont pas encore câblées. Les problèmes, projets et cycles fonctionnent sans cela — les pièces jointes et les avatars ne fonctionnent pas.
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
  gcloud sql connect <instance-name> --user=<db-user> --project "$PROJECT"
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent dans les [Sorties](#5-outputs). Voir [App_CloudRun](App_CloudRun.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Redis (backend Celery et cache) {#c-redis-celery-backend-and-cache}

Redis prend en charge le cache de Plane et le magasin de résultats Celery. Lorsqu'aucun `redis_host` externe n'est configuré, la VM du serveur NFS co-héberge Redis et son IP est résolue au moment de l'exécution (le point d'entrée substitue l'espace réservé `$(NFS_SERVER_IP)` avant de composer `REDIS_URL`).

- **Console :** Memorystore → Redis (si vous utilisez une instance gérée) ; Compute Engine → Instances de VM (VM NFS/Redis).
- **CLI :**
  ```bash
  redis-cli -h <redis-host> ping
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50 | grep "Composed REDIS_URL"
  ```

### D. Cloud Storage {#d-cloud-storage}

Un bucket `storage` dédié (`gcs-<service-name>-storage`) est provisionné pour les téléchargements de fichiers Plane. **Le câblage de téléchargement est un TODO** : Plane nécessite un point d'extrémité compatible S3, et bien que `AWS_S3_ENDPOINT_URL` pointe vers `https://storage.googleapis.com`, les **clés HMAC d'interopérabilité S3 de GCS ne sont pas provisionnées** — fournissez `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` via `environment_variables` (ou utilisez un bucket S3 externe) pour activer les pièces jointes.

- **Console :** Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~plane"
  gcloud storage ls gs://<storage-bucket>/
  ```

### E. Secret Manager {#e-secret-manager}

Trois secrets sont gérés automatiquement : le `SECRET_KEY` de Django, le `LIVE_SERVER_SECRET_KEY` (authentification de collaboration en temps réel) et le mot de passe Cloud SQL. Tous sont injectés au moment de l'exécution ; le texte en clair n'apparaît jamais dans la configuration.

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
- **Les migrations s'exécutent au démarrage, pas dans un job d'initialisation.** Le supervisord de l'image AIO exécute un programme `migrator` (`manage.py migrate`) avant le démarrage de l'API et des frontends. La sonde de démarrage autorise jusqu'à ~5 minutes (30 s de délai initial + 30 × 10 s d'échecs) pour un premier démarrage à froid.
- **Les URL de connexion sont composées par le point d'entrée.** Le point d'entrée de la plateforme construit `DATABASE_URL` (IP privée TCP, `sslmode=require` ; bouclage avec `sslmode=disable` sur GKE), `REDIS_URL` (résolvant `$(NFS_SERVER_IP)`), et `AMQP_URL` (à partir de l'hôte injecté du sidecar), puis exécute le `/app/start.sh` intégré de Plane. Recherchez les lignes de journal `Composed DATABASE_URL / REDIS_URL / AMQP_URL` lors du débogage.
- **RabbitMQ est obligatoire.** Le `start.sh` de Plane valide `AMQP_URL` et se termine s'il est vide. L'état du broker du sidecar est éphémère — les tâches Celery en file d'attente sont perdues lors du recyclage de l'instance (durcissement documenté TODO).
- **Configuration initiale — Mode Dieu.** Ouvrez `<web_url>/god-mode/` pour créer l'administrateur de l'instance et configurer l'instance (le point d'entrée corrige le Caddyfile interne avec une redirection 308 de `/god-mode` vers `/god-mode/`, contournant un problème de nom de base SPA Remix). Ensuite, inscrivez-vous à l'URL racine et créez votre premier espace de travail.
- **Les téléchargements de fichiers échouent tant que le stockage S3 n'est pas câblé.** Tout le reste (problèmes, projets, cycles, modules) fonctionne ; les pièces jointes et les avatars nécessitent de véritables identifiants S3 (voir §2D).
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
| `application_version` | `stable` | Tag de l'image AIO. L'image en amont n'a pas de tag `latest` — `latest` est mappé à `stable` au moment du build. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `cpu_limit` | `2000m` | L'image AIO exécute de nombreux processus (api, workers, frontends, Caddy) ; 2 vCPU minimum. |
| `memory_limit` | `4Gi` | 4 Gio recommandés — augmenter si le migrator ou le worker manque de mémoire. |
| `cpu_always_allocated` | `false` | Facturation basée sur les requêtes : le CPU est limité entre les requêtes, de sorte que les notifications Celery, les webhooks et les exportations peuvent prendre du retard ; définissez `true` pour un traitement en arrière-plan continu. |
| `min_instance_count` | `1` | Gardez `1` : l'instance héberge le worker et le beat Celery, donc à `0` les tâches périodiques s'arrêtent une fois qu'elle est récupérée. |
| `max_instance_count` | `3` | Plafond de coût. |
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
| `environment_variables` | `{}` | Remplace ou étend l'environnement de Plane. Utilisez ceci pour fournir de véritables identifiants S3 (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME`, `AWS_S3_ENDPOINT_URL`) une fois le stockage d'objets câblé. |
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
| `db_name` | `plane_db` | Nom de la base de données. Immuable après le premier déploiement. |
| `db_user` | `plane_user` | Utilisateur de l'application. Immuable après le premier déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_CloudRun.

### Groupe 13 — Jobs et tâches planifiées {#group-13--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laissez vide pour utiliser le job `db-init` intégré (`postgres:15-alpine`). Les migrations de schéma sont gérées par le propre migrator de l'image AIO au démarrage. |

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
| `db_name` / `db_user` | défini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| Sidecar RabbitMQ | laisser câblé | Critique | Le `start.sh` de Plane se termine si `AMQP_URL` est vide — le broker est obligatoire, et il doit être in-pod (Cloud Run ne peut pas router AMQP entre les services). |
| `container_port` | `80` | Critique | Le conteneur AIO n'expose que le proxy Caddy interne sur :80 ; tout autre port échoue toutes les sondes. |
| `application_version` | `stable` ou un vrai tag | Élevé | L'image en amont n'a pas de tag `latest` ; le module mappe `latest`→`stable`, mais un tag explicite invalide renvoie une erreur 404 au build (MANIFEST_UNKNOWN). |
| `enable_redis` | `true` | Élevé | Sans Redis, Celery et le cache n'ont pas de backend ; les workers ne démarrent pas. |
| `enable_nfs` | `true` (quand `redis_host` vide) | Élevé | Le Redis par défaut réside sur la VM NFS ; la désactivation de NFS sans `redis_host` externe laisse Plane sans point d'extrémité Redis. |
| Fenêtre d'échec `startup_probe` | ≥ 30 × 10 s | Élevé | Le migrator au premier démarrage peut prendre des minutes ; une sonde trop serrée tue l'instance en pleine migration. |
| `cpu_always_allocated` / `min_instance_count` | `true` / `1` pour les équipes critiques en matière de notifications | Moyen | Sous les valeurs par défaut (`false` / `1`), le CPU de l'instance est limité entre les requêtes, de sorte que les notifications/webhooks/exportations Celery peuvent prendre du retard. |
| Stockage d'objets (`AWS_*`) | de vrais identifiants S3 avant de compter sur les téléchargements | Moyen | Les téléchargements de fichiers (pièces jointes, avatars) échouent tant que les clés HMAC ou un point d'extrémité S3 externe ne sont pas fournis — le reste de Plane fonctionne. |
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
