---
title: "Miniflux sur GKE Autopilot"
description: "Référence de configuration pour déployer Miniflux sur GKE Autopilot avec le module RAD — variables, architecture, mise en réseau et opérations."
---

<!-- translated-from: docs/modules/Miniflux_GKE.md @ 2ea88681 sha256:89e4eba56214 -->

# Miniflux sur GKE Autopilot {#miniflux-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Miniflux_GKE.png" alt="Miniflux on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Miniflux est un lecteur de flux RSS/Atom minimaliste et auto-hébergé — un unique binaire Go statique qui stocke tout son état dans PostgreSQL. Ce module déploie Miniflux sur **GKE Autopilot** par-dessus le socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Miniflux et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, référez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Miniflux sur RAD et comment cela se compare {#what-miniflux-costs-on-rad-and-how-that-compares}

**Exécuter Miniflux dans votre propre projet GCP coûte environ 136,37 $/mois en frais Google Cloud ; les frais de module RAD correspondent à un montant unique de 175 crédits (ou 157,5 crédits dans un projet géré par RAD), couvrant l'installation et le support — et non la facture cloud courante, que Google vous facture directement sur votre propre projet ou que RAD facture à l'heure en crédits dans un projet géré par RAD.**
Ou consultez le guide Cloud Run pour connaître l'autre cible de déploiement ; dans tous les cas, si vous déployez dans un projet géré par RAD, vous pouvez suspendre l'ensemble gratuitement lorsque vous ne l'utilisez pas — voir [Suspension gratuite](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 175 crédits, une seule fois | 157,5 crédits, une seule fois (10 % de moins) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (calendrier UTC) offertes puis 2 crédits chacune, et rien à payer pour la suppression ou un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | ~136,37 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~135 crédits/jour, facturés à l'heure par RAD au tarif public majoré d'une marge |

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 2 vCPU / 4 Go | 79,35 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et mise en réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion du cluster GKE | Partagés entre toutes les applications GKE du projet ; 0 $ s'il s'agit de votre unique cluster, sinon environ 73 $ |
| **Total** | **136,37 $** |

### Comment cela se compare {#how-it-compares}

- L'instance officielle hébergée du projet coûte **15 $/an** (environ 1,25 $/mois) (source : https://miniflux.app/#pricing), gérée par le projet lui-même sans infrastructure à exploiter — la comparaison pertinente ici porte moins sur l'affichage du prix que sur votre choix entre le cloud de l'éditeur ou votre propre projet GCP géré par RAD.
- L'exécuter vous-même sur un VPS nu reste l'option financière la moins chère — un Hetzner CPX22 (2 vCPU / 4 Go) coûte environ **24 $/mois**, un Droplet DigitalOcean à 2 vCPU / 4 Go coûte également **24 $/mois**, et une instance Compute Engine e2-standard-2 (2 vCPU / 8 Go) sur GCP coûte environ **49 $/mois** — auxquels s'ajoute le temps passé par l'administrateur pour les sauvegardes, les correctifs de sécurité et les mises à niveau, pris en charge par Cloud SQL, Secret Manager et la surveillance gérés par RAD. Le prix de RAD ne vise toutefois jamais à concurrencer un VPS, mais à remplacer le temps d'administration qu'un VPS exige toujours.
- Quoi qu'il en soit, il s'agit d'un lecteur de flux monutilisateur, de sorte que le coût de fonctionnement ci-dessus est ce qui pèse réellement sur la facture, et non les frais de module — et ce coût de fonctionnement est précisément celui que vous pouvez suspendre (voir ci-dessous).

### Suspension gratuite : supprimez un projet géré par RAD, restaurez-le quand vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

**C'est l'argument phare pour un projet géré par RAD.** La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — conformément à la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne détruit pas un à un Cloud SQL, une machine virtuelle ou une ressource de calcul : l'ensemble du projet s'arrête simplement et rien n'est facturé pendant son inactivité, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; par conséquent, on ne peut pas compter sur la restauration comme moyen fiable de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir réalisé les sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à lancer un apply (Update) sur chaque déploiement pour confirmer le retour de l'ensemble. Étant donné qu'aucune ressource n'a été individuellement détruite, cet apply (Update) retrouve les mêmes ressources déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un apply (Update) ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Conditions requises : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est assimilée à la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours atteindre le seuil plancher du palier (100 crédits pour le palier bac à sable [sandbox] utilisé pour la plupart des études et démos). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

