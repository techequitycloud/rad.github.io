---
title: "Vikunja sur GKE Autopilot"
description: "Référence de configuration pour déployer Vikunja sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/Vikunja_GKE.md @ cd6b5825 sha256:24f6a9c3e96f -->

# Vikunja sur GKE Autopilot {#vikunja-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Vikunja_GKE.png" alt="Vikunja on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Vikunja est une application open source autohébergée de gestion de projets et de tâches — listes, tableaux kanban, diagrammes de Gantt, calendriers, rappels et partage d'équipe via une API REST et une interface web. Ce module déploie Vikunja sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Vikunja et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte Vikunja sur RAD, et comment cela se compare {#what-vikunja-costs-on-rad-and-how-that-compares}

**Faire tourner Vikunja sur GKE Autopilot dans votre propre projet Google Cloud coûte environ 91,31 $US/mois en frais Google Cloud** (environ 164,31 $US s'il ne s'agit pas de votre seul cluster Autopilot), en plus des mêmes 75 crédits de frais de module RAD uniques (7,50 $US) que le module Cloud Run — cette variante n'exécute aucun volume NFS partagé, ses frais n'ont donc pas eu besoin d'être plus élevés, et son coût d'exécution est inférieur au chiffre `alwaysOn` de Cloud Run. GKE Autopilot convient à Vikunja lorsqu'il doit s'exécuter aux côtés d'autres charges de travail Kubernetes ; pour un coût minimal, consultez plutôt le [guide Cloud Run](Vikunja_CloudRun.md). Dans un projet géré par RAD, les frais de module descendent à 67,5 crédits (10 % de moins) — voir [Mettre en pause gratuitement](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) ci-dessous.

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| | Votre propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module (unique) | 75 crédits | 67,5 crédits (10 % de moins) |
| Builds | Inclus dans le prix : pas de frais de build pour la création, 5 mises à jour par mois (mois calendaire UTC) gratuites puis 2 crédits chacune, et rien pour la suppression ou pour un build échoué, dans la limite de 10 builds échoués par jour (UTC). Les sessions de lab et les projets clients sont l'exception : ils sont toujours facturés à la minute pour le temps de build | Idem |
| Coût d'exécution Google Cloud | 91,31 $US/mois, facturé par Google au tarif public | ~116 crédits/jour (environ 3 480/mois, 348 $US au prix de la recharge), comptabilisé au tarif public majoré de la marge de RAD |

**Pourquoi les deux colonnes diffèrent.** Le chiffre géré par RAD inclut les frais de gestion du cluster GKE (environ 73 $ US par mois) et la fondation partagée du projet. Dans votre propre projet, le niveau gratuit de Google couvre les frais de gestion d'un cluster par compte de facturation, ce que le chiffre du projet propre suppose. Il est estimé à partir des prix catalogue de Google, car il n'y a pas encore suffisamment d'historique GKE géré par RAD pour le mesurer, de sorte que la confirmation de déploiement ne le cite pas. Une deuxième application GKE dans le même projet géré par RAD partage le cluster et n'ajoute que ses propres pods.

Votre premier déploiement réussi sur RAD est exempt de frais de module, quel que soit le montant : une fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une application : la première à réussir ; jamais une session de lab ou un projet client).

10 crédits coûtent 1 US$ pour une recharge unique, et moins pour un plan mensuel.

**Coût d'exécution par défaut dans votre propre projet**

| Ressource (valeur par défaut du module) | Par mois |
|---|---|
| Pod GKE Autopilot, 1x vCPU / 0,5 Gio | 34,29 $ US |
| Cloud SQL pour PostgreSQL, 1 vCPU / 3,75 Go, zonal, 10 Go SSD | 51,02 $ US |
| Cloud NAT et réseau | 5 $ US |
| Cloud Storage (modules complémentaires, sauvegardes) | 1 $ US |
| **Total** | **91,31 $ US** |


*Les frais de gestion de cluster GKE sont exclus du total ci-dessus car ils sont partagés entre toutes les applications GKE du projet — 0 $ si c'est la seule, sinon environ 73 $/mois répartis entre le nombre d'applications que vous exécutez.*

### Comment cela se compare {#how-it-compares}

