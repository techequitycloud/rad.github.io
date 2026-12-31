---
title: "GoAlert sur GKE Autopilot"
description: "Référence de configuration pour déployer GoAlert sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/GoAlert_GKE.md @ 3ab7d334 sha256:f4c28450b69c -->

# GoAlert sur GKE Autopilot {#goalert-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/GoAlert_GKE.png" alt="GoAlert sur GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

GoAlert est une plateforme open-source de gestion d'astreintes et d'escalade d'incidents, sous licence Apache 2.0, initialement conçue par Target et exploitée en production à grande échelle. Elle permet aux équipes de définir des politiques d'escalade, des rotations d'astreinte et des planifications, ainsi que d'envoyer des notifications sortantes par e-mail, webhook ou (en option) par SMS/voix via Twilio. Ce module déploie GoAlert sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par GoAlert ainsi que sur la manière de les explorer et de les exploiter depuis la Google Cloud Console et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte GoAlert sur RAD, et comparaison {#what-goalert-costs-on-rad-and-how-that-compares}

**L'exécution de GoAlert dans votre propre projet Google Cloud coûte environ 91,31 $ US/mois en frais Google Cloud, en plus d'un frais de module RAD unique de 110 crédits** (99 crédits — 10 % de moins — dans un projet géré par RAD). GoAlert est une plateforme open source de planification d'astreintes et d'escalade d'alertes, conçue par Target et exécutée en production à grande échelle. Si vous déployez dans un projet géré par RAD, vous pouvez tout mettre en pause gratuitement et reprendre plus tard — voir "Mettre en pause gratuitement" ci-dessous.

*GoAlert est également disponible sur Cloud Run — voir le [guide Cloud Run](GoAlert_CloudRun.md) pour l'option moins chère ; ce guide couvre la variante GKE.*

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | **110 crédits** (une fois) | **99 crédits** (une fois, 10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | ~91,31 $ US/mois, facturé à votre propre compte de facturation Google au prix catalogue | ~121 crédits/jour (~12,10 $ US/jour), mesuré à l'heure au prix catalogue plus la marge de RAD |

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

**Coût d'exécution par défaut dans votre propre projet**

| Ressource | US$/mois (prix catalogue Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| Frais de gestion de cluster GKE | partagés entre toutes les applications GKE du projet ; 0 $ si c'est votre seul cluster, sinon ~73 |
| **Total** | **91,31 $ US** |

### Comparaison {#how-it-compares}

- Il n'existe pas de version officiellement hébergée/cloud de GoAlert à comparer, donc la comparaison honnête se fait avec une infrastructure autogérée, et non avec un SaaS concurrent.
- Un VPS nu dimensionné à environ 1 vCPU / 0,5 Gio — un Hetzner CPX22 (2 vCPU/4 Go, ~24 $ US/mois), un DigitalOcean 2 vCPU/4 Go Droplet (24 $ US/mois), ou le propre Compute Engine e2-standard-2 de GCP (2 vCPU/8 Go, ~49 $ US/mois) — est généralement moins cher que le prix affiché de RAD ; un VPS d'une ou deux tailles inférieures le serait encore plus.
- Ce prix inférieur n'inclut pas le temps de l'administrateur : patcher le système d'exploitation, faire tourner les sauvegardes de base de données, renouveler les certificats TLS et surveiller les temps d'arrêt. Cloud SQL, Secret Manager et la surveillance gérés par RAD le font pour vous, ce qui est le véritable échange, et non le prix affiché.
- RAD ne prétend pas être moins cher qu'un VPS nu en termes d'argent — ce n'est généralement pas le cas. L'intérêt de RAD est ce qui est géré pour vous.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

Si GoAlert s'exécute dans un **projet géré par RAD**, vous pouvez cesser totalement de payer pour celui-ci sans le détruire. La suppression de ce projet dissocie d'abord sa facturation, puis demande à Google de supprimer purement et simplement le projet — conformément à la suppression douce (soft delete) récupérable de 30 jours propre à Google. Contrairement à la suppression isolée du module GoAlert, cela ne détruit pas Cloud SQL, les machines virtuelles ou les ressources de calcul une par une : l'ensemble du projet s'arrête simplement, et plus aucun frais n'est facturé pendant cette période d'attente, puisque la facturation est déjà dissociée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions d'utilisation de Google Cloud ne garantissent pas qu'un projet restauré, ni les ressources qu'il contient, seront fonctionnels après leur restauration. Par conséquent, la restauration ne peut pas être considérée comme un moyen fiable de récupérer un projet supprimé. Avant de procéder à la suppression, assurez-vous d'avoir effectué les sauvegardes appropriées des données et de la configuration de l'application, et de les avoir stockées en dehors du projet. En cas d'échec de la restauration ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, réalisable dans un délai de 30 jours et uniquement par le propriétaire du projet, demande à Google d'annuler la suppression du projet et de réassocier son compte de facturation, puis vous invite à exécuter un Update sur chaque déploiement pour confirmer que tout a été rétabli. Comme aucune ressource n'a été détruite individuellement, cet Update détecte que les mêmes ressources sont déjà présentes — il s'agit d'une vérification et non d'une reconstruction, et un Update ne refacture jamais les frais de module. Les mises à jour (Updates) sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Les frais de module de 100 crédits ne sont pas facturés une seconde fois.

Prérequis : vous devez être propriétaire du projet (et non d'un projet dont RAD gère uniquement la facturation), vous devez effectuer la restauration vous-même dans les 30 jours (passé ce délai, Google le supprime définitivement) et la restauration est assimilée à la création d'un nouveau projet. Par conséquent, le solde de vos crédits achetés doit toujours atteindre le seuil minimal du palier (100 crédits pour le palier sandbox généralement utilisé pour les études et les démonstrations conviennent). Google indique que la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

Une limite importante : les sauvegardes nocturnes sont écrites dans un bucket situé à l'intérieur du projet, et ce bucket ne conserve les objets supprimés que pendant 7 jours (suppression douce Cloud Storage, telle que configurée par le module). Ne comptez donc pas dessus une fois le projet supprimé, même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé GoAlert et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors du projet (sur Google Drive ou dans un bucket externe) avant de procéder à la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a aucune importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Si GoAlert se trouve dans votre propre projet (ou si plus de 30 jours se sont écoulés sur un projet géré par RAD), la façon d'arrêter de payer est de supprimer le déploiement et de le redéployer plus tard lorsque vous en aurez à nouveau besoin.

Un redéploiement coûte à nouveau les frais de module (les builds sont inclus) : 110 crédits (11,00 $ US) dans votre propre projet, ou **99 crédits** sur un projet géré par RAD.

La suppression ne permet d'économiser de l'argent que si GoAlert reste inutilisé suffisamment longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution : environ **4 jours ou plus** d'inactivité dans votre propre projet (par rapport à sa facture Google Cloud d'environ 91,31 $ US/mois), ou **environ 2 jours ou plus** d'inactivité dans un projet géré par RAD (par rapport à ses ~121 crédits/jour).

La majeure partie du coût d'exécution de GoAlert est la base de données et la VM de fichier/cache partagée. Elles ne s'arrêtent que si rien d'autre dans le projet ne les utilise, donc la suppression de cette application alors que quelque chose d'autre partage le projet n'économise que la part de calcul de cette application du total ci-dessus.

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui, alors copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.
- **Environnements gérés, pour les sociétés de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, afin que personne ne reçoive de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.
- Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; radmodules.dev/pricing pour les propres frais de RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de pause/restauration.

## 1. Vue d'ensemble {#1-overview}

GoAlert s'exécute sous la forme d'un seul pod binaire Go sur GKE Autopilot. Le
déploiement relie un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod binaire Go, 1 vCPU / 512 Mio par défaut, `min_instance_count = 1`, `max_instance_count = 1` |
| Base de données | Cloud SQL pour PostgreSQL (`POSTGRES_17`) | Requis — GoAlert ne prend pas en charge MySQL ou d'autres moteurs ; extension `pgcrypto` installée automatiquement |
| Secrets | Secret Manager | Mot de passe administrateur auto-généré et clé de chiffrement des données ; mot de passe de la base de données géré par la fondation |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe par défaut, domaine personnalisé optionnel + certificat géré |

Il n'y a **pas de ligne de stockage d'objets** dans ce tableau — la sortie
`storage_buckets` de `GoAlert_Common` est toujours `[]`. GoAlert n'a pas de
fonctionnalité de téléchargement/pièce jointe de fichiers ; chaque élément de
l'état de l'application (politiques d'escalade, plannings, alertes, historique
des notifications, utilisateurs) réside dans PostgreSQL.

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL est obligatoire.** `database_type = "POSTGRES_17"` est fixé par
  `GoAlert_Common` ; la sélection de tout autre moteur interrompt le démarrage.
- **`application_database_name` / `application_database_user` par défaut à
  `"admin"`, pas `"goalert"`.** Cette variante connecte
  `db_name`/`db_user` dans `GoAlert_Common` à partir des variables
  génériques `application_database_name` / `application_database_user` au niveau App_GKE, dont les
  valeurs par défaut au niveau du module sont `"admin"` — incohérent avec les
  variables `db_name`/`db_user` de la variante Cloud Run (valeur par défaut
  `"goalert"`). Cosmétique, mais bon à savoir avant de chercher dans Cloud SQL
  une base de données nommée `goalert`.
- **Un seul pod, toujours chaud.** `min_instance_count = 1`, `max_instance_count = 1` — GoAlert
  exécute une boucle "moteur" continue en cours de processus qui évalue le
  timing des politiques d'escalade, l'état de rotation et l'envoi des
  notifications sortantes ; il n'y a pas de concept de mise à l'échelle à zéro
  sur GKE dans ce module, et une seule instance correspond à la propre
  recommandation de GoAlert de ne pas exécuter plusieurs instances de moteur en
  mode par défaut sans une topologie `--api-only` que ce module ne connecte pas.
- **Pas de Redis, pas de stockage d'objets.** L'état de GoAlert réside
  entièrement dans PostgreSQL ; il n'a pas besoin de cache externe, de file
  d'attente ou de stockage de fichiers.
- **`GOALERT_DB_URL` est assemblé au démarrage du conteneur, pas au moment de la
  planification.** GoAlert n'accepte qu'une seule variable d'environnement de
  chaîne de connexion Postgres, et le `DB_PASSWORD` provenant de Secret Manager
  au moment de l'exécution ne peut pas être encodé en URL tant que le conteneur
  ne démarre pas réellement — `entrypoint.sh` (et chaque script de job d'initialisation)
  le construit à partir des valeurs discrètes `DB_*` que la Fondation injecte,
  en se basant sur le fait que l'hôte résolu est le bouclage du proxy
  cloud-sql (`127.0.0.1`, pas de TLS) ou un socket/IP réel.
- **`public_url` est résolu au démarrage lorsqu'il est laissé vide.** Ce module
  transmet `public_url = var.public_url` directement sans aucun repli côté Terraform ;
  lorsqu'il est vide, le point d'entrée définit `GOALERT_PUBLIC_URL` à partir du
  `GKE_SERVICE_URL` injecté par la plateforme. Cette valeur pilote la validation
  OIDC/CSRF-referer et les URL de clé d'intégration que GoAlert transmet à vos
  systèmes de surveillance, donc définissez `public_url` explicitement uniquement
  lorsque les utilisateurs atteignent GoAlert à une adresse différente (par
  exemple un domaine personnalisé).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les
autres identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail GoAlert {#a-gke-autopilot--the-goalert-workload}

GoAlert s'exécute sous la forme d'un seul pod toujours actif sur Autopilot
(`min = max = 1`), qui facture le CPU/la mémoire que le pod demande réellement.

- **Console :** Kubernetes Engine → Charges de travail → sélectionnez la charge
  de travail GoAlert pour voir les pods, les révisions et les événements.
  Kubernetes Engine → Services et Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

Voir [App_GKE](App_GKE.md) pour la gestion d'Autopilot et du type de charge de
travail (Deployment vs StatefulSet).

### B. Cloud SQL for PostgreSQL {#b-cloud-sql-for-postgresql}

GoAlert stocke toutes les données applicatives (politiques d'escalade, plannings, rotations, alertes, historique des notifications et utilisateurs) dans une instance Cloud SQL PostgreSQL gérée. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** sur une connexion TCP de bouclage (loopback) (`127.0.0.1`) ; `entrypoint.sh` détecte ce comportement et ignore la branche de socket Unix utilisée sur Cloud Run.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs et les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, le nom de la base de données, l'utilisateur et le secret Secret Manager contenant le mot de passe sont tous affichés dans les [Sorties](#5-outputs). Consultez [App_GKE](App_GKE.md) pour en savoir plus sur le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe.

### C. Secret Manager {#c-secret-manager}

Deux secrets sont générés automatiquement par `GoAlert_Common` et stockés dans Secret
Manager : le **mot de passe administrateur** (consommé par le job d'initialisation
`admin-bootstrap`) et une **clé de chiffrement des données** (recommandée par la
documentation GoAlert en amont). Le mot de passe de la base de données est géré
séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~goalert"
  gcloud secrets versions access latest --secret=<admin-password-secret-id> --project "$PROJECT"
  ```

### D. Réseau et ingress {#d-networking--ingress}

Par défaut, la charge de travail est exposée via une adresse IP externe Cloud
Load Balancing (`service_type = LoadBalancer`). Un domaine personnalisé avec un certificat géré
par Google peut être activé, et une adresse IP statique peut être réservée afin
que l'adresse survive aux redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses
  IP.
- **CLI :**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Voir [App_GKE](App_GKE.md) pour les détails sur les domaines personnalisés, Cloud
CDN et les adresses IP statiques.

### E. Cloud Logging et Monitoring {#e-cloud-logging--monitoring}

Les sorties stdout/stderr des pods sont acheminées vers Cloud Logging ; les
métriques GKE et Cloud SQL sont acheminées vers Cloud Monitoring, avec des tests
de disponibilité et des politiques d'alerte optionnels.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de
  bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application GoAlert {#3-goalert-application-behaviour}

- **La chaîne de jobs d'initialisation en 3 étapes est essentielle.**
  `GoAlert_Common` définit trois Jobs Kubernetes ordonnés, chacun dépendant du
  précédent, tous avec `execute_on_apply = true` :
  1. **`db-init`** (`postgres:15-alpine`) — crée le rôle et la base de données
     PostgreSQL.
  2. **`db-migrate`** (`goalert/goalert:<version>`, `depends_on_jobs = ["db-init"]`) — exécute
     `goalert migrate --db-url=...`, appliquant le propre schéma de GoAlert. Cela **doit**
     s'exécuter avant `admin-bootstrap` : `goalert add-user` n'a pas de logique de
     migration propre, et sur une base de données vierge, il échoue avec
     `relation "auth_basic_users" does not exist`.
  3. **`admin-bootstrap`** (`goalert/goalert:<version>`, `depends_on_jobs =
     ["db-migrate"]`) — exécute
     `goalert add-user --admin` directement sur Postgres pour créer la première connexion
     administrateur.

  Sur GKE, `execute_on_apply = false` empêche seulement Terraform d'**attendre** qu'un job se
  termine — le Job/pod Kubernetes sous-jacent est toujours créé et planifié
  immédiatement dans tous les cas. La correction ici repose sur
  `depends_on_jobs` (le système de dépendance de jobs à 3 niveaux d'App_GKE), et non
  sur le séquencement au moment de l'apply. Les trois scripts réessayent
  également en interne (jusqu'à 10 tentatives, espacées de 5s) pour absorber la
  latence de Cloud SQL/planification.

- **Pas d'assistant de configuration à la première visite.** GoAlert n'a pas de
  flux d'administration initial basé sur le web — le job `admin-bootstrap` est le seul
  moyen de créer un compte administrateur. Récupérez le mot de passe généré :
  ```bash
  gcloud secrets versions access latest --secret=<admin_password_secret_id output>
  ```

- **Point de terminaison de santé.** `/health` est le point de terminaison
  public, non authentifié et documenté de GoAlert (200 une fois que le cycle de
  vie de l'application quitte l'état "Starting"). Les sondes de démarrage et de
  vivacité de ce module utilisent par défaut une vérification de port **TCP**
  plutôt qu'une vérification de chemin HTTP — Kubernetes prend en charge
  `tcpSocket` pour les deux types de sondes (contrairement à Cloud Run, qui
  interdit une sonde de vivacité TCP) — et les deux se sont avérées correctes
  lors de la vérification en direct (HTTP 200 sur `/health` avec de vraies
  lignes de journal "listening and serving HTTP").

- **Inspecter l'exécution du job :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement telles qu'elles apparaissent sur la
plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour
GoAlert sont listés ; toutes les autres entrées sont héritées de
[App_GKE](App_GKE.md) avec son comportement et ses valeurs par défaut standard.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. Utilisez une valeur distincte (par exemple `gke`) de tout `GoAlert_CloudRun` (`cr`) co-déployé pour éviter une collision de noms. |
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Libellés appliqués à toutes les ressources. |

### Groupe 3 — Identité de l'application et de la base de données {#group-3--application--database-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `goalert` | Nom de base des ressources. Ne le modifiez pas après le premier déploiement. |
| `application_display_name` | `GoAlert` | Nom lisible affiché dans la console. |
| `application_version` | `latest` | Tag d'image. `"latest"` correspond à un argument de build Dockerfile épinglé (`GOALERT_VERSION = v0.35.0`). |
| `admin_username` | `admin` | Nom d'utilisateur créé par le job d'initialisation `admin-bootstrap`. |
| `admin_email` | `admin@example.com` | Adresse e-mail du compte administrateur initial. |
| `public_url` | `""` | Laissé vide, résolu au démarrage à partir de la variable `GKE_SERVICE_URL` injectée par la plateforme. À définir explicitement uniquement si les utilisateurs accèdent à GoAlert à une autre adresse (par exemple, un domaine personnalisé). |

> Un site initialement installé avant la version 13.8 conserve l'administrateur avec lequel il a été créé. Sauf si vous aviez saisi une autre adresse, il s'agit de `admin@techequity.cloud`.

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="512Mi" }` | Requêtes et limites CPU/mémoire. |
| `container_port` | `8081` | Port HTTP natif de GoAlert. |
| `min_instance_count` | `1` | Nombre minimal de réplicas de pods. |
| `max_instance_count` | `1` | Instance de moteur unique en mode par défaut ; plusieurs instances nécessitent une topologie `--api-only` que ce module ne connecte pas. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy. |
| `enable_image_mirroring` | `true` | Met en miroir l'image de base GoAlert dans Artifact Registry. |

### Groupe 9 — Configuration du backend GKE {#group-9--gke-backend-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `workload_type` | `null` (résout en `Deployment`) | `"Deployment"` ou `"StatefulSet"`. |
| `session_affinity` | `ClientIP` | Affinité de session pour le service Kubernetes. |
| `namespace_name` | `""` (auto-généré) | Espace de noms Kubernetes. |

### Groupe 16/17 — Configuration de la base de données {#group-1617--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES_17` | Moteur Cloud SQL. GoAlert nécessite PostgreSQL. |
| `application_database_name` | `admin` | Nom de la base de données PostgreSQL — voir la note d'incohérence de nommage dans la Vue d'ensemble. |
| `application_database_user` | `admin` | Utilisateur de l'application PostgreSQL. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |

### Groupe 11/12 — Automatisation de la charge de travail {#group-1112--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour la chaîne de 3 jobs par défaut de `GoAlert_Common` (`db-init` → `db-migrate` → `admin-bootstrap`). |
| `cron_jobs` | `[]` | GoAlert n'a pas de tâches récurrentes planifiées par la plateforme par défaut. |

### Groupe 22 — Observabilité et santé {#group-22--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | TCP, délai de 30s, 30 tentatives | S'adapte à la latence de migration au premier démarrage (`db-migrate`). |
| `health_check_config` | TCP, délai de 30s, 3 tentatives | Sonde de vivacité Kubernetes. |
| `uptime_check_config` | `{ enabled=false, path="/health" }` | Test de disponibilité Cloud Monitoring. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Non requis par GoAlert ; présent pour la compatibilité de la plateforme. |

### Groupe 19 — Domaine personnalisé, adresse IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner un Ingress pour les noms d'hôte personnalisés. |
| `reserve_static_ip` | `true` | Réserver une IP statique globale stable pour l'équilibreur de charge — recommandé pour que `public_url` n'ait pas besoin de changer après chaque redéploiement. |

Tous les autres inputs (Module Metadata, Environment Variables & Secrets, CI/CD &
GitHub Integration, Custom SQL, Storage & Filesystem, IAP & Cloud Armor,
StatefulSet Configuration, VPC Service Controls, Reliability Policies) sont
hérités de `App_GKE` avec leur comportement standard — voir
[App_GKE](App_GKE.md) pour la liste complète organisée par groupe.

**Clés après un restore.** Une partie de ce que cette application conserve est stockée sous une clé que ce module génère et conserve dans un secret du site (l'output `data_key_secrets` la nomme) — `GOALERT_DATA_ENCRYPTION_KEY` : les clés et paramètres sensibles que GoAlert conserve chiffrés dans sa base de données (clés de signature, identifiants de ses intégrations). Elle ne figure pas dans une sauvegarde. Chaque sauvegarde en note une empreinte, et une restauration sur un site doté d'une autre clé s'interrompt avant de modifier quoi que ce soit et indique comment procéder. Conservez la valeur là où vous conservez vos copies de sauvegarde (`gcloud secrets versions access latest --secret=NAME`) et transmettez-la au site sur lequel vous effectuez la restauration lors de son premier déploiement : `restore_data_keys = { GOALERT_DATA_ENCRYPTION_KEY = "..." }`. Une clé n'est prise en compte que lors de la création du secret du site ; sur un site existant, le paramètre ne change rien. Détails : le guide App_GKE, section « Clés après un restore ».

---

## 5. Sorties {#5-outputs}

Retournées en cas de déploiement réussi — le moyen le plus rapide de localiser et d'explorer les
ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` / `service_external_ip` | ClusterIP interne au cluster / IP externe du LoadBalancer. |
| `service_url` | URL pour accéder à GoAlert. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom de la base de données de l'application / utilisateur. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (`127.0.0.1` via le sidecar Auth Proxy) / port. |
| `storage_buckets` | Toujours `[]` — GoAlert ne provisionne aucun bucket de stockage. |
| `container_image` | Image déployée. |
| `initialization_jobs` | Noms des jobs d'initialisation créés (`db-init`, `db-migrate`, `admin-bootstrap`). |
| `kubernetes_ready` | Indique si le point de terminaison du cluster est disponible et si toutes les ressources de la charge de travail sont déployées. `false` lors du premier apply d'un nouveau cluster intégré — une nouvelle exécution finalise le déploiement. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, par défaut admin). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment de la planification.** Ce module transmet sa configuration au moteur de la fondation [App_GKE](App_GKE.md), qui valide les valeurs et les combinaisons au moment de la planification. Une configuration invalide fait échouer le **plan** avec une erreur claire et nommée avant la création de toute ressource.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_17` | Critique | Tout autre moteur rompt entièrement le schéma et le démarrage de GoAlert — `pgcrypto` et tout le flux `goalert migrate` sont spécifiques à Postgres. |
| Ordre `initialization_jobs` (`db-init` → `db-migrate` → `admin-bootstrap`) | Laisser `[]` sauf si vous comprenez parfaitement la chaîne de dépendances | Critique | L'exécution de `admin-bootstrap` avant `db-migrate` échoue avec `relation "auth_basic_users" does not exist` sur une base de données vierge — `goalert add-user` n'a pas de logique de migration propre. Sur GKE, `execute_on_apply=false` NE retarde PAS la planification des pods, seulement l'attente de Terraform — la garantie d'ordre provient entièrement de `depends_on_jobs`. |
| `public_url` | Laisser `""` (résolu au démarrage à partir de `GKE_SERVICE_URL`) ou définir la véritable URL externe | Élevé | Un `GOALERT_PUBLIC_URL` erroné rompt les rappels d'authentification OIDC, chaque lien dans les notifications sortantes et les URL de clé d'intégration vers lesquelles vos systèmes de surveillance publient des alertes. |
| `min_instance_count` | `1` | Élevé | Le moteur de synchronisation d'escalade de GoAlert est une boucle continue en cours de processus — à zéro réplica, les escalades pour les alertes réelles sont entièrement manquées en silence. |
| `application_database_name` / `application_database_user` | Confirmer les valeurs réelles (`admin`/`admin` par défaut, pas `goalert`) | Moyen | La recherche d'une base de données littéralement nommée `goalert` dans Cloud SQL ne la trouvera pas avec les valeurs par défaut de cette variante. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL sur GKE. |
| `reserve_static_ip` | `true` | Moyen | Sans IP statique réservée, l'adresse externe du LoadBalancer peut changer lors des redéploiements, rompant tout `public_url` que vous avez configuré. |
| `admin_username` / `admin_email` | Définir une fois, récupérer le mot de passe de Secret Manager | Moyen | GoAlert n'a pas de flux de réinitialisation de mot de passe en libre-service visible depuis Terraform ; perdre la trace des identifiants administrateur amorcés signifie utiliser la CLI `goalert` directement sur la base de données pour en créer un nouveau. |
| `max_instance_count` | `1` sauf si vous connectez une topologie `--api-only` | Moyen | GoAlert prend en charge plusieurs instances de moteur en toute sécurité (pas un bug de double déclenchement selon la documentation en amont), mais ce module n'a pas de mécanisme intégré pour désigner les réplicas `--api-only`. |

---

Pour le comportement de la fondation référencé tout au long — Workload Identity,
autoscaling, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir d'images — voir
**[App_GKE](App_GKE.md)**. La configuration d'application spécifique à GoAlert
partagée avec la variante Cloud Run est décrite dans
**[GoAlert_Common](GoAlert_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : GoAlert sur GKE Autopilot](../labs/GoAlert_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [GoAlert sur Google Cloud Run](GoAlert_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [GoAlert Common — Configuration d'application partagée](GoAlert_Common.md) — la configuration partagée par les deux cibles de déploiement.