**Une lacune réelle :** les sauvegardes nocturnes sont écrites dans un seau (bucket) à l'intérieur du projet, et ce seau ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé l'application et souhaitez conserver ce travail, copiez une sauvegarde vers l'extérieur (sur Google Drive ou dans un seau hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement lorsque vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet (ou une fois la période de restauration de 30 jours dépassée), l'alternative consiste à supprimer purement et simplement Miniflux et à le redéployer ultérieurement. Un redéploiement refacture les frais de module — 175 crédits (les builds sont inclus).

La suppression ne fait faire des économies que si Miniflux devait par ailleurs rester inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son coût de fonctionnement quotidien — par rapport au total en propre mentionné ci-dessus, cela représente environ 4 jours ou plus. La majeure partie du coût de fonctionnement provient généralement de la base de données ; elle ne s'arrête que lorsque plus rien d'autre dans le projet ne l'utilise, de sorte que supprimer cette application alors qu'une autre partage le projet n'économise que la part de calcul propre à cette application.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un seau à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde vers l'extérieur avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application et ses données. Soit le formateur finance chaque emplacement, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille s'épuise, la facturation se met en pause et les données sont conservées, de sorte que personne ne reçoit de facture inattendue. À la fin, le partenaire remet le projet et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou mobile money.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les frais propres à RAD et les estimations de crédits journaliers ; https://cloud.google.com/resource-manager/docs/delete-restore-projects pour les mécanismes de suspension et de restauration ; https://miniflux.app/#pricing pour le prix du concurrent cité.

## 1. Vue d'ensemble {#1-overview}

Miniflux s'exécute sous la forme d'une charge de travail web Go à conteneur unique. Le déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Binaire Go unique dans un Deployment, mis à l'échelle horizontalement entre `min`/`max` répliques |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — Miniflux stocke **tout** son état ici ; aucun moteur MySQL ou autre |
| Stockage d'objets | Cloud Storage (aucun) | Miniflux n'a pas besoin de seau ; un montage NFS Filestore optionnel est disponible mais inutilisé par défaut |
| Cache & file d'attente | Aucun | Miniflux n'a aucune dépendance Redis et aucun worker séparé |
| Secrets | Secret Manager | `ADMIN_PASSWORD` généré automatiquement (propriétaire initial) ; mot de passe de la base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe avec affinité de session `ClientIP`, domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est figé par la couche applicative partagée ; sélectionner tout autre moteur provoque l'échec du démarrage.
- **Le pollueur de flux s'exécute au sein du processus.** Miniflux n'a pas de worker séparé — le même pod dessert l'interface utilisateur et rafraîchit les flux sur `POLLING_FREQUENCY`. Conservez au moins une réplique en cours d'exécution pour que le polling continue (GKE ne réduit pas à zéro).
- **Le propriétaire initial est initialisé (seeded), non enregistré en libre-service.** `CREATE_ADMIN = 1` initialise le compte `admin` à partir du secret `ADMIN_PASSWORD` au premier démarrage ; l'inscription en libre-service reste désactivée. Récupérez le mot de passe dans Secret Manager pour vous connecter.
- **Les migrations de schéma s'exécutent au démarrage** (`RUN_MIGRATIONS = 1`) — il n'y a pas de job de migration séparé, de sorte que la mise à niveau de la version applique automatiquement les modifications de schéma.
- **Pas de Redis.** `enable_redis = false` — Miniflux conserve chaque flux, entrée et session dans PostgreSQL. Laissez-le désactivé. En l'absence de file d'attente partagée, l'exécution de répliques multiples se contente de répartir la charge des requêtes (chacune effectuant son polling de manière indépendante).
- **L'affinité de session est fixée à `ClientIP`.** Permet de lier un client à un pod unique pour une session d'interface utilisateur cohérente.
- **`DATABASE_URL` est composé à l'exécution** par le point d'entrée du conteneur (format clé/valeur libpq), en se ramifiant sur la boucle locale (loopback) du proxy d'authentification GKE (`127.0.0.1`, `sslmode=disable`) afin que la même image fonctionne sur Cloud Run et GKE.

---