- Les propres tarifs du cloud hébergé de Vikunja par utilisateur : Personnel à 4 €/mois, Famille à 10 €/mois (jusqu'à 5 utilisateurs) et Organisation à 5 €/mois par utilisateur — vérifié sur la page de tarification de Vikunja, le 8 octobre 2026. Le coût d'exécution du projet personnel de RAD présenté ici (~91 $US/mois) convient à une équipe ayant déjà dépassé la taille de la formule Famille, exécutée dans une infrastructure que vous contrôlez.
- Comparaison avec un VPS autogéré, dimensionné selon les valeurs par défaut de Vikunja (1 vCPU / 0,5 GiB) : un Droplet DigitalOcean ou un CPX11 Hetzner de 1 vCPU / 2 Go coûte environ 6 à 12 $/mois — plus votre propre temps pour les sauvegardes et les correctifs, et sans plan de contrôle Kubernetes à gérer.
- Cette variante GKE est en fait moins chère que le module Cloud Run ici (pas de volume NFS, et le pod lui-même coûte moins cher que la tarification `alwaysOn` de Cloud Run pour le même format) — l'un des rares cas de ce catalogue où GKE n'est pas l'option la plus coûteuse.

### Mettez-le en pause gratuitement : supprimez un projet géré par RAD, restaurez-le lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'avantage principal d'un projet géré par RAD, et il ne coûte rien pendant la pause.
La suppression d'un projet géré par RAD délie d'abord sa facturation, puis demande à Google de supprimer
le projet purement et simplement — la suppression logicielle récupérable de 30 jours de Google. Contrairement à la suppression d'un module,
cela ne détruit **pas** Cloud SQL, aucune VM, ni la ressource de calcul une par une : l'ensemble
du projet s'arrête simplement, et rien n'est facturé pendant qu'il attend, car la facturation est déjà
déliée.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après sa restauration, de sorte que la restauration ne peut pas être considérée comme un moyen de récupérer un projet supprimé. Avant de supprimer, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue, ou si le projet restauré ne fonctionne pas, la solution de repli consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration, dans les 30 jours et uniquement par le propriétaire du projet, demande à Google de récupérer le
projet et de rattacher son compte de facturation, puis vous demande d'exécuter une mise à jour sur chaque déploiement pour
confirmer que tout est revenu. Comme rien n'a été détruit individuellement, cette mise à jour trouve
les mêmes ressources déjà présentes — c'est une vérification, pas une reconstruction, et une mise à jour ne facture
jamais les frais de module à nouveau. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), donc une restauration ne coûte normalement aucun crédit.

Ce dont cela a besoin : vous devez être propriétaire du projet (et non d'un projet dont RAD gère seulement la facturation), vous devez
le restaurer vous-même dans les 30 jours — après quoi Google le supprime définitivement —, et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études/démos conviennent). Google indique que la plupart des services fonctionnent à nouveau pleinement dans les 36 heures suivant une restauration.

Une lacune réelle : les sauvegardes nocturnes sont écrites dans un bucket à l'intérieur du projet, et ce bucket conserve les objets supprimés pendant seulement 7 jours (suppression douce (soft delete) Cloud Storage, telle que configurée par le module), ne comptez donc pas dessus une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé Vikunja et que vous souhaitez conserver ce travail, copiez une sauvegarde en dehors (vers Google Drive ou un bucket externe au projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payez uniquement pendant que vous l'utilisez, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

Dans votre propre projet, ou une fois que 30 jours se sont écoulés sur un projet géré par RAD, il n'y a pas de pause gratuite — la suppression supprime les ressources pour de bon, et ramener Vikunja signifie le redéployer à partir de zéro. Cela coûte environ 78-81 crédits dans votre propre projet, ou environ 70,5-73,5 crédits dans un projet géré par RAD.

La suppression ne permet de faire des économies qu'une fois que Vikunja serait resté inutilisé assez longtemps pour compenser ce coût de redéploiement par rapport à son propre coût d'exécution — environ 3 jours ou plus dans votre propre projet (environ 3,04 $US par jour), ou environ 1 jour ou plus dans un projet géré par RAD (116 crédits par jour).

Conservez d'abord les données : les sauvegardes nocturnes vont dans un bucket à l'intérieur du déploiement et sont supprimées avec lui,
donc copiez la dernière sauvegarde avant de supprimer si vous voulez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

Sessions de lab, pour la formation : un formateur anime une session pour une classe. Chaque participant obtient l'application dans son propre projet Google Cloud pendant 15 minutes à 24 heures, dans la limite d'une allocation définie par le formateur. Le formateur peut aussi créer un seul environnement partagé pour toute la classe, et chacun utilise alors la même application et ses données. Soit le formateur finance toutes les places, soit chaque participant paie la sienne. Tout est supprimé à la fin de la session et les crédits inutilisés sont reversés au formateur.

Environnements gérés, pour les sociétés de conseil : un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le portefeuille est faible, la facturation est suspendue et les données sont conservées, de sorte que personne ne reçoit de frais inattendus. À la fin, le partenaire transfère le projet et les déploiements deviennent la propriété du client.

Les crédits peuvent être achetés dans plus de 20 devises, y compris XAF, XOF, NGN, GHS, KES et ZAR, par carte, virement bancaire ou argent mobile.

