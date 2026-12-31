---
title: "PhpMyAdmin on GKE Autopilot"
description: "Configuration reference for deploying PhpMyAdmin on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/PhpMyAdmin_GKE.md @ 2ea88681 sha256:1a0b327df5fb -->

# PhpMyAdmin sur GKE Autopilot {#phpmyadmin-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PhpMyAdmin_GKE.png" alt="PhpMyAdmin on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

phpMyAdmin est l'outil Web open-source (GPLv2) le plus populaire pour administrer des bases de données MySQL et MariaDB via le navigateur : parcourir et modifier des tables, exécuter du SQL, gérer les utilisateurs et importer/exporter des données. Ce module déploie phpMyAdmin sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par phpMyAdmin, ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls et le cycle de vie du déploiement —, référez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## Ce que coûte PhpMyAdmin sur RAD et comment cela se compare {#what-phpmyadmin-costs-on-rad-and-how-that-compares}

**Exécuter PhpMyAdmin dans votre propre projet Google Cloud coûte environ 24,04 US$/mois en infrastructure, plus des frais de module uniques de 40 crédits RAD** (dimensionné à 0,5 vCPU / 0,5 GiB sur les pods GKE Autopilot). RAD prélève les frais de module une seule fois, au moment du déploiement — jamais lors d'une mise à jour (Update) —, et les builds sont inclus dans le prix. L'utilisation de Google Cloud proprement dite est facturée sur votre propre compte de facturation au tarif public de Google. Sur un projet **géré par RAD**, les mêmes ressources sont comptabilisées à l'heure en crédits au tarif public majoré de la marge de RAD (environ 62 crédits/jour) et les frais de module sont réduits de 10 %, soit 36 crédits. Consultez la section « Mettre en pause gratuitement » ci-dessous pour savoir comment un déploiement PhpMyAdmin géré par RAD peut être arrêté sans coût de fonctionnement jusqu'à ce que vous en ayez à nouveau besoin (ou consultez le [guide Cloud Run](PhpMyAdmin_CloudRun.md) pour découvrir l'option la plus économique).

### Ce que vous payez sur RAD {#what-you-pay-on-rad}

| Élément | Propre projet | Projet géré par RAD |
|---|---|---|
| Frais de module | 40 crédits (une seule fois) | 36 crédits (une seule fois) |
| Builds | Inclus dans le prix : aucun frais de build à la création, 5 mises à jour par mois (mois civil UTC) gratuites puis 2 crédits chacune, aucun frais en cas de suppression ou de build échoué (jusqu'à 10 builds échoués par jour UTC). Les sessions de lab et les projets clients constituent une exception : ils sont toujours facturés à la minute pour le temps de build | Identique |
| Coût de fonctionnement Google Cloud | ~24,04 $/mois, facturé sur votre propre compte de facturation au tarif public de Google | ~62 crédits/jour, comptabilisés à l'heure au tarif public + marge de RAD |

Votre premier déploiement réussi sur RAD est exonéré des frais de module, quel que soit leur montant : une seule fois par compte, pour un module que vous déployez et payez vous-même (dans une solution, les frais d'une seule application : la première qui réussit ; jamais pour une session de lab ou un projet client).

**Coût de fonctionnement par défaut dans votre propre projet**

| Ressource | US$/mois (tarif public Google, us-central1) |
|---|---|
| Pod GKE Autopilot, 0,5x vCPU / 0,5 GiB | 18,04 |
| Cloud NAT et mise en réseau | 5 |
| Cloud Storage (add-ons, sauvegardes) | 1 |
| Frais de gestion du cluster GKE\* | Partagés entre toutes les apps GKE du projet ; 0 $ s'il s'agit de votre seul cluster, sinon ~73 |
| **Total** | **24,04 $** |

\* Non inclus dans le total ci-dessus — ces frais sont partagés entre toutes les apps GKE s'exécutant dans le même projet, ils sont donc de 0 $ s'il s'agit de votre unique cluster GKE.

### Comment cela se compare {#how-it-compares}

- Nous n'avons pas pu vérifier de prix SaaS commercial actuel et directement comparable pour ce projet open-source exact, la comparaison honnête est donc un serveur nu autogéré : Hetzner CPX22 (2 vCPU/4 Go, ~24 $/mois), un Droplet DigitalOcean 2 vCPU/4 Go (~24 $/mois) ou une instance GCP Compute Engine e2-standard-2 (2 vCPU/8 Go, ~49 $/mois). L'empreinte de cette application (1 vCPU ou moins, 1 GiB ou moins) est inférieure à n'importe laquelle de ces catégories, de sorte qu'une machine nue autogéré de taille équivalente coûterait moins cher que les chiffres ci-dessus — mais vous auriez toujours à votre charge chaque correctif, sauvegarde et mise à jour de sécurité.
- RAD ne prétend **pas** battre un VPS nu sur le prix affiché — ce n'est généralement pas le cas. Ce que RAD apporte pour un montant similaire ou comparable en dollars, c'est une base de données gérée, des identifiants stockés dans Secret Manager, la surveillance et une mise à jour (Update) en un clic, ce qu'aucun VPS nu ne vous offre gratuitement.
- Sur un VPS nu, c'est vous qui appliquez les correctifs de sécurité du système d'exploitation et de la base de données, qui réalisez et testez les sauvegardes, et qui renouvelez les certificats ; le Cloud SQL géré, Secret Manager et la surveillance de RAD gèrent ces trois aspects pour vous.

### Mettre en pause gratuitement : supprimer un projet géré par RAD, le restaurer lorsque vous en avez besoin {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

C'est l'option phare sur un projet **géré par RAD**, et elle est gratuite pendant la mise en pause. La suppression d'un projet géré par RAD dissocie d'abord sa facturation, puis demande à Google de supprimer le projet lui-même — via la suppression douce récupérable de 30 jours propre à Google. Contrairement à la suppression d'un module unique, cela ne détruit pas la base de données, les machines virtuelles ou les ressources de calcul une par une : le tout s'arrête simplement et, la facturation étant déjà dissociée, aucun frais n'est engendré pendant l'attente.

> **Une restauration n'est pas garantie — conservez vos propres sauvegardes.** Les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables après leur restauration ; par conséquent, la restauration ne peut pas être considérée comme une méthode fiable pour récupérer un projet supprimé. Avant de procéder à une suppression, assurez-vous d'avoir effectué des sauvegardes appropriées des données et de la configuration de l'application et de les avoir stockées en dehors du projet. Si une restauration échoue ou si le projet restauré ne fonctionne pas, la solution de secours consiste à redéployer l'application (voir la section suivante) et à restaurer sa configuration et ses données à partir de ces sauvegardes.

La restauration — dans un délai de 30 jours et réalisée uniquement par le propriétaire du projet — demande à Google d'annuler la suppression du projet et de rattacher son compte de facturation, puis vous invite à exécuter une mise à jour (Update) sur chaque déploiement pour confirmer que tout est revenu. Comme rien n'a été individuellement détruit, cette mise à jour constate que les mêmes ressources sont déjà présentes : il s'agit d'une vérification, et non d'une reconstruction, et une mise à jour ne refacture jamais les frais de module. Les mises à jour sont incluses dans le prix (5 par mois pour chaque déploiement), de sorte qu'une restauration ne coûte normalement aucun crédit. Ce que cela requiert : vous devez être propriétaire du projet (et non vous contenter de confier sa facturation à RAD), vous devez effectuer la restauration vous-même dans les 30 jours — passé ce délai, Google supprime définitivement le projet — et la restauration est admise comme la création d'un nouveau projet, de sorte que votre solde de crédits achetés doit toujours couvrir le plancher du palier (100 crédits pour le palier bac à sable utilisé par la plupart des études et démonstrations). Selon Google, la plupart des services sont à nouveau pleinement opérationnels dans les 36 heures suivant une restauration.

**Une véritable lacune :** les sauvegardes nocturnes sont écrites dans un compartiment (bucket) à l'intérieur du projet, et ce compartiment conserve les objets supprimés pendant seulement 7 jours (suppression douce Cloud Storage, telle que configurée par le module), ne comptez donc pas sur le compartiment de sauvegarde une fois que vous supprimez le projet — même si le projet lui-même reste récupérable pendant 30 jours. Si vous avez personnalisé ce déploiement et souhaitez conserver ce travail, copiez une sauvegarde à l'extérieur (sur Google Drive ou dans un compartiment hors du projet) avant la suppression. Pour une installation par défaut ne contenant rien d'irremplaçable, cela n'a pas d'importance.

### Payer uniquement pendant l'utilisation, l'autre méthode : supprimer et redéployer {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

L'autre levier, pour un **propre projet** (ou un projet géré par RAD dont la fenêtre de restauration de 30 jours est dépassée), consiste à supprimer complètement PhpMyAdmin et à le redéployer ultérieurement. Un redéployement facture à nouveau les frais de module (les builds sont inclus) — **40 crédits** au total pour ce module.

La suppression ne permet de réaliser des économies que si PhpMyAdmin devait de toute façon rester inutilisé assez longtemps pour compenser ce coût de redéployement par rapport à son propre coût de fonctionnement — pour ce module, cela représente environ 6 jours ou plus d'inactivité, sur la base de son propre coût de fonctionnement de 24,04 US$/mois mentionné ci-dessus. La majeure partie de ce coût de fonctionnement provient généralement de la base de données et des machines virtuelles de fichiers/cache partagées, qui ne s'arrêtent que lorsque plus rien dans le projet ne les utilise. Par conséquent, supprimer cette application seule n'économise que sa propre part de ressources de calcul si d'autres éléments partagent le projet.

**Conservez d'abord les données :** les sauvegardes nocturnes vont dans un compartiment situé à l'intérieur du déploiement et sont supprimées avec lui, pensez donc à copier la dernière sauvegarde avant la suppression si vous souhaitez la conserver.

### Sessions de lab et environnements gérés {#lab-sessions-and-managed-environments}

- **Sessions de lab, pour la formation :** un formateur lance une session pour une classe. Chaque participant dispose de l'application dans son propre projet Google Cloud pendant une durée de 15 minutes à 24 heures, dans le cadre d'un quota défini par le formateur. Alternativement, le formateur crée un environnement partagé unique pour toute la classe, et tout le monde utilise la même application ainsi que ses données. Soit le formateur finance chaque place, soit chaque participant paie pour son propre compte. Tout est supprimé à la fin de la session et les crédits inutilisés sont restitués au formateur.
- **Environnements gérés, pour les cabinets de conseil :** un partenaire exécute l'application pour un client à partir d'un portefeuille cloisonné qu'il finance, et règle directement avec le client. Si le solde du portefeuille s'épuise, la facturation s'interrompt et les données sont conservées, de sorte que personne ne reçoit de frais imprévus. À la fin, le partenaire remet le projet au client et les déploiements deviennent ceux du client.
- Les crédits peuvent être achetés dans plus de 20 devises, notamment le XAF, le XOF, le NGN, le GHS, le KES et le ZAR, par carte bancaire, virement ou paiement mobile.

**Sources (8 octobre 2026) :** prix publics de l'API Google Cloud Billing Catalog ; [radmodules.dev/pricing](https://radmodules.dev/pricing) pour les frais propres de RAD et les estimations de crédits journaliers ; [Resource Manager : supprimer et restaurer des projets](https://cloud.google.com/resource-manager/docs/delete-restore-projects) pour les mécanismes de mise en pause et de restauration.

## 1. Vue d'ensemble {#1-overview}

phpMyAdmin s'exécute en tant que charge de travail Web **PHP + Apache sans état** (stateless) sur GKE Autopilot. C'est l'un des déploiements les plus légers de ce référentiel — il ne connecte que les services dont il a réellement besoin :

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Calcul | GKE Autopilot | Pods PHP/Apache, mis à l'échelle automatiquement ; facturation basée sur le CPU/la mémoire demandés |
| Base de données | **Aucune provisionnée** | phpMyAdmin ne possède pas sa propre base de données ; il se connecte à un serveur MySQL/MariaDB *externe* que vous lui indiquez |
| Stockage d'objets | **Aucun** | Sans état — aucun compartiment GCS n'est créé |
| Cache | Redis (optionnel, désactivé) | Uniquement pour la limitation du taux (rate-limiting) / détection des bots sur les déploiements publics ; non requis |
| Secrets | **Aucun généré** | phpMyAdmin ne détient aucun secret ; les utilisateurs se connectent avec les identifiants propres au serveur MySQL cible |
| Image de conteneur | Artifact Registry | Build personnalisé léger `FROM phpmyadmin/phpmyadmin`, mis en miroir et épinglé par tag |
| Ingress | Cloud Load Balancing | Service LoadBalancer externe par défaut ; domaine personnalisé optionnel + certificat géré |

**Valeurs par défaut judicieuses qu'il est bon de connaître au départ :**

- **Aucune base de données n'est provisionnée pour phpMyAdmin.** `database_type = "NONE"` est fixe et appliqué par une règle de validation au moment du plan. phpMyAdmin est un *client* — il administre un serveur MySQL situé ailleurs (l'IP privée Cloud SQL de la plateforme, une autre instance Cloud SQL ou tout hôte MySQL/MariaDB accessible). Rien ici ne crée ce serveur.
- **La cible MySQL est sélectionnée par des variables d'environnement, et non par du code.** `PMA_ARBITRARY = "1"` (la valeur par défaut) affiche une boîte de saisie de serveur sur la page de connexion afin que les utilisateurs y saisissent n'importe quel hôte. Définissez `pma_host` (et `PMA_ARBITRARY = "0"`) pour épingler un serveur unique.
- **Aucun secret n'est généré.** Il n'y a pas de clé de chiffrement, de secret JWT ou de mot de passe d'application à protéger. L'authentification s'effectue auprès des comptes propres au *serveur de base de données cible* (authentification par cookie).
- **Déploiement sans état (Stateless), 1 réplica minimum.** `workload_type` utilise par défaut un `Deployment` (et non un StatefulSet — il n'y a pas d'état par pod) et GKE maintient au moins un réplica en cours d'exécution (pas de mise à l'échelle à zéro) afin que la console soit toujours accessible.
- **Exposé via un LoadBalancer externe** (`service_type = "LoadBalancer"`). Étant donné que phpMyAdmin est un outil d'administration de bases de données puissant, envisagez sérieusement de le placer derrière **IAP** (via Ingress) ou de restreindre le LoadBalancer avant de l'exposer à Internet.
- **NFS et Redis sont désactivés par défaut.** phpMyAdmin ne conserve aucun état ; activez Redis uniquement pour la protection contre les abus sur un déploiement public.
- **Le conteneur écoute sur le port 80** (Apache `apache2-foreground`).

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

Toutes les commandes supposent que vous avez exécuté `gcloud container clusters get-credentials <cluster> --region <region> --project <project>` et que `PROJECT`, `REGION` et `NAMESPACE` sont définis. L'espace de noms (namespace) et les autres identifiants sont indiqués dans les [Sorties](#5-outputs) du déploiement.

### A. GKE Autopilot — la charge de travail phpMyAdmin {#a-gke-autopilot--the-phpmyadmin-workload}

Les pods phpMyAdmin sont planifiés sur Autopilot, qui facture le CPU et la mémoire demandés par les pods. Le composant Horizontal Pod Autoscaling dimensionne le déploiement entre le nombre minimal et maximal de réplicas. Le conteneur écoute sur le **port 80**.

- **Console :** Kubernetes Engine → Workloads → sélectionnez la charge de travail phpMyAdmin pour voir les pods et les événements. Kubernetes Engine → Services & Ingress affiche l'IP externe.
- **CLI :**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  # Confirm the MySQL-target env vars injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep PMA_
  ```

Consultez [App_GKE](App_GKE.md) pour savoir comment Autopilot, la mise à l'échelle et le type de charge de travail (Deployment vs StatefulSet) sont gérés.

### B. The target MySQL/MariaDB server (external) {#b-the-target-mysqlmariadb-server-external}

phpMyAdmin ne provisionne **pas** de base de données — il se connecte à une base existante. Cette cible est sélectionnée via `pma_host` / `pma_port` (fixe) ou `PMA_ARBITRARY = "1"` (l'utilisateur saisit l'hôte lors de la connexion). Un modèle courant consiste à pointer phpMyAdmin vers l'IP privée Cloud SQL partagée de la plateforme :

- **Console :** SQL → sélectionnez l'instance pour trouver son **IP privée** et son nom de connexion.
- **CLI :**
  ```bash
  # Find a MySQL instance's private IP to use as pma_host:
  gcloud sql instances list --project "$PROJECT" --filter="databaseVersion~MYSQL"
  gcloud sql instances describe <instance-name> --project "$PROJECT" \
    --format='value(ipAddresses[0].ipAddress)'
  ```

Les pods atteignent directement un serveur MySQL à IP privée via le réseau VPC du cluster (aucun proxy d'authentification Auth Proxy n'est nécessaire — `enable_cloudsql_volume` est réglé sur `false` pour phpMyAdmin car il n'utilise pas l'intégration Cloud SQL propre à la plateforme). Les utilisateurs s'authentifient sur la page de connexion de phpMyAdmin avec les comptes MySQL propres à cette base de données.

### C. Cloud Storage {#c-cloud-storage}

**Non utilisé.** phpMyAdmin est sans état et ne déclare aucun compartiment GCS. L'importation/exportation dans l'interface utilisateur de phpMyAdmin transmet les fichiers en flux continus par le navigateur, et non vers GCS.

### D. Redis (optional abuse protection) {#d-redis-optional-abuse-protection}

Redis est **désactivé par défaut** (`enable_redis = false`). Il n'intervient que si vous activez la limitation de débit (rate-limiting) / la détection des bots de phpMyAdmin sur un déploiement public. Lorsqu'il est laissé désactivé, phpMyAdmin fonctionne pleinement — Redis n'est pas requis pour un fonctionnement normal.

- **CLI (uniquement si activé) :**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS
  ```

### E. Secret Manager {#e-secret-manager}

**Aucun secret n'est généré par ce module.** phpMyAdmin ne détient aucune clé de chiffrement, aucun secret JWT ni aucun mot de passe d'application — la connexion s'effectue par rapport aux identifiants propres au serveur MySQL cible, saisis sur la page de connexion de phpMyAdmin et jamais stockés. Vous pouvez tout de même ajouter votre propre `secret_environment_variables`, que le socle matérialise via l'intégration Secret Store CSI.

- **Console :** Security → Secret Manager.
- **CLI :**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~phpmyadmin"
  ```

Consultez [App_GKE](App_GKE.md) pour en savoir plus sur l'intégration Secret Store CSI.

### F. Réseau et ingress {#f-networking--ingress}

Par défaut, la charge de travail est exposée par le biais d'une adresse IP externe Cloud Load Balancing (`service_type = "LoadBalancer"`). Un domaine personnalisé avec un certificat géré par Google peut être activé, et une adresse IP statique peut être réservée afin que l'adresse persiste après les redéployements. IAP (via Ingress) peut restreindre l'accès avec une connexion Google — ce qui est fortement recommandé pour un outil d'administration de bases de données.

- **Console :** Network services → Load balancing ; VPC network → IP addresses.
- **CLI :**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

Consultez [App_GKE](App_GKE.md) pour les détails concernant les domaines personnalisés, Cloud CDN et l'adresse IP statique.

### G. Cloud Logging et Monitoring {#g-cloud-logging--monitoring}

La sortie standard (stdout/stderr) des pods est acheminée vers Cloud Logging ; les métriques GKE vont vers Cloud Monitoring. Des tests de disponibilité (uptime checks) et des politiques d'alerte optionnels sont disponibles.

- **Console :** Logging → Logs Explorer ; Monitoring → Dashboards / Alerting.
- **CLI :**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Comportement de l'application PhpMyAdmin {#3-phpmyadmin-application-behaviour}

- **Pas de configuration de base de données au premier déploiement.** Il n'y a pas de job `db-init` ni de schéma à créer — phpMyAdmin n'a pas sa propre base de données. Le pod est prêt dès qu'Apache/PHP démarre.
- **Pas de migrations, pas de clés immuables.** phpMyAdmin ne stocke rien entre les redémarrages, il n'y a donc aucun schéma à migrer et aucune clé cryptographique susceptible d'être corrompue lors d'un redéployement. Les mises à jour progressives (rolling updates) et les montées de version présentent peu de risques.
- **Déploiement sans état (Stateless).** `workload_type` se résout en un `Deployment` et `stateful_pvc_enabled` est désactivé — il n'y a aucun état par pod à préserver. Une mise à jour progressive est sûre car les pods ne partagent aucun volume ni verrou.
- **Connexion par cookie.** Les utilisateurs se connectent sur la page phpMyAdmin avec **le nom d'utilisateur et le mot de passe propres au serveur MySQL cible** ; la session réside dans un cookie à courte durée de vie. phpMyAdmin ne conserve jamais ces identifiants de manière persistante, et il n'y a pas de « compte administrateur » phpMyAdmin à créer après le déploiement.
- **Sélection de la cible MySQL.** Vérifiez les variables d'environnement `PMA_*` injectées sur le pod en cours d'exécution :
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep PMA_
  ```
  Avec `PMA_ARBITRARY = "1"`, la page de connexion affiche un champ de serveur ; avec un paramètre `pma_host` fixe, les utilisateurs voient uniquement le nom d'utilisateur et le mot de passe pour ce serveur unique.
- **Chemin de santé (Health path).** Les sondes de démarrage (startup), de vivacité (liveness) et de disponibilité (readiness) ciblent `/` — Apache y sert la page de connexion avec un code `200` dès que PHP est démarré. Le premier démarrage est rapide ; aucune longue fenêtre de migration n'est requise.
- **Posture de sécurité.** phpMyAdmin expose l'administration complète de la base de données à quiconque peut atteindre le LoadBalancer *et* détient des identifiants MySQL valides. Protégez-le avec IAP ou restreignez le service, et définissez `PMA_ARBITRARY = "0"` avec un paramètre `pma_host` fixe si les utilisateurs ne doivent accéder qu'à un seul serveur.

---

## 4. Variables de configuration {#4-configuration-variables}

Les variables sont regroupées exactement comme elles apparaissent sur la plateforme de déploiement. Seuls les paramètres spécifiques ou notables pour phpMyAdmin sont répertoriés ; toutes les autres entrées sont héritées de [App_GKE](App_GKE.md) avec leur comportement et leurs valeurs par défaut standard.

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
| `support_users` | `[]` | Adresses e-mail disposant de l'accès au projet et des alertes de surveillance. |
| `resource_labels` | `{}` | Étiquettes (labels) appliquées à toutes les ressources. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Group 3 — Application Identity & MySQL Target {#group-3--application-identity--mysql-target}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `application_name` | `phpmyadmin` | Nom de base pour les ressources. Ne pas modifier après le premier déploiement. |
| `application_version` | `latest` | Tag de l'image phpMyAdmin ; `latest` se résout vers le tag épinglé `5.2.2`. À épingler explicitement en production. |
| `pma_arbitrary` | `"1"` | `"1"` affiche une boîte de saisie de serveur (les utilisateurs saisissent n'importe quel hôte) ; `"0"` restreint à `pma_host`. |
| `pma_host` | `""` | Hôte MySQL/MariaDB fixe (injecté en tant que `PMA_HOST`). Laisser vide en mode arbitraire ; définir sur une IP privée Cloud SQL pour épingler un serveur. |
| `pma_port` | `"3306"` | Port MySQL cible (injecté en tant que `PMA_PORT`). |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 4 — Image de conteneur et exécution {#group-4--container-image--runtime}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `deploy_application` | `true` | Définir `false` pour provisionner uniquement l'infrastructure. |
| `container_image_source` | `custom` | phpMyAdmin est fourni sous la forme d'un build personnalisé léger (`FROM phpmyadmin/phpmyadmin`) ; conserver `custom`. |
| `container_port` | `80` | Apache écoute sur le port 80. **Codé en dur (Hardcoded)** — la sortie de configuration de `PhpMyAdmin_Common` fixe `container_port = 80` sans qu'aucune entrée `container_port` ne soit transmise depuis cette variable, de sorte que la définition d'une valeur différente dans `deploy.tfvars` n'a aucun effet sur la charge de travail déployée. |
| `min_instance_count` | `1` | Réplicas minimums ; GKE ne propose pas de mise à l'échelle à zéro, conserver ≥ 1 pour que la console soit accessible. **Codé en dur (Hardcoded)** — `phpmyadmin.tf` fusionne `min_instance_count = 1` directement dans la configuration de l'application que `App_GKE` déploie (`local.selected_module.min_instance_count`, et non le paramètre de niveau supérieur `var.min_instance_count`), de sorte que cette entrée est insensible aux surcharges de l'utilisateur. |
| `max_instance_count` | `3` | Réplicas maximums. |
| `enable_cloudsql_volume` | `false` | phpMyAdmin n'utilise pas l'intégration Cloud SQL de la plateforme ; il se connecte directement à un hôte MySQL externe. |
| `enable_image_mirroring` | `true` | Mettre en miroir l'image phpMyAdmin dans Artifact Registry. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `environment_variables` | `{}` | Paramètres non secrets supplémentaires. `PMA_HOST` / `PMA_PORT` / `PMA_ARBITRARY` sont définis à partir des entrées du groupe 3. |
| `secret_environment_variables` | `{}` | Optionnel — phpMyAdmin ne génère aucun secret propre. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 6 — Backend GKE et cluster {#group-6--gke-backend--cluster}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | LoadBalancer externe par défaut. Envisager `ClusterIP` derrière un Ingress protégé par IAP pour un outil d'administration de bases de données. |
| `workload_type` | `null` → `Deployment` | Déploiement sans état (Stateless) ; aucun StatefulSet nécessaire. |
| `session_affinity` | `None` | Non requis — phpMyAdmin ne détient aucun état de session par pod au-delà du cookie du navigateur. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 12 — Backend de base de données {#group-12--database-backend}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `database_type` | `NONE` | Fixe et appliqué par une règle de validation au moment du plan. phpMyAdmin n'a pas sa propre base de données. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 13 — Système de fichiers (NFS) {#group-13--filesystem-nfs}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_nfs` | `false` | phpMyAdmin est sans état — NFS n'est pas requis. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

### Groupe 15 — Cache Redis {#group-15--redis-cache}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_redis` | `false` | Limitation de débit / détection des bots optionnelle pour les déploiements publics ; non requis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Point de terminaison (endpoint) Redis si activé. |

Toutes les autres entrées suivent le comportement standard d'App_GKE.

---

## 5. Sorties {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Kubernetes. |
| `namespace` | Espace de noms (namespace) dans lequel s'exécute la charge de travail. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Table de correspondances des ClusterIP pour les services spécifiques à un stage. |
| `service_external_ip` | Adresse IP du LoadBalancer externe (lorsqu'une adresse IP statique est réservée). |
| `service_url` | URL pour accéder à phpMyAdmin. |
| `storage_buckets` | Compartiments Cloud Storage créés (vides pour phpMyAdmin). |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | État de la surveillance et canaux. |
| `initialization_jobs` | Noms des jobs d'installation (vides pour phpMyAdmin). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants du projet. |
| `cicd_enabled` / `cicd_configuration` | État et détails de la CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails GitHub de la CI/CD. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt(e). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | État de VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journaux d'audit et état CMEK. |

---

## 6. Pièges de configuration et valeurs par défaut judicieuses {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md) et d'une règle locale au module (`validation.tf`), qui valident les valeurs *et les combinaisons* au moment du plan — `database_type` autre que `NONE`, IAP sans identifiants OAuth, `min_instance_count` supérieur à `max_instance_count`. Une configuration non valide fait échouer le **plan** en affichant une erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `service_type` / `enable_iap` | Restreindre ou protéger avec IAP | Critique | phpMyAdmin assure une administration complète des bases de données ; un LoadBalancer externe non authentifié expose chaque serveur MySQL accessible au credential-stuffing et aux attaques par force brute. |
| `pma_host` + `PMA_ARBITRARY = "0"` | Épingler un serveur pour un accès ciblé | Élevé | Avec `PMA_ARBITRARY = "1"`, les utilisateurs peuvent cibler *n'importe quel* hôte MySQL accessible, élargissant ainsi la surface d'impact d'une session compromise. |
| `database_type` | `NONE` (fixe) | Élevé | Toute autre valeur fait échouer la règle de validation du module au moment du plan — cela provisionnerait par ailleurs une instance Cloud SQL inutilisée et engendrerait des coûts. |
| `min_instance_count` | `1` | Élevé | GKE exige min ≥ 1 ; la règle de validation rejette `min > max`. Conserver 1 garantit que la console est toujours accessible. |
| `enable_iap` sans identifiants OAuth | Fournir `iap_oauth_client_id`/`_secret` | Élevé | Activer IAP sans identifiants le désactive silencieusement, exposant phpMyAdmin sans authentification — bloqué par une règle de validation au moment du plan. |
| `application_version` | Épingler explicitement (ex. `5.2.2`) | Moyen | `latest` se résout aujourd'hui vers le tag épinglé `5.2.2` ; à épingler en production pour qu'un changement de tag en amont ne modifie jamais l'image à votre insu. |
| `enable_cloudsql_volume` | `false` | Faible | phpMyAdmin se connecte directement à un hôte MySQL externe et n'utilise pas l'intégration Cloud SQL de la plateforme ; laisser cette option désactivée est correct. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique (autoscaling), ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization et VPC-SC —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à phpMyAdmin et partagée avec la variante Cloud Run est décrite dans **[PhpMyAdmin_Common](PhpMyAdmin_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : PhpMyAdmin sur GKE Autopilot](../labs/PhpMyAdmin_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [PhpMyAdmin sur Google Cloud Run](PhpMyAdmin_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [PhpMyAdmin Common — Configuration d'application partagée](PhpMyAdmin_Common.md) — la configuration partagée par les deux cibles de déploiement.