## 2. Services Google Cloud et exploration {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté 
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Miniflux {#a-gke-autopilot--the-miniflux-workload}

Les pods Miniflux s'exécutent sous forme de Deployment sur Autopilot en écoutant sur le port **8080**, facturés selon le CPU et la mémoire qu'ils demandent. Le composant Horizontal Pod Autoscaling dimensionne le déploiement entre le nombre minimal et maximal de répliques.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail Miniflux pour afficher les pods, les révisions et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Miniflux stocke **toutes** les données applicatives (flux, entrées, utilisateurs, sessions, catégories) dans une instance Cloud SQL pour PostgreSQL 15 gérée. Les pods y accèdent de manière privée via le conteneur d'accompagnement (sidecar) **Cloud SQL Auth Proxy** sur la boucle locale (`127.0.0.1`) ; aucune adresse IP publique n'est exposée. Lors du premier déploiement, le job `db-init` crée la base de données `miniflux` et le rôle associé, puis installe l'extension `hstore` appartenant au rôle applicatif.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe apparaissent dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Storage / NFS {#c-cloud-storage--nfs}

Miniflux ne nécessite **aucun** stockage d'objets — il conserve tout son état dans PostgreSQL, de sorte qu'aucun seau de données n'est provisionné par la couche applicative. Le montage Cloud Filestore optionnel (`enable_nfs`, sur `/opt/miniflux/storage`) est désactivé par défaut, car Miniflux n'y écrit jamais.

- **Console :** Filestore → Instances (si NFS est activé) ; Cloud Storage → Buckets.
- **CLI :**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK et les montages GCS Fuse.

### D. Secret Manager {#d-secret-manager}

Un secret est généré automatiquement : `ADMIN_PASSWORD` — le mot de passe du propriétaire initial initialisé dans Miniflux au premier démarrage. Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~miniflux"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour l'intégration et la rotation via Secret Store CSI.

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP Cloud Load Balancing externe avec une affinité de session `ClientIP`. Un domaine personnalisé doté d'un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste lors des redéploiements. Lorsqu'un domaine personnalisé est utilisé, configurez `BASE_URL` pour que Miniflux génère des liens absolus corrects.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails sur les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les flux stdout/stderr des pods sont acheminés vers Cloud Logging ; les métriques de GKE et de Cloud SQL vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des règles d'alerte optionnels sont disponibles. Le point d'entrée journalise son mode de connexion `DATABASE_URL` au démarrage — ce qui s'avère utile lors du diagnostic de la connectivité à la base de données.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement applicatif de Miniflux {#3-miniflux-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Le job `db-init` exécute `db-init.sh` à l'aide de `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et crée de manière idempotente la base de données et le rôle `miniflux`, accorde les privilèges, réattribue la propriété du schéma `public` et installe l'extension `hstore` **dont le propriétaire est le rôle applicatif** (afin que la migration de Miniflux `v119`, qui supprime `hstore`, puisse aboutir). Le job effectue ensuite une requête POST vers le point de terminaison `/quitquitquit` du sidecar proxy afin que le pod du job se termine ; il peut être relancé en toute sécurité.
- **Migrations de schéma au démarrage.** Le point d'entrée définit `RUN_MIGRATIONS=1`, de sorte que Miniflux applique ses propres migrations de schéma à chaque démarrage — aucune étape de migration séparée n'est requise. Prévoyez un délai supplémentaire lors du premier démarrage pour la construction initiale du schéma.
- **Initialisation du propriétaire initial.** `CREATE_ADMIN=1` initialise le compte `admin` (`ADMIN_USERNAME`) à partir du secret `ADMIN_PASSWORD`. Cette opération est idempotente — les démarrages ultérieurs consignent le message « user already exists ». Récupérez le mot de passe pour vous connecter :
  ```bash
  gcloud secrets versions access latest \
    --secret=secret-<resource-prefix>-miniflux-admin-password --project "$PROJECT"
  ```
- **Chemin de santé.** Les sondes de démarrage et de vivacité de ce module utilisent par défaut HTTP `/` (la page de connexion, un point de terminaison `200 OK` non authentifié). Miniflux propose également un point de terminaison `200 OK` non authentifié sur `/healthcheck` si vous préférez un chemin de sonde dédié. Ne pointez pas les sondes vers des pages authentifiées.
- **Le pollueur de flux s'exécute au sein du processus.** Les flux sont rafraîchis sur `POLLING_FREQUENCY` à l'intérieur de chaque pod. Conservez `min_instance_count >= 1` pour que le polling s'exécute ; des répliques supplémentaires effectuent chacune leur polling de manière indépendante (il n'y a pas de file d'attente partagée pour les coordonner).
- **`BASE_URL` pilote les liens absolus.** Sa valeur par défaut est l'URL de service interne injectée ; définissez-la explicitement (via `environment_variables`) sur le LoadBalancer externe ou l'URL du domaine personnalisé une fois l'adresse connue.
- **Inspecter le job db-init et les pods :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour Miniflux sont listés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses électroniques disposant d'un accès au projet et recevant les alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts et de la propriété. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `miniflux` | Nom de base pour les ressources. Ne le modifiez pas après le premier déploiement. |
| `application_version` | `latest` | Version (release) de Miniflux à exécuter, sous la forme d'un tag exact de son image. `latest` désigne la version testée `2.3.7`, afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `min_instance_count` | `1` | Nombre minimal de répliques ; maintenez à 1 pour que le pollueur de flux continue de s'exécuter. |
| `max_instance_count` | `5` | Nombre maximal de répliques. Miniflux n'a pas de file d'attente partagée — les pods supplémentaires se contentent de partager la charge des requêtes. |
| `container_port` | `8080` | Miniflux écoute sur le port 8080. |
| `timeout_seconds` | `300` | Durée maximale des requêtes (0 à 3600 secondes). |
| `enable_cloudsql_volume` | `true` | Conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy pour la connectivité (requis sur GKE). |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image Miniflux dans Artifact Registry avant le déploiement. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires (par ex. `BASE_URL`, `POLLING_FREQUENCY`). Ne définissez pas `DATABASE_URL` (composé à l'exécution). |
| `secret_environment_variables` | `{}` | Table de correspondance (map) de variable d'env vers le nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Back-end GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du Service Kubernetes. |
| `workload_type` | `null` | Résolution automatique vers un Deployment sans état (Miniflux stocke tout son état dans PostgreSQL — aucun StatefulSet requis). |
| `session_affinity` | `ClientIP` | Épingler un client à un pod pour une session d'interface utilisateur cohérente. |
| `container_protocol` | `http1` | HTTP/1.1 standard. |
| `termination_grace_period_seconds` | `60` | Secondes à attendre après SIGTERM avant SIGKILL. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 7 — StatefulSet {#group-7--statefulset}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Laisser désactivé — Miniflux conserve tout son état dans PostgreSQL, aucun PVC par pod n'est donc requis. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 9 — Politiques de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité lors des mises à niveau des nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles lors des interruptions volontaires. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, délai de 60s, période de 15s, 30 échecs | Sonde de démarrage (startup probe). Fenêtre généreuse pour les migrations du premier démarrage. |
| `liveness_probe` | HTTP `/`, délai de 60s, période de 30s | Sonde de vivacité. |
| `uptime_check_config` | désactivé | Test de disponibilité Cloud Monitoring optionnel ; à activer pour la surveillance en production. |
| `alert_policies` | `[]` | Règles d'alerte sur métriques optionnelles. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré (rôle/base de données/`hstore`). |
| `cron_jobs` | `[]` | Kubernetes CronJobs planifiés optionnels. |
| `additional_services` | `[]` | Services d'accompagnement (sidecar) ou d'assistance déployés aux côtés de Miniflux. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 12 — Back-end de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Figé — Miniflux requiert PostgreSQL. |
| `application_database_name` | `miniflux` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `miniflux` | Utilisateur de la base de données applicative. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16 à 64). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Provisionne un montage NFS Filestore sur `/opt/miniflux/storage`. Laisser désactivé — Miniflux stocke son état dans PostgreSQL et n'écrit jamais sur le montage. |
| `nfs_mount_path` | `/opt/miniflux/storage` | Chemin de montage à l'intérieur du conteneur. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 14 — Cloud Storage & Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer les seaux GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Un seau `data` est déclaré par défaut ; étendez la liste si vous en avez besoin de plus. |
| `gcs_volumes` | `[]` | Montages de volumes GCS Fuse via le pilote CSI. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Politique de nettoyage d'Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache Redis et file d'attente {#group-15--redis-cache--queue}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Miniflux n'utilise pas Redis — laissez désactivé. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Inutilisé par Miniflux. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

`backup_schedule`, `backup_retention_days`, `enable_backup_import`, `backup_source`,
`backup_file`, `backup_format` — sauvegarde Cloud SQL automatisée et restauration au déploiement.
Consultez [App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et mise en réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôtes personnalisés + un certificat géré (une passerelle [Gateway] dotée d'une IP statique est provisionnée automatiquement). |
| `application_domains` | `[]` | Noms d'hôtes à desservir (définissez `BASE_URL` pour faire correspondre). |
| `reserve_static_ip` | `true` | IP externe stable d'un redéploiement à l'autre. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google en amont de Miniflux (bloque les clients de jetons Fever/Reader-API). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque l'IAP est activé (sensible). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

> Une personne autorisée à accéder à une application via IAP franchit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

`enable_cloud_armor`, `admin_ip_ranges`, `cloud_armor_policy_name`, `enable_cdn` —
associer une règle WAF / un CDN au back-end de l'Ingress. Consultez [App_GKE](App_GKE.md).

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `enable_audit_logging` — consultez
[App_GKE](App_GKE.md).

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP au sein du cluster. |
| `stage_service_cluster_ips` | Table de correspondance des ClusterIP pour les services spécifiques à l'environnement. |
| `service_external_ip` | Adresse IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Miniflux. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données applicative (`miniflux`). |
| `database_user` | Utilisateur de la base de données applicative (`miniflux`). |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Seaux Cloud Storage créés (un seau `data` par défaut). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration (`db-init`) et d'importation (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails de la CI/CD (dépôt, déclencheur [trigger], registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Statut de la journalisation d'audit et de CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation inhérente au moment du plan (plan-time).** Ce module transmet sa configuration au moteur du socle [App_GKE](App_GKE.md), qui valide les valeurs *et leurs combinaisons* au moment du plan — une charge de travail `Deployment` dotée de `stateful_pvc_enabled = true`, un IAP sans identités autorisées, un environnement d'exécution `gen1` avec des montages NFS/GCS, un `database_type` qui ne correspond pas à une extension activée, des valeurs entières brutes pour `quota_memory_*`. Une configuration non valide provoque l'échec du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Miniflux ne prend en charge que PostgreSQL ; tout autre moteur provoque l'échec du démarrage. |
| `application_database_name` / `application_database_user` | Dééfini une fois (`miniflux`) | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit tous les flux et entrées. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | Activer sans source de sauvegarde valide provoque l'échec du job d'importation. |
| `ADMIN_PASSWORD` (généré automatiquement) | Récupérer depuis Secret Manager | Élevé | C'est le seul identifiant de propriétaire initialisé au premier démarrage ; sans lui, vous ne pouvez pas vous connecter tant que vous ne l'avez pas réinitialisé dans la base de données. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité à PostgreSQL sur GKE ; le désactiver rompt la connexion à la base de données. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; maintenir 1 garantit que le pollueur de flux intégré continue de se rafraîchir. |
| `enable_redis` | `false` | Moyen | Redis est inutilisé ; l'activer gaspille des ressources et ne change rien. |
| `session_affinity` | `ClientIP` | Moyen | Sans affinité, les requêtes d'un client sautent d'un pod à l'autre, perturbant la session de l'interface utilisateur. |
| `startup_probe.path` | `/healthcheck` | Élevé | Pointer la sonde vers une page authentifiée renvoie 401/403 et le pod ne devient jamais Ready. |
| `enable_iap` | désactivé sauf si l'UI doit être filtrée | Moyen | L'IAP place une authentification Google en amont de l'UI/API, bloquant les clients de jetons Fever/Reader-API. |
| `BASE_URL` (env) | LoadBalancer externe / URL du domaine | Moyen | Une URL de base obsolète ou erronée génère des liens absolus cassés et des URLs d'images proxy de flux. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évincer tous les pods simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conservation exigée par la conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Miniflux partagée avec la variante Cloud Run est décrite dans **[Miniflux_Common](Miniflux_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Miniflux sur GKE Autopilot](../labs/Miniflux_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Miniflux sur Google Cloud Run](Miniflux_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Miniflux Common — Configuration d'application partagée](Miniflux_Common.md) — la configuration partagée par les deux cibles de déploiement.
