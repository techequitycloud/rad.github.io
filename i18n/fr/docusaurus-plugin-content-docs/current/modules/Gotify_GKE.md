---
title: "Gotify on GKE Autopilot"
description: "Référence de configuration pour le déploiement de Gotify sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Gotify_GKE.md @ 3ab7d334 sha256:1d6ef8c72495 -->

# Gotify on GKE Autopilot {#gotify-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gotify_GKE.png" alt="Gotify sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gotify est un serveur open-source (sous licence MIT) auto-hébergé permettant d'envoyer et de recevoir
des notifications push en temps réel. Les applications publient des messages via une API REST simple
et les clients les reçoivent instantanément via des flux WebSocket. Ce module déploie Gotify sur
**GKE Autopilot** en s'appuyant sur le socle [App_GKE](App_GKE.md), qui provisionne et
gère l'infrastructure Google Cloud et Kubernetes partagée.

Ce guide se concentre sur les services cloud utilisés par Gotify et sur la manière de les explorer
et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à
toutes les applications GKE — Workload Identity, entrée (ingress), mise à l'échelle automatique, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —
consultez le [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Gotify sur RAD, et comparaison {#what-gotify-costs-on-rad-and-how-that-compares}

**L'exécution de Gotify sur un pod GKE Autopilot dans votre propre projet Google Cloud coûte environ 91,31 $/mois en frais Google Cloud**, en plus d'un frais de module RAD unique de 75 crédits facturé une fois au moment du déploiement. Le job de Gotify est petit — accepter un webhook, le diffuser via WebSocket — mais ce déploiement nécessite toujours une base de données et un serveur de fichiers derrière lui, ce qui représente la majeure partie des 91,31 $ ci-dessus. Dans un projet géré par RAD, les frais de module tombent à 67,5 crédits (10 % de moins) et le coût d'exécution est mesuré à l'heure en crédits au lieu d'être facturé directement par Google — voir [Mettez-le en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous pour le seul avantage géré par RAD qu'un VPS auto-hébergé ne peut égaler — ou voir le [guide Cloud Run](Gotify_CloudRun.md) pour l'option à moindre coût.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 91,31 $/mois, facturé par Google au prix catalogue | ~116 crédits/jour, mesuré au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ |
| Cloud NAT et réseau | 5,00 $ |
| Cloud Storage (modules complémentaires, sauvegardes) | 1,00 $ |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 $ |
| **Total** | **91,31 $** |

*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comparaison {#how-it-compares}

- Une comparaison auto-gérée : Hetzner CPX22 (2 vCPU/4 Go) coûte environ 24 $/mois, un Droplet DigitalOcean 2 vCPU/4 Go coûte le même prix de 24 $/mois, et un GCP Compute Engine e2-standard-2 (2 vCPU/8 Go) coûte environ 49 $/mois — n'importe lequel de ces services est suffisant pour exécuter Gotify et sa base de données Postgres ensemble dans Docker Compose sur une seule machine, à un prix affiché inférieur à celui de la pile gérée de RAD.
- Ce que ce prix n'inclut pas : les sauvegardes, les correctifs de sécurité, le renouvellement TLS et les alertes de disque plein à 2h du matin, tout ce que Cloud SQL, Secret Manager et la surveillance gérés par RAD absorbent pour vous.
- Gotify n'a pas de version SaaS hébergée officielle — il n'est livré qu'en tant que logiciel auto-hébergé, donc le choix est vraiment "gérer un VPS vous-même" ou "laisser RAD gérer la même pile", et non RAD contre un abonnement.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et cela ne coûte rien tant qu'il est en pause.
Supprimer un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer
directement le projet — conformément à la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression d'un seul module, cela ne détruit **pas** Cloud SQL, une machine virtuelle ou la ressource de calcul une par une : l'ensemble du projet s'arrête tout simplement, et rien n'est facturé pendant cette période d'attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres backups.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration ; il ne faut donc pas compter sur la restauration comme méthode infaillible pour récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les backups appropriés des données et de la configuration de l'application, et de les avoir stockés en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces backups.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de rattaché son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout est revenu en place. Comme rien n'a été détruit individuellement, cet Update détecte les mêmes ressources déjà présentes : il s'agit d'une vérification et non d'une reconstruction, et un Update ne facture plus jamais les frais de module. Les updates sont inclus dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit.

Ce que cela implique : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer vous-même la restauration dans les 30 jours — après quoi Google supprime définitivement le projet — et la restauration est traitée de la même manière que la création d'un nouveau projet. Par conséquent, le solde de vos crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox, adapté à la plupart des études et démos, conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une véritable lacune : les backups nocturnes sont écrits dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce de Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois que vous supprimez le projet, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Gotify et souhaitez conserver ce travail, copiez un backup hors du projet (sur Google Drive ou dans un bucket externe) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime les ressources définitivement, et ramener Gotify signifie redéployer à partir de zéro. Cela coûte 75 crédits (les frais de module ; les builds sont inclus).

La suppression ne permet d'économiser de l'argent que si Gotify reste inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — pour Gotify, c'est environ 3 jours ou plus. La majeure partie de ce coût d'exécution est généralement la base de données (et, lorsque ce module en utilise un, la VM de serveur de fichiers partagé ou le cluster GKE) — ceux-ci ne s'arrêtent que lorsque rien d'autre dans le projet ne les utilise, donc la suppression de cette application pendant que quelque chose d'autre partage le projet n'économise que sa propre part de calcul.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

Gotify s'exécute en tant que charge de travail web Go sous forme de binaire unique. Le déploiement associe un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods Go, 1 vCPU / 512 MiB de requête par défaut ; réplica unique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Obligatoire — ce module n'utilise jamais le SQLite intégré de Gotify |
| Secrets | Secret Manager | Mot de passe administrateur généré automatiquement (`GOTIFY_DEFAULTUSER_PASS`) ; mot de passe de la base de données |
| Build de conteneur | Cloud Build + Artifact Registry | Encapsule `ghcr.io/gotify/server` avec un point d'entrée de mise en correspondance de base de données |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître dès le départ :**

- **PostgreSQL est obligatoire.** `database_type = "POSTGRES"` est la valeur par défaut du module ; le mode SQLite de Gotify n'est pas utilisé.
- **Le conteneur écoute sur le port 80.** `container_port = 80` et le point d'entrée définit `GOTIFY_SERVER_PORT = 80`.
- **Un réplica unique est la valeur par défaut sûre.** `min = max = 1`. Le bus de messages de Gotify est interne au processus, de sorte qu'un flux client ne reçoit que les messages délivrés au pod auquel il est connecté. Un passage à l'échelle au-delà d'un seul réplica sans couche de diffusion externe (fan-out) entraîne la perte de messages pour certains abonnés.
- **Un StatefulSet avec un PVC bloc à `/app/data`.** Les messages résident dans PostgreSQL, mais les images d'application et les plugins téléchargés sont écrits dans `/app/data`, de sorte que `stateful_pvc_enabled = true` (par défaut) y monte un PVC par pod et que la charge de travail se résout en un StatefulSet. Le PVC utilise la classe de stockage `rad-hdd-rwo` (HDD) — quelques petites images ne nécessitent pas de quota SSD. `rad-hdd-rwo` est une classe créée par le socle (`pd-standard`) ; la propre classe de GKE `standard` n'est pas utilisée, car un disque créé avec celle-ci ne peut pas faire l'objet d'un instantané (snapshot) et ne bénéficie donc d'aucune sauvegarde.
- **La sauvegarde contient la base de données et le disque `/app/data`.** Un site doté d'une base de données SQL et de son propre disque possède un unique planning, le CronJob `SERVICE-files-export` : il sauvegarde d'abord la base de données (`backups/backup-TIME.tar.gz`), puis prend un instantané du disque et l'archive sous le même nom (`disk-backups/backup-TIME.tar.gz`). Le CronJob `SERVICE-db-export` est conservé, suspendu. Une restauration nécessite les deux archives dans le bucket de sauvegardes du nouveau site ; un objet vide `disk-backups/backup-TIME.none` lui permet de continuer sans le disque. Voir [App_GKE](App_GKE.md), Groupe 17. Le binôme a été éprouvé sur Vaultwarden ; l'exécution d'un nouveau site Gotify n'est pas décrite ici.
- **Un site créé avant le changement de classe conserve son disque `standard`.** La classe d'un disque ne peut pas être modifiée et le module ignore ce paramètre sur un site existant. Sur un tel site, la sauvegarde de la base de données est effectuée et peut être restaurée, l'exécution s'arrête en échec avec la mention « THE DISK IS NOT IN IT », et les images et plugins présents dans `/app/data` ne sont inclus dans aucune sauvegarde. Observé sur un site Gotify doté d'un disque `standard` : job de sauvegarde de la base de données en 45 s, instantané refusé immédiatement, exécution en échec (« Failed ») avec cette phrase, archive de la base de données présente dans le bucket et lisible. La solution pour le disque consiste à créer un nouveau site.
- **Le mot de passe administrateur est généré automatiquement** et stocké dans Secret Manager, injecté sous la forme `GOTIFY_DEFAULTUSER_PASS`. L'administrateur initial (`admin`) est créé uniquement lors de la première initialisation de la base de données.
- **Pas de stockage d'objets ni de NFS** (`storage_buckets = []`, `enable_nfs = false`) — le PVC héberge le stockage local des images et plugins.
- **L'image fait l'objet d'un build personnalisé.** `container_image_source = "custom"` encapsule `ghcr.io/gotify/server` et fait correspondre les variables de la plateforme `DB_*` à la configuration `GOTIFY_DATABASE_*` (GORM) de Gotify ; sur GKE, `DB_HOST` correspond à `127.0.0.1` via le sidecar cloud-sql-proxy. `latest` épingle la version sur la base `2.9.1`.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont signalés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Gotify {#a-gke-autopilot--the-gotify-workload}

Les pods Gotify sont planifiés sur Autopilot, qui facture le CPU et la mémoire effectivement demandés par les pods. Le module conserve un unique réplica afin que le bus de messages en mémoire distribue les messages à tous les clients connectés.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Gotify pour les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment l'Autopilot, la mise à l'échelle et le type de charge de travail sont gérés.

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Gotify stocke toutes les données de l'application (messages, applications, clients, utilisateurs) dans une instance gérée Cloud SQL for PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** (boucle locale [loopback] `127.0.0.1`) ; aucune adresse IP publique n'est exposée. Lors du premier apply, un job d'initialisation crée la base de données de l'application et le rôle associé ; Gotify applique ensuite son propre schéma via la migration automatique de GORM au premier démarrage.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs (flags) et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe se trouvent tous dans la section [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour le modèle de connexion, les sauvegardes et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Le mot de passe administrateur (`GOTIFY_DEFAULTUSER_PASS`) est généré automatiquement et stocké
dans Secret Manager, matérialisé dans l'espace de noms via le pilote CSI du Secret Store.
Le mot de passe de la base de données est géré séparément par le socle.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gotify"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour l'intégration CSI et la rotation.

### D. Build de conteneur et Artifact Registry {#d-container-build--artifact-registry}

L'image personnalisée encapsule `ghcr.io/gotify/server` avec un point d'entrée de mappage de base de données. Cloud
Build la construit et la pousse vers Artifact Registry ; `enable_image_mirroring = true`
met en miroir la base amont dans Artifact Registry pour éviter les limites de débit du registre.

- **Console :** Cloud Build → Historique ; Artifact Registry → Dépôts.
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts repositories list --project "$PROJECT"
  ```

### E. Réseau et ingress {#e-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée pour que l'adresse persiste lors des redéploiements.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour plus de détails sur les domaines personnalisés, Cloud CDN et les adresses IP statiques.

### F. Cloud Logging et Monitoring {#f-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les métriques GKE et Cloud SQL sont acheminées vers Cloud
Monitoring, avec un test de disponibilité sur `/health` et des stratégies d'alerte facultatives.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Gotify {#3-gotify-application-behaviour}

- **Configuration de la base de données au premier déploiement.** Un job d'initialisation exécute `create-db-and-user.sh`
  en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et
  crée de manière idempotente la base de données et le rôle de l'application et accorde les privilèges. Le
  job peut être réexécuté en toute sécurité.
- **Schéma via l'auto-migration GORM.** Gotify crée et migre ses propres tables à chaque démarrage — il n'y a pas de job de migration séparé. La mise à niveau de la version de l'application applique automatiquement les modifications de schéma.
- **Le compte administrateur est amorcé une seule fois.** `GOTIFY_DEFAULTUSER_NAME = admin` et
  le secret `GOTIFY_DEFAULTUSER_PASS` créent l'administrateur initial lors de la première
  initialisation de la base de données uniquement. Récupérez le mot de passe de Secret Manager et changez-le
  après la première connexion.
- **L'envoi et la réception sont authentifiés par jeton.** Après vous être connecté, créez une
  *application* (qui génère un jeton d'application) pour envoyer des messages via
  `POST /message?token=<apptoken>`, et utilisez un jeton *client* pour vous abonner via le
  WebSocket à `/stream?token=<clienttoken>`. Confirmez l'état de santé sans jeton :
  ```bash
  kubectl run curl --rm -it --image=curlimages/curl -n "$NAMESPACE" -- \
    curl -s http://<service-name>/health
  ```
- **Livraison WebSocket à réplica unique.** Étant donné que le bus de messages est interne au processus, conservez
  `max_instance_count = 1` à moins d'ajouter une couche de diffusion externe — sinon un
  message envoyé à un pod n'est pas livré aux clients qui diffusent depuis un autre.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/health` — le point de terminaison public
  qui renvoie `{"health":"green","database":"green"}` une fois que PostgreSQL est accessible.
  La sonde de démarrage par défaut autorise environ 5 minutes au premier démarrage.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres
spécifiques ou notables pour Gotify sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(obligatoire)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `support_users` | `[]` | Adresses e-mail autorisées à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `gotify` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Gotify` | Nom lisible par l'homme affiché dans la console. |
| `application_description` | `Gotify push notification server on GKE Autopilot` | Description de la charge de travail. |
| `application_version` | `latest` | Tag d'image ; `latest` se résout en la base épinglée `2.9.1`. Épinglez une version en production. |
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` construit l'image du wrapper de mappage de base de données ; `prebuilt` déploie un URI d'image que vous configurez. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | Requêtes et limites de CPU/mémoire par pod. |
| `container_port` | `80` | Gotify écoute sur le port 80. |
| `min_instance_count` | `1` | minReplicas du HPA. |
| `max_instance_count` | `1` | maxReplicas du HPA. Conserver à 1 — le bus de messages en mémoire ne se répartit pas sur plusieurs réplicas (pods). |
| `workload_type` | `null` → `StatefulSet` | Se résout en un StatefulSet car le PVC est activé. |
| `stateful_pvc_enabled` | `true` | PVC par pod pour le stockage des images et plugins importés ; sans cela, ces fichiers sont perdus à chaque redémarrage. |
| `stateful_pvc_mount_path` | `/app/data` | Emplacement où Gotify écrit les images et les plugins. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD (`pd-standard`) ; évite le quota de SSD régional. Ne définissez pas `standard` : un disque de cette classe ne peut pas faire l'objet d'un instantané (snapshot) et n'est donc inclus dans aucune sauvegarde (voir la Vue d'ensemble). |
| `timeout_seconds` | `300` | Durée maximale des requêtes ; à augmenter pour les flux de longue durée. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy pour la connectivité. |
| `enable_image_mirroring` | `true` | Mettre en miroir `ghcr.io/gotify/server` dans Artifact Registry. |

### Groupe 6 — Variables d'environnement et secrets {#group-6--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres supplémentaires `GOTIFY_*`. La connexion à la base de données et `GOTIFY_DEFAULTUSER_PASS` sont injectés automatiquement — ne les définissez pas ici. |
| `secret_environment_variables` | `{}` | Mappage de la variable d'environnement → nom du secret Secret Manager. |
| `secret_propagation_delay` | `30` | Secondes à attendre après la création du secret avant de continuer. |
| `secret_rotation_period` | `2592000s` | Fréquence de notification de rotation de Secret Manager. |

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Mode d'exposition du service Kubernetes. |
| `session_affinity` | `None` | Adapté à un Gotify sans état (stateless) — aucune session par réplica (pod) n'est requise. |
| `namespace_name` | `""` | Généré automatiquement si vide. |
| `network_tags` | `[]` | Tags réseau pour les nœuds/pods destinés aux règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `termination_grace_period_seconds` | `30` | Nombre de secondes à attendre après SIGTERM avant d'envoyer SIGKILL. |
| `enable_network_segmentation` | `false` | Créer des ressources NetworkPolicy Kubernetes. |

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Créer un ResourceQuota d'espace de noms. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | Doit utiliser des suffixes binaires (`4Gi`, `8192Mi`) — les entiers nus sont des octets et bloquent la planification. |

### Groupe 9 — Stratégies de fiabilité {#group-9--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |
| `enable_topology_spread` | `false` | Distribuer les pods entre les zones. |

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, délai de 30s, 30 échecs | Sonde de démarrage. `Gotify_GKE` mappe cette variable dans le propre `startup_probe` de la charge de travail Gotify (via `Gotify_Common`), c'est donc la valeur qui conditionne réellement la disponibilité — permet environ 5 minutes au premier démarrage. |
| `health_check_config` | HTTP `/health`, délai de 30s | Sonde de vivacité. Également mappée dans le `liveness_probe` de la charge de travail. |
| `uptime_check_config` | `{ enabled=false, path="/health" }` | Test de disponibilité Cloud Monitoring ; désactivé par défaut. |
| `alert_policies` | `[]` | Stratégies d'alerte métrique. |

### Groupe 11 — Jobs et tâches planifiées {#group-11--jobs--scheduled-tasks}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Services sidecar ou auxiliaires aux côtés de Gotify. |

### Groupe 12 — CI/CD et intégration GitHub {#group-12--cicd--github-integration}

Intégration standard Cloud Build / Cloud Deploy pour App_GKE — voir [App_GKE](App_GKE.md).
Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`, `enable_binary_authorization`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Désactivé par défaut — le PVC de bloc persiste déjà le magasin d'images/plugins. |
| `nfs_mount_path` | `/app/data` | Chemin de montage à l'intérieur du conteneur. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS définis dans `storage_buckets`. |
| `storage_buckets` | `[]` | Vide — Gotify est sans état dans ce module. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(défini)_ | Stratégie de nettoyage d'Artifact Registry. |

### Groupe 16 — Backend de base de données {#group-16--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Gotify utilise PostgreSQL géré. |
| `application_database_name` | `gotify` | Nom de la base de données. Immuable après le premier déploiement. |
| `application_database_user` | `gotify` | Rôle de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |

### Groupe 9 — Scripts SQL personnalisés {#group-9--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — exécutez du SQL à partir d'un bucket GCS après le provisionnement. Voir
[App_GKE](App_GKE.md).

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable entre les redéploiements. |

### Groupe 5 — Identity-Aware Proxy (IAP) {#group-5--identity-aware-proxy-iap}

> **Avertissement :** L'activation d'IAP requiert une authentification d'identité Google pour **toutes** les requêtes entrantes, y compris les appels d'API d'envoi/réception basés uniquement sur des jetons. N'activez IAP que si ces appelants peuvent également porter une identité Google.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exiger une connexion Google devant Gotify. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Personnes autorisées à accéder. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Requis lorsque IAP est activé (sensible). |

> Une personne autorisée dans une application avec IAP passe également la connexion Google des autres applications avec IAP dans le même projet : n'en mettez qu'une par projet, ou les mêmes personnes dans toutes. Pour en savoir plus, consultez [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Groupe 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attacher une stratégie Cloud Armor (WAF) au backend Ingress. |
| `admin_ip_ranges` | `[]` | CIDR autorisés à un accès privilégié. |
| `enable_cdn` | `false` | Activer Cloud CDN sur le backend Ingress GKE. |

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Appliquer un périmètre VPC-SC (découvre automatiquement `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(défini)_ | CIDR de niveau d'accès / mode simulation. |
| `enable_audit_logging` | `false` | Journaux d'audit Cloud détaillés. |

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées en cas de déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `service_url` | URL externe de l'équilibreur de charge GKE. |
| `service_external_ip` | IP externe du LoadBalancer. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `project_id` / `deployment_id` | ID de projet / suffixe de déploiement. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / rôle de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `storage_buckets` | Buckets Cloud Storage créés (vides pour Gotify). |
| `container_image` | Image déployée. |
| `cicd_enabled` / `github_repository_url` | Statut CI/CD et dépôt connecté. |
| `kubernetes_ready` | Indique si le cluster/la charge de travail est prêt(e) (relancez apply sur un nouveau cluster intégré). |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration via le moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan — IAP sans identités autorisées, répliques `min > max`, `enable_cloudsql_volume` avec `database_type = "NONE"`, `backup_retention_days` hors limites, unités de mémoire de quota non binaires. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée.

| Paramètre | Valeur par défaut judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `max_instance_count` | `1` | Critique | Un passage à une échelle supérieure à 1 sans répartition externe (fan-out) entraîne la perte des messages pour les clients effectuant du streaming depuis d'autres pods (bus de messages intra-processus). |
| `application_database_name` / `application_database_user` | Dééfini une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/le rôle et détruit tous les messages. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans sauvegarde valide fait échouer le job d'importation. Sans l'archive disque du même nom (ou l'objet `.none` vide), le pod ne démarre pas. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des nombres entiers bruts correspondent à des octets et bloquent toute planification de pod dans l'espace de noms. |
| `container_port` | `80` | Élevé | Gotify écoute sur le port 80 ; un port incorrect fait échouer la sonde de démarrage et le pod ne devient jamais Ready. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une protection au moment du plan lorsque `database_type` est défini. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; conserver 1 garantit que le service est toujours accessible. |
| `enable_iap` | uniquement lorsque les appelants portent une identité | Élevé | L'IAP bloque les appels d'API d'envoi/réception basés uniquement sur des jetons. |
| `GOTIFY_DEFAULTUSER_PASS` (généré automatiquement) | Changer le mot de passe administrateur après la première connexion | Élevé | Le mot de passe d'amorçage ne s'applique que lors de la première initialisation ; le laisser inchangé constitue une exposition permanente des identifiants. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évincer le pod pendant la maintenance, ce qui interrompt les flux en direct. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |

---

Pour le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, équilibrage de charge et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à Gotify partagée avec la variante Cloud Run est décrite dans **[Gotify_Common](Gotify_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Gotify sur GKE Autopilot](../labs/Gotify_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gotify sur Google Cloud Run](Gotify_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Gotify Common — Configuration d'application partagée](Gotify_Common.md) — la configuration partagée par les deux cibles de déploiement.