**Sources (8 octobre 2026) :** Prix catalogue de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres à RAD et les estimations de crédits quotidiens ; [documentation de Google sur la suppression/restauration de projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les affirmations de pause/restauration ; [tarification de Vikunja](https://vikunja.io/pricing/).

## 1. Vue d'ensemble {#1-overview}

Vikunja s'exécute en tant que charge de travail web Go. Le déploiement assemble un ensemble ciblé de services Google Cloud :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pod Go, 1 vCPU / 512 Mo par défaut, réplica unique |
| Base de données | Cloud SQL pour PostgreSQL 15 | Requis — Vikunja ne prend pas en charge MySQL dans ce module |
| Build de conteneur | Cloud Build + Artifact Registry | Enveloppe l'image amont `scratch` avec un busybox greffé |
| Secrets | Secret Manager | `VIKUNJA_SERVICE_JWTSECRET` auto-généré ; mot de passe de la base de données |
| Pièces jointes | PVC de type bloc (StatefulSet) | PVC par pod à `/data`, vers lequel pointe `VIKUNJA_FILES_BASEPATH` |
| Ingress | Cloud Load Balancing | LoadBalancer externe, domaine personnalisé facultatif + certificat géré |

**Valeurs par défaut judicieuses à connaître d'emblée :**

- **PostgreSQL 15 est obligatoire.** Le moteur de base de données est fixé par la
  couche d'application partagée ; la sélection de tout autre moteur interrompt le
  démarrage.
- **Le pod se connecte à Cloud SQL via la boucle locale (loopback) du proxy avec `sslmode=disable`.**
  Sur GKE, le sidecar Cloud SQL Auth Proxy écoute sur `127.0.0.1` (en clair), de sorte que le point d'entrée désactive SSL. Ce même point d'entrée exige SSL sur l'IP privée sur Cloud Run — il bifurque selon que l'hôte résolu est ou non une boucle locale.
- **L'image est basée sur `scratch` et reçoit une greffe busybox.** L'image amont
  `vikunja/vikunja` n'a pas de shell, donc le build personnalisé copie un busybox statique
  pour exécuter le point d'entrée. `container_image_source` est par défaut `"custom"`.
- **`VIKUNJA_SERVICE_JWTSECRET` est généré automatiquement** et stocké dans Secret Manager. Sa
  rotation après le premier démarrage invalide toutes les sessions utilisateur
  actives.
- **Réplica unique par défaut** (`min_instance_count = 1`, `max_instance_count = 1`)
  avec `session_affinity = None`. Vikunja ne dispose d'aucun mécanisme intégré de coordination multi-réplica.
- **Un objet PodDisruptionBudget maintient le service du pod** lors des mises à niveau de nœuds
  (`enable_pod_disruption_budget = true`).
- **Les pièces jointes résident sur un PVC de type bloc.** Les tâches, les projets et les utilisateurs se trouvent dans PostgreSQL ; les pièces jointes sous forme de fichiers sont écrites dans `/data` (`VIKUNJA_FILES_BASEPATH` suit `stateful_pvc_mount_path`), que `stateful_pvc_enabled = true` (par défaut) prend en charge avec un PVC par pod, de sorte que la charge de travail se résout en un StatefulSet. `stateful_fs_group = 1000` rend le volume accessible en écriture par l'utilisateur de Vikunja. NFS est désactivé par défaut.
- **Un domaine personnalisé + une IP statique sont activés par défaut** (`enable_custom_domain = true`, `reserve_static_ip = true`) de sorte que l'adresse externe survit aux redéploiements.
- **Quelques variables du socle sont déclarées mais inactives.** `db_host_env_var_name`, `db_name_env_var_name`, `db_password_env_var_name`, `db_port_env_var_name`, `db_user_env_var_name`, `redis_auth`, `extra_service_ports`, `sql_instance_name`, `sql_instance_base_name`, `network_name`, `gke_cluster_selection_mode`, `prereq_gke_subnet_cidr`, `binauthz_evaluation_mode`, `explicit_secret_values` et `scripts_dir` sont mises en miroir dans `variables.tf` uniquement pour satisfaire aux vérifications de convention — le paramètre `main.tf` de ce module ne les transmet pas, leur configuration n'a donc aucun effet.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms et les autres
identifiants sont rapportés dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail Vikunja {#a-gke-autopilot--the-vikunja-workload}

Les pods Vikunja sont planifiés sur Autopilot, qui facture le processeur et la mémoire réellement demandés par les pods.

- **Console :** Kubernetes Engine → Workloads (Charges de travail) → sélectionnez la charge de travail Vikunja pour afficher les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'adresse IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe statefulset -n "$NAMESPACE"
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment sont gérés Autopilot, la mise à l'échelle et le type de charge de travail (`Deployment` vs `StatefulSet`).

### B. Cloud SQL pour PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Vikunja stocke toutes les données applicatives (tâches, projets, tableaux, utilisateurs, équipes) dans une instance gérée Cloud SQL pour PostgreSQL 15. Les pods y accèdent de manière privée via le sidecar **Cloud SQL Auth Proxy** en boucle locale (`127.0.0.1`, `sslmode=disable`) ; aucune IP publique n'est exposée. Lors du premier déploiement, un job d'initialisation crée la base de données et l'utilisateur de l'application.

- **Console :** SQL → sélectionnez l'instance pour les connexions, les sauvegardes, les indicateurs, les métriques.
- **CLI :**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

Le nom de l'instance, la base de données, l'utilisateur et le secret du mot de passe apparaissent tous dans les [Sorties](#5-outputs). Pour le modèle de connexion, les sauvegardes automatisées et la rotation des mots de passe, consultez [App_GKE](App_GKE.md).

### C. Cloud Build et Artifact Registry {#c-cloud-build--artifact-registry}

Puisque l'image Vikunja amont est basée sur `scratch`, le module génère une image conteneur via Cloud Build (en y intégrant un busybox statique et le point d'entrée) et la pousse vers Artifact Registry. App_GKE force `imagePullPolicy=Always` pour l'image personnalisée afin qu'un nouveau build suivi d'un nouveau déploiement récupère toujours des couches fraîches.

- **Console :** Cloud Build → Historique ; Artifact Registry → Dépôts.
- **CLI :**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list <region>-docker.pkg.dev/$PROJECT/<repo> --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Un secret cryptographique est généré automatiquement et stocké dans Secret
Manager : `VIKUNJA_SERVICE_JWTSECRET` (utilisé pour signer les JWT des sessions utilisateur). Le mot
de passe de la base de données est géré séparément par la fondation.

- **Console :** Sécurité → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

Le nom du secret du mot de passe de la base de données se trouve dans les [Sorties](#5-outputs). Voir
[App_GKE](App_GKE.md) pour l'intégration et la rotation de Secret Store CSI.

### E. File attachments {#e-file-attachments}

Vikunja écrit les pièces jointes dans `VIKUNJA_FILES_BASEPATH`, que le module définit sur `stateful_pvc_mount_path` (`/data`) — le PVC de bloc par pod — afin que l'application et le volume ne soient pas en désaccord. Sans cela, les pièces jointes se replieraient sur l'élément éphémère `/app/vikunja/files` de Vikunja : la tâche les listerait toujours après un redémarrage alors que le téléchargement échouerait. Le module ne déclare aucun bucket GCS dédié (`storage_buckets = []`).

- **Console :** Kubernetes Engine → Storage (Stockage) → le PVC Vikunja.
- **CLI :**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les options CMEK (`manage_storage_kms_iam`, `enable_artifact_registry_cmek`) et les montages GCS Fuse (`gcs_volumes`).

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée via une IP externe Cloud Load Balancing. Un domaine personnalisé avec un certificat géré par Google peut être activé, et une IP statique est réservée afin que l'adresse persiste lors des redéploiements.

- **Console :** Services réseau → Équilibrage de charge ; Réseau VPC → Adresses IP.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les domaines personnalisés, Cloud CDN et les détails des adresses IP statiques.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

Les flux stdout/stderr des pods vers Cloud Logging ; les métriques GKE et Cloud
SQL vers Cloud Monitoring. Des tests de disponibilité et des politiques
d'alerte facultatifs sont disponibles.

- **Console :** Logging → Explorateur de journaux ; Monitoring → Tableaux de bord / Alertes.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application Vikunja {#3-vikunja-application-behaviour}

- **Configuration de la base de données lors du premier déploiement.** Un job d'initialisation exécute `create-db-and-user.sh`
  en utilisant `postgres:15-alpine`. Il se connecte via le Cloud SQL Auth Proxy et
  crée de manière idempotente la base de données et le rôle de l'application et accorde les privilèges. Le
  job peut être réexécuté en toute sécurité.
- **Migrations de schémas au démarrage.** Vikunja applique ses propres migrations de schémas automatiquement lors du premier démarrage de l'application — le job `db-init` provisionne uniquement une base de données vide, prévoyez donc un délai supplémentaire pour que le premier pod devienne Ready.
- **`VIKUNJA_SERVICE_JWTSECRET` est immuable après le premier démarrage.** Il est généré une fois et
  écrit dans Secret Manager. Le modifier invalide toutes les sessions
  utilisateur actives. Ne le faites pivoter que pendant une fenêtre de
  maintenance planifiée.
- **Le premier compte est créé avant que le site ne soit public.** Sur un site sans aucun compte, le
  script de démarrage crée le compte `admin_username` (par défaut `siteadmin`) avec le
  mot de passe généré à partir du secret Secret Manager se terminant par `-admin-password`.
  Les comptes existants ne sont jamais modifiés ; s'ils ne peuvent pas être lus, le serveur web ne
  démarre pas. L'inscription est fermée sur un nouveau site ; un site existant conserve son paramètre.
  L'entrée `registration` détermine ce choix : `auto`, `open` ou
  `closed`. Pour ajouter des personnes, définissez `registration = "open"` jusqu'à ce qu'elles
  se soient inscrites, puis `closed`.
- **Chemin de santé.** Les sondes de démarrage et de vivacité ciblent `/health` —
  un point de terminaison public et non authentifié qui renvoie 200 une fois
  que le serveur lie son port.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement (les balises `{{UIMeta group=N}}` dans `variables.tf`). Seuls les paramètres spécifiques ou notables pour Vikunja sont répertoriés dans chaque tableau ; tous les autres paramètres sont hérités de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

### Groupe 0 — Métadonnées du module {#group-0--module-metadata}

Métadonnées de plateforme standard (`module_description`, `module_documentation`, `module_dependency`, `requires_services`, `module_services`, `credit_cost`, `require_credit_purchases`, `enable_purge`, `public_access`, `require_services_gcp_module`, `shared_users`, `technical_support_users`, `resource_creator_identity`, `impersonation_service_account`, `job_execution_wait_timeout`) ainsi que deux variables déclarées mais **non référencées** par ce module — `explicit_secret_values` et `scripts_dir`. `credit_cost` a pour valeur par défaut `75`, identique à la variante Cloud Run.

### Groupe 1 — Projet et identité {#group-1--project--identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet Google Cloud cible. |
| `tenant_id` | `demo` | Suffixe court qui rend les noms de ressources uniques par environnement. |
| `region` | `us-central1` | Région pour la charge de travail et les ressources régionales. |

### Groupe 2 — Environnement de déploiement {#group-2--deployment-environment}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `support_users` | `[]` | E-mails ayant accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes appliquées à toutes les ressources pour le suivi des coûts/propriétés. |

### Groupe 3 — Identité de l'application {#group-3--application-identity}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `vikunja` | Nom de base des ressources. Ne pas modifier après le premier déploiement. |
| `application_display_name` | `Vikunja` | Nom lisible par l'homme affiché dans la console. |
| `application_description` | `Vikunja task manager on GKE Autopilot` | Description de la charge de travail. |
| `application_version` | `latest` | Tag de version de l'image Vikunja ; `latest` construit une version récente épinglée (`2.3.0`). |

### Groupe 4 — Exécution et mise à l'échelle {#group-4--runtime--scaling}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définissez `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | Compile le conteneur enrichi avec busybox via Cloud Build. |
| `container_image` | `""` | Remplace l'URI de l'image ; laisser vide pour le chemin AR auto-dérivé. |
| `container_build_config` | `{ enabled = true }` | Dockerfile/contexte pour le build personnalisé. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image wrapper dans Artifact Registry. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Réplica unique — Vikunja ne gère pas la coordination multi-réplica. |
| `container_port` | `3456` | Port sur lequel le serveur Go de Vikunja écoute. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Limites et requêtes CPU/mémoire. |
| `enable_cloudsql_volume` | `true` | Sidecar Cloud SQL Auth Proxy (boucle locale `127.0.0.1`). |
| `workload_type` | `null` → `StatefulSet` | Résout vers un StatefulSet car le PVC des pièces jointes est activé. |

Également dans ce groupe, suivant le comportement standard d'App_GKE : `enable_vertical_pod_autoscaling` (`false`), `container_protocol` (`http1`), `timeout_seconds` (`300`), `cloudsql_volume_mount_path` (`/cloudsql`), `service_annotations` / `service_labels` (`{}`).

### Groupe 5 — Identity-Aware Proxy (IAP) {#group-5--identity-aware-proxy-iap}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_iap` | `false` | Exige une authentification d'identité Google avant d'accéder à Vikunja. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Identités autorisées via IAP. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Identifiants OAuth 2.0. Requis ensemble lorsque `enable_iap = true`. |
| `iap_support_email` | `""` | E-mail de support sur l'écran de consentement IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> Une personne autorisée à accéder à une application protégée par IAP réussit également la connexion Google des autres applications protégées par IAP dans le même projet :
> n'en prévoyez qu'une par projet, ou les mêmes personnes pour toutes. Plus de détails dans [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 6 — GKE Cluster, Networking & Environment Variables {#group-6--gke-cluster-networking--environment-variables}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `registration` | `auto` | Qui peut créer un compte. `auto` : fermé sur un nouveau site, inchangé sur un site existant. `closed` : personne ne s'inscrit. `open` : toute personne connaissant l'adresse. |
| `admin_username` | `siteadmin` | Nom du premier compte. Utilisé une seule fois, sur un site sans aucun compte. |
| `admin_email` | `admin@example.com` | Adresse du premier compte. Utilisé une seule fois ; définissez la vôtre. |
| `environment_variables` | `{}` | Paramètres `VIKUNJA_*` supplémentaires. Ne définissez pas `VIKUNJA_DATABASE_*` ou `VIKUNJA_SERVICE_JWTSECRET` ici. |
| `secret_environment_variables` | `{}` | Mappage de variable d'environnement → nom de secret Secret Manager. |
| `gke_cluster_name` | `""` | Cluster cible ; laisser vide pour découvrir automatiquement le cluster `Services_GCP`. |
| `namespace_name` | `""` | Espace de noms Kubernetes ; laisser vide pour la génération automatique. |
| `service_type` | `LoadBalancer` | Comment le service Kubernetes est exposé. |
| `session_affinity` | `None` | Routage persistant (`ClientIP`) ou `None`. |
| `network_tags` | `[]` | Balises réseau de nœud/pod pour le ciblage des règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_network_segmentation` | `false` | Créer des ressources Kubernetes NetworkPolicy. |

`gke_cluster_selection_mode` et `prereq_gke_subnet_cidr` sont déclarés pour la parité des conventions et ne sont **pas référencés**. `extra_service_ports` est déclaré mais **non transmis** par ce module, donc sa modification n'a aucun effet. Également dans ce groupe, suivant le comportement standard d'App_GKE : `secret_rotation_period` (`2592000s`), `secret_propagation_delay` (`30`), `enable_multi_cluster_service` (`false`), `configure_service_mesh` (`false`), `termination_grace_period_seconds` (`30`), `deployment_timeout` (`600`) et `prereq_subnet_cidr_override` (`""`, à définir uniquement pour épingler le CIDR du sous-réseau VPC intégré sur un déploiement existant).

### Group 7 — Backups & StatefulSet Configuration {#group-7--backups--statefulset-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Expression Cron (UTC) du CronJob de sauvegarde `<service>-files-export` : la base de données, puis le disque `/data`. |
| `backup_retention_days` | `7` | Rétention ; augmenter à 30–90 pour la production/conformité. |

`stateful_pvc_enabled`, `stateful_pvc_size`, `stateful_pvc_mount_path`, `stateful_pvc_storage_class`, `stateful_headless_service`, `stateful_pod_management_policy`, `stateful_update_strategy`, `stateful_fs_group` — modèles de PVC StatefulSet. Activés par défaut pour Vikunja : le PVC (`/data`, `fs_group 1000`) contient les pièces jointes. Conservez `stateful_pvc_enabled = true` : sans le disque et sans NFS, Vikunja s'exécute mais chaque pièce jointe est perdue lorsque le pod est remplacé. Si vous désactivez le disque sur un site en cours d'exécution, les pièces jointes qui s'y trouvent ne sont plus trouvées ; définissez `registration = "closed"` lors de la même mise à jour, car la note indiquant que ce module a fermé l'inscription se trouve également sur ce disque.

### Groupe 8 — Quota de ressources {#group-8--resource-quota}

`enable_resource_quota`, `quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits` — ResourceQuota de l'espace de noms. Les valeurs de mémoire nécessitent des suffixes d'unités binaires (par ex. `"4Gi"`).

### Group 9 — Custom SQL Scripts & Reliability Policies {#group-9--custom-sql-scripts--reliability-policies}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protéger la disponibilité pendant les mises à niveau de nœuds. |
| `pdb_min_available` | `1` | Nombre minimal de pods disponibles pendant les perturbations volontaires. |
| `enable_topology_spread` / `topology_spread_strict` | `false` | Distribuer les pods entre les zones. |

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`, `custom_sql_scripts_use_root` — exécution facultative d'un script SQL post-provisionnement sur la base de données.

### Groupe 10 — Observabilité et santé {#group-10--observability--health}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, délai de 30 s, fenêtre d'échec de 30 × 10 s | Sonde de démarrage ; large fenêtre de nouvelle tentative pour les migrations au premier démarrage. |
| `health_check_config` | HTTP `/health`, délai de 30 s | Sonde de vivacité. |
| `uptime_check_config` | désactivé, chemin `/health` | Test de disponibilité Cloud Monitoring optionnel. |
| `alert_policies` | `[]` | Politiques d'alerte métrique facultatives. |

### Groupe 11 — Automatisation de la charge de travail {#group-11--workload-automation}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Laisser vide pour utiliser le job `db-init` intégré. |
| `cron_jobs` | `[]` | CronJobs Kubernetes planifiés. |
| `additional_services` | `[]` | Sidecars ou services d'assistance déployés aux côtés de Vikunja. |

### Group 12 — CI/CD, GitHub & Binary Authorization {#group-12--cicd-github--binary-authorization}

Intégration standard Cloud Build / Cloud Deploy d'App_GKE — voir [App_GKE](App_GKE.md). Entrées clés : `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`, `enable_binary_authorization`. `binauthz_evaluation_mode` est déclaré pour la parité des conventions et n'est **pas référencé**.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | Non requis — les pièces jointes se trouvent sur le PVC du bloc. |
| `nfs_mount_path` | `/mnt/nfs` | Chemin de montage à l'intérieur du conteneur. |
| `nfs_volume_name` | `nfs-data-volume` | Nom du volume pour le montage. |
| `nfs_instance_name` / `nfs_instance_base_name` | `""` / `app-nfs` | VM NFS existante à réutiliser, ou nom de base pour une VM intégrée (inline). Parmi celles-ci, `nfs_instance_base_name` n'a aucun effet et n'apparaît pas dans le formulaire. |

### Groupe 14 — Cloud Storage et Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Créer des buckets GCS supplémentaires. |
| `storage_buckets` | `[]` | Vikunja ne déclare aucun bucket par défaut. |
| `gcs_volumes` | `[]` | Montages de volume GCS Fuse via le pilote CSI. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | Options CMEK. |
| `max_images_to_retain` | `7` | Nombre maximal d'images récentes d'Artifact Registry à conserver. |
| `delete_untagged_images` | `true` | Supprimer automatiquement les images non taguées. |
| `image_retention_days` | `30` | Jours après lesquels les images sont éligibles à la suppression. |

### Groupe 15 — Redis {#group-15--redis}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Vikunja n'utilise pas Redis ; fourni pour assurer la parité des conventions du module socle. |
| `redis_host` / `redis_port` | `""` / `6379` | Détails de connexion Redis, pertinents uniquement si `enable_redis = true`. |

`redis_auth` est déclaré mais **non transmis** par ce module, sa configuration n'a donc aucun effet.

### Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Moteur Cloud SQL ; fixé à PostgreSQL 15 par `Vikunja_Common` indépendamment de cette valeur. |
| `application_database_name` | `vikunja` | Nom de la base de données PostgreSQL. Immuable après le premier déploiement. |
| `application_database_user` | `vikunja` | Utilisateur de la base de données de l'application. Immuable après le premier déploiement. |
| `database_password_length` | `32` | Longueur du mot de passe généré (16–64). |
| `enable_auto_password_rotation` | `false` | Rotation du mot de passe de la base de données sans interruption de service. |
| `rotation_propagation_delay_sec` | `90` | Secondes à attendre après la rotation avant de redémarrer les pods. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Installation optionnelle d'extensions PostgreSQL. |

`enable_mysql_plugins` / `mysql_plugins` ne s'appliquent pas à Vikunja (PostgreSQL
uniquement). `sql_instance_name`, `sql_instance_base_name` et l'ensemble
`db_*_env_var_name` (`db_host_env_var_name`, `db_name_env_var_name`, `db_password_env_var_name`,
`db_port_env_var_name`, `db_user_env_var_name`) sont déclarés pour assurer
la parité des conventions et ne sont **pas référencés/transmis** par ce module.

### Group 17 — Backup Import / Restore {#group-17--backup-import--restore}

`enable_backup_import`, `backup_source`, `backup_file`, `backup_format` — restaurer
une sauvegarde (la base de données et le disque `/data`) dans un nouveau site.

**La sauvegarde contient la base de données et le disque `/data`.** Un CronJob,
`<service>-files-export`, s'exécute sur `backup_schedule`. Il sauvegarde d'abord la base de données, puis
prend un instantané du disque et l'archive. Chaque exécution produit une paire d'archives portant
le même nom : `backups/backup-TIME.tar.gz` (la base de données) et
`disk-backups/backup-TIME.tar.gz` (le disque : pièces jointes des tâches). Le CronJob
`<service>-db-export` est conservé, suspendu ; un job créé manuellement à partir de celui-ci sauvegarde
uniquement la base de données. Pour lancer une sauvegarde immédiate : `kubectl create job NAME --from=cronjob/<service>-files-export -n
NAMESPACE`. Les anciennes archives sont supprimées par paire : le job supprime ses propres archives de plus de
`backup_retention_days` une fois qu'une nouvelle est terminée et conserve les trois plus récentes, tandis
qu'une archive de disque est supprimée lorsque son archive de base de données a été supprimée. Une restauration s'effectue dans un nouveau site et
nécessite les deux archives dans son bucket de sauvegardes : la première étape du pod, `files-import`,
restaure le disque à partir de l'archive du même nom. Si cette archive est manquante, le pod ne
démarre pas et l'étape l'indique ; un objet vide `disk-backups/backup-TIME.none` permet de poursuivre
volontairement sans le disque. Voir [App_GKE](App_GKE.md), Group 17. *Testé en conditions réelles
sur Vaultwarden, qui utilise le même code de socle ; non exécuté sur Vikunja.*

### Groupe 19 — Domaine personnalisé, IP statique et réseau {#group-19--custom-domain-static-ip--networking}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisionner Ingress pour les noms d'hôtes personnalisés + certificat géré. |
| `application_domains` | `[]` | Noms d'hôtes à servir. |
| `reserve_static_ip` | `true` | IP externe stable sur les redéploiements. |
| `static_ip_name` | `""` | Nom de l'IP statique ; laisser vide pour une génération automatique. |

`network_name` est déclaré pour assurer la parité des conventions et n'est **pas référencé** (le
réseau est découvert automatiquement).

### Groupe 21 — Cloud Armor et CDN {#group-21--cloud-armor--cdn}

`enable_cloud_armor`, `admin_ip_ranges`, `cloud_armor_policy_name`, `enable_cdn` —
associer un WAF Cloud Armor et Cloud CDN au backend Ingress GKE.

### Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`,
`enable_audit_logging` — appliquer un périmètre VPC-SC et des Cloud Audit Logs détaillés.

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP intra-cluster. |
| `stage_service_cluster_ips` | Mappage des ClusterIP pour les services spécifiques à l'étape. |
| `service_external_ip` | IP externe du LoadBalancer (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Vikunja. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` / `database_user` | Nom / utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via le proxy d'authentification) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms des jobs de configuration et d'importation (facultatif). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et état CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (nom d'utilisateur : admin_username, siteadmin par défaut). |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan (plan-time).** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan (plan time) — un réplica en lecture sans son instance primaire, IAP sans identités autorisées, une incompatibilité `StatefulSet`/`Deployment`, des valeurs de quota mémoire sans suffixe binaire, ou un `container_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'une quelconque ressource ne soit créée, ce qui permet de détecter la plupart des erreurs en amont plutôt qu'au moment de l'apply ou à l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `VIKUNJA_SERVICE_JWTSECRET` (auto-généré) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate pour tout le monde. |
| `application_database_name` / `application_database_user` | Définir une fois | Critique | Immuable après le premier déploiement ; le renommage recrée la base de données/l'utilisateur et détruit toutes les données. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activation sans source/fichier de sauvegarde valide fait échouer le job d'importation ; sans l'archive de disque du même nom, le pod ne démarre pas. Restauration dans un nouveau site. |
| `stateful_pvc_enabled` | `true` | Élevé | Sans le PVC, les pièces jointes résident sur le disque éphémère du pod et sont perdues à chaque redémarrage de celui-ci. |
| `container_image_source` | `custom` | Élevé | `prebuilt` déploie l'image brute `scratch` sans correspondance de shell ni de point d'entrée — le conteneur ne peut pas mapper `DB_*` et échoue. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `min_instance_count` | `1` | Moyen | La validation de la variable elle-même autorise `0`–`1000` et aucune protection au moment du plan (plan-time) ne rejette `0` — la logique de déploiement d'App_GKE convertit silencieusement `min_instance_count=0` en un `min_replicas` de `1` lors de l'apply (`local.min_instance_count > 0 ? local.min_instance_count : 1`), de sorte que le nombre de réplicas déployé diverge silencieusement de la configuration au lieu d'échouer avec une erreur. |
| `registration` | `closed` | Élevé | Un site issu d'une ancienne version du module maintient les inscriptions ouvertes tant que vous ne modifiez pas ce paramètre. Vérifiez d'abord ses comptes pour y repérer des inconnus ; le premier compte dispose généralement des droits les plus étendus. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Les entiers bruts sont des octets et bloquent toute planification de pod dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évacuer le pod pendant la maintenance sans protection de disponibilité. |
| `backup_retention_days` | `7` (augmenter pour la production) | Moyen | Trop court pour la rétention de conformité. |
| `db_*_env_var_name`, `redis_auth`, `extra_service_ports`, `sql_instance_name`/`sql_instance_base_name`, `network_name`, `gke_cluster_selection_mode`, `prereq_gke_subnet_cidr`, `binauthz_evaluation_mode` | Laisser par défaut | Faible | Déclaré pour assurer la parité des conventions du socle, mais non transmis/référencé par ce module — sa configuration n'a aucun effet sur le déploiement. |

---

Pour en savoir plus sur les comportements du socle mentionnés ici — IAM et Workload Identity,
mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez
**[App_GKE](App_GKE.md)**. La configuration applicative spécifique à Vikunja partagée
avec la variante Cloud Run est décrite dans
**[Vikunja_Common](Vikunja_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Vikunja sur GKE Autopilot](../labs/Vikunja_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Vikunja sur Google Cloud Run](Vikunja_CloudRun.md) — la même application sur Cloud Run, si vous avez besoin de l'autre cible de déploiement.
- [Vikunja Common — Configuration d'application partagée](Vikunja_Common.md) — la configuration partagée par les deux cibles de déploiement.
