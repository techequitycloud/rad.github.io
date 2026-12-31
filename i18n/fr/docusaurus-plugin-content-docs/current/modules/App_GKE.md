---
title: "Module App GKE — Guide de configuration"
description: "Référence de configuration pour déployer une application sur GKE Autopilot avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/App_GKE.md @ 3499d464 sha256:83c7b25ce99d -->

# Module App GKE — Guide de configuration {#app-gke-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/App_GKE.png" alt="App GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit chaque variable de configuration disponible dans le module `App GKE`, organisée par groupes fonctionnels. Pour chaque variable, il détaille les options disponibles, les implications de chaque choix et la façon de valider la configuration obtenue dans la console Google Cloud ou à l'aide des commandes CLI `gcloud` et `kubectl`.

---

## Services GCP déployés {#deployed-gcp-services}

Un déploiement `App GKE` entièrement configuré provisionne et intègre les services GCP suivants :

- **GKE Autopilot** — Cluster Kubernetes avec gestion automatique des nœuds, Horizontal Pod Autoscaler (HPA) et Vertical Pod Autoscaler (VPA) facultatif
- **Kubernetes Deployments / StatefulSets** — Contrôleur de charge de travail applicative avec dimensionnement configurable des réplicas et stratégie de mise à jour progressive (rolling update)
- **Kubernetes Services** — Exposition de l'application via ClusterIP interne, LoadBalancer externe ou NodePort
- **Cloud Build** — Pipeline de build d'images de conteneurs et déclencheur CI/CD connecté à GitHub
- **Artifact Registry** — Référentiel d'images de conteneurs avec politiques de nettoyage configurables et chiffrement CMEK facultatif
- **Cloud SQL** — Instance de base de données gérée PostgreSQL, MySQL ou SQL Server avec side-car Cloud SQL Auth Proxy
- **Cloud Storage (GCS)** — Buckets applicatifs avec montages facultatifs via le pilote CSI GCS Fuse au sein des pods
- **Cloud Filestore / VM GCE NFS** — Stockage persistant NFS partagé accessible simultanément par tous les réplicas de pods
- **Secret Manager** — Stockage sécurisé pour les mots de passe de base de données, les jetons GitHub et les secrets applicatifs ; injectés dans les pods via le pilote CSI Secrets Store
- **Workload Identity** — Authentification GCP sans clé pour les pods à l'aide de jetons de compte de service projetés (aucun fichier de clé)
- **Cloud Monitoring** — Tests de disponibilité, politiques d'alerte et canaux de notification pour `support_users`
- **Cloud Deploy** *(facultatif)* — Pipeline de livraison progressive à plusieurs étapes avec barrières de promotion et approbations manuelles facultatives
- **Cloud Armor** *(facultatif)* — Politique de sécurité WAF attachée au backend GKE Gateway
- **Identity-Aware Proxy** *(facultatif)* — Authentification basée sur l'identité Google appliquée au niveau de la passerelle (Gateway)
- **Certificate Manager** *(facultatif)* — Certificats SSL gérés par Google pour les domaines personnalisés via l'API GKE Gateway
- **VPC Service Controls** *(facultatif)* — Périmètre d'API limitant l'accès aux services GCP à l'intérieur du VPC et aux identités approuvées

---

## Prérequis {#prerequisites}

Avant de déployer App GKE :

1. **Projet GCP** avec facturation activée.
2. **Module Services GCP** (fournit les clusters partagés, Cloud SQL partagé, NFS partagé et Artifact Registry partagé). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme le provisionne automatiquement avant votre déploiement s'il n'existe pas déjà dans le projet cible. App GKE peut également fonctionner en mode autonome entièrement intégré (inline) sans Services GCP (`require_services_gcp_module = false`), mais chaque déploiement provisionne alors son propre VPC, cluster GKE, VM NFS et instance Cloud SQL.
3. **Autorisations IAM** : Le compte de service effectuant le déploiement requiert des autorisations étendues au niveau du projet (Éditeur de projet ou équivalent) pour créer des espaces de noms GKE, des utilisateurs Cloud SQL, des buckets GCS et des secrets Secret Manager.
4. **Secrets Secret Manager** référencés dans `secret_environment_variables` doivent exister avant le déploiement ; le déploiement échoue si un secret référencé est manquant.
5. Pour le **CI/CD** (`enable_cicd_trigger = true`) : un dépôt GitHub et soit un jeton d'accès personnel GitHub (Personal Access Token, portées : `repo`, `admin:repo_hook`), soit un ID d'installation GitHub App.
6. Pour **IAP** (`enable_iap = true`) : un client OAuth 2.0 créé préalablement (ID client et secret) depuis **APIs & Services → Credentials** et un écran de consentement OAuth configuré.
7. Pour l'**importation de sauvegarde** (`enable_backup_import = true`) : le fichier de sauvegarde doit être importé dans le bucket de sauvegarde GCS avant le déploiement.

---

## Trouver les noms de votre site {#finding-your-sites-names}

Chaque site possède ses propres noms, ce qui permet d'en faire cohabiter plusieurs dans un même projet. Les guides des applications individuelles les désignent sous les noms de `<service-name>`, `SERVICE_NAME`, etc. Ils se trouvent tous dans la section [Sorties](#outputs) du déploiement ; depuis la ligne de commande :

```bash
kubectl get pods -A -l app=APPLICATION_NAME      # its namespace and pods
kubectl get deploy,sts,svc,cronjob,job -n NAMESPACE
gcloud secrets list --project=PROJECT_ID --filter="name~APPLICATION_NAME"
```

| Nom | Description | Exemple (`vikunja`, tenant `demo`) |
|---|---|---|
| Nom du service | `application_name` + `tenant_id` + un code court (sortie `service_name`) | `vikunjademo1a2b3c4d` |
| Namespace | le nom du service, sauf si `namespace_name` est défini (sortie `namespace`) | `vikunjademo1a2b3c4d` |
| Workload | un Deployment ou un StatefulSet portant le nom du service. Une application qui conserve ses données sur son propre disque est un StatefulSet : écrivez `statefulset/` au lieu de `deploy/` | `statefulset/vikunjademo1a2b3c4d` |
| Container | `application_name` ; à côté, `cloud-sql-proxy` lorsque le site accède à sa base de données via le proxy (`enable_cloudsql_volume`) | `vikunja` |
| Label `app` | `application_name`, et **non** le nom du service | `app=vikunja` |
| Services additionnels | nom du service + `-` + leur nom ; labelliser `component=` avec leur nom | `…-redis`, `component=redis` |
| Jobs et CronJobs | nom du service + `-` + le nom du job (sortie `initialization_jobs`) | `vikunjademo1a2b3c4d-db-init` |
| Base de données et son utilisateur | généralement le nom du service (sorties `database_name`, `database_user`, là où l'app les répertorie) | `vikunjademo1a2b3c4d` |
| Mot de passe de la base de données | un secret (sortie `database_password_secret`, ou la liste ci-dessus) | `secret-cloudsql-…-vikunjademo1a2b3c4d` |
| Autres secrets | `secret-` + sortie `resource_prefix` + `-` + `application_name` + `-` + l'objet | `secret-demo1a2b3c4d-vikunja-jwt-secret` |
| Buckets | `gcs-` + nom du service + `-` + l'objet (sortie `storage_buckets`) | `gcs-…-data` |

- **Adresse Web.** App GKE crée une Gateway avec des routes, ou sans route un Service de type LoadBalancer ; jamais d'Ingress : `kubectl get gateway,httproute,svc -n NAMESPACE`.
- **Serveur de fichiers.** Par défaut, une machine virtuelle : `gcloud compute instances list --filter="name~nfs"`. `gcloud filestore instances list` n'affiche quelque chose que lorsque Filestore a été choisi.
- **Redis.** Par défaut, il s'exécute sur cette même machine, n'est accessible qu'à l'intérieur du réseau et demande un mot de passe ; `gcloud redis instances list` est alors vide. Pour vérifier s'il répond (`NOAUTH` ou `PONG` signifient tous deux oui ; l'adresse est `REDIS_HOST` dans le pod) :

  ```bash
  kubectl run redis-check --rm -i --restart=Never --image=redis:8 -n NAMESPACE -- redis-cli -h REDIS_HOST ping
  ```

- **Exécution de SQL.** La base de données ne dispose que d'une adresse privée, de sorte que `gcloud sql connect` ne peut pas l'atteindre. Utilisez **Cloud SQL → votre instance → Cloud SQL Studio** dans la console, ou un pod temporaire. Studio nécessite le rôle Cloud SQL Studio User (`roles/cloudsql.studioUser`) ou des droits équivalents ; sur MySQL `root` ne peut pas s'y connecter, utilisez donc l'utilisateur propre du site. Le pod, pour PostgreSQL :

  ```bash
  gcloud sql instances describe INSTANCE_NAME --format="value(ipAddresses[0].ipAddress)"   # DB_ADDRESS
  kubectl run sql --rm -it --restart=Never --image=postgres:17 -n NAMESPACE -- bash
  # in the pod; it asks for the password from the secret above:
  psql "host=DB_ADDRESS user=DATABASE_USER dbname=DATABASE_NAME sslmode=require"
  ```

  Pour MySQL :

  ```bash
  kubectl run sql --rm -it --restart=Never --image=mysql:8.4 -n NAMESPACE -- bash
  # in the pod:
  mysql -h DB_ADDRESS -u DATABASE_USER -p DATABASE_NAME
  ```

  Tout ce qui s'affiche lors d'une telle session est également consigné dans les logs du pod. Regardez avant de modifier : il s'agit de la base de données en production.

---

## Groupe 0 — Métadonnées du module et intégration à la plateforme {#group-0--module-metadata--platform-wiring}

Ces variables sont consommées par la plateforme de déploiement plutôt que par les ressources Terraform elles-mêmes. `explicit_secret_values` et `scripts_dir` sont renseignées par un module Application (wrapper) — tel que `Ghost_GKE` — qui appelle `App_GKE` en tant que module enfant ; elles doivent être laissées à leurs valeurs par défaut vides lors du déploiement autonome de `App_GKE`.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `module_description` | `string` | *(module blurb)* | Description lisible de l'objectif du module, affichée dans l'interface de la plateforme. Métadonnées uniquement — ne modifiez pas sauf en cas de personnalisation du module pour un fork. |
| `module_documentation` | `string` | `"https://docs.radmodules.dev/docs/modules/App_GKE"` | Lien vers la documentation externe de ce module, affiché dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `list(string)` | `["Services_GCP"]` | Autres modules de la plateforme devant être déployés avant celui-ci. Utilisé par la plateforme pour appliquer l'ordre de déploiement. Métadonnées uniquement. |
| `module_services` | `list(string)` | `["GKE Autopilot", …]` | Services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `number` | `0` | Crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `bool` | `false` | Lorsque `true`, les frais de module ne peuvent être payés qu'à partir de crédits achetés (abonnement ou recharge), et non depuis des crédits offerts gratuits ou des crédits d'événements. |
| `enable_purge` | `bool` | `true` | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. Définissez `false` pour conserver les ressources après la suppression du module, afin de vous protéger contre la perte accidentelle de données. Métadonnées uniquement. |
| `public_access` | `bool` | `true` | Contrôle si ce module est listé publiquement dans le catalogue de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `bool` | `true` | Lorsque `true`, le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par `Services_GCP` n'est détecté dans le projet. `false` permet un déploiement autonome avec des ressources de prérequis intégrées. Les modules d'application le transmettent, à l'exception de PeerTube, Plain Ledger, RadFarm, STL et de l'application Sample, qui ont besoin de `Services GCP`. Avec son propre cluster, la première installation nécessite deux exécutions : la première crée le cluster, la seconde l'application. |
| `shared_users` | `list(string)` | `[]` | Utilisateurs pouvant afficher et déployer ce module, quel que soit le paramètre `public_access`. |
| `technical_support_users` | `list(string)` | `[]` | Utilisateurs responsables de la fourniture du support technique pour ce module. Le portail de déploiement achemine les demandes de support vers ces adresses. Métadonnées uniquement. |
| `resource_creator_identity` | `string` | `"rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com"` | Compte de service utilisé par Terraform pour créer et gérer les ressources. Remplacez-le par un compte de service spécifique au projet pour les déploiements de production. Seul le socle `App_GKE` se connecte avec ce compte. Les ressources propres et les recherches de l'application utilisent le compte qui exécute le déploiement, ce compte a donc besoin des mêmes droits dans le projet ; nommer un autre compte ici ne les remplace pas. |
| `impersonation_service_account` | `string` | `""` | Compte de service dont l'identité doit être empruntée lorsque les scripts shell (découverte, mise en miroir des images, configuration NFS) appellent les API GCP. Laissez vide pour utiliser le compte qui exécute le déploiement. Ce compte a besoin de droits dans le projet dans les deux cas. |
| `job_execution_wait_timeout` | `number` | `900` | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (`db-create`) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de rester figé jusqu'au délai d'expiration global du build. |
| `explicit_secret_values` | `map(string)` | `{}` | Valeurs de secrets brutes fournies directement par un module wrapper. Les clés doivent correspondre aux entrées de `secret_environment_variables`. Lorsqu'elles sont fournies, la recherche de source de données Secret Manager lors du plan est ignorée pour ces clés, ce qui permet au premier apply de réussir avant que les secrets n'existent. |
| `scripts_dir` | `string` | `""` | Répertoire contenant les scripts d'initialisation et d'utilitaires. Par défaut, utilise le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lorsqu'un module wrapper fournit des scripts personnalisés. |
| `requires_services` | `object` | `{ create_postgres = true, create_network_filesystem = true, create_google_kubernetes_engine = true, … }` | Mappage explicite des ressources provisionnées par Services GCP dont ce module a besoin. La plateforme lit ce mappage — et non `module_services`, qui est une liste lisible pour l'interface de confirmation du déploiement — pour déterminer quelles options `create_*` de Services GCP doivent être activées lors de l'auto-provisionnement ou de la mise à jour du déploiement partagé de Services GCP pour le projet de destination. Les clés reflètent exactement le nom des variables booléennes de Services GCP : `create_postgres`, `create_mysql`, `create_redis`, `create_network_filesystem`, `create_filestore_nfs`, `create_google_kubernetes_engine`, `create_firestore`, `enable_alloydb`. `create_redis` et `create_filestore_nfs` valent par défaut `false` car le chemin de déploiement automatisé utilise la VM NFS+Redis Compute Engine (`create_network_filesystem`) ; le passage à Memorystore/Filestore géré est une optimisation manuelle post-déploiement. |

---

## Groupe 1 — Projet et identité {#group-1--project--identity}

Ces variables établissent le contexte du projet GCP. Elles doivent être configurées correctement avant que tout déploiement ne puisse aboutir.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `project_id` | `string` | *(requis)* | L'ID du projet GCP dans lequel toutes les ressources sont provisionnées. Tous les noms de ressources, associations IAM et appels d'API sont limités à ce projet. Doit comporter de 6 à 30 caractères minuscules et commencer par une lettre. |
| `region` | `string` | `"us-central1"` | Région GCP utilisée lorsqu'aucun mappage de sous-réseau Services GCP ne peut être découvert automatiquement. À remplacer pour les déploiements en dehors de `us-central1`. |

### Exploration dans GCP — Groupe 1 {#exploring-in-gcp--group-1}

**Google Cloud Console :**
- **Confirmation du projet :** Le nom et l'ID du projet sont affichés dans la barre de navigation supérieure. Accédez à **Home → Dashboard** pour vérifier que vous êtes dans le bon projet.
- **Région du cluster GKE :** Accédez à **Kubernetes Engine → Clusters** pour confirmer que la région du cluster correspond à la région de déploiement attendue.

**CLI gcloud :**
```bash
# Confirm the project exists and is active
gcloud projects describe PROJECT_ID

# List GKE clusters in the project
gcloud container clusters list --project=PROJECT_ID \
  --format="table(name,location,status,currentNodeCount)"
```

---

## Groupe 2 — Identité du déploiement {#group-2--deployment-identity}

Ces variables définissent le suffixe d'environnement de déploiement et les paramètres de notification partagés appliqués à toutes les ressources.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `tenant_id` | `string` | `"demo"` | Identifiant court ajouté au nom des ressources (ex. espace de noms Kubernetes, secrets, instance SQL) pour distinguer ce déploiement des autres dans le même projet. Utilisez `prod`, `staging`, `dev` ou un identifiant de tenant. **Ne jamais modifier après le déploiement initial** — il est intégré dans chaque nom de ressource. |
| `support_users` | `list(string)` | `[]` | Adresses e-mail des destinataires des notifications d'alerte Cloud Monitoring (échecs de disponibilité, dépassements de seuils d'alerte). L'ajout d'adresses ici n'accorde aucune autorisation IAM GCP. |
| `resource_labels` | `map(string)` | `{ env = "dev" }` | Libellés clé-valeur appliqués à toutes les ressources GCP créées par ce module. Utilisés pour l'imputation des coûts, le marquage des environnements et l'application des règles organisationnelles. |

### Exploration dans GCP — Groupe 2 {#exploring-in-gcp--group-2}

**Google Cloud Console :**
- **Espace de noms Kubernetes :** Accédez à **Kubernetes Engine → Workloads** (Charges de travail) et filtrez par espace de noms pour trouver l'espace de noms (par défaut, il porte le même nom que le service, sortie `namespace`).
- **Libellés :** Accédez à n'importe quelle ressource (ex. **Cloud Storage → Buckets → *votre bucket*** → **Configuration**) pour vérifier les libellés.
- **Canaux de notification Monitoring :** Accédez à **Monitoring → Alerting → Notification channels** pour vérifier que les adresses e-mail de support sont enregistrées.

**CLI gcloud :**
```bash
# List Kubernetes namespaces on the cluster
kubectl get namespaces --show-labels

# List Cloud Monitoring notification channels
gcloud beta monitoring channels list --project=PROJECT_ID \
  --format="table(displayName,type,labels.email_address)"
```

---

## Groupe 3 — Identité de l'application {#group-3--application-identity}

Ces variables définissent l'identité de l'application déployée. Elles déterminent la façon dont l'application est nommée dans les services GCP et les ressources Kubernetes.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"gkeapp"` | Identifiant interne de l'application. Utilisé comme nom de base pour le Deployment Kubernetes, l'espace de noms, le dépôt Artifact Registry et les secrets Secret Manager. Doit commencer par une lettre minuscule et contenir de 1 à 20 caractères. **Ne jamais modifier après le déploiement initial.** |
| `application_display_name` | `string` | `"App_GKE Application"` | Nom lisible affiché dans l'interface de la plateforme et les tableaux de bord de surveillance. Peut être modifié librement à tout moment sans incidence sur les noms des ressources. |
| `application_description` | `string` | `"App_GKE Custom Application…"` | Brève description de l'objectif de l'application. Renseignée dans les annotations de déploiement Kubernetes et la documentation de la plateforme. |
| `application_version` | `string` | `"1.0.0"` | Tag de version appliqué à l'image de conteneur et utilisé pour le suivi des déploiements. Incrémenter cette valeur déclenche un nouveau build d'image et un déploiement progressif (rollout) lorsque `container_image_source` vaut `custom`. Pour les images qui sont construites ou mises en miroir, les pods nomment l'image par son empreinte (digeste, `…@sha256:…`) et non par ce tag, de sorte qu'un redémarrage après une mise à jour rejetée ou échouée lance la version qui s'exécutait avant. Avec `enable_cicd_trigger = true`, le pipeline définit l'image et le tag est utilisé. Si l'image ne se trouve plus dans Artifact Registry, le plan s'arrête avec un message ; choisissez une autre version pour la reconstruire. |

### Exploration dans GCP — Groupe 3 {#exploring-in-gcp--group-3}

**Google Cloud Console :**
- **Nom du déploiement :** Accédez à **Kubernetes Engine → Workloads** pour vérifier que le déploiement figure dans la liste avec le nom attendu dérivé de `application_name`.
- **Référentiel Artifact Registry :** Accédez à **Artifact Registry → Repositories** pour confirmer qu'un référentiel nommé d'après `application_name` existe.
- **Versions d'images :** Cliquez sur le référentiel pour voir toutes les versions d'images étiquetées.

**CLI gcloud :**
```bash
# Confirm the Kubernetes Deployment exists
kubectl get deployment APPLICATION_NAME -n NAMESPACE

# List tagged images for the application in Artifact Registry
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/APPLICATION_NAME \
  --include-tags \
  --format="table(image,tags,createTime)"

# List Secret Manager secrets associated with the application
gcloud secrets list --project=PROJECT_ID \
  --filter="name:APPLICATION_NAME" \
  --format="table(name,createTime)"
```

---

## Groupe 4 — Exécution et dimensionnement {#group-4--runtime--scaling}

> **Choix de l'exécution et du dimensionnement.** **Source de l'image :** `"custom"` compile à partir de votre dépôt via Cloud Build (nécessite la connexion GitHub) ; `"prebuilt"` déploie un URI d'image existant et *nécessite* `container_image` (vérifié lors du plan). **Dimensionnement :** sur Autopilot, vous payez par ressource demandée par pod, donc `min_instance_count`/`max_instance_count` (les limites HPA — le minimum ne doit pas dépasser le maximum, règle appliquée) déterminent directement la disponibilité et le coût ; définissez `min` ≥ 1 pour les services sensibles à la latence, et dimensionnez `container_resources` en fonction de l'utilisation réelle puisque Autopilot facture la requête, pas le nœud. **La forme de la charge de travail** est définie dans les groupes 6 et 7 : un `Deployment` sans état évolue horizontalement et librement ; un `StatefulSet` (sélectionné automatiquement par `stateful_pvc_enabled`) fournit une identité stable et un stockage persistant par pod, mais restreint le dimensionnement — ne le choisissez que si la charge de travail a véritablement besoin d'un stockage ou d'une identité stables.

Ces variables contrôlent la façon dont le conteneur applicatif est sourcé, compilé, déployé et dimensionné sur GKE Autopilot.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `deploy_application` | `bool` | `true` | Lorsque `true`, la charge de travail Kubernetes est déployée. Définissez sur `false` pour provisionner l'infrastructure sous-jacente (VPC, base de données, stockage) sans déployer le conteneur d'application. Utile pour les déploiements par étapes ou les workflows axés sur l'infrastructure. Sur un site installé, cela supprime l'application tout en conservant les données : l'espace de noms avec ses disques, l'adresse avec ses certificats, la base de données et les buckets sont conservés, et `true` permet de réinstaller l'application. Ensuite, un site met environ 8 minutes avant de répondre à nouveau, une partie de ce temps intervenant après la fin de la mise à jour (deux mesures) ; jusque-là, les visiteurs voient des erreurs. L'adresse conservée génère un léger coût pendant que le site est arrêté. Avec Cloud Deploy, chaque étape conserve également ses disques et sa base de données ; après `true`, la première étape revient d'elle-même, et chaque étape suivante lors de la promotion vers celle-ci. Tant qu'un site est arrêté, ni lui ni ses étapes ne reçoivent de sauvegarde nocturne ; les dernières sauvegardes sont conservées, car c'est le job nocturne qui supprime les anciennes. Un site doté de son propre cluster refuse cette opération. |
| `container_image_source` | `string` | `"custom"` | Détermine l'origine de l'image de conteneur. `prebuilt` déploie directement un URI d'image existant ; `custom` utilise Cloud Build pour compiler l'image à partir des sources. |
| `container_image` | `string` | `""` | URI complet de l'image de conteneur à déployer. Requis lorsque `container_image_source` vaut `prebuilt` ou que `enable_image_mirroring` vaut `true`. Exemples : `us-docker.pkg.dev/my-project/my-repo/app:v1.0`, `nginx:latest`. |
| `container_build_config` | `object` | `{ enabled = true }` | Configuration de Cloud Build lorsque `container_image_source` vaut `custom`. Champs principaux : `enabled`, `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `bool` | `true` | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Fortement recommandé pour les images publiques externes afin d'éviter les limites de débit et de garantir la traçabilité. |
| `min_instance_count` | `number` | `1` | Nombre minimal de réplicas de pods à maintenir en cours d'exécution à tout moment (HPA `minReplicas`). Définissez à `0` pour une réduction à zéro (non recommandé pour les charges de travail de production sensibles à la latence). |
| `max_instance_count` | `number` | `3` | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément (HPA `maxReplicas`). Sert de plafond de coûts. Veillez à ce que `max × connections_per_pod` ne dépasse pas la capacité Cloud SQL `max_connections`. |
| `container_port` | `number` | `8080` | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Le service Kubernetes achemine tout le trafic vers ce port. Doit correspondre exactement au port sur lequel votre serveur d'application est lié. |
| `container_protocol` | `string` | `"http1"` | Version du protocole HTTP pour le backend du service Kubernetes. `http1` correspond à HTTP/1.1 standard ; `h2c` correspond à HTTP/2 en texte clair (requis pour gRPC). Lorsque `h2c` est défini, le port du Service annonce `appProtocol: kubernetes.io/h2c`. |
| `container_resources` | `object` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Requêtes et limites de ressources CPU et mémoire pour le conteneur. GKE Autopilot facture en fonction des ressources demandées — définissez des requêtes précises. Accepte la notation de quantité Kubernetes (`1000m`, `512Mi`, `1Gi`). Champs optionnels : `cpu_request`, `mem_request`, `ephemeral_storage_limit`, `ephemeral_storage_request`. Une modification de taille est appliquée lors de la prochaine mise à jour et redémarre l'application. Autopilot peut arrondir cette valeur à la hausse. |
| `timeout_seconds` | `number` | `300` | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend une réponse d'un pod backend avant de renvoyer une erreur 504 (délai dépassé). Plage valide : 0–3600. |
| `enable_vertical_pod_autoscaling` | `bool` | `false` | Active le Vertical Pod Autoscaler (VPA), qui ajuste automatiquement les demandes de processeur et de mémoire en fonction de l'utilisation constatée. Recommandé pour GKE Autopilot où des demandes précises réduisent les coûts. Ne combinez pas avec HPA sur la même métrique CPU/mémoire. |
| `enable_cloudsql_volume` | `bool` | `true` | Injecte un conteneur side-car Cloud SQL Auth Proxy dans le pod GKE, exposant la base de données sur `127.0.0.1` via un socket Unix. Il s'agit de la méthode recommandée et sécurisée pour la connectivité à Cloud SQL. |
| `cloud_sql_proxy_version` | `string` | `"2-alpine"` | Tag de version pour l'image du conteneur side-car Cloud SQL Auth Proxy. Figez sur un condensat (digest) pour des déploiements immuables. L'image du proxy est automatiquement mise en miroir dans Artifact Registry. |
| `cloudsql_volume_mount_path` | `string` | `"/cloudsql"` | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du Cloud SQL Auth Proxy est monté. La chaîne de connexion à la base de données de votre application doit référencer ce chemin. |
| `service_annotations` | `map(string)` | `{}` | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour les configurations avancées de GKE ou de l'équilibreur de charge qui ne sont pas exposées directement sous forme de paramètres standards. |
| `service_labels` | `map(string)` | `{ env = "dev" }` | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes, en plus de `resource_labels`. |
| `deployment_timeout` | `number` | `1800` | Nombre maximal de secondes que la plateforme attend pour que le déploiement progressif du Kubernetes Deployment ou StatefulSet se termine. Augmentez cette valeur pour les clusters qui téléchargent des images volumineuses ou pour les pods dont le démarrage est long. |

### Exploration dans GCP — Groupe 4 {#exploring-in-gcp--group-4}

**Google Cloud Console :**
- **Déploiement et dimensionnement :** Accédez à **Kubernetes Engine → Workloads → *votre déploiement*** pour afficher le déploiement, le nombre de réplicas et la configuration HPA.
- **Image du conteneur :** Dans les détails de la charge de travail, sélectionnez l'onglet **YAML** pour afficher la spécification du conteneur, y compris l'URI de l'image et les limites de ressources.
- **Images Artifact Registry :** Accédez à **Artifact Registry → Repositories → *application_name*** pour afficher les tags d'images disponibles.
- **Statut HPA :** Accédez à **Kubernetes Engine → Workloads** et recherchez les ressources `HorizontalPodAutoscaler` dans le même espace de noms.

**gcloud CLI / kubectl :**
```bash
# Describe the Kubernetes Deployment
kubectl describe deployment APPLICATION_NAME -n NAMESPACE

# View HPA configuration and current replica counts
kubectl get hpa -n NAMESPACE

# Describe the HPA for scaling details
kubectl describe hpa APPLICATION_NAME -n NAMESPACE

# List pod resource requests/limits
kubectl get pods -n NAMESPACE -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[*].resources.requests.cpu,\
MEM_REQ:.spec.containers[*].resources.requests.memory,\
CPU_LIM:.spec.containers[*].resources.limits.cpu,\
MEM_LIM:.spec.containers[*].resources.limits.memory"

# List container images in Artifact Registry
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/APPLICATION_NAME \
  --include-tags --format="table(image,tags,createTime)"
```

---

## Groupe 5 — Variables d'environnement et secrets {#group-5--environment-variables--secrets}

**Quels secrets l'application en cours d'exécution reçoit-elle ?** Les conteneurs de l'application reçoivent ses propres secrets ainsi que le mot de passe de sa base de données. Ils ne reçoivent pas le mot de passe root du serveur de base de données, ni les secrets dont seul un job d'installation a besoin (par exemple le mot de passe du premier administrateur) : ceux-ci sont transmis aux jobs qui créent la base de données, la sauvegardent, la restaurent et font pivoter les mots de passe. Une application qui a besoin d'un tel secret pendant son exécution doit le nommer parmi ses propres secrets.

Avant cette modification, chaque déploiement GKE doté d'une base de données contenait le mot de passe root du serveur de base de données partagé dans son conteneur, sous forme de variable et de fichier. Si vous pensez qu'une de vos applications GKE a été compromise avant sa mise à jour, changez le mot de passe root du serveur de base de données (console Cloud SQL, utilisateur `postgres` ou `root`) et stockez la nouvelle valeur en tant que nouvelle version du secret `secret-<instance>-root-password`. Il n'y a pas de rotation automatique du mot de passe root.

Les jobs de l'application s'exécutent sous leur propre compte (`jobs-sa-<tenant>`, compte Kubernetes `<prefix>-jobs`), et seul ce compte est autorisé à lire le mot de passe root dans Secret Manager. Mettez à jour les applications avant `Services_GCP` : consultez [Services_GCP](Services_GCP.md), section « Upgrading: jobs have an account of their own ».

Ces variables contrôlent la façon dont la configuration et les identifiants sensibles sont transmis aux pods en cours d'exécution.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `environment_variables` | `map(string)` | `{}` | Variables d'environnement en texte clair injectées dans le pod GKE à l'exécution. À utiliser pour les configurations non sensibles telles que les indicateurs de fonctionnalités (feature flags), les niveaux de journalisation ou les points de terminaison d'API. N'y stockez jamais de mots de passe ou de jetons. |
| `secret_environment_variables` | `map(string)` | `{}` | Références aux secrets Secret Manager injectées en tant que variables d'environnement dans le pod via `valueFrom` de Kubernetes. La clé du mappage correspond au nom de la variable d'environnement ; la valeur correspond au nom du secret Secret Manager. La valeur en texte brut n'est jamais stockée dans la configuration ou l'état. |
| `secret_rotation_period` | `string` | `"2592000s"` | Fréquence à laquelle Secret Manager publie une notification de rotation via Pub/Sub. Spécifiée en secondes avec un suffixe `s` (ex. `"2592000s"` pour 30 jours). Ne fait pas pivoter automatiquement le secret — un gestionnaire de rotation doit être implémenté séparément. |
| `secret_propagation_delay` | `number` | `30` | Secondes d'attente après la création ou la mise à jour d'un secret avant de continuer. Permet à la réplication globale de Secret Manager de se terminer avant que les pods ne tentent de lire la valeur du secret. Augmentez ce délai si les déploiements échouent avec des erreurs indiquant que le secret est introuvable. |

> **Quel est ce visiteur ?** Derrière les frontends de Google, chaque requête parvient à l'application depuis une adresse Google ; l'adresse du visiteur elle-même figure dans `X-Forwarded-For`. Une application qui comptabilise les mots de passe erronés par adresse doit le savoir, sans quoi une seule personne risque de bloquer la connexion pour tout le monde. Saisissez l'un de ces espaces réservés dans le paramètre correspondant de l'application : `$(VISITOR_PROXIES)` (les adresses dont les en-têtes sont comptabilisés, sous forme de liste séparée par des virgules), `$(VISITOR_HOPS)` (le nombre d'entrées à la fin de l'en-tête écrites par Google : 2 avec la Gateway, 0 sans), ou `$(VISITOR_HOPS_PLUS_ONE)` pour une image disposant de son propre serveur web en amont. Le module les renseigne et inclut l'adresse propre de l'équilibreur de charge. Ne laissez jamais une application faire confiance à tous les proxys (`*`, `true`) : un visiteur pourrait alors usurper une adresse.

### Exploration dans GCP — Groupe 5 {#exploring-in-gcp--group-5}

**Google Cloud Console :**
- **Contenu du Secret Kubernetes (CSI) :** Accédez à **Kubernetes Engine → Workloads → *votre déploiement* → YAML** pour afficher les blocs `env` et `envFrom` présentant les références aux secrets.
- **Secrets Secret Manager :** Accédez à **Security → Secret Manager** pour afficher tous les secrets, leurs versions, les calendriers de rotation et les règles d'accès.
- **Accès IAM aux secrets :** Dans Secret Manager, cliquez sur un secret → **Permissions** pour confirmer que le compte de service de la charge de travail GKE dispose des autorisations `Secret Accessor`. Le compte n'a pas de rôle Secret Manager au niveau du projet : ce module lui accorde chaque secret lu par SecretSync (les secrets de l'application, les secrets nommés uniquement dans le `secret_env_vars` d'un job d'initialisation, et le mot de passe de base de données de chaque étape de Cloud Deploy), et `Services GCP` accorde le mot de passe root Cloud SQL.

**gcloud CLI / kubectl :**
```bash
# View environment variables on a running pod
kubectl exec -n NAMESPACE POD_NAME -- env | sort

# List Kubernetes Secrets in the namespace
kubectl get secrets -n NAMESPACE

# List Secret Manager secrets for the application
gcloud secrets list --project=PROJECT_ID \
  --filter="name:APPLICATION_NAME" \
  --format="table(name,createTime)"

# View the rotation config for a specific secret
gcloud secrets describe SECRET_NAME \
  --project=PROJECT_ID --format="yaml(rotation,labels)"

# Confirm the GKE workload SA has Secret Accessor access
gcloud secrets get-iam-policy SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"
```

---

## Groupe 6 — Configuration du backend GKE {#group-6--gke-backend-config}

Ces variables contrôlent la façon dont l'application est exposée au sein du cluster Kubernetes et la manière dont elle est reliée au cluster GKE et au réseau.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `gke_cluster_name` | `string` | `""` | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services GCP à l'aide de `gke_cluster_selection_mode`. |
| `gke_cluster_selection_mode` | `string` | `"primary"` | Stratégie de sélection du cluster GKE cible lorsque `gke_cluster_name` n'est pas défini. `primary` cible le premier cluster géré par Services GCP découvert ; `round-robin` répartit la charge entre plusieurs clusters ; `explicit` nécessite que `gke_cluster_name` soit défini. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `namespace_name` | `string` | `""` | Espace de noms Kubernetes dans lequel déployer les ressources de l'application. Laissez vide pour un autogénération à partir de `application_name` et `tenant_id`. Un site installé conserve son nom : une mise à jour qui modifie `namespace_name`, `application_name`, `tenant_id` ou le projet s'arrête lors du plan, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et y restaurer une sauvegarde. |
| `workload_type` | `string` | `null` | Contrôleur de charge de travail Kubernetes. `Deployment` pour les applications sans état ; `StatefulSet` pour les applications nécessitant des identités réseau stables ou un stockage persistant par pod. Vaut par défaut `Deployment` lorsqu'il est nul. Définir `stateful_pvc_enabled = true` résout automatiquement la valeur en `StatefulSet`. |
| `service_type` | `string` | `"LoadBalancer"` | Type de Service Kubernetes. `LoadBalancer` provisionne un équilibreur de charge GCP avec une adresse IP externe ; `ClusterIP` pour un accès interne uniquement ; `NodePort` expose un port statique sur tous les nœuds. Lorsqu'une passerelle (Gateway) est utilisée (domaine personnalisé, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP` afin que la Gateway — avec tout IAP ou Cloud Armor associé — soit le seul point d'entrée public. |
| `service_port` | `number` | `80` | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Définissez pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port précis. |
| `extra_service_ports` | `list(object)` | `[]` | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui communique via plusieurs protocoles sur le même pod (par exemple ClickHouse, qui sert du HTTP sur `8123` alors que son protocole natif est sur `9000`). Chaque entrée définit `name`, `port`, un champ facultatif `target_port` (par défaut `port`) et un champ facultatif `protocol` (par défaut `TCP`). Les noms doivent être uniques — Kubernetes exige un nom distinct pour chaque port dans un Service multi-ports, ce qui est vérifié lors du plan. Purement additif : la valeur par défaut vide génère exactement le même Service qu'auparavant. |
| `session_affinity` | `string` | `"ClientIP"` | Mode d'affinité de session pour le Service Kubernetes. `ClientIP` achemine toutes les requêtes provenant de la même adresse IP cliente vers le même pod (utile pour les applications avec état). `None` répartit les requêtes sur l'ensemble des pods. |
| `preserve_client_ip` | `bool` | `false` | Affiche à l'application la véritable adresse du visiteur lorsqu'elle est atteinte via un `LoadBalancer` simple. Avec `false`, elle voit l'adresse d'une machine du cluster, de sorte que tous les visiteurs partagent quelques adresses et qu'une seule personne peut bloquer la connexion pour tout le monde en se trompant de mot de passe. Son activation a interrompu un site de test pendant 132 secondes, une seule fois ; après quoi, une mise à l'exercice déplaçant le pod sur une autre machine l'a interrompu de 11 à 16 secondes. Tant qu'une passerelle (Gateway) est utilisée (domaine personnalisé, CDN ou Cloud Armor), l'application dispose de l'adresse du visiteur sans ce paramètre. |
| `enable_network_segmentation` | `bool` | `false` | Crée des ressources Kubernetes NetworkPolicy pour limiter le trafic d'entrée et de sortie entre pods. Réduit le rayon d'impact en cas de compromission de charges de travail. Nécessite que le cluster GKE ait l'application des règles de réseau activée. À n'activer qu'après avoir répertorié tous les flux de trafic entre espaces de noms. |
| `configure_service_mesh` | `bool` | `false` | Active l'injection du maillage de services Istio pour l'espace de noms de l'application en ajoutant le libellé `istio-injection: enabled`. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `enable_multi_cluster_service` | `bool` | `false` | Destiné à activer GKE Multi-Cluster Services (MCS) pour la découverte de services entre clusters au sein d'une flotte GKE (Fleet). Remarque : la ressource ServiceExport n'est actuellement pas créée par ce module — cette variable n'a aucun effet sur le déploiement dans la version actuelle. |
| `termination_grace_period_seconds` | `number` | `60` | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur avec SIGKILL. À augmenter pour les applications qui ont besoin de temps pour terminer les requêtes en cours ou vider leurs tampons. Plage valide : 0–3600. Une application derrière la passerelle (Gateway) dont le nouveau pod démarre avant que l'ancien ne s'arrête (`RollingUpdate`) bénéficie de deux fois plus de temps, afin qu'un redémarrage ne l'interrompe pas : le nouveau pod doit fonctionner pendant 120 secondes, jusqu'à ce que l'équilibreur de charge l'ait accepté, avant que l'ancien ne s'arrête, et l'ancien pod continue ensuite de répondre pendant 30 secondes. Une mise à jour prend d'autant plus de temps. Les 30 secondes nécessitent la commande `sleep` dans l'image. Elles s'ajoutent à cette valeur. |
| `prereq_gke_subnet_cidr` | `string` | `"10.201.0.0/24"` | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux. Pour plus d'une application GKE dans un réseau, créez d'abord le cluster partagé avec Services_GCP : la plupart des applications ne peuvent pas définir cette plage, de sorte qu'un second cluster propre échouerait sur ce point. **Ne modifiez jamais après la création du cluster GKE intégré.** |
| `prereq_subnet_cidr_override` | `string` | `""` | Remplacement du CIDR du sous-réseau principal du VPC intégré. S'il est vide, un `/24` unique est dérivé par déploiement. Figez sur la valeur précédemment appliquée sur les déploiements existants afin d'éviter le remplacement du sous-réseau. |
| `prereq_gke_pod_cidr_override` | `string` | `""` | Remplacement du CIDR de la plage secondaire de pods du cluster GKE intégré. Figez sur la valeur précédemment appliquée sur les déploiements existants afin d'éviter le remplacement du cluster GKE. |
| `prereq_gke_service_cidr_override` | `string` | `""` | Remplacement du CIDR de la plage secondaire de services du cluster GKE intégré. Figez sur la valeur précédemment appliquée sur les déploiements existants afin d'éviter le remplacement du cluster GKE. |
| `prereq_gke_master_cidr_override` | `string` | `""` | Remplacement de la plage privée `/28` du plan de contrôle du cluster GKE intégré. Lorsqu'elle est vide, le module socle dérive un `/28` unique par déploiement à partir de l'identifiant aléatoire de déploiement dans `172.16.0.0/12` — un bloc RFC1918 différent des plages de sous-réseau/pods/services ci-dessus, afin qu'il ne puisse jamais entrer en collision avec celles-ci. Figez sur la valeur précédemment appliquée sur les déploiements existants pour éviter le remplacement du cluster GKE. |

#### Les clusters GKE intégrés exécutent toujours des nœuds privés {#inline-gke-clusters-always-run-private-nodes}

Le cluster GKE Autopilot intégré est créé avec `private_cluster_config { enable_private_nodes = true }`, ce qui n'est **pas** facultatif et ne dispose d'aucune variable de désactivation. Les projets gérés par RAD appliquent une règle d'administration de refus DENY `constraints/compute.vmExternalIpAccess` ; sans nœuds privés, GKE tente d'attribuer des adresses IP externes à ses nœuds, la création des nœuds échoue avec `Constraint constraints/compute.vmExternalIpAccess violated` et le cluster reste bloqué en état `ERROR`.

Seuls les **nœuds** sont privés. `enable_private_endpoint` est délibérément laissé à sa valeur par défaut (`false`), afin que le plan de contrôle conserve son point de terminaison public — Cloud Build et d'autres outils extérieurs au VPC s'y connectent directement. La plage privée propre au plan de contrôle provient de `prereq_gke_master_cidr_override` (ou du `/28` dérivé ci-dessus).

### Exploration dans GCP — Groupe 6 {#exploring-in-gcp--group-6}

**Google Cloud Console :**
- **Cluster GKE :** Accédez à **Kubernetes Engine → Clusters** pour confirmer le cluster cible et sa configuration.
- **Espace de noms Kubernetes :** Accédez à **Kubernetes Engine → Workloads** et filtrez par espace de noms.
- **Service Kubernetes :** Accédez à **Kubernetes Engine → Services & Ingress** pour afficher le type de Service, l'adresse IP externe et le mappage des ports.
- **NetworkPolicies :** Accédez à **Kubernetes Engine → Workloads** et recherchez les ressources NetworkPolicy dans l'espace de noms.

**kubectl :**
```bash
# Confirm the namespace exists with correct labels
kubectl get namespace NAMESPACE --show-labels

# Describe the Kubernetes Service (type, IP, ports)
kubectl describe service APPLICATION_NAME -n NAMESPACE

# List all Services in the namespace
kubectl get services -n NAMESPACE

# Check for NetworkPolicies
kubectl get networkpolicies -n NAMESPACE

# Describe a NetworkPolicy to review ingress/egress rules
kubectl describe networkpolicy -n NAMESPACE

# Check service mesh injection label
kubectl get namespace NAMESPACE -o jsonpath='{.metadata.labels}'
```

---

## Groupe 7 — StatefulSet / PVC {#group-7--statefulset--pvc}

> **Choisir StatefulSet ou Deployment.** Définir `stateful_pvc_enabled = true` est l'unique commutateur : cela **résout automatiquement la charge de travail en un `StatefulSet`** (vous ne devez pas définir également `workload_type` — son association avec `workload_type = "Deployment"` est rejetée lors du plan) et attribue à chaque réplica une identité réseau stable ainsi que sa propre PersistentVolumeClaim conservée lors des réordonnancements. Utilisez-le pour les bases de données dans le cluster, les courtiers de messages ou tout élément nécessitant un stockage stable par pod. Pour les charges de travail Web/API sans état, laissez cette option désactivée — un `Deployment` s'adapte plus librement et n'a aucun cycle de vie PVC à gérer. Lorsqu'il est activé, `stateful_pvc_size` et `stateful_pvc_mount_path` sont obligatoires (règle appliquée). Notez que le stockage partagé entre pods répond à un besoin *différent* — utilisez NFS (Groupe 13), et non des PVC par pod.

Ces variables configurent le stockage persistant pour les charges de travail StatefulSet. Chaque réplica de pod reçoit sa propre PersistentVolumeClaim (PVC) isolée pour un stockage stable et dédié à chaque pod.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `stateful_pvc_enabled` | `bool` | `null` | Active les modèles de PersistentVolumeClaim dans la spécification StatefulSet afin que chaque réplica de pod reçoive son propre PVC isolé. Définir ceci sur `true` résout automatiquement `workload_type` en `StatefulSet`. Définir `workload_type = "Deployment"` en même temps provoque un échec au moment du plan. C'est refusé lorsqu'un volume de bucket est nommé `data`, le nom du disque (Mealie et Tandoor en ont un) : voir sous le tableau. |
| `stateful_pvc_size` | `string` | `null` | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Chaque pod reçoit un PVC de cette taille. Exemple : `"20Gi"`. Sur un site existant, une taille supérieure est affectée au disque lors de la mise à jour, sans redémarrage et sans perte ; un disque ne peut pas rétrécir, donc une taille inférieure interrompt le plan. Les pods ajoutés ultérieurement par l'autoscaler démarrent avec la taille de l'installation. Avec Cloud Deploy, la taille des disques existants ne change pas. |
| `stateful_pvc_mount_path` | `string` | `null` | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC dédié au pod est monté. L'application lit et écrit les données persistantes à cet emplacement. Exemple : `"/var/lib/data"`. |
| `stateful_pvc_storage_class` | `string` | `null` | StorageClass Kubernetes pour les PVC du StatefulSet. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, `standard-rwo` (Balanced PD, ReadWriteOnce) est la valeur par défaut. Fixé lors de la création du site : une modification ultérieure est ignorée pour un site existant. N'utilisez pas `standard` (pas d'instantané, donc pas de sauvegarde) ; pour un disque dur, utilisez `rad-hdd-rwo`, que le module crée. |
| `stateful_headless_service` | `bool` | `null` | Crée un Service Kubernetes headless (`clusterIP: None`) aux côtés du StatefulSet, attribuant à chaque pod une entrée DNS stable (ex. `pod-0.service.namespace.svc.cluster.local`). Requis pour les applications avec architecture maître-esclave (leader-follower) ou découverte de pairs. |
| `stateful_pod_management_policy` | `string` | `null` | Contrôle l'ordre de création et de suppression des pods. `OrderedReady` démarre/arrête les pods de manière séquentielle (requis pour l'architecture leader-follower). `Parallel` démarre tous les pods simultanément pour une mise à l'échelle plus rapide. Vaut par défaut `OrderedReady`. |
| `stateful_update_strategy` | `string` | `null` | Stratégie de mise à jour pour le StatefulSet. `RollingUpdate` remplace les pods un par un lorsque le modèle change. `OnDelete` met à jour les pods uniquement lorsqu'ils sont supprimés manuellement. Vaut par défaut `RollingUpdate`. |
| `stateful_fs_group` | `number` | `0` | GID défini comme `fsGroup` au niveau du pod dans le contexte de sécurité du StatefulSet. Kubernetes applique un chown du point de montage PVC vers ce GID lors de l'association, accordant au processus applicatif les droits d'écriture lorsqu'il s'exécute avec un UID non root. Définissez à `0` pour laisser `fsGroup` non défini. |

**Un disque et un volume de bucket portant le même nom.** Le disque s'appelle toujours `data`. Lorsqu'un volume de bucket porte également ce nom, Kubernetes utilise le disque aux deux endroits et ne signale rien : les fichiers du bucket semblent avoir disparu, et les nouveaux fichiers se trouvent uniquement sur le disque. La mise à jour refuse ce paramètre. Un site qui fonctionne déjà de cette manière continue de fonctionner ; avant sa prochaine mise à jour, rassemblez les fichiers, puis désactivez le disque :

1. Cessez d'utiliser l'application, afin qu'aucun fichier ne soit écrit pendant la copie.
2. Copiez les fichiers depuis le disque (`DIRECTORY` est l'emplacement où l'application les conserve : `/app/data` pour Mealie, `/opt/recipes/mediafiles` pour Tandoor) : `kubectl cp -n NAMESPACE -c CONTAINER POD:DIRECTORY ./files`
3. Copiez-les dans le bucket : `gcloud storage rsync -r ./files gs://BUCKET`. Un fichier présent aux deux endroits reçoit le contenu du disque ; rien n'est supprimé. Avec Cloud Deploy, chaque étape possède son propre disque et son propre bucket : effectuez les étapes 2 et 3 pour chaque étape.
4. Définissez `stateful_pvc_enabled` sur `false`, et remettez `workload_type` à `Deployment` si vous l'aviez modifié pour le disque (ce que demandent Mealie et Tandoor), puis mettez à jour. L'ancien disque reste dans le projet jusqu'à ce que vous supprimiez sa réclamation (claim).

### Exploration dans GCP — Groupe 7 {#exploring-in-gcp--group-7}

**Google Cloud Console :**
- **StatefulSet :** Accédez à **Kubernetes Engine → Workloads** et confirmez que le type de charge de travail est `StatefulSet`.
- **PersistentVolumeClaims :** Accédez à **Kubernetes Engine → Storage → PersistentVolumeClaims** pour visualiser les PVC par pod et leur état d'association.
- **Persistent Volumes :** Accédez à **Kubernetes Engine → Storage → PersistentVolumes** pour voir les ressources de disques sous-jacentes.

**kubectl :**
```bash
# View the StatefulSet configuration
kubectl describe statefulset SERVICE_NAME -n NAMESPACE

# List PersistentVolumeClaims created by the StatefulSet
kubectl get pvc -n NAMESPACE

# Describe a specific PVC to confirm StorageClass and binding status
kubectl describe pvc PVC_NAME -n NAMESPACE

# Verify headless Service exists (clusterIP should be None)
kubectl get service SERVICE_NAME-headless -n NAMESPACE \
  -o jsonpath='{.spec.clusterIP}'

# Check pod ordinal DNS resolution (from within the cluster)
# nslookup pod-0.SERVICE_NAME-headless.NAMESPACE.svc.cluster.local
```

---

## Groupe 8 — Quotas de ressources {#group-8--resource-quota}

Ces variables créent un ResourceQuota Kubernetes dans l'espace de noms de l'application, empêchant une charge de travail unique de monopoliser les ressources partagées du cluster GKE Autopilot.

> **Important :** `quota_memory_requests` et `quota_memory_limits` **doivent** utiliser des suffixes d'unités binaires (`Gi`, `Mi`) — des entiers bruts comme `"4"` sont interprétés par Kubernetes comme 4 octets et bloqueront toute planification de pods dans l'espace de noms.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_resource_quota` | `bool` | `false` | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. Recommandé pour les clusters mutualisés partagés afin d'empêcher une application de consommer des ressources illimitées. |
| `quota_cpu_requests` | `string` | `"4"` | Total des requêtes de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour n'appliquer aucun quota de requêtes de CPU. Accepte la notation CPU de Kubernetes (`"4"`, `"4000m"`). |
| `quota_cpu_limits` | `string` | `"4"` | Total des limites de CPU autorisées pour l'ensemble des pods de l'espace de noms. Doit être ≥ `quota_cpu_requests`. |
| `quota_memory_requests` | `string` | `"4Gi"` | Total des requêtes de mémoire autorisées pour l'ensemble des pods de l'espace de noms. **Doit utiliser un suffixe d'unité binaire** (`Gi`, `Mi`). |
| `quota_memory_limits` | `string` | `"8Gi"` | Total des limites de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit être ≥ `quota_memory_requests`. **Doit utiliser un suffixe d'unité binaire** (`Gi`, `Mi`). |
| `quota_max_pods` | `string` | `"20"` | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour n'appliquer aucun quota sur le nombre de pods. |
| `quota_max_services` | `string` | `"10"` | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. |
| `quota_max_pvcs` | `string` | `"5"` | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Pertinent lorsque `workload_type` est à `StatefulSet`. |

### Exploration dans GCP — Groupe 8 {#exploring-in-gcp--group-8}

**Google Cloud Console :**
- **ResourceQuota :** Accédez à **Kubernetes Engine → Workloads** et filtrez par ressources `ResourceQuota` dans l'espace de noms pour visualiser l'utilisation actuelle par rapport aux limites.

**kubectl :**
```bash
# View the ResourceQuota and current usage
kubectl describe resourcequota -n NAMESPACE

# List all ResourceQuotas in the namespace
kubectl get resourcequota -n NAMESPACE -o yaml

# Check if pods are being rejected due to quota exhaustion
kubectl describe pod PENDING_POD_NAME -n NAMESPACE \
  | grep -A5 "Events:"
```

---

## Groupe 9 — Fiabilité {#group-9--reliability}

Ces variables configurent les PodDisruptionBudgets et les TopologySpreadConstraints pour maintenir la disponibilité lors des perturbations volontaires et répartir les pods entre les domaines de défaillance.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_pod_disruption_budget` | `bool` | `true` | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires telles que les mises à niveau de nœuds GKE Autopilot. Fortement recommandé pour les déploiements en production. |
| `pdb_min_available` | `string` | `"1"` | Nombre ou pourcentage minimal de pods qui doivent rester disponibles lors des perturbations volontaires. Accepte un entier (`"1"`, `"2"`) ou un pourcentage (`"50%"`). **Attention :** définir `"1"` avec un déploiement à réplica unique bloque les mises à niveau des nœuds GKE — utilisez `"0"` pour les charges de travail à réplica unique où une brève interruption pendant les mises à niveau est acceptable. |
| `enable_topology_spread` | `bool` | `false` | Ajoute des TopologySpreadConstraints Kubernetes à la spécification du pod, répartissant uniformément les pods entre les zones de nœuds GKE et les nœuds individuels. Améliore la disponibilité en évitant que tous les réplicas ne soient situés dans le même domaine de défaillance. Recommandé pour les déploiements en production avec `min_instance_count > 1`. |
| `topology_spread_strict` | `bool` | `false` | Contrôle le comportement de `whenUnsatisfiable` de la contrainte de répartition topologique. Lorsque défini sur `true`, les pods sont rejetés avec `DoNotSchedule` si la contrainte de répartition ne peut être satisfaite (nécessite ≥ 3 réplicas répartis sur ≥ 3 zones). Lorsque défini sur `false`, utilise `ScheduleAnyway` — plus sûr pour les déploiements de plus petite taille. |

### Exploration dans GCP — Groupe 9 {#exploring-in-gcp--group-9}

**Google Cloud Console :**
- **PodDisruptionBudget :** Accédez à **Kubernetes Engine → Workloads** et filtrez par ressources `PodDisruptionBudget` dans l'espace de noms.
- **Répartition des pods par zone :** Accédez à **Kubernetes Engine → Workloads → *votre déploiement* → Managed pods** pour voir sur quels nœuds/zones chaque pod s'exécute.

**kubectl :**
```bash
# View the PodDisruptionBudget
kubectl describe pdb -n NAMESPACE

# Check pod distribution across zones and nodes
kubectl get pods -n NAMESPACE -o wide

# Describe a pod to view TopologySpreadConstraints in the spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A10 "Topology"

# Check for scheduling failures due to topology constraints
kubectl get events -n NAMESPACE \
  --field-selector reason=FailedScheduling
```

---

## Groupe 10 — Observabilité {#group-10--observability}

Ces variables configurent les sondes de santé Kubernetes, les tests de disponibilité Cloud Monitoring et les règles d'alerte.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `startup_probe_config` | `object` | `{ enabled = true, path = "/healthz" }` | Sonde de démarrage (startup probe) Kubernetes — Kubernetes n'acheminera pas les requêtes vers le pod tant que cette sonde n'aura pas réussi. Sous-champs : `enabled`, `type` (`HTTP` / `TCP`), `path`, `initial_delay_seconds` (par défaut : 10), `timeout_seconds` (par défaut : 5), `period_seconds` (par défaut : 10), `failure_threshold` (par défaut : 3). Pour les applications lentes à démarrer, augmentez `failure_threshold` ou `period_seconds`. |
| `health_check_config` | `object` | `{ enabled = true, path = "/healthz" }` | Sondes de vivacité (liveness) **et** de disponibilité (readiness) Kubernetes — une seule configuration génère les deux, sur les charges de travail Deployment **et** StatefulSet. La sonde de vivacité vérifie périodiquement si le conteneur en cours d'exécution est sain ; si elle échoue `failure_threshold` fois consécutives, Kubernetes redémarre le conteneur. La sonde de disponibilité (readiness) détermine en outre si le pod reçoit du trafic. Le répartiteur de charge possède son propre contrôle. Il interroge le même chemin et n'accepte qu'un `200`, et non une redirection ; un module d'application dont le chemin redirige définit `load_balancer_check` dans son entrée `application_config` vers un autre chemin, ou vers `TCP`. Kubernetes interroge le conteneur en HTTP pur, si bien qu'une application à laquelle on demande de forcer HTTPS répond par une redirection vers un port où rien n'écoute, et se retrouve redémarrée en boucle ; pour une telle application, le module définit `container_check_as_https = true` dans la même entrée, et le contrôle inclut alors `X-Forwarded-Proto: https`, comme le fait la requête de chaque visiteur. Les sous-champs reflètent `startup_probe_config` (`initial_delay_seconds` par défaut : 15, `timeout_seconds` par défaut : 5, `period_seconds` par défaut : 30, `failure_threshold` par défaut : 3). L'endpoint de santé doit répondre rapidement et ne pas effectuer d'opérations coûteuses. |
| `uptime_check_config` | `object` | `{ enabled = false, path = "/" }` | Test de disponibilité Google Cloud Monitoring qui envoie des requêtes HTTP à l'application depuis plusieurs emplacements mondiaux. Déclenche une alerte vers `support_users` si le point de terminaison devient inaccessible. Désactivé par défaut — définissez `enabled = true` pour provisionner le test. Sous-champs : `enabled`, `path`, `check_interval` (par défaut : `"60s"`), `timeout` (par défaut : `"10s"`). Actif uniquement lorsque le point de terminaison de l'application possède un hôte stable et résoluble. Pour un service `LoadBalancer` avec une adresse IP statique réservée (valeur par défaut — voir `reserve_static_ip`), le test sonde automatiquement un **nom d'hôte `<reserved-ip>.nip.io` par défaut** ; définissez `application_domains` pour sonder votre propre domaine à la place. Un service `LoadBalancer` classique avec IP éphémère (c'est-à-dire `reserve_static_ip = false` sans `application_domains`) n'a pas d'hôte stable, le test est donc ignoré. |
| `alert_policies` | `list(object)` | `[]` | Règles d'alerte Cloud Monitoring qui déclenchent des notifications vers `support_users` lorsque les métriques Kubernetes dépassent des seuils définis. Chaque règle requiert : `name`, `metric_type`, `comparison` (`COMPARISON_GT` / `COMPARISON_LT`), `threshold_value`, `duration_seconds`, `aggregation_period` (par défaut : `"60s"`). Types de métriques GKE courants : `kubernetes.io/container/cpu/usage_time`, `kubernetes.io/container/memory/used_bytes`. |

### Exploration dans GCP — Groupe 10 {#exploring-in-gcp--group-10}

**Google Cloud Console :**
- **Sondes de santé :** Accédez à **Kubernetes Engine → Workloads → *votre déploiement* → YAML** et repérez les champs `livenessProbe`, `readinessProbe` et `startupProbe` dans la spécification du conteneur.
- **Tests de disponibilité :** Accédez à **Monitoring → Uptime checks** pour visualiser les tests actifs, l'état actuel et les résultats par emplacement géographique.
- **Règles d'alerte :** Accédez à **Monitoring → Alerting** pour visualiser les règles d'alerte configurées, leur état et les canaux de notification.

**CLI kubectl / gcloud :**
```bash
# Describe the deployment to view probe configuration
kubectl describe deployment APPLICATION_NAME -n NAMESPACE \
  | grep -A20 "Liveness\|Readiness\|Startup"

# Check pod events for probe failures
kubectl describe pod POD_NAME -n NAMESPACE | tail -20

# List all uptime checks in the project
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,httpCheck.path,period,timeout)"

# List all Cloud Monitoring alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].conditionThreshold.filter)"
```

---

## Groupe 11 — Automatisation des charges de travail {#group-11--workload-automation}

Ces variables définissent les jobs d'initialisation, les tâches récurrentes planifiées et les services complémentaires qui s'exécutent aux côtés de la charge de travail applicative principale.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `initialization_jobs` | `list(object)` | `[{ name = "db-init", … }]` | Jobs Kubernetes exécutés pendant ou après le déploiement pour initialiser l'application. Utilisations courantes : migrations de schéma de base de données, chargement de données initiales (seed), configuration de répertoires NFS. Sous-champs clés : `name`, `description`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db`, `needs_secrets`. Sur GKE, `execute_on_apply` contrôle uniquement si Terraform **attend** que le job soit terminé avant de continuer — le Job Kubernetes est créé et planifié dans les deux cas, de sorte qu'un job dont la réussite dépend de la fin du démarrage de la charge de travail principale peut toujours entrer en concurrence avec elle. Un job s'exécute à nouveau lorsque ses paramètres ou son script changent, ainsi que lorsqu'un script fourni avec un chemin complet se trouve dans un autre dossier. Un job dépourvu de son propre `image` utilise l'image de l'application et s'exécute également à nouveau lorsque cette image change, il doit donc pouvoir être répété sans risque. Avec les étapes Cloud Deploy, chaque étape possède ses propres jobs, qui s'exécutent pendant l'installation ; la première étape démarre après eux. Un job qui vous appartient n'est attendu qu'avec `execute_on_apply = true`, comme sur un site sans étapes. Un job avec `execute_on_apply = false` est destiné aux tâches qui nécessitent que le site soit en cours d'exécution, tel que celui qui crée le premier administrateur d'Infisical ou de GoToSocial. Pour ces deux derniers, l'installation attend le résultat dans la première étape une fois que le site est opérationnel ; l'échec de tout autre job de ce type (Synapse, Supabase, le vôtre) n'est pas signalé. Dans une étape ultérieure, il échoue car aucun site n'y tourne avant la première promotion, et l'installation ne le signale pas. Après cette promotion, supprimez le job (`kubectl delete job SERVICE-STAGE-JOB -n SERVICE-STAGE`) et mettez à jour : il s'exécute à nouveau. Lorsque son journal (log) se termine par « RESTART THE SITE », redémarrez également cette étape : `kubectl rollout restart deployment/SERVICE-STAGE -n SERVICE-STAGE`. |
| `cron_jobs` | `list(object)` | `[]` | Tâches planifiées récurrentes déployées en tant que CronJobs Kubernetes. Chaque entrée définit : `name`, `schedule` (expression cron en UTC), `image`, `command`, `args`, `env_vars`, `cpu_limit`, `memory_limit`, `restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds`, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `list(object)` | `[]` | Déploiements Kubernetes supplémentaires déployés aux côtés de l'application principale dans le même espace de noms. À utiliser pour les modèles de type sidecar : workers dédiés, services proxy, consommateurs de file d'attente en arrière-plan. Chacun crée son propre Deployment, Service et HPA optionnel. Principaux sous-champs : `name`, `image`, `port`, `command`, `args`, `env_vars`, `secret_env_vars` (associe un nom de variable d'environnement à une clé dans le secret matérialisé de l'application, afin qu'un sidecar puisse lire les mêmes secrets que le conteneur principal), `cpu_limit`, `memory_limit`, `ephemeral_storage_limit`, `ephemeral_storage_request`, `min_instance_count`, `max_instance_count`, `ingress`, `service_port`, `loadbalancer_ip` (rattache un service supplémentaire `LoadBalancer` à une adresse IP externe statique réservée, offrant une URL stable connue dès la phase de planification), `extra_ports` (ports de Service additionnels pour un conteneur écoutant sur plusieurs ports sous un seul nom de Service), `output_env_var_name` (injecte automatiquement l'URL du service dans l'application principale en tant que variable d'environnement), `volume_mounts`, `persistent_volume` (un PVC dédié sur stockage bloc — `size`, `mount_path`, `storage_class`, par défaut `standard-rwo` — pour un sidecar avec état ; `ReadWriteOnce`, le service doit donc rester à un seul réplica, et le PVC n'est **pas** supprimé avec le Deployment), `wait_for_rollout` (par défaut `true` ; définissez `false` uniquement si le service ne peut pas devenir sain avant l'exécution d'une étape ultérieure, ce qui bloquerait autrement l'apply — cela convertit un échec lors de l'apply en un échec silencieux), `startup_probe`, `liveness_probe`. |

### Exploration dans GCP — Groupe 11 {#exploring-in-gcp--group-11}

**Google Cloud Console :**
- **Jobs Kubernetes :** Accédez à **Kubernetes Engine → Workloads** et filtrez par type de ressource `Job` pour visualiser les jobs d'initialisation, leur état d'achèvement et leur durée.
- **CronJobs :** Accédez à **Kubernetes Engine → Workloads** et filtrez par type de ressource `CronJob` pour visualiser les plannings et l'état de la dernière exécution.
- **Services supplémentaires :** Accédez à **Kubernetes Engine → Services & Ingress** pour visualiser les points de terminaison des services supplémentaires.

**kubectl :**
```bash
# List all Kubernetes Jobs in the namespace
kubectl get jobs -n NAMESPACE

# View the logs of a specific initialization job
kubectl logs -n NAMESPACE job/JOB_NAME

# List all CronJobs and their schedules
kubectl get cronjobs -n NAMESPACE

# View the last few runs of the CronJobs (a run is a Job named after its CronJob)
kubectl get jobs -n NAMESPACE \
  --sort-by=.metadata.creationTimestamp

# Check pod logs for a CronJob execution
kubectl logs -n NAMESPACE -l job-name=JOB_NAME

# List all Deployments (includes additional services)
kubectl get deployments -n NAMESPACE
```

---

## Groupe 12 — CI/CD {#group-12--cicd}

Ces variables configurent les pipelines de build et de déploiement automatisés à l'aide de Cloud Build et éventuellement de Cloud Deploy.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cicd_trigger` | `bool` | `false` | Interrupteur principal pour le pipeline CI/CD. Lorsque défini sur `true`, un déclencheur Cloud Build est créé pour surveiller le dépôt GitHub connecté et compiler et déployer automatiquement l'application lors des pushs de code éligibles. |
| `github_repository_url` | `string` | `""` | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build. Requis lorsque `enable_cicd_trigger` est à `true`. Format : `https://github.com/ORG/REPO`. |
| `github_token` | `string` | `""` | Jeton d'accès personnel GitHub (PAT) utilisé pour autoriser la connexion GitHub de Cloud Build. Requis lors du premier déploiement lorsque `enable_cicd_trigger` est à `true`. Portées requises : `repo` et `admin:repo_hook`. Stocké dans Secret Manager après le premier déploiement et réutilisé automatiquement par la suite. |
| `github_app_installation_id` | `string` | `""` | ID d'installation de l'application GitHub Cloud Build. Privilégié pour les dépôts au niveau de l'organisation. Lorsqu'il est fourni aux côtés de `github_token`, la connexion s'authentifie via l'application GitHub. |
| `cicd_trigger_config` | `object` | `{ branch_pattern = "^main$" }` | Configuration avancée pour le déclencheur Cloud Build. Sous-champs : `branch_pattern` (expression régulière correspondant aux noms de branches), `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `bool` | `false` | Fait basculer le pipeline CI/CD des déploiements Cloud Build directs vers un pipeline Google Cloud Deploy géré avec des étapes de promotion. Nécessite que `enable_cicd_trigger` soit défini sur `true`. Chaque étape possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié. |
| `cloud_deploy_stages` | `list(object)` | `[dev, staging, prod]` | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et l'espace de noms (namespace) GKE associé. **La première étape reste la première :** une mise à jour qui la retire, la renomme ou place une autre étape avant elle est refusée, car cela échouerait en cours de route. Les étapes qui la suivent peuvent être ajoutées ou retirées. Un site installé avec la release 13.21 ou antérieure est protégé à partir de sa mise à jour suivante ; ne modifiez pas la première étape lors de cette mise à jour. **Une étape ultérieure ne reçoit pas tout ce que possède la première :** pas de sonde de disponibilité (readiness), pas de paramètres connus uniquement lors de la mise à jour (`DOMAIN`, les adresses de services additionnels), et pas de Service sans tête (headless). Sous-champs : `name`, `target_name`, `namespace`, `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. |
| `gateway_backend_stage` | `string` | `"dev"` | Étape de Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Modifiez vers `"staging"` ou `"prod"` une fois que Cloud Deploy a effectué la promotion vers cette étape. Ignoré lorsque `enable_cloud_deploy` est à `false`. |
| `enable_binary_authorization` | `bool` | `false` | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) laisse s'exécuter toutes les images. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans `Services_GCP` (`enable_binary_authorization`, `binauthz_evaluation_mode`). |
| `binauthz_evaluation_mode` | `string` | `"ALWAYS_ALLOW"` | Ce que fait la règle. Utilisé uniquement lorsque `enable_binary_authorization` vaut `true`, et seulement lors de la première configuration de Binary Authorization du project (alors que l'attestateur `pipeline-attestor` n'existe pas) ; une modification ultérieure ici n'a aucun effet. **`ALWAYS_ALLOW` :** chaque image s'exécute. **`REQUIRE_ATTESTATION` :** seules les images signées par l'attestateur de la règle s'exécutent. **`ALWAYS_DENY` :** aucune image ne s'exécute, à l'exception de celles que la règle exonère. La règle compte pour l'ensemble du projet, les autres applications sont donc également concernées. La plupart des modules d'application ne transmettent pas ce paramètre, c'est donc `ALWAYS_ALLOW` qui s'applique dans ce cas. Sur GKE, le cluster doit également vérifier les images : `enable_binary_authorization` dans `Services_GCP`. |

**Ce qu'une étape possède en propre.** Une étape n'écrit que dans ce qui porte son propre nom :

| | Site principal | Étape `dev` |
|---|---|---|
| Base de données et son utilisateur | `<service>` | `<service>dev`, avec son propre mot de passe |
| Une base de données supplémentaire de l'application | `<service>_<name>` | `<service>dev_<name>` |
| Buckets | `gcs-<service>-<suffix>` | `gcs-<service>-dev-<suffix>` |
| Un bucket personnel dans lequel l'application écrit | son nom | `gcs-<service>-dev-own-<volume>`, vide |
| Disque partagé | `<path>` | `<path>dev` |
| Redis | son bloc de bases de données | un bloc propre |

- Une étape commence vide. Rien n'est copié à partir du site, et ce que le site contient reste là où il est.
- Partagé intentionnellement : un bucket personnel monté en lecture seule, et le bucket contenant les sauvegardes.
- Le nom d'un bucket comporte au maximum 63 caractères, un utilisateur de base de données 32 avec MySQL et 63 avec PostgreSQL. Si le nom d'une étape rend l'un d'eux trop long, le plan s'arrête et indique lequel : choisissez un nom d'étape plus court.
- Si un bucket portant un tel nom existe déjà, la mise à jour s'arrête et ne modifie rien. S'il s'agit du vôtre, copiez ses fichiers ailleurs et supprimez-le, ou choisissez un autre nom d'étape.
- La suppression d'une étape de la liste supprime sa base de données, ses buckets et son dossier sur le disque partagé. Les fichiers supprimés dans un bucket peuvent être récupérés pendant sept jours, ceux du disque partagé uniquement à partir d'une sauvegarde, s'il y en a une. Les sauvegardes de l'étape sont conservées.
  Pour un site issu de la version 13.21 ou antérieure : mettez-le à jour une première fois, puis supprimez l'étape lors de la mise à jour suivante. Sinon, le dossier de l'étape restera sur le disque partagé.
- **Les sauvegardes d'un stage** se trouvent dans `stages/<stage>/backups/` du bucket de sauvegardes, et les copies de ses buckets dans
  `stages/<stage>/files/`. Jusqu'à la version 13.21, le job de sauvegarde d'un stage ne pouvait pas se connecter à la base de données. Elles sont conservées aussi longtemps que celles du site (`backup_retention_days`), décomptées pour chaque stage. Une archive contient la base de données du stage et son dossier sur le disque partagé. Les stages d'une application sans base de données SQL ne disposent d'aucun backup. Pour en restaurer un dans un nouveau site, copiez les deux dossiers dans son bucket de sauvegardes et nommez `stages/<stage>/backups/backup-<time>.tar.gz` dans `backup_file`.
  Un nouveau site possède ses propres clés, et tous ses stages les utilisent : consultez d'abord la section « Clés après une restauration ».
- **Un stage issu de la version 13.19 ou antérieure** utilisait les buckets du site principal, et sa base de données était
  `<tenant>dev`, partagée par toutes les applications du tenant. Avec cette mise à jour, il obtient ses propres buckets vides. L'ancienne base de données et son utilisateur sont conservés, car une autre application peut les utiliser encore. Lorsqu'aucune application du tenant n'y possède plus le moindre stage, supprimez-les manuellement.

### Exploration dans GCP — Groupe 12 {#exploring-in-gcp--group-12}

**Google Cloud Console :**
- **Déclencheurs Cloud Build :** Accédez à **Cloud Build → Triggers** pour afficher le déclencheur, le dépôt connecté et l'état du dernier build.
- **Historique des builds :** Accédez à **Cloud Build → History** pour afficher les builds passés, leur état et leurs journaux.
- **Pipelines Cloud Deploy :** Accédez à **Cloud Deploy → Delivery Pipelines** pour visualiser les étapes du pipeline, la version actuelle et l'historique des promotions.
- **Règle Binary Authorization :** Accédez à **Security → Binary Authorization** pour afficher la règle d'application actuelle.

**gcloud CLI / kubectl :**
```bash
# List Cloud Build triggers
gcloud builds triggers list \
  --project=PROJECT_ID --region=REGION \
  --format="table(name,github.name,github.push.branch,disabled)"

# View recent Cloud Build history
gcloud builds list --project=PROJECT_ID --region=REGION \
  --limit=10 \
  --format="table(id,status,source.repoSource.branchName,createTime)"

# List Cloud Deploy delivery pipelines
gcloud deploy delivery-pipelines list \
  --region=REGION --project=PROJECT_ID \
  --format="table(name,condition.pipelineReadyCondition.status)"

# List Cloud Deploy releases for a pipeline
gcloud deploy releases list \
  --delivery-pipeline=PIPELINE_NAME \
  --region=REGION --project=PROJECT_ID \
  --format="table(name,buildArtifacts[0].tag,renderState,createTime)"

# View Binary Authorization policy
gcloud container binauthz policy export --project=PROJECT_ID
```

---

## Groupe 13 — Stockage NFS {#group-13--nfs-storage}

Ces variables configurent le stockage partagé Cloud Filestore (NFS) monté dans le pod GKE en tant que volume persistant. NFS fournit un système de fichiers partagé conforme à POSIX, accessible simultanément par tous les réplicas de pods.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_nfs` | `bool` | `true` | Lorsque `true`, un volume NFS est monté dans le pod GKE à l'emplacement `nfs_mount_path`. Le module découvre automatiquement une instance Filestore ou une machine virtuelle GCE NFS existante dans le projet. Il provisionne une machine virtuelle GCE NFS intégrée (inline) uniquement lorsqu'aucun réseau `Services GCP` n'existe du tout ; en présence d'un réseau `Services GCP` mais ni de sa VM NFS (`create_network_filesystem`) ni d'un Filestore (`create_filestore_nfs`), le plan échoue avec le message « This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again. » Indispensable pour les applications qui gèrent des téléversements de fichiers partagés ou des données qui doivent persister au-delà des redémarrages de pods. **Désactiver cette option sur une application en cours d'exécution** ne supprime pas ses fichiers sur le disque partagé, mais l'application ne les voit plus ; ils restent dans `/share/<service name>` sur le serveur de fichiers, y compris lorsque le déploiement est supprimé par la suite. Supprimez ce dossier manuellement par la suite, lorsqu'il ne contient plus rien d'utile. Sur un site existant qui conserve ses fichiers dans un bucket ou un disque propre à l'emplacement `nfs_mount_path`, l'option ne peut pas être activée : le disque partagé vide les masquerait, le plan s'arrête donc. Définissez-la sur `false` à cet endroit. |
| `nfs_mount_path` | `string` | `"/mnt/nfs"` | Chemin d'accès dans le conteneur où le volume NFS est monté. Utilisé uniquement lorsque `enable_nfs` est `true`. Les fichiers écrits en dehors de ce chemin dans le système de fichiers du conteneur sont éphémères et perdus lors du redémarrage du pod. Sur un site existant, ce paramètre ne peut pas être modifié : l'application ne retrouverait plus ses fichiers, le plan s'arrête donc et indique le chemin utilisé par le site. |
| `nfs_volume_name` | `string` | `"nfs-data-volume"` | Nom de volume Kubernetes pour le point de montage NFS. Ne le modifiez que lors du montage d'un deuxième partage NFS avec un nom de volume distinct. |
| `nfs_instance_name` | `string` | `""` | Nom d'une VM GCE NFS existante à laquelle se connecter directement. Laissez vide pour découvrir automatiquement une instance gérée par Services GCP ou pour provisionner une VM NFS intégrée (inline). |
| `nfs_instance_base_name` | `string` | `"app-nfs"` | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) créée lorsqu'aucun serveur NFS existant n'est trouvé. L'ID de déploiement est ajouté automatiquement pour garantir l'unicité. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

### Exploration dans GCP — Groupe 13 {#exploring-in-gcp--group-13}

**Google Cloud Console :**
- **Instance NFS (Filestore) :** Accédez à **Filestore → Instances** pour confirmer l'existence de l'instance, son niveau, sa capacité et son adresse IP.
- **Instance NFS (VM GCE) :** Accédez à **Compute Engine → VM Instances** et filtrez par nom d'instance pour confirmer qu'elle est en cours d'exécution.
- **Point de montage du volume NFS :** Dans le YAML de la charge de travail Kubernetes, recherchez le volume `nfs` et son `mountPath` dans la spécification du conteneur.

**CLI kubectl / gcloud :**
```bash
# Verify NFS volume is mounted in the pod spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A5 "Mounts:"

# List Filestore instances
gcloud filestore instances list \
  --project=PROJECT_ID \
  --format="table(name,tier,networks[0].ipAddresses[0],fileShares[0].capacityGb,state)"

# List GCE VM instances (for inline NFS VMs)
gcloud compute instances list --project=PROJECT_ID \
  --filter="name:nfs" \
  --format="table(name,zone,status,networkInterfaces[0].networkIP)"

# Check pod logs for NFS mount errors at startup
kubectl logs POD_NAME -n NAMESPACE --previous | grep -i nfs
```

---

## Groupe 14 — Cloud Storage {#group-14--cloud-storage}

Ces variables configurent les buckets Google Cloud Storage (GCS) et les montages GCS Fuse pour l'application.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `create_cloud_storage` | `bool` | `true` | Interrupteur principal pour le provisionnement de buckets GCS. Définissez sur `false` lorsque les buckets sont gérés en externe ou doivent être partagés entre plusieurs déploiements. |
| `storage_buckets` | `list(object)` | `[]` | Buckets GCS à provisionner pour l'application. Le nom de chaque bucket est automatiquement préfixé par l'ID du projet et le nom de l'application. Sous-champs par entrée : `name_suffix`, `location`, `storage_class` (`STANDARD`, `NEARLINE`, `COLDLINE`, `ARCHIVE`), `force_destroy`, `versioning_enabled`, `lifecycle_rules`, `public_access_prevention` (`"enforced"` recommandé), `uniform_bucket_level_access`, `cors`. Avec Cloud Deploy, chaque stage dispose de ses propres buckets, et une application qui accède à son bucket via une clé de stockage peut utiliser ceux de tous les stages. |
| `gcs_volumes` | `list(object)` | `[]` | Buckets GCS à monter en tant que volumes de système de fichiers dans les pods à l'aide du pilote CSI GCS Fuse. Sous-champs : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options` (par défaut : `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). Nécessite que le pilote CSI GCS Fuse soit activé sur le cluster (activé par défaut sur GKE Autopilot). |
| `manage_storage_kms_iam` | `bool` | `false` | Lorsque `true`, crée un trousseau de clés et une clé de chiffrement de stockage CMEK KMS, accorde au compte de service GCS le rôle de chiffreur/déchiffreur, et active CMEK sur tous les buckets de stockage. Peut être activé sans risque dès le premier déploiement — la clé est créée automatiquement. La clé et le droit de l'utiliser sont partagés par toutes les applications du projet. Le droit est donc conservé lorsque vous supprimez une application ou désactivez le paramètre, et les fichiers stockés jusqu'alors restent chiffrés et lisibles. Jusqu'à la version 13.20, il était retiré : les fichiers chiffrés de chaque application renvoyaient `Permission denied on Cloud KMS key`. Solution de contournement : activez le paramètre pour une application et mettez-la à jour. |
| `enable_artifact_registry_cmek` | `bool` | `false` | Lorsque défini sur `true`, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs avec une clé gérée par le client. Sûr à activer dès le premier déploiement. |
| `max_images_to_retain` | `number` | `7` | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Sert de garde-fou pour la rétention. Définissez sur `0` pour désactiver. |
| `delete_untagged_images` | `bool` | `true` | Supprime automatiquement les images de conteneurs sans tag (couches orphelines) du dépôt Artifact Registry. N'affecte que les images restreintes au nom d'application de ce déploiement. |
| `image_retention_days` | `number` | `30` | Nombre de jours après lequel les images de conteneurs sont éligibles à la suppression. Les images comprises dans `max_images_to_retain` sont toujours conservées. Définissez sur `0` pour désactiver la suppression basée sur l'âge. |

**Ce qu'un bucket conserve après une modification ou une suppression.** Chaque bucket d'une application conserve l'ancienne version d'un fichier remplacé ou supprimé pendant 30 jours, et Cloud Storage conserve les objets supprimés ainsi qu'un bucket supprimé pendant 7 jours supplémentaires (suppression différée / soft delete). Le bucket des sauvegardes dispose uniquement de la suppression différée, car le job de sauvegarde supprime lui-même les anciennes sauvegardes. Cela consomme du stockage pour ce qui a été remplacé ou supprimé pendant cette période ; une application qui réécrit souvent de gros fichiers paie davantage. Pour lire une ancienne version : `gcloud storage ls --all-versions gs://BUCKET/PATH`, puis `gcloud storage cp "gs://BUCKET/PATH#GENERATION" .`. Pour restaurer un bucket supprimé dans la semaine, avec ses fichiers :

```bash
gcloud storage ls --soft-deleted --buckets          # the names
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://storage.googleapis.com/storage/v1/b?project=PROJECT_ID&softDeleted=true&fields=items(name,generation)"
gcloud storage restore "gs://BUCKET#GENERATION"     # the bucket, empty at first
gcloud storage restore "gs://BUCKET/**"             # its files
```

La destruction du déploiement supprime toujours ses buckets ; cette semaine constitue le seul moyen de les récupérer. Les fichiers d'un déploiement supprimé sont facturés pendant ces 7 jours supplémentaires. Un nouveau déploiement portant le même nom crée de nouveaux buckets vides ; restaurez les anciens au préalable ou copiez-en les fichiers au préalable.

### Exploration dans GCP — Groupe 14 {#exploring-in-gcp--group-14}

**Google Cloud Console :**
- **Buckets GCS :** Accédez à **Cloud Storage → Buckets** pour confirmer que les buckets sont créés avec les noms et configurations attendus.
- **Montages GCS Fuse :** Dans le YAML de la charge de travail Kubernetes, recherchez les volumes CSI avec le pilote `gcsfuse.csi.storage.gke.io`.
- **Règles de nettoyage Artifact Registry :** Accédez à **Artifact Registry → Repositories → *repository* → Cleanup Policies**.

**CLI kubectl / gcloud :**
```bash
# List all GCS buckets in the project
gcloud storage buckets list --project=PROJECT_ID \
  --format="table(name,location,storageClass,iamConfiguration.publicAccessPrevention)"

# Describe a specific bucket (versioning, lifecycle, encryption)
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="yaml(versioning,lifecycle,encryption)"

# Verify GCS Fuse volumes in pod spec
kubectl describe pod POD_NAME -n NAMESPACE | grep -A10 "gcsfuse"

# List objects in a bucket (validate application writes)
gcloud storage ls gs://BUCKET_NAME/ --recursive

# View Artifact Registry cleanup policies
gcloud artifacts repositories describe REPO_NAME \
  --location=REGION --project=PROJECT_ID \
  --format="yaml(cleanupPolicies)"

# List container images to confirm cleanup is working
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --include-tags --format="table(image,tags,createTime)"
```

---

## Groupe 15 — Cache Redis {#group-15--redis-cache}

Ces variables configurent la connectivité Redis pour l'application en injectant les détails de connexion sous forme de variables d'environnement dans le pod GKE.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_redis` | `bool` | `true` | Lorsque défini sur `true`, injecte les variables d'environnement `REDIS_HOST` et `REDIS_PORT` dans le pod GKE. Lorsque défini sur `false`, aucune variable d'environnement Redis n'est injectée. **Définissez explicitement sur `false` pour les applications n'utilisant pas Redis** — la valeur par défaut `true` avec un champ `redis_host` vide se replie sur l'adresse IP du serveur NFS, ce qui peut consigner des erreurs de connexion inattendues. |
| `redis_host` | `string` | `""` | Nom d'hôte ou adresse IP du serveur Redis injecté sous la forme `REDIS_HOST`. Laissez vide pour utiliser par défaut l'adresse IP du serveur NFS (adapté aux environnements partagés sur une seule VM). Définissez explicitement en cas de connexion à Google Cloud Memorystore — utilisez l'adresse IP privée de l'instance. |
| `redis_port` | `string` | `"6379"` | Port TCP du serveur Redis injecté sous la forme `REDIS_PORT`. Le port Redis standard est `6379`. |
| `redis_auth` | `string` | `""` | Mot de passe d'authentification pour le serveur Redis. Stocké dans Secret Manager et injecté de manière sécurisée — jamais stocké en clair. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour Memorystore avec AUTH activé, définissez cette variable sur la chaîne d'authentification de l'instance. |

**Le Redis partagé du tenant et son mot de passe.** Lorsque `redis_host` et `redis_auth` sont tous les deux vides, l'application utilise le Redis situé sur le serveur de fichiers du tenant. `Services_GCP` conserve un mot de passe pour ce Redis dans Secret Manager (`redis-on-nfs-auth-<tenant prefix>`). Lorsque ce secret existe, le déploiement obtient :

| Nom | Type | Valeur |
|---|---|---|
| `REDIS_URL` | référence de secret | `redis://default:<password>@<host>:<port>/<own database>`, conservé dans le propre secret `secret-<service>-redis-url` du déploiement |
| `RAD_REDIS_PASSWORD` | référence de secret | le mot de passe seul (le secret du tenant) |
| `RAD_REDIS_USERNAME` | en clair | `default` |
| `RAD_REDIS_AUTH_REQUIRED` | en clair | `true` dès que le serveur demande le mot de passe, sinon `false` |

Le mot de passe ne figure pas dans l'état Terraform du déploiement, ni dans un plan, ni dans les paramètres d'une révision ou d'un pod : une commande locale lit le secret du tenant et écrit le secret d'adresse du déploiement. Le nom d'utilisateur `default` est toujours envoyé, car un Redis sans mot de passe accepte `default` avec n'importe quel mot de passe, et refuse un mot de passe qui arrive sans nom. Ainsi, le même déploiement fonctionne avant et après que le serveur ne commence à demander le mot de passe.

**Lorsque le déploiement est supprimé, ses propres bases de données Redis sont vidées.** Le destroy effectue cette opération en dernier, une fois l'application partie, et uniquement pour le bloc de dix bases de données qui appartient à ce déploiement (et à chacun de ses stages Cloud Deploy). Deux déploiements pouvant obtenir le même bloc, le destroy s'assure d'abord que personne d'autre ne l'utilise : aucun autre service Cloud Run ni aucune charge de travail GKE du projet, et aucune connexion ouverte. Si c'est le cas, ou s'il est impossible de le déterminer, les clés restent et le journal du destroy indique pourquoi. Il ne vide jamais les bases de données 0 à 9, un Redis fourni avec `redis_host`, ni quoi que ce soit lors d'une mise à jour, et il n'interrompt jamais un destroy.

Ce que le mot de passe **ne** fournit **pas** : les déploiements d'un même tenant le partagent, il ne constitue donc pas une barrière entre eux ; la connexion n'est pas chiffrée ; et le mot de passe n'est pas renouvelé. Si le secret du tenant est modifié manuellement, un apply ne renouvelle pas le secret d'adresse d'un déploiement : supprimez `secret-<service>-redis-url` (ou marquez `null_resource.redis_url_version` comme corrompu/taint) et relancez apply.

### Exploration dans GCP — Groupe 15 {#exploring-in-gcp--group-15}

**Google Cloud Console :**
- **Instance Memorystore Redis :** Accédez à **Memorystore → Redis** pour confirmer l'existence de l'instance, son adresse IP, son port et son état AUTH.
- **Variables d'environnement Redis :** Dans la spécification du pod Kubernetes (ou `kubectl exec`), confirmez que `REDIS_HOST` et `REDIS_PORT` sont présentes.

**CLI kubectl / gcloud :**
```bash
# Confirm REDIS_HOST and REDIS_PORT are set on a running pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep REDIS

# List Cloud Memorystore Redis instances
gcloud redis instances list --region=REGION --project=PROJECT_ID \
  --format="table(name,host,port,tier,memorySizeGb,state,authEnabled)"

# Describe a specific Memorystore instance (includes IP and AUTH info)
gcloud redis instances describe INSTANCE_NAME \
  --region=REGION --project=PROJECT_ID \
  --format="yaml(host,port,authEnabled,state)"
```

---

## Groupe 16 — Configuration de la base de données {#group-16--database-configuration}

> **Choix du backend de base de données.** Décidez d'abord *si* vous en avez besoin : `database_type = "NONE"` ignore tout le provisionnement de base de données (et les fonctionnalités dépendantes — SQL personnalisé, rotation automatique, le volume Cloud SQL — chacune rejetée au moment du plan si elle est laissée activée avec `NONE` ; la sauvegarde et la restauration fonctionnent alors sur les fichiers du site, voir le Groupe 17). Si vous en avez besoin, choisissez le moteur requis par votre application (`POSTGRES`/`MYSQL`, ou une variante épinglée comme `POSTGRES_15`/`MYSQL_8_0`). **Épinglez la version pour la production** — `database_type` est pratiquement immuable : la modifier après le premier déploiement remplace l'instance Cloud SQL et détruit ses données. Avec une fondation `Services_GCP`, le module crée uniquement une base de données + un utilisateur dans l'instance partagée (aucun coût d'instance par déploiement) ; en mode autonome, il provisionne une instance dédiée. L'application accède à la base de données via le proxy d'authentification Cloud SQL (`enable_cloudsql_volume`) — maintenez-le activé pour les connexions par socket. Les bascules de famille de moteurs (`enable_postgres_extensions`, `enable_mysql_plugins`) doivent correspondre au moteur (c'est appliqué de force).

Ces variables configurent le backend de base de données Cloud SQL. Le module prend en charge PostgreSQL, MySQL et SQL Server, et peut provisionner une nouvelle instance, se connecter à une instance existante ou ignorer complètement le provisionnement de base de données.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `database_type` | `string` | `"POSTGRES"` | Moteur de base de données Cloud SQL. `NONE` ignore le provisionnement de la base de données. Les alias génériques (`POSTGRES`, `MYSQL`) déploient la dernière version prise en charge. Les valeurs avec version figée (par ex. `POSTGRES_17`, `MYSQL_8_4`) sont recommandées pour la production. **Modifier cette valeur après le déploiement initial remplace l'instance Cloud SQL et entraîne une perte de données.** |
| `sql_instance_name` | `string` | `""` | Nom d'une instance Cloud SQL existante à utiliser directement. Laissez vide pour découvrir automatiquement une instance gérée par Services GCP ou pour provisionner une instance intégrée (inline). |
| `sql_instance_base_name` | `string` | `"app-sql"` | Nom de base pour l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté automatiquement. |
| `application_database_name` | `string` | `"gkeappdb"` | Nom de la base de données créée au sein de l'instance Cloud SQL. Injecté dans le pod sous la forme `DB_NAME`. **Ne modifiez jamais après le déploiement initial.** |
| `application_database_user` | `string` | `"gkeappuser"` | Nom d'utilisateur de la base de données créé pour l'application. Injecté sous la forme `DB_USER`. |
| `database_password_length` | `number` | `32` | Longueur du mot de passe utilisateur généré aléatoirement pour la base de données. Plage valide : 16–64. Des mots de passe plus longs offrent une plus grande entropie. |
| `db_password_env_var_name` | `string` | `""` | Nom de variable d'environnement supplémentaire pour exposer le mot de passe de la base de données aux côtés du nom standard `DB_PASSWORD`. Défini par les modules wrappers pour les applications qui attendent un nom non standard (par ex. `WORDPRESS_DB_PASSWORD`). |
| `enable_postgres_extensions` | `bool` | `false` | Active l'installation des extensions PostgreSQL listées dans `postgres_extensions` après le provisionnement de la base de données. S'applique uniquement aux types de bases de données PostgreSQL. Remarque : utilisé pour la validation des entrées uniquement lors d'un déploiement autonome — les extensions sont injectées depuis la configuration du module d'application lorsqu'il est appelé depuis un wrapper. |
| `postgres_extensions` | `list(string)` | `[]` | Extensions PostgreSQL à installer. Requiert `enable_postgres_extensions = true` et un `database_type` PostgreSQL. Valeurs courantes : `postgis`, `uuid-ossp`, `pg_trgm`, `pgcrypto`. |
| `enable_mysql_plugins` | `bool` | `false` | Active l'installation de plugins MySQL. S'applique uniquement aux types de bases de données MySQL. Remarque : utilisé pour la validation des entrées uniquement lors d'un déploiement autonome. |
| `mysql_plugins` | `list(string)` | `[]` | Plugins MySQL à installer. Requiert `enable_mysql_plugins = true` et un `database_type` MySQL. Valeurs courantes : `audit_log`, `validate_password`. |
| `enable_auto_password_rotation` | `bool` | `false` | Active la rotation automatique du mot de passe utilisateur de la base de données via un CronJob Kubernetes et un déclencheur Eventarc. La fréquence de rotation est régie par `secret_rotation_period`. S'applique uniquement lorsque `database_type` n'est pas `NONE`. |
| `rotation_propagation_delay_sec` | `number` | `90` | Nombre de secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE. Permet à la réplication globale de Secret Manager de se terminer. Augmentez cette valeur pour les applications à forte concurrence. Utilisé uniquement lorsque `enable_auto_password_rotation` est à `true`. |
| `db_host_env_var_name` | `string` | `""` | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données aux côtés du nom standard `DB_HOST`. Défini par les modules wrappers pour les applications qui attendent un nom non standard (par ex. `DB_HOSTNAME`). |
| `db_user_env_var_name` | `string` | `""` | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données aux côtés du nom standard `DB_USER`. (par ex. `DB_USERNAME`) |
| `db_name_env_var_name` | `string` | `""` | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données aux côtés du nom standard `DB_NAME`. (par ex. `DB_DATABASE`) |
| `db_port_env_var_name` | `string` | `""` | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données aux côtés du nom standard `DB_PORT`. (par ex. `DB_PORT_NUMBER`) |

### Exploration dans GCP — Groupe 16 {#exploring-in-gcp--group-16}

**Google Cloud Console :**
- **Instance Cloud SQL :** Accédez à **SQL** pour confirmer que l'instance existe, sa version de moteur, sa région et son nom de connexion.
- **Bases de données et utilisateurs :** Cliquez sur l'instance, puis sélectionnez les onglets **Databases** et **Users**.
- **Identifiants de la base de données dans Secret Manager :** Accédez à **Security → Secret Manager** et filtrez par le nom de l'application pour trouver le secret `DB_PASSWORD`.
- **Variables d'environnement de la BDD sur les pods :** Utilisez `kubectl exec` pour inspecter les variables d'environnement des pods pour `DB_HOST`, `DB_NAME`, `DB_USER`.

**CLI kubectl / gcloud :**
```bash
# List Cloud SQL instances in the project
gcloud sql instances list --project=PROJECT_ID \
  --format="table(name,databaseVersion,region,settings.tier,state)"

# List databases on a Cloud SQL instance
gcloud sql databases list --instance=INSTANCE_NAME \
  --project=PROJECT_ID --format="table(name,charset)"

# List users on a Cloud SQL instance
gcloud sql users list --instance=INSTANCE_NAME \
  --project=PROJECT_ID --format="table(name,host,type)"

# Verify DB environment variables in a pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep DB_

# List Secret Manager secrets related to the database
gcloud secrets list --project=PROJECT_ID \
  --filter="name:db" --format="table(name,createTime)"
```

---

## Groupe 17 — Sauvegarde et maintenance {#group-17--backup--maintenance}

Ces variables configurent la planification des sauvegardes automatisées de base de données et l'importation ponctuelle de sauvegardes.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `backup_schedule` | `string` | `"0 2 * * *"` | Expression cron définissant le moment où la sauvegarde automatisée s'exécute. Utilise le format cron Unix standard en UTC. Exemple : `"0 2 * * *"` pour tous les jours à 02:00 UTC. Avec une base de données, il s'agit du job `SERVICE-db-export` ; un site sans base de données (`database_type = "NONE"`) obtient `SERVICE-files-export` pour ses fichiers (voir ci-dessous). |
| `backup_retention_days` | `number` | `7` | Nombre de jours de rétention des fichiers de sauvegarde dans le bucket GCS de sauvegarde avant suppression automatique. Utilisez 7 pour le développement, 30–90 pour la production selon les exigences de conformité. |
| `backup_include_buckets` | `bool` | `true` | Sauvegarde également les fichiers que l'application conserve dans ses buckets Cloud Storage : une copie dans `files/` du bucket de sauvegardes, mise à jour par chaque sauvegarde et recopiée par une restauration dans un bucket vide. Double à peu près le coût de stockage de ces fichiers. |
| `enable_backup_import` | `bool` | `false` | Restaure la sauvegarde nommée dans `backup_file` une seule fois, pendant le déploiement : après la création de la base de données, et avant les jobs d'installation et le démarrage de l'application. Une archive réalisée par le propre job de sauvegarde de ce module restitue également les fichiers sur le partage NFS (`enable_nfs`) ; sans partage, le journal du job avertit qu'ils n'ont pas été restaurés. **PostgreSQL :** une sauvegarde n'est restaurée que dans une base de données vide ; si des tables existent déjà, le job s'arrête sans rien modifier et l'indique. Le bucket de sauvegardes est créé par le module, effectuez donc la restauration en deux étapes : déployez sous un nouveau `application_name` avec `deploy_application = false`, copiez la sauvegarde dans le nouveau bucket de sauvegardes, puis définissez `enable_backup_import = true`, `deploy_application = true` et, pour une archive créée par le job de sauvegarde de ce module, `backup_format = "auto"`. **MySQL :** un fichier `mysqldump` remplace les tables qu'il contient, de sorte que les données actuelles qu'elles renferment sont perdues. Les paramètres du serveur et l'ancien nom d'utilisateur de la base de données (`DEFINER`) présents dans le fichier sont ignorés. Un dump avec des déclencheurs (triggers) ou des fonctions stockées nécessite également le flag Cloud SQL `log_bin_trust_function_creators`. Un site restauré conserve les mots de passe du site d'origine de la sauvegarde. **Remettez à `false` après une restauration réussie.** |
| `backup_source` | `string` | `"gcs"` | Laisser à `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `string` | `"backup.sql"` | Nom de fichier de la sauvegarde à importer. Doit exister dans la source configurée avant le déploiement. Exemple : `"backup-2024-01-15.sql.gz"`. |
| `backup_format` | `string` | `"sql"` | Format de fichier de sauvegarde. Options : `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. Utilisez `auto` pour la détection automatique à partir de l'extension de fichier. Avec `sql`, un fichier du bucket dont le nom se termine par `.tar.gz`, `.tgz`, `.tar` ou `.zip` est tout de même lu comme l'archive qu'il est. Jusqu'à la version 13.16, ce n'est pas le cas : la restauration d'une sauvegarde de ce module s'arrête alors avec une erreur de base de données à moins de définir `auto`, ce qui est correct dans toutes les versions. |

**Les fichiers des buckets font partie de la sauvegarde (`backup_include_buckets`, activé par défaut).** Après la sauvegarde de la base de données, le job copie les fichiers que l'application conserve dans ses buckets dans le dossier `files/<bucket>/` du bucket de sauvegardes, de bucket à bucket. Il s'agit d'une copie unique maintenue à jour, et non d'une copie par sauvegarde : un fichier modifié dans l'application est modifié à cet endroit lors de la sauvegarde suivante, et un fichier supprimé dans l'application y reste. Le job indique `files copied: x of y` pour chaque bucket. Si la copie ne se termine pas, la sauvegarde de la base de données reste complète et la sauvegarde suivante se poursuit avec la copie.

- **Coût :** les fichiers sont stockés deux fois. Définissez `backup_include_buckets = false` si les buckets sont volumineux et que vous les protégez d'une autre manière.
- **Secrets :** tout ce qu'une application conserve dans son bucket se retrouve également dans le bucket de sauvegardes, par exemple la clé de signature de Dify (`privkeys/`). Accordez l'accès au bucket de sauvegardes avec autant de soin qu'à celui propre à l'application.
- **Restauration dans un nouveau site :** copiez le dossier `files/` dans le bucket de sauvegardes du nouveau site avec le fichier de sauvegarde (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`). La restauration recopie les fichiers uniquement dans un bucket qui est vide, et l'indique dans le cas contraire ; effectuez la restauration avant que l'application ne soit déployée (`deploy_application = false`), comme pour la base de données.
- La copie date de la dernière sauvegarde qui l'a terminée, et non du fichier de sauvegarde que vous restaurez.

**Le mot de passe de la base de données ne figure pas dans la sauvegarde.** De nombreuses applications l'écrivent dans un fichier de configuration sur le disque partagé ou sur leur propre disque. Un tel fichier est inclus dans l'archive avec `NOT-IN-THE-BACKUP` à la place du mot de passe ; le fichier propre de l'application n'est pas modifié et le job de log indique chaque nom de fichier. Une restauration sur un nouveau site ne nécessite rien de plus : ce site possède son propre mot de passe, que l'application récupère lors de son démarrage. Lors d'une restauration sur un site déjà en cours d'exécution (MySQL uniquement ; PostgreSQL nécessite une base de données vide), le job de restauration insère le mot de passe propre du site dans ces fichiers et indique chacun d'eux. Il laisse un fichier tel quel, en l'indiquant, lorsque le fichier désigne un autre utilisateur de base de données (une sauvegarde d'un autre site) ou lorsque le mot de passe contient un caractère spécial. **Redémarrez ensuite le site une seule fois** (`kubectl rollout restart deployment,statefulset -n <namespace>`) : jusque-là, il répond par des erreurs de base de données. Si vous copiez un jour un fichier de configuration hors d'une archive manuellement, insérez-le mot de passe actuel ; il se trouve dans Secret Manager. Le job reconnaît un fichier de configuration par son extension (telle que `.php`, `.ini`, `.env`, `.json`) ou, s'il n'en a pas, par son nom (`config`, `settings`, `env` et similaires) ou par un dossier parent nommé `config`, `conf` ou `etc`. Ne sont pas pris en charge : un fichier de configuration portant un autre nom, les fichiers de plus de 1 Mo, un mot de passe que l'application stocke de manière chiffrée ou dans sa base de données, ainsi que les fichiers dans les buckets. Les sauvegardes effectuées avant cette modification contiennent toujours le mot de passe de l'époque ; pour FreeScout, il s'agit de toute sauvegarde réalisée avant l'inclusion de son fichier `config/config`.

**Fichiers SQLite aux côtés de la base de données SQL.** Une application dotée d'une base de données SQL peut également conserver un fichier SQLite sur le disque partagé (index vectoriel d'Open WebUI). Il est lu pendant que l'application écrit, de sorte que la copie dans `nfs_files/` risque de ne pas s'ouvrir. L'archive contient par conséquent également `sqlite_copies/` : une copie que SQLite a générée et vérifiée, que la restauration place à la suite du fichier. Si aucune copie saine ne peut être créée, ou si les fichiers dépassent 512 Mo au total, le journal le signale par un avertissement (WARNING) et la sauvegarde de la base de données est réalisée comme à l'accoutumée.

**Un site sans base de données SQL (`database_type = "NONE"`) dispose d'une sauvegarde de ses fichiers.** Une application qui conserve tout dans des fichiers utilise le CronJob `SERVICE-files-export` à la place de `SERVICE-db-export`, selon la même planification. Son fonctionnement dépend de l'endroit où l'application conserve ses fichiers :

- **Un disque qui lui est propre** (un StatefulSet avec `stateful_pvc_enabled`, le cas habituel). Ce disque est monté par le pod de l'application et par aucun autre, de sorte que la sauvegarde ne le lit pas. Le pod planifié demande au cluster un **instantané** (snapshot) du disque (à un moment donné, pris pendant que l'application s'exécute), crée un disque temporaire à partir de l'instantané, démarre le job `SERVICE-files-archive` avec ce disque monté en lecture seule, puis supprime à nouveau le job, le disque temporaire et l'instantané, y compris en cas d'échec d'une étape. Avant de démarrer, il supprime ce qu'une exécution précédente interrompue aurait pu laisser. Rien ne perturbe l'application en cours d'exécution. Mesuré sur un disque de 20 GiB peu chargé : 2 à 3,5 minutes au total (instantané de 40 à 75 secondes, disque temporaire et archive environ 1 minute).
  - L'archive `backups/backup-<time>.tar.gz` contient tous les fichiers du disque tels qu'ils étaient à ce moment-là (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Une copie qui n'est pas intègre entraîne l'échec de la sauvegarde.
  - Avec plus d'un réplica, chaque pod possède son propre disque ; la sauvegarde porte sur le disque du premier pod (`data-SERVICE-0`).
  - Coût : l'instantané et le disque temporaire existent pendant la durée en minutes d'une exécution. Une exécution qui ne parvient pas à les supprimer échoue et le signale ; l'exécution suivante les supprime en premier.
  - Le pod planifié dispose de son propre compte dans le cluster. Il est autorisé à créer un instantané, une réclamation (claim) et un job dans l'espace de noms du site, et à lire et supprimer uniquement les trois éléments qu'il crée (qui possèdent des noms fixes). La classe d'instantané `rad-files-backup` est unique pour l'ensemble du cluster ; le premier site qui en a besoin la crée, et elle subsiste lorsqu'un site est supprimé.
  - Le disque doit appartenir au pilote de disque CSI : les classes `standard-rwo` (par défaut), `premium-rwo` et `rad-hdd-rwo`. `rad-hdd-rwo` est une classe de disque dur (`pd-standard`) créée par le module lui-même, une fois par cluster, pour les applications nécessitant un disque dur ; elle subsiste lorsqu'un site est supprimé. La classe de disque dur propre à GKE `standard` appartient à l'ancien pilote : un tel disque ne peut pas prendre d'instantané, ne la configurez donc pas.
  - **Un site disposant déjà d'un disque de la classe `standard`** le conserve : la classe d'un disque ne peut pas être modifiée, et le module n'y touche pas lors d'une mise à jour (une nouvelle valeur de `stateful_pvc_storage_class` s'applique uniquement aux nouveaux sites). Sa sauvegarde échoue en moins d'une minute en indiquant la raison, se terminant par « THIS SITE HAS NO BACKUP ». La solution consiste à créer un nouveau site : en déployer un, puis transférer les données à l'aide des fonctionnalités d'exportation et d'importation propres à l'application.
  - **Un site doté d'un disque propre déployé via Cloud Deploy** (`enable_cloud_deploy`) : le manifeste du pipeline indique la taille et la classe du disque, qui sont figées une fois le site créé. Après un autre `stateful_pvc_size`, la release suivante recrée le StatefulSet de l'application une fois dans chaque environnement (stage), avec un court arrêt (observé lors d'un test en décembre 2026). Le disque est conservé, avec ses fichiers et son ancienne taille. Une autre classe, issue d'un paramètre ou d'une nouvelle valeur par défaut du module, devrait suivre le même processus, qui n'a pas été testé ; le disque existant conserve sa classe. Pour éviter l'arrêt, conservez les deux paramètres tels que le disque les possède (`kubectl get pvc -n NAMESPACE`).
- **Le disque partagé** (`enable_nfs`) : le pod planifié monte le dossier du site en lecture seule et l'archive pendant que
  l'application s'exécute, avec les mêmes copies vérifiées de bases de données SQLite. Les autres fichiers se trouvent dans l'archive tels qu'ils ont été lus : comme
  après une coupure de courant.
- Les **buckets** sont copiés comme décrit ci-dessus. Un site qui ne possède que des buckets n'a pas d'archive, seulement cette copie.

Un échec de sauvegarde correspond à un run en échec et n'enregistre aucune archive. Un site ne disposant ni de disque, ni de disque partagé, ni de bucket n'a rien à
sauvegarder et ne reçoit aucun job. Les sites dotés d'étapes Cloud Deploy (`enable_cloud_deploy`) ne font l'objet d'aucune sauvegarde de fichiers.

```bash
kubectl -n NAMESPACE get jobs -l job-type=files-export --sort-by=.metadata.creationTimestamp; \
gcloud storage ls --long "gs://gcs-SERVICE-backups/backups/**" | grep gs:// | sort -k2 | tail -n 1
```

**La restauration d'un site sans base de données SQL** s'effectue dans un NOUVEAU site, en trois étapes :

1. Déployez le nouveau site avec `deploy_application = false`. Il récupère ses buckets, mais pas d'application.
   Si d'autres applications utilisent ce site (Elasticsearch, MongoDB ou ClickHouse), connectez-les après l'étape 3 : grâce à une
   adresse réservée, les sorties affichent déjà une adresse avant qu'un service n'y réponde.
2. Copiez l'archive et le dossier `files/` (si l'ancien site possède des buckets) dans le bucket de sauvegardes du nouveau site.
3. Configurez `deploy_application = true`, `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"`, puis
   effectuez une mise à jour. Le pod de l'application bénéficie d'une première étape (`files-import`) qui s'exécute avant le démarrage de l'application : elle décompresse
   l'archive sur le nouveau disque (ou le dossier du site sur le disque partagé), met en place les copies de bases de données vérifiées et
   restaure les buckets.

**Un site qui ne possède que des buckets** (Loki et Technitium DNS, par exemple) n'a pas d'archive, il n'y a donc rien à nommer dans
`backup_file` : laissez ce champ tel quel. Effectuez les étapes 1 et 3 comme décrit ci-dessus, et à l'étape 2, copiez uniquement le dossier `files/`. Cette étape
recopie chaque bucket depuis `files/<bucket>/`.

L'étape ne décompresse jamais par-dessus des fichiers existants : un disque qui contient déjà un fichier provoque une erreur, rien n'est modifié
et le pod ne démarre pas. Elle n'effectue son travail qu'une seule fois : une note dans le bucket de sauvegardes fait en sorte que chaque démarrage ultérieur du pod l'ignore. Si une
restauration s'interrompt en cours de route, le pod reste en `Init:Error` et la mise à jour échoue après son délai d'attente (`deployment_timeout`) ;
les journaux du conteneur `files-import` en expliquent la raison. Supprimez ce site et effectuez la restauration dans un nouveau. Une fois la restauration terminée, vous
pouvez définir `enable_backup_import = false` lors de la prochaine mise à jour ; d'ici là, chaque démarrage du pod lit d'abord la note provenant du
bucket de sauvegardes. La restauration à partir de Google Drive n'est pas disponible sur GKE.

**Une base de données avec PostGIS** (Directus, Medusa, Twenty, Cyclos) est restituée intégralement, à une exception près : si une personne a ajouté ses propres systèmes de coordonnées à la table `spatial_ref_sys` de PostGIS, le job de restauration s'arrête, car seul l'administrateur de la base de données est autorisé à écrire dans cette table. Le journal indique alors `permission denied for table spatial_ref_sys`. Aucune installation standard n'en ajoute.

**Ma sauvegarde fonctionne-t-elle ?** Examinez les derniers runs ainsi que l'archive la plus récente. `0/1` ou `Failed` indique que le run a échoué ; « matched no objects » signifie qu'aucune sauvegarde n'existe.

```bash
kubectl -n NAMESPACE get jobs -l job-type=db-export --sort-by=.metadata.creationTimestamp; \
gcloud storage ls --long "gs://gcs-SERVICE-backups/backups/**" | grep gs:// | sort -k2 | tail -n 1
```

**Taille d'une sauvegarde.** Le job de sauvegarde transmet en continu le dump de la base de données et les fichiers du disque partagé vers le bucket, de sorte que la taille d'un site n'est pas limitée par la mémoire ou le disque du job. Mesuré : une base de données de 1 Go avec 3 Go de fichiers prend environ 7 minutes. Pendant qu'une sauvegarde est en cours, ses parties résident dans le dossier `unfinished-backups/` du bucket ; seule une archive complète lue et vérifiée une fois apparaît dans `backups/`. Le job supprime les restes des runs interrompus au bout d'un jour. Les fichiers qui changent pendant la sauvegarde sont comptabilisés dans les journaux du job.

**Restauration d'une sauvegarde volumineuse.** Le job d'importation lit l'archive directement depuis le bucket, sa taille n'a donc aucune incidence sur la mémoire ou le disque. La mise à jour attend jusqu'à 2 heures pour y parvenir. Une archive de 3 Go avec une base de données de 1 Go a pris 9 minutes. Seul l'élément `zip` est décompressé en premier dans le job et doit y trouver sa place. L'archive est lue jusqu'à sa fin avant qu'aucun changement ne soit opéré, de sorte qu'une archive endommagée laisse le site dans l'état où il était.

**Comptes après une restauration.** Une restauration restitue les comptes présents dans la sauvegarde. Les utilisateurs se connectent avec les mots de passe de l'ancien site, et il en va de même pour l'administrateur : le mot de passe figurant dans le secret d'administration du nouveau site ne fonctionne pas, car les données restaurées conservent l'ancien. Certaines applications redéfinissent le mot de passe de l'administrateur à partir du secret à chaque démarrage (comportement observé avec Radicale et Tolgee) : dans ce cas, c'est le mot de passe du nouveau site qui prévaut. Si l'un est refusé, essayez l'autre. **Avant de supprimer l'ancien site, copiez son mot de passe administrateur ou définissez-en un nouveau dans le site restauré :** la suppression efface le secret de l'ancien site. Connectez-vous avec l'ancien mot de passe et modifiez-le dans l'application. Pour que Secret Manager reste correct, ajoutez le mot de passe que vous utilisez désormais en tant que nouvelle version de ce secret.

**Applications dotées d'une seconde base de données.** Deux applications conservent des données dans une seconde base de données SQL en plus de la leur : Dify (les plugins installés) et ToolJet (les tables créées par les utilisateurs dans ToolJet Database). Chaque sauvegarde contient les deux bases de données dans la même archive (`database.sql` et `databases/<label>.sql`), et une restauration charge l'ensemble. Dans un nouveau site, la restauration crée elle-même la seconde base de données. Si l'une ou l'autre des bases de données du site contient déjà des tables, la restauration s'arrête avant de modifier quoi que ce soit. Si la seconde base de données ne peut pas être lue, la sauvegarde échoue ; elle n'est pas omise silencieusement.

- Une sauvegarde réalisée avant cette modification ne contient que la première base de données. Elle est restaurée comme auparavant, avec un avertissement (WARNING) qui nomme la base de données restant vide.
- Une restauration à partir d'un fichier `.sql`, `.gz` ou `.zip` ne restaure que la première base de
  données et l'indique. Dans les deux cas, copiez l'archive dans le bucket de sauvegardes et utilisez `backup_source = "gcs"`.

**Protégez les sauvegardes comme le site lui-même.** Les jobs de sauvegarde n'ajoutent pas les clés de Secret Manager à une archive. Une archive peut malgré tout contenir des clés, de deux manières. De nombreuses applications génèrent leurs propres clés et les conservent parmi leurs données : dans la base de données, ou dans un fichier sur le disque partagé ou sur un disque qui leur est propre. Une telle clé se trouve dans la sauvegarde, car sans elle le site restauré ne pourrait pas utiliser ce que la clé protège. De plus, certaines applications écrivent une clé obtenue de Secret Manager dans un fichier de configuration parmi leurs données ; lorsqu'un tel fichier contient également des paramètres ou des clés qui n'existent nulle part ailleurs, il est conservé dans la sauvegarde. Traitez par conséquent une archive comme vous traitez le site en cours d'exécution : quiconque peut la lire peut lire les comptes et les enregistrements qu'elle renferme, et avec une telle clé, accéder également à ce que l'application a stocké de manière chiffrée, ou agir en tant que site. N'accordez l'accès en lecture au bucket de sauvegardes qu'aux personnes habilitées à administrer le site, et protégez de la même manière toute copie que vous effectuez d'une archive.

**Clés après une restauration.** Certaines applications chiffrent une partie de ce qu'elles stockent (identifiants enregistrés, secrets d'authentification à deux facteurs, champs chiffrés) à l'aide d'une clé générée par le module et conservée dans un secret du site. La clé ne figure **pas** dans une sauvegarde, et un nouveau site génère sa propre clé : après une restauration dans celui-ci, les comptes et les enregistrements sont présents, mais ce qui était stocké sous l'ancienne clé ne peut pas être lu, et la plupart des applications ne le signalent pas. Pour les applications dont le module déclare de telles clés (leurs guides les nomment, et la sortie `data_key_secrets` nomme les secrets), la plateforme procède de trois manières :

- **Chaque sauvegarde consigne une empreinte numérique de chaque clé** (les 8 premiers caractères de son SHA-256, jamais la clé) sous forme de libellé `rad-data-keys` de l'objet de sauvegarde, et le journal du job de sauvegarde énumère les secrets à conserver. Conservez les valeurs de ces secrets là où sont gardées les copies de vos sauvegardes : `gcloud secrets versions access latest --secret=NAME`. Une copie de bucket à bucket conserve le libellé ; un téléchargement suivi d'un import ne le conserve pas.
- **Une restauration compare** les clés de son site avec les empreintes figurant sur la sauvegarde avant d'effectuer le moindre changement. Si elles diffèrent, elle s'arrête en affichant une erreur qui nomme chaque clé, ce qui est stocké sous celle-ci, les deux empreintes ainsi que les pistes de résolution. Une sauvegarde dépourvue de libellé (réalisée avant l'existence de cette fonction, ou importée manuellement) est restaurée avec un avertissement (WARNING) qui nomme les clés qui n'ont pas pu être vérifiées. Une restauration à partir de Google Drive ne peut pas effectuer cette comparaison et émet un avertissement.
- **Un site peut se voir attribuer les anciennes clés :** définissez `restore_data_keys = { NAME = "the old key" }` lors du **premier** déploiement du site dans lequel vous restaurez. Une clé n'est récupérée que lors de la création du secret du site : sur un site existant, le paramètre ne modifie rien, de sorte qu'un site contenant déjà des données sous sa propre clé les conserve. La valeur est conservée dans l'état du déploiement, tout comme celle générée ; le plan l'affiche sous la forme `(sensitive value)` et aucun job ne l'imprime.

Si le site existe déjà, ajoutez l'ancienne clé en tant que nouvelle version du secret du site (`gcloud secrets versions add SECRET --data-file=-`, la valeur sur l'entrée standard). Le secret Kubernetes du site se synchronise avec Secret Manager en quelques minutes ; l'application lit la clé lors du prochain démarrage de son pod, mettez donc à jour le site à nouveau et redémarrez la charge de travail (`kubectl -n NAMESPACE rollout restart deployment/SERVICE`, ou `statefulset/SERVICE`). Pour restaurer **sans** les anciennes clés de manière intentionnelle, placez un objet vide à côté de la sauvegarde, comme l'indique l'erreur (`echo -n | gsutil cp - gs://BUCKET/backups/backup-TIME.tar.gz.other-keys`), et effectuez une nouvelle mise à jour : la restauration se poursuit tout en signalant ce qui ne peut pas être lu.

**Remplacement des données d'un site en cours d'exécution (MySQL uniquement).** Une restauration s'effectue dans une base de données vide ; effectuez la restauration dans un nouveau site pour préserver les données de l'ancien. Pour réinjecter intentionnellement une sauvegarde dans le même site, laissez d'abord l'importation refuser l'opération une première fois : son journal affiche une commande qui crée un objet vide à côté de la sauvegarde (`BACKUP.GENERATION.DATABASE.replace-data`). Créez-le et relancez la mise à jour (après une restauration qui s'est bien déroulée : mettez à jour une première fois avec `enable_backup_import = false`, puis avec `true`). **Tout ce qui a été enregistré depuis la sauvegarde est alors perdu**, et les fichiers de la sauvegarde remplacent ceux portant le même nom sur le disque partagé ; un bucket qui n'est pas vide est laissé tel quel. L'autorisation ne compte qu'une seule fois, uniquement pour cet import de la sauvegarde et exclusivement pour cette base de données : le job la supprime avant la première modification. Si la restauration s'interrompt après cela, l'exécution suivante le signale, et vous devez soit accorder à nouveau l'autorisation, soit restaurer dans un nouveau site. PostgreSQL, ainsi qu'une sauvegarde provenant de Google Drive, ne sont jamais restaurés par-dessus des données existantes.

Une valeur choisie par un utilisateur (et non générée) est mentionnée dans ces messages sans être comparée : une empreinte courte d'un mot de passe choisi faciliterait sa devinette. Il en va de même pour une clé que l'application compare elle-même lors de son démarrage (Grafana), ainsi que pour un élément dont peu de choses dépendent, comme les jetons d'API (API tokens) qu'il convient de recréer : une restauration ne s'interrompt pas pour de tels éléments.

**Un site doté d'une base de données SQL et d'un disque propre inclut les deux dans sa sauvegarde.** Certaines applications conservent
des enregistrements dans la base de données et des fichiers sur leur propre disque (`stateful_pvc_enabled`) : pièces jointes, fichiers téléversés,
clés. `db-export` prend en charge la base de données, le disque partagé et les buckets, mais pas ce disque-là. Pour un tel site :

- Il n'y a qu'une seule planification : le CronJob `SERVICE-files-export`. Son pod exécute d'abord la sauvegarde de la base de données (un job
  `SERVICE-files-database`, créé à partir du propre modèle du CronJob `db-export`) et, uniquement lorsque celle-ci s'est terminée
  avec succès, il effectue un instantané du disque et l'archive, comme décrit ci-dessus. La base de données est sauvegardée
  en premier afin que le disque ne soit jamais plus ancien qu'elle : un fichier vers lequel aucun enregistrement ne pointe est inoffensif, mais un
  enregistrement qui pointe vers un fichier manquant ne l'est pas.
- Les deux archives d'un même run portent le même nom : `backups/backup-TIME.tar.gz` (base de données, disque partagé) et
  `disk-backups/backup-TIME.tar.gz` (le disque). Elles forment une paire. Les anciennes archives sont supprimées ensemble : l'archive d'un disque
  est supprimée lorsque l'archive de sa base de données a été supprimée.
- Le CronJob `SERVICE-db-export` reste suspendu, afin qu'aucun sauvegarde de base de données ne soit effectuée sans son disque.
  Pour lancer une sauvegarde maintenant, démarrez le job planifié à la main :
  `kubectl -n NAMESPACE create job manual-1 --from=cronjob/SERVICE-files-export`. Un job créé à partir de
  `SERVICE-db-export` ne sauvegarde que la base de données.
- En cas d'échec de la partie disque (par exemple un disque de la classe `standard`, qui ne peut pas prendre de snapshot), l'archive de base de données de cette exécution est conservée et peut être restaurée, et l'exécution se termine en échec avec la mention "THE DISK IS NOT IN IT". Le site retrouve alors l'état qui était le sien avant l'existence de cette fonctionnalité : une sauvegarde de sa base de données.
- **Restauration** comme pour tout site : un nouveau site avec `deploy_application = false`, les archives copiées dans son bucket de sauvegardes (`backups/` et `disk-backups/`, ainsi que `files/` s'il y a des copies de bucket), puis
  `deploy_application = true`, `enable_backup_import = true`, `backup_file = "backups/backup-TIME.tar.gz"` et
  `backup_format = "auto"`.
  Le job `db-import` restaure la base de données ; la première étape du pod de l'application restaure le disque à partir de l'archive portant le même nom, et d'aucun autre. Si cette archive ne se trouve pas dans le bucket, le pod ne démarre pas et son étape `files-import` l'indique. Pour restaurer intentionnellement une sauvegarde de base de données dépourvue d'archive de disque (effectuée avant l'existence de cette fonctionnalité), placez un objet vide `disk-backups/backup-TIME.none` dans le bucket et mettez à jour le site à nouveau : l'étape se poursuit alors en indiquant que le disque n'est pas restauré.
  L'étape affiche la commande exacte, avec le nom du bucket et de la sauvegarde :
  `echo -n | gsutil cp - gs://BUCKET/disk-backups/backup-TIME.none`. L'objet correspond à la seule sauvegarde dont il porte le nom : une autre sauvegarde du même bucket est toujours refusée sans son archive de disque.
- L'importation lit uniquement le bucket de sauvegardes ; `backup_source = "gdrive"` est refusé lors du plan. Copiez d'abord un fichier de Google Drive vers ce bucket.

**Le disque d'un service supplémentaire est également inclus dans la sauvegarde.** Certaines applications exécutent un second service qui conserve des données sur son propre disque
(`persistent_volume` d'une entrée dans `additional_services`) : le stockage de documents de RAGFlow, les comptes de connexion de Jitsi,
les fichiers importés de Supabase, le ClickHouse intégré de PostHog. Pour un tel site :

- La planification unique est le CronJob `SERVICE-files-export`. Il exécute d'abord la sauvegarde du reste du site (la base de données, ou à défaut le disque partagé et les buckets) sous forme de job `SERVICE-files-database`, puis prend un instantané (snapshot) de chaque disque, l'un après l'autre, et l'archive. Toutes les archives d'une même exécution portent le même horodatage.
- L'archive du disque d'un service est `disk-backups/<service>/backup-TIME.tar.gz` ; elle appartient à `backups/backup-TIME.*` et est supprimée avec lui. Un site qui ne comporte rien d'autre qu'un tel disque et des buckets possède l'archive du premier dans `backups/` lui-même.
- Si un disque tombe en panne, les autres sont tout de même archivés et l'exécution se solde par un échec en indiquant le nom du disque absent.
- **Restauration** comme ci-dessus : copiez `backups/`, `disk-backups/` et `files/` dans le bucket de sauvegardes du nouveau site. Le disque est restauré par une étape `disk-import` dans le propre pod du service, avant le démarrage de celui-ci, à partir de l'archive de la même exécution et d'aucune autre.
  Une sauvegarde effectuée avant cette fonctionnalité n'en possède pas : l'étape s'arrête et affiche la commande permettant de continuer sans le disque (un objet vide `disk-backups/<service>/backup-TIME.none`).
- La classe du disque doit être capable de prendre des snapshots : `rad-hdd-rwo`, `standard-rwo` et `premium-rwo` le peuvent, mais pas les `standard` propres à GKE. Un disque existant conserve sa classe, y compris lorsque le paramètre est modifié ; l'exécution indique alors que ce disque ne figure dans aucune sauvegarde. La solution consiste à créer un nouveau site et à utiliser l'export et l'import propres à l'application.

**Un site doté de son propre serveur de base de données en plus de l'application intègre un dump vérifié dans sa sauvegarde.** Certaines applications exécutent leur propre serveur de base de données en tant que charge de travail aux côtés de l'application, avec ses fichiers situés dans le dossier du site sur le disque partagé (MongoDB de LibreChat). Ces fichiers ne peuvent pas être archivés tels quels car ils sont lus pendant que le serveur écrit dedans. Un module peut par conséquent fournir au job de sauvegarde un second conteneur, `helper`, doté de l'image propre au serveur : il copie les fichiers du serveur, démarre son propre serveur sur la copie, le vérifie et effectue un dump. L'archive contient alors le dump sous `helper_files/` ainsi que les fichiers propres de l'application, et non les fichiers de la base de données active ; le serveur en cours d'exécution et l'application ne sont pas modifiés. Une restauration est un job `SERVICE-files-import` qui s'exécute avant la création du serveur de base de données et de l'application : il décompacte les fichiers, charge le dump, le compare avec la sauvegarde, et ce n'est qu'après son bon déroulement que les deux éléments sont créés. Il s'exécute une fois par sauvegarde.
Une archive créée avant cette modification est restaurée en tant que fichiers, et le job l'indique. Voir [LibreChat_GKE](LibreChat_GKE.md), Groupe 17.

### Exploration dans GCP — Groupe 17 {#exploring-in-gcp--group-17}

**Google Cloud Console :**
- **CronJob de sauvegarde :** Accédez à **Kubernetes Engine → Workloads** et filtrez par ressources `CronJob` pour trouver le job de sauvegarde et son calendrier.
- **Fichiers de sauvegarde (bucket GCS) :** Accédez à **Cloud Storage → Buckets** et recherchez le bucket de sauvegarde. Confirmez que les fichiers de sauvegarde y sont écrits et que les règles de cycle de vie sont appliquées.
- **Job d'importation :** Accédez à **Kubernetes Engine → Workloads → Jobs** pour confirmer que le job d'import s'est terminé avec succès après avoir activé `enable_backup_import`.

**CLI kubectl / gcloud :**
```bash
# List CronJobs in the namespace (includes backup job)
kubectl get cronjobs -n NAMESPACE

# View recent backup job runs
kubectl get jobs -n NAMESPACE --selector="job-type in (db-export,files-export)" \
  --sort-by=.metadata.creationTimestamp

# Check backup job logs
kubectl logs -n NAMESPACE job/BACKUP_JOB_NAME

# List backup files in the GCS backup bucket
gcloud storage ls gs://BACKUP_BUCKET_NAME/ \
  --recursive --format="table(name,size,timeCreated)"

# View the lifecycle rules on the backup bucket
gcloud storage buckets describe gs://BACKUP_BUCKET_NAME \
  --format="yaml(lifecycle)"
```

---

## Groupe 18 — Scripts SQL personnalisés {#group-18--custom-sql-scripts}

Ces variables permettent l'exécution de scripts SQL personnalisés sur la base de données de l'application pendant le déploiement.

> **Sur un nouveau site, installez d'abord l'application puis activez les scripts SQL personnalisés ensuite.** Les scripts s'exécutent avant le premier démarrage de l'application. Un script qui crée une table puis arrête les applications qui s'attendent à une base de données vide : Umami, par exemple, se termine par « The database schema is not empty » (P3005) et ne devient jamais prêt. Laissez donc `enable_custom_sql_scripts` sur `false` pour le premier déploiement, vérifiez que le site s'ouvre, puis définissez-le sur `true` et mettez à jour. Si un nouveau site est déjà bloqué de cette manière, supprimez-le et déployez-le à nouveau sans SQL personnalisé.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_custom_sql_scripts` | `bool` | `false` | Lorsque `true`, récupère les fichiers de script SQL depuis le bucket GCS et le chemin configurés et les exécute sur la base de données de l'application par ordre lexicographique. Destiné aux migrations de schéma, à l'installation de procédures stockées ou au chargement de données initiales (seed data) qui ne peuvent pas être gérés par le framework de migration de l'application. Concevez les scripts de manière à ce qu'ils soient idempotents (exécutables plusieurs fois sans risque). Une instruction qui échoue interrompt le script et la mise à jour ; ce qui a été exécuté avant est conservé. Sur un nouveau site, les scripts s'exécutent avant le premier démarrage de l'app : un script qui crée des tables peut bloquer une application qui s'attend à une base de données vide, installez donc d'abord l'application puis activez cette option par la suite. |
| `custom_sql_scripts_bucket` | `string` | `""` | Nom du bucket GCS contenant les scripts SQL. Le compte de service de la charge de travail GKE doit disposer d'un accès en lecture à ce bucket. Requis lorsque `enable_custom_sql_scripts` est `true`. |
| `custom_sql_scripts_path` | `string` | `""` | Préfixe de chemin au sein du bucket GCS depuis lequel les scripts SQL sont récupérés. Tous les fichiers `.sql` sous ce préfixe sont exécutés par ordre lexicographique. Utilisez une convention de nommage telle que `001_create_tables.sql` pour contrôler l'ordre d'exécution. |
| `custom_sql_scripts_use_root` | `bool` | `false` | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur applicatif. À activer uniquement lorsque les scripts requièrent des privilèges élevés (par exemple `CREATE EXTENSION`, `CREATE ROLE`). |

### Exploration dans GCP — Groupe 18 {#exploring-in-gcp--group-18}

**Google Cloud Console :**
- **Job de scripts SQL :** Accédez à **Kubernetes Engine → Workloads → Jobs** pour trouver le job de scripts SQL et consulter son historique d'exécution.
- **Fichiers de script dans GCS :** Accédez à **Cloud Storage → Buckets → *bucket des scripts*** pour confirmer que les fichiers `.sql` existent au préfixe de chemin configuré.

**CLI kubectl / gcloud :**
```bash
# Check SQL scripts job completion
kubectl get job SQL_SCRIPTS_JOB_NAME -n NAMESPACE

# View SQL scripts job logs
kubectl logs -n NAMESPACE job/SQL_SCRIPTS_JOB_NAME

# Confirm script files exist in the GCS bucket
gcloud storage ls gs://BUCKET_NAME/SCRIPTS_PATH --recursive

# Check the GKE workload SA has access to the scripts bucket
gcloud storage buckets get-iam-policy gs://BUCKET_NAME \
  --format="table(bindings.role,bindings.members)"
```

---

> **Choisir le mode d'exposition de la charge de travail.** Le mode d'exposition est la décision clé et couvre les groupes 19 à 21. Un simple `ClusterIP`/`LoadBalancer` `service_type` vous attribue une adresse IP brute ; un **domaine personnalisé** (groupe 19) provisionne un certificat géré par Google via la Gateway/Ingress et nécessite un enregistrement DNS post-déploiement. **Cloud Armor (groupe 21)** — la couche WAF/DDoS — requiert soit un domaine personnalisé, soit un service `LoadBalancer` (contrôlé lors du plan) car il a besoin d'un point d'entrée externe pour y associer la stratégie, et **`enable_cdn` ne requiert *pas* de domaine personnalisé** — la Gateway bascule sur un certificat HTTPS `<ip>.nip.io` dérivé. Pour les outils purement internes, privilégiez **IAP (groupe 20)** — mais IAP sur GKE nécessite un identifiant/secret client OAuth et une adresse e-mail d'assistance (tous obligatoires), configurez-les donc avant l'activation. Choisissez d'abord le modèle d'exposition, puis la couche de sécurité adaptée.

## Groupe 19 — Accès et réseau {#group-19--access--networking}

Ces variables contrôlent la configuration des domaines personnalisés, la réservation d'adresses IP statiques, les tags réseau et la sélection du réseau VPC.

> **Nom d'hôte par défaut `nip.io`.** Avec les valeurs par défaut de `LoadBalancer`, `service_type` et `reserve_static_ip = true`, le déploiement dérive un nom d'hôte par défaut `<reserved-ip>.nip.io` (nip.io est un DNS joker qui résout `<ip>.nip.io` → cette IP). Cela permet à chaque déploiement GKE par défaut de disposer d'un nom d'hôte fonctionnel clé en main — utilisé comme hôte pour le test de disponibilité Cloud Monitoring et comme URL de navigateur pratique — sans configuration DNS. Fournissez `application_domains` (avec `enable_custom_domain = true` pour le SSL de la paserelle) pour utiliser votre propre domaine à la place ; le test de disponibilité interroge alors ce domaine.
>
> **La passerelle ne répond qu'aux propres noms du site** : les domaines indiqués dans `application_domains`, ou le nom `nip.io` lorsqu'il n'y en a pas. Tout autre nom renvoie une erreur 404, et un en-tête `X-Forwarded-Host` provenant de l'extérieur est ignoré. De nombreuses applications construisent le lien dans un e-mail de mot de passe à partir de ces en-têtes, de sorte qu'un tiers pourrait autrement amener le propriétaire d'un compte à être redirigé vers un autre site. Si vous placez votre propre proxy en amont, veillez à ce qu'il conserve le nom du site dans l'en-tête `Host`.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_custom_domain` | `bool` | `false` | Provisionne une ressource Ingress de la Gateway API Kubernetes afin de router le trafic en utilisant les noms d'hôte personnalisés spécifiés dans `application_domains`. Requis pour la terminaison SSL d'un domaine personnalisé via Certificate Manager. |
| `application_domains` | `list(string)` | `[]` | Noms de domaine personnalisés à associer à la Gateway de l'application. Le DNS doit être configuré pour pointer chaque domaine vers l'adresse IP de l'équilibreur de charge après le déploiement. Utilisé uniquement lorsque `enable_custom_domain` est `true`. |
| `reserve_static_ip` | `bool` | `true` | Provisionne une adresse IP externe statique pour l'équilibreur de charge. Fortement recommandé pour la production — garantit une IP stable vers laquelle les enregistrements DNS peuvent pointer de manière fiable. Lorsque `false`, l'équilibreur de charge reçoit une IP éphémère susceptible de changer lors d'un redéploiement. |
| `static_ip_name` | `string` | `""` | Nom personnalisé pour la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |
| `network_name` | `string` | `""` | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour détecter automatiquement un réseau unique géré par Services GCP. Requis lorsque plusieurs réseaux gérés par Services GCP existent dans le projet. |
| `network_tags` | `list(string)` | `["nfsserver"]` | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu du VPC. La balise par défaut `nfsserver` est requise pour la connectivité NFS lorsque `enable_nfs` est à `true`. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |

> **Le passage d'un site http existant à https provoque une interruption.** Lorsque `enable_custom_domain` passe de `false` à `true`, l'adresse http propre du site est supprimée. Une application disposant d'un seul service n'a pas d'autre adresse et ne peut donc pas être jointe tant que le certificat de la nouvelle adresse n'est pas prêt (généralement entre 10 et 60 minutes). Choisissez un moment calme et informez les utilisateurs et programmes qui utilisent l'ancienne adresse. (Mesuré une fois sur un site Changedetection en production, le 27 décembre 2026 : 9 minutes.)

### Exploration dans GCP — Groupe 19 {#exploring-in-gcp--group-19}

**Google Cloud Console :**
- **Gateway et Ingress :** Accédez à **Kubernetes Engine → Services & Ingress → Gateways, Ingresses & Routes** pour afficher la ressource Gateway et ses HTTPRoutes.
- **IP statique :** Accédez à **VPC Network → IP addresses** pour vérifier que l'IP statique est réservée et connaître son adresse.
- **Certificats SSL :** Accédez à **Certificate Manager → Certificates** pour afficher les certificats SSL gérés et leur état de provisionnement.
- **Configuration DNS :** Utilisez votre bureau d'enregistrement de domaine ou Cloud DNS pour vérifier que les enregistrements `A` pointent vers l'IP de l'équilibreur de charge.

**CLI kubectl / gcloud :**
```bash
# View the Gateway resource
kubectl get gateway -n NAMESPACE

# Describe the Gateway to see IP address and routes
kubectl describe gateway APPLICATION_NAME-gateway -n NAMESPACE

# Check certificate provisioning status
gcloud certificate-manager certificates list --project=PROJECT_ID \
  --format="table(name,managed.domains,managed.state)"

# View reserved static IP addresses
gcloud compute addresses list --project=PROJECT_ID \
  --format="table(name,address,addressType,status,region)"

# Verify DNS resolution to the load balancer IP
dig +short DOMAIN_NAME
```

---

## Groupe 20 — Identity-Aware Proxy {#group-20--identity-aware-proxy}

Ces variables configurent Identity-Aware Proxy (IAP) devant l'application à l'aide de la ressource `GCPBackendPolicy` de la Gateway API GKE. IAP impose une authentification par identité Google avant que les utilisateurs ne puissent accéder à l'application — aucune modification du code applicatif n'est requise.

> **Remarque :** IAP sur GKE nécessite des identifiants OAuth 2.0 créés au préalable. Contrairement à Cloud Run, ceux-ci ne peuvent pas être générés automatiquement par le module. `iap_oauth_client_id` et `iap_oauth_client_secret` doivent tous deux être créés manuellement dans **APIs & Services → Credentials** avant d'activer IAP.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_iap` | `bool` | `false` | Active Identity-Aware Proxy pour l'application via `GCPBackendPolicy` sur la Gateway. Lorsque `true`, configurez `iap_authorized_users` et `iap_authorized_groups` avant l'activation — une liste d'autorisation vide renverra une erreur HTTP 403 sur 100 % des requêtes. |
| `iap_authorized_users` | `list(string)` | `[]` | Utilisateurs individuels ou comptes de service autorisés à accéder via IAP. Format : `"user:email@example.com"` ou `"serviceAccount:sa@project.iam.gserviceaccount.com"`. Actif uniquement lorsque `enable_iap` est `true`. |
| `iap_authorized_groups` | `list(string)` | `[]` | Groupes Google autorisés à accéder via IAP. Format : `"group:name@example.com"`. Préféré aux utilisateurs individuels pour la gestion des accès au niveau de l'équipe. Actif uniquement lorsque `enable_iap` est `true`. |
| `iap_oauth_client_id` | `string` | `""` | Client ID OAuth 2.0 pour le service de backend IAP. Doit être créé au préalable dans la console GCP. Requis lorsque `enable_iap` est `true`. |
| `iap_oauth_client_secret` | `string` | `""` | Client Secret OAuth 2.0 correspondant à `iap_oauth_client_id`. Requis lorsque `enable_iap` est `true`. Traité comme sensible. |
| `iap_support_email` | `string` | `""` | Adresse e-mail de support affichée sur l'écran de consentement OAuth. Requise lorsque `enable_iap` est à `true`. Doit être une adresse e-mail valide ou un groupe Google. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

> **Plusieurs applications utilisant IAP dans un même projet partagent leur liste d'accès.** L'accès est accordé pour l'ensemble du projet, et non pour une seule
> application : une personne autorisée à accéder à une application GKE avec IAP passe également la connexion Google de toutes les autres applications avec IAP de ce projet,
> que ce soit sur GKE ou sur Cloud Run. (Les applications Cloud Run n'autorisent l'accès qu'à elles-mêmes, à partir de la version 12.)
> La propre page de connexion de l'application, lorsqu'elle en a une, s'applique toujours. Par conséquent, n'autorisez qu'une seule application avec IAP par projet, ou accordez l'accès aux mêmes
> personnes pour toutes. La suppression de l'une de ces applications, ou d'une personne de sa liste, peut également bloquer l'accès des utilisateurs aux autres ;
> la mise à jour de l'autre application leur redonne accès, généralement après quelques minutes.

### Exploration dans GCP — Groupe 20 {#exploring-in-gcp--group-20}

**Google Cloud Console :**
- **État d'IAP :** Accédez à **Security → Identity-Aware Proxy** pour vérifier que le backend est répertorié avec IAP activé.
- **Membres autorisés :** Cliquez sur l'entrée du backend et consultez l'onglet **Principals** pour vérifier que les utilisateurs et groupes attendus disposent de l'accès `IAP-secured Web App User`.
- **GCPBackendPolicy :** Accédez à **Kubernetes Engine → Workloads** et recherchez la ressource `GCPBackendPolicy` dans l'espace de noms.

**CLI kubectl / gcloud :**
```bash
# View the GCPBackendPolicy to confirm IAP configuration
kubectl get gcpbackendpolicy -n NAMESPACE -o yaml

# Check IAM bindings for IAP on the backend service
gcloud compute backend-services list --project=PROJECT_ID \
  --format="table(name,iap.enabled,iap.oauth2ClientId)"

# List IAP-enabled resources
gcloud iap web get-iam-policy \
  --resource-type=backend-services \
  --service=BACKEND_SERVICE_NAME \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"
```

---

## Groupe 21 — Cloud Armor et CDN {#group-21--cloud-armor--cdn}

Ces variables configurent une stratégie de sécurité WAF Cloud Armor associée au backend de la Gateway GKE, ainsi qu'en option Cloud CDN via l'équilibreur de charge de la Gateway API.

> **Remarque :** Sur GKE, seul **Cloud CDN** est mutuellement exclusif avec IAP sur le même backend de Gateway (`iap.tf` requiert `enable_cdn = false`). Cloud Armor ne l'est *pas* — c'est en réalité la méthode recommandée pour satisfaire l'exigence de Gateway HTTPS d'IAP sans posséder de nom de domaine, car il active la Gateway et obtient un certificat `nip.io` sans aucune configuration.

> **Remarque sur le CDN :** La CRD `GCPBackendPolicy` n'expose pas de champ de configuration CDN. Après un déploiement avec `enable_cdn = true`, Cloud CDN doit être activé hors bande sur le service de backend via `gcloud compute backend-services update --enable-cdn` ou en associant une ressource `GCPHTTPFilter` sur les versions de GKE compatibles.

> **Ce que bloquent les règles.** Elles stoppent les attaques courantes par injection SQL, scripts, chemins de fichiers et commandes, et laissent passer les connexions ordinaires, les textes et les téléchargements. Elles ne remplacent pas les mises à jour de l'application elle-même, et les longs textes remplis de commandes shell peuvent être rejetés.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloud_armor` | `bool` | `false` | Associe une stratégie de sécurité Cloud Armor au backend de la Gateway GKE, activant les règles WAF, la protection anti-DDoS et les contrôles d'accès basés sur l'adresse IP. Nécessite `enable_custom_domain = true` ou `service_type = "LoadBalancer"`. |
| `admin_ip_ranges` | `list(string)` | `[]` | Plages IP CIDR exemptées des règles WAF de Cloud Armor. Généralement utilisées pour les réseaux d'exploitation approuvés ou les systèmes CI/CD. Efficace uniquement lorsque `enable_cloud_armor` est `true`. Également utilisé comme niveau d'accès administrateur dans les périmètres VPC-SC — une liste vide entraîne l'omission du provisionnement de VPC-SC avec un avertissement. |
| `cloud_armor_policy_name` | `string` | `"default-waf-policy"` | Nom de la stratégie de sécurité Cloud Armor à associer. À remplacer pour faire référence à une stratégie personnalisée. La stratégie intégrée (inline) comprend des règles contre les injections SQL (SQLi), XSS, LFI, RCE, ainsi qu'une limitation de débit (500 req/min par IP). |
| `enable_cdn` | `bool` | `false` | Achemine l'application via l'équilibreur de charge de la Gateway API en vue de l'utilisation de Cloud CDN. Un domaine personnalisé n'est **pas** requis — la validation qui en exigeait autrefois un a été assouplie (`validation.tf` commentaire 20), car la Gateway provisionne HTTPS d'emblée via un certificat `<ip>.nip.io` dérivé. Voir la remarque ci-dessus concernant l'activation du CDN hors bande. |

### Exploration dans GCP — Groupe 21 {#exploring-in-gcp--group-21}

**Google Cloud Console :**
- **Stratégie Cloud Armor :** Accédez à **Network security → Cloud Armor policies** pour afficher la stratégie, ses règles et les services de backend associés.
- **Backend de l'équilibreur de charge :** Accédez à **Network services → Load balancing** pour confirmer que la stratégie Cloud Armor est associée au backend.
- **État du CDN :** Dans les détails du backend de l'équilibreur de charge, confirmez que Cloud CDN apparaît comme activé.

**CLI gcloud :**
```bash
# List Cloud Armor security policies
gcloud compute security-policies list --project=PROJECT_ID \
  --format="table(name,description)"

# Describe a Cloud Armor policy and view its rules
gcloud compute security-policies describe POLICY_NAME \
  --project=PROJECT_ID --format="yaml(rules)"

# Check if Cloud CDN is enabled on a backend service
gcloud compute backend-services describe BACKEND_SERVICE_NAME \
  --global --format="yaml(enableCDN,securityPolicy)"

# Enable Cloud CDN on a backend service (out-of-band activation)
# gcloud compute backend-services update BACKEND_SERVICE_NAME \
#   --global --enable-cdn
```

---

## Groupe 22 — VPC Service Controls et journalisation d'audit {#group-22--vpc-service-controls--audit-logging}

Ces variables contrôlent l'application du périmètre VPC Service Controls (VPC-SC) et la journalisation d'audit au niveau du projet.

> **Remarque :** Déployez d'abord VPC-SC en mode simulation (dry-run) (`vpc_sc_dry_run = true`, valeur par défaut). Examinez les journaux d'infractions du mode simulation avant de passer en mode d'application stricte. VPC-SC nécessite une organisation GCP — les projets autonomes n'ont pas d'organisation et le périmètre est ignoré silencieusement avec un avertissement.

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_vpc_sc` | `bool` | `false` | Lorsque `true`, provisionne un périmètre VPC-SC autour des API GCP utilisées par ce module. Restreint l'accès aux API à l'intérieur du VPC et aux identités approuvées, empêchant ainsi l'exfiltration de données. Ignoré automatiquement avec un avertissement pour les projets autonomes, les projets imbriqués dans des dossiers sans `organization_id`, et les déploiements dont `admin_ip_ranges` est vide. |
| `vpc_cidr_ranges` | `list(string)` | `[]` | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Lorsqu'elles sont vides, les sous-réseaux sont automatiquement détectés à partir du réseau VPC. |
| `vpc_sc_dry_run` | `bool` | `true` | Lorsque `true`, les infractions à VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. Ne définissez sur `false` qu'après avoir vérifié que les journaux de simulation sont exempts de refus involontaires. |
| `organization_id` | `string` | `""` | ID de l'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Détecté automatiquement à partir du projet lorsqu'il est vide. Doit être défini explicitement lorsque le projet est imbriqué dans un dossier. |
| `enable_audit_logging` | `bool` | `false` | Active les journaux d'audit détaillés Cloud Audit Logs (`DATA_READ`, `DATA_WRITE`, `ADMIN_READ`) pour tous les services GCP du projet, ainsi que des surcharges spécifiques pour Secret Manager et Cloud KMS. Recommandé pour les environnements soumis à des contraintes de conformité (PCI-DSS, HIPAA, SOC 2). Augmente les coûts de Cloud Logging. |

### Exploration dans GCP — Groupe 22 {#exploring-in-gcp--group-22}

**Google Cloud Console :**
- **Périmètre VPC-SC :** Accédez à **Security → VPC Service Controls** pour vérifier que le périmètre existe et consulter la liste des services restreints.
- **Infractions en mode simulation (dry-run) :** Accédez à **Logging → Logs Explorer** et filtrez par `VpcServiceControlAuditMetadata` pour identifier les appels d'API refusés.
- **Journalisation d'audit :** Accédez à **IAM & Admin → Audit Logs** pour confirmer que `Admin Read`, `Data Read` et `Data Write` sont activés.

**CLI gcloud :**
```bash
# List VPC-SC access policies in the organization
gcloud access-context-manager policies list \
  --organization=ORGANIZATION_ID

# List VPC-SC perimeters under the access policy
gcloud access-context-manager perimeters list \
  --policy=POLICY_NAME \
  --format="table(name,status.resources,status.restrictedServices)"

# Check VPC-SC dry-run violation logs
gcloud logging read \
  'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project=PROJECT_ID --limit=20 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName,protoPayload.metadata.dryRun)"

# Confirm project-level audit config
gcloud projects get-iam-policy PROJECT_ID \
  --format="yaml(auditConfigs)"
```

---

## Prérequis de déploiement et analyse des dépendances {#deployment-prerequisites--dependency-analysis}

Cette section récapitule chaque dépendance externe nécessaire au déploiement de `App GKE`. Les dépendances sont regroupées selon leur mode de défaillance.

> **Notation :** *Auto-provisionné* signifie que le module crée la ressource automatiquement lors du premier déploiement — aucun prérequis manuel n'est nécessaire.

---

### Niveau 1 — Prérequis stricts {#tier-1--hard-prerequisites}

Ces configurations empêcheront le déploiement d'aboutir, ou empêcheront la charge de travail GKE d'atteindre un état sain, si le prérequis indiqué n'est pas satisfait.

| Fonctionnalité | Variable(s) | Exigence |
|---|---|---|
| **Références à Secret Manager** | `secret_environment_variables` | Chaque secret nommé dans la map doit exister dans Secret Manager avant le déploiement. Créez d'abord le secret, puis déployez. |
| **Scripts SQL personnalisés** | `enable_custom_sql_scripts = true` | Le bucket GCS défini dans `custom_sql_scripts_bucket` doit exister et tous les fichiers `.sql` doivent être téléversés vers `custom_sql_scripts_path` avant le déploiement. |
| **Import de sauvegarde de base de données** | `enable_backup_import = true` | Le fichier de sauvegarde spécifié dans `backup_file` doit exister dans le bucket de sauvegardes avant le déploiement. Si le fichier est absent, le job Kubernetes d'import échoue immédiatement. |
| **Pipeline CI/CD** | `enable_cicd_trigger = true` | Un dépôt GitHub doit être accessible et soit un Personal Access Token GitHub (portées : `repo`, `admin:repo_hook`), soit un ID d'installation GitHub App doit être fourni. |
| **Build de conteneur personnalisé** | `container_image_source = "custom"` | Nécessite la même connexion au dépôt GitHub et les mêmes identifiants que `enable_cicd_trigger`. Cloud Build échoue si le dépôt est inaccessible. |
| **IAP** | `enable_iap = true` | Client ID et secret OAuth 2.0 créés au préalable depuis **APIs & Services → Credentials**. Contrairement à Cloud Run, ceux-ci ne peuvent pas être générés automatiquement. Un écran de consentement OAuth doit exister avant que la ressource GCPBackendPolicy ne puisse être créée. |
| **VPC Service Controls (projets imbriqués dans un dossier)** | `enable_vpc_sc = true` + projet imbriqué dans un dossier | `organization_id` doit être fourni explicitement pour les projets imbriqués dans un dossier — la détection automatique est désactivée. Sans cela, le périmètre est ignoré avec un avertissement. |
| **VPC Service Controls (protection contre le blocage de l'administrateur)** | `enable_vpc_sc = true` | `admin_ip_ranges` doit contenir au moins une plage CIDR. Une liste vide entraîne l'omission du périmètre afin d'éviter un blocage de l'administrateur. |
| **GKE intégré (inline) — second apply requis** | Provisionnement d'un cluster GKE intégré (inline) | Lors du premier déploiement d'un cluster GKE intégré, la sortie `kubernetes_ready` vaut `false` — le cluster est créé mais son point de terminaison n'est pas encore lisible, de sorte que toutes les ressources Kubernetes sont ignorées. Le pipeline CI/CD doit détecter cette valeur et exécuter un second déploiement pour finaliser le déploiement de l'application. |

---

### Niveau 2 — Défaillances silencieuses {#tier-2--silent-failures}

Ces configurations se déploient avec succès mais ne fonctionneront pas correctement au moment de l'exécution.

| Fonctionnalité | Variable(s) | Mode de défaillance | Résolution |
|---|---|---|---|
| **Cache Redis** | `enable_redis = true` + `redis_host` explicite | `REDIS_HOST` et `REDIS_PORT` sont injectés dans le pod, mais l'application ne peut pas se connecter si aucun service Redis n'existe à l'adresse spécifiée. Le déploiement réussit sans erreur. | Provisionnez une instance Cloud Memorystore ou déployez Services GCP, qui fournit une instance partagée détectée automatiquement lorsque `redis_host` est vide. |
| **Rotation des secrets** | `secret_rotation_period` | La notification de rotation Pub/Sub se déclenche à l'intervalle configuré, mais **aucune valeur de secret n'est réellement modifiée**. La notification n'est qu'un déclencheur — un gestionnaire doit être implémenté séparément. | Utilisez `enable_auto_password_rotation = true` pour le mot de passe de base de données (géré automatiquement), ou implémentez une Cloud Function ou un CronJob Kubernetes distinct pour faire tourner les autres secrets. |
| **Maillage de services (Service mesh)** | `configure_service_mesh = true` (cluster externe) | Le label d'espace de noms `istio-injection: enabled` est appliqué, mais aucun plan de contrôle Istio ne le dessert si ASM n'est pas exécuté sur le cluster. Les pods démarrent mais les conteneurs sidecars restent dans l'état `ContainerCreating`. | Vérifiez que Cloud Service Mesh ou Anthos Service Mesh est installé et opérationnel sur le cluster cible avant l'activation. |

---

### Niveau 3 — Prérequis souples {#tier-3--soft-prerequisites}

Ces fonctionnalités se déploient avec succès mais nécessitent une étape manuelle avant d'être pleinement opérationnelles.

| Fonctionnalité | Variable(s) | Action requise |
|---|---|---|
| **Domaine personnalisé** | `application_domains` (avec `enable_custom_domain = true`) | Après le déploiement, créez des **enregistrements DNS A** pour chaque domaine pointant vers l'adresse IP externe de l'équilibreur de charge (indiquée dans les sorties du déploiement). Le provisionnement du certificat SSL géré par Google démarre automatiquement après la propagation DNS et se termine généralement en 10 à 60 minutes. |
| **Cloud CDN** | `enable_cdn = true` | Après le déploiement, activez Cloud CDN hors bande sur le service de backend de la Gateway : `gcloud compute backend-services update BACKEND_NAME --global --enable-cdn`. Le module ne peut pas activer le CDN lui-même en raison d'une limitation de la CRD `GCPBackendPolicy`. |
| **Staging du fichier de sauvegarde** | `enable_backup_import = true` | Le fichier de sauvegarde doit être importé dans le bucket de sauvegardes avant le déploiement qui active ce drapeau. |

---

### Auparavant manuelles — Désormais auto-provisionnées {#previously-manual--now-self-provisioned}

| Fonctionnalité | Variable(s) | Comment elle est désormais gérée |
|---|---|---|
| **Attestateur, stratégie et clé KMS Binary Authorization** | `enable_binary_authorization = true` | `App_Common/modules/app_security` crée de manière idempotente le trousseau de clés de signature KMS, la clé `binauthz-signer`, la note `pipeline-attestor`, l'attestateur et la stratégie Binary Authorization. Si Services GCP a provisionné ces ressources en premier, les scripts les détectent et les réutilisent. |
| **Trousseau de clés CMEK pour le chiffrement du stockage** | `manage_storage_kms_iam = true` | `App_Common/modules/app_cmek` crée de manière idempotente le trousseau `${project_id}-cmek-keyring` et la CryptoKey `storage-key` avant que la liaison IAM de stockage ne soit appliquée. Peut être activé en toute sécurité dès le premier déploiement. |
| **Périmètre VPC Service Controls** | `enable_vpc_sc = true` | `App_Common/modules/app_vpc_sc` détecte automatiquement l'ID de l'organisation, réutilise toute stratégie Access Context Manager existante, provisionne quatre niveaux d'accès par déploiement (VPC, adresses IP administrateur, IAP, CI/CD) et crée un périmètre de service `PERIMETER_TYPE_REGULAR`. La valeur par défaut est `vpc_sc_dry_run = true`. |

---

### Dépendance envers Services GCP pour les ressources partagées {#dependency-on-services-gcp-for-shared-resources}

Services GCP est déclaré comme une dépendance de module, mais il n'est **pas obligatoire** pour un déploiement autonome. Le module auto-provisionne toute l'infrastructure nécessaire de manière intégrée (inline) lorsque Services GCP n'a pas été déployé. Cependant, il est fortement recommandé de déployer Services GCP en premier lieu lorsque plusieurs modules applicatifs partagent le même projet GCP.

Deux déploiements autonomes ne peuvent pas partager un même tenant : le réseau intégré porte le nom du tenant, de sorte que le second déploiement s'arrête car ce réseau existe déjà. Attribuez-lui un autre `tenant_id` ou déployez Services GCP. Un second déploiement qui s'exécute déjà sur le réseau du premier s'arrête de la même manière lors de sa mise à jour suivante, sans qu'aucun élément ne soit supprimé.

| Ressource | Sans Services GCP | Avec Services GCP |
|---|---|---|
| **Réseau VPC** | Le module auto-provisionne un VPC intégré, un sous-réseau, Cloud NAT et Cloud Router. | Le module se rattache au VPC partagé géré de manière centralisée. Simplifie la gestion du pare-feu et évite la consommation de quota VPC par projet. |
| **Cluster GKE** | Le module provisionne automatiquement un cluster GKE Autopilot intégré à l'aide de `prereq_gke_subnet_cidr`. Une seconde exécution du déploiement est requise pour déployer les ressources applicatives une fois le cluster prêt. Pour plus d'une application GKE sur un même réseau, créez d'abord le cluster partagé avec Services_GCP : la plupart des applications ne peuvent pas définir cette plage d'adresses, ce qui ferait échouer un second cluster propre. | Le module découvre et cible automatiquement le cluster GKE partagé. Aucune création de cluster ni seconde exécution requise. |
| **Instance Cloud SQL** | Le module auto-provisionne une instance Cloud SQL dédiée par déploiement. Chaque déploiement supporte le coût total de l'instance. | Le module détecte automatiquement l'instance Cloud SQL partagée et s'y connecte, ne provisionnant qu'une base de données et un utilisateur distincts au sein de celle-ci. Élimine le coût d'une instance par déploiement. |
| **NFS / Filestore** | Le module auto-provisionne une VM GCE NFS intégrée. Point de défaillance unique sans sauvegardes gérées. | Le module détecte automatiquement l'instance Filestore gérée de manière centralisée. NFS de niveau entreprise avec débit garanti et snapshots gérés. |
| **Redis / Memorystore** | `enable_redis = true` avec un champ `redis_host` vide se replie sur l'IP de la VM NFS. Requiert l'exécution d'un service compatible Redis sur cette VM. | Un champ `redis_host` vide utilise la VM NFS `Services GCP` (`create_network_filesystem`), qui exécute également Redis. Un Memorystore (`create_redis`) n'est **pas** découvert automatiquement : définissez `redis_host` sur son IP. Sans l'un ni l'autre, le plan échoue (voir ci-dessous). |
| **Artifact Registry** | Le module auto-crée un dépôt Artifact Registry par déploiement. | Le module détecte automatiquement et utilise le registre partagé, permettant la réutilisation des images et une analyse cohérente des vulnérabilités entre les déploiements. |

> **Ce qu'un site a créé pour lui-même est conservé.** Un site sans `Services GCP` dispose de sa propre instance de base de données, de son propre serveur de fichiers ou de son propre cluster. Une mise à jour ne les supprime jamais en raison d'autres éléments détectés dans le projet : le plan s'arrête avec un message, avant toute modification, lorsque `network_name`, `sql_instance_name` ou un autre de ces noms pointe ailleurs, lorsque `Services GCP` a été ajouté ultérieurement ou tant que `deploy_application` est désactivé sur un site disposant de son propre cluster. Nommer l'instance de base de données propre au site est inoffensif. Pour migrer un tel site vers `Services GCP`, effectuez une sauvegarde, redéployez le site sous un autre `tenant_id` avec cette sauvegarde, puis supprimez l'ancien site.

> **Supprimer une application dotée de son propre réseau** d'un projet qui héberge également un locataire `Services GCP` peut bloquer les mises à jour ultérieures
> de ce locataire (`Error 403: Required 'compute.networks.get' permission`). Une seule commande y remédie, de préférence exécutée immédiatement après la suppression : voir
> [After one of two tenants in the same project was removed](Services_GCP.md#after-one-of-two-tenants-in-the-same-project-was-removed).

> **Une ressource dont cette application a besoin mais que `Services GCP` ne fournit pas fait échouer le plan.** Une fois qu'un réseau `Services GCP` est trouvé, un PostgreSQL, un MySQL, un système de fichiers réseau ou un Redis manquant n'est jamais créé de manière intégrée et n'est jamais ignoré silencieusement ; le **plan** échoue avant que quoi que ce soit ne soit créé, en nommant le paramètre `Services GCP` à activer :
>
> | Nécessaire lorsque | Compte comme présent | Erreur du plan |
> |---|---|---|
> | `database_type` est PostgreSQL | une instance PostgreSQL Services GCP (ou `sql_instance_name`) | "This application needs a PostgreSQL database, but none exists in this project. Update Services_GCP with create_postgres = true, then deploy again." |
> | `database_type` est MySQL | une instance MySQL Services GCP (ou `sql_instance_name`) | "This application needs a MySQL database, but none exists in this project. Update Services_GCP with create_mysql = true, then deploy again." |
> | `enable_nfs` (ou le défaut propre à l'application) | la machine virtuelle NFS Services GCP (`create_network_filesystem`) **ou** un Filestore Services GCP (`create_filestore_nfs`), ou `nfs_instance_name` | "This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again." |
> | `enable_redis` avec un `redis_host` vide | la machine virtuelle NFS Services GCP, qui exécute également Redis. Un Filestore n'exécute pas Redis et un Memorystore n'est pas découvert : avec Memorystore, définissez `redis_host` | "This application needs Redis, but none exists in this project. Update Services_GCP with create_network_filesystem = true (its file server also runs Redis), or set redis_host to a Redis you already have (such as a Memorystore from create_redis = true), then deploy again." |
>
> Seule une absence **définitive** ("none") génère ces messages. Lorsque la recherche elle-même échoue (erreur gcloud ou expiration du délai), le plan échoue avec un message différent indiquant que le projet *n'a pas pu être vérifié* et qu'il faut redéployer ; il ne prétend jamais que la ressource est manquante. (La recherche NFS Compute Engine fait déjà échouer le plan avec l'erreur propre à gcloud ; une API Cloud SQL ou Filestore désactivée compte comme une absence définitive.) Une application qui ne nécessite rien de tout cela n'est pas affectée, et le mode autonome (pas de réseau `Services GCP`) construit toujours ses propres copies exactement comme avant. Les vérifications sont des préconditions sur `terraform_data.validate_configuration` : la mise à jour d'un déploiement dont la ressource a été supprimée entre-temps échoue de la même manière, tandis que `tofu destroy` (et le pipeline de suppression `apply -refresh-only`) n'est pas bloqué, car les préconditions ne sont pas évaluées pour une ressource en cours de suppression (refresh-only les rapporte comme des avertissements).

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale ou faille de sécurité) — **Élevé** (service indisponible ou dégradation importante) — **Moyen** (fonctionnement dégradé ou augmentation des coûts) — **Faible** (impact mineur).

> **De nombreuses combinaisons non valides sont détectées dès le plan.** Le module comporte 37 préconditions inter-variables dans `validation.tf`, ainsi que des blocs `validation` par variable et 3 préconditions supplémentaires situées à côté des ressources qu'elles protègent (`deployment.tf`, `iap.tf`, `prerequisites.tf`). Une grande partie des erreurs de configuration échouent ainsi lors du **plan** avec une erreur claire et explicite, avant même qu'aucune ressource ne soit créée. Les lignes ci-dessous marquées **🛡 plan-time** sont rejetées d'emblée — vous n'atteignez jamais les conséquences. Les lignes non marquées correspondent à des risques de *runtime* ou *opérationnels* (un port erroné, une modification de CIDR, un renommage destructif) que le module ne peut pas trancher à votre place. Un plan propre confirme que les règles de valeur et de combinaison sont respectées ; il ne valide pas qu'un port correspond à votre application ou qu'un renommage est intentionnel.

| Variable | Valeurs par défaut judicieuses | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `container_image_source` + `container_image` | `"custom"` (build depuis les sources), ou `"prebuilt"` **avec** un `container_image` non vide | **Élevé** 🛡 plan-time | `"prebuilt"` avec un `container_image` vide ne dispose d'aucun URI d'image à déployer — désormais rejeté lors du plan. |
| `mount_nfs` (jobs) + `enable_nfs` | Activer NFS dès qu'un job le monte | **Élevé** 🛡 plan-time | Un job avec `mount_nfs = true` alors que `enable_nfs = false` (et sans serveur NFS détectable) référence un volume inexistant — désormais rejeté lors du plan. |
| `enable_postgres_extensions` / `enable_mysql_plugins` + `database_type` | Faire correspondre l'option à la famille de moteur | **Moyen** 🛡 plan-time | L'activation des extensions Postgres sur un moteur MySQL (ou vice versa) est rejetée lors du plan. *(Défaut corrigé : la liste d'autorisation MySQL inclut désormais correctement `MYSQL_8_0`, rejeté par erreur auparavant).* |
| `redis_port` | `"6379"` | **Faible** 🛡 plan-time | Un port non numérique ou hors plage est rejeté lors du plan plutôt que de produire un `REDIS_PORT` inaccessible. |
| `application_name` | Court, en minuscules, compatible avec les traits d'union (ex. `"myapp"`, `"payments-api"`) | **Critique** | Intégré dans chaque nom de ressource GCP et Kubernetes (espace de noms, services, secrets, instance SQL, buckets GCS). **Ne modifiez jamais après le premier déploiement** — toutes les ressources nommées sont détruites et recréées, provoquant une perte totale de données et une nouvelle base de données vide. |
| `tenant_id` | Correspondre à l'environnement : `"prod"`, `"staging"`, `"dev"` | **Critique** | Intégré dans tous les noms de ressources aux côtés de `application_name`. **Ne modifiez jamais après le premier déploiement** — même conséquence que la modification de `application_name` : recréation complète des ressources, perte de données et un nouveau déploiement vide fonctionnant à côté de l'ancien devenu orphelin. |
| `quota_memory_requests` / `quota_memory_limits` | Suffixe d'unité binaire obligatoire : `"4Gi"`, `"8192Mi"` — jamais un entier seul | **Critique** | Un entier seul tel que `"4"` est interprété par Kubernetes comme **4 octets**. Le ResourceQuota est créé mais chaque pod est rejeté au moment de l'ordonnancement avec `exceeded quota: requests.memory`. L'espace de noms est de fait inutilisable jusqu'à ce que le quota soit corrigé. |
| `stateful_pvc_enabled` + `workload_type` | `stateful_pvc_enabled = true` se résout automatiquement en `StatefulSet` — ne définissez pas également `workload_type = "Deployment"` | **Critique** | `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` échoue à la validation lors du plan. Terraform refuse de faire le apply. |
| `container_port` | Doit correspondre exactement au port sur lequel le serveur applicatif écoute (ex. `8080`, `3000`, `5000`) | **Critique** | Non-concordance de port : les sondes de vivacité et de disponibilité (readiness) de Kubernetes échouent sur chaque pod. Tous les pods entrent dans une boucle de redémarrage `CrashLoopBackOff`. Le Deployment n'atteint jamais `Ready`. Le service est hors ligne. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` — **figer sur la valeur appliquée et ne jamais la modifier** | **Critique** | Une modification après la création du cluster GKE intégré détruit et recrée le sous-réseau, ce qui force le remplacement du cluster GKE. Toutes les charges de travail sur le cluster sont perdues. Les CIDR doivent être uniques parmi tous les déploiements GKE du projet — des CIDR qui se chevauchent entraînent des échecs d'appairage VPC. |
| `prereq_subnet_cidr_override` | `""` au départ ; **figer sur la valeur CIDR issue de la sortie du premier déploiement** pour tous les déploiements suivants | **Critique** | Laissé vide lors des déploiements ultérieurs lorsque le sous-réseau VPC intégré existe déjà : Terraform peut réassigner automatiquement un nouveau CIDR, déclenchant le remplacement du sous-réseau qui force la recréation du cluster GKE et une perte totale de données. |
| `enable_iap` + `iap_oauth_client_id` / `iap_oauth_client_secret` | Les deux identifiants OAuth doivent être créés au préalable avant d'activer IAP | **Critique** | `enable_iap = true` sans `iap_oauth_client_id` et `iap_oauth_client_secret` valides : le déploiement de `GCPBackendPolicy` échoue. Aucun trafic n'est routé. IAP sur GKE nécessite des identifiants OAuth créés au préalable — contrairement à Cloud Run IAP, ils ne peuvent pas être générés automatiquement. |
| `enable_iap` + `iap_authorized_users` / `iap_authorized_groups` | Renseignez toujours au moins un utilisateur ou groupe avant d'activer IAP | **Critique** | `enable_iap = true` avec des listes d'utilisateurs et de groupes vides : **100 % des requêtes renvoient une erreur HTTP 403**. Le service est déployé et joignable, mais aucune identité n'est autorisée à y accéder. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` jusqu'à ce que le pipeline CI produise des attestations valides ; puis `"REQUIRE_ATTESTATION"` | **Critique** | `"REQUIRE_ATTESTATION"` avant la mise en place des attestations : **tous les déploiements de pods sont bloqués** avec `Image is not attested` dans les événements de pod. Les retours arrière d'urgence sont également bloqués. `"ALWAYS_DENY"` bloque tous les déploiements, y compris les correctifs urgents. |
| `enable_vpc_sc` + `vpc_sc_dry_run` | Toujours activer avec `vpc_sc_dry_run = true` en premier ; examiner les journaux d'audit avant d'appliquer strictement | **Critique** | `vpc_sc_dry_run = false` dès la première activation sans validation préalable : les téléchargements d'images des nœuds GKE depuis Artifact Registry, les appels Cloud SQL Auth Proxy et les lectures Secret Manager peuvent tous échouer simultanément. |
| `cloud_deploy_stages` étape prod | `require_approval = true` sur l'étape de production | **Critique** | `require_approval = false` avec `auto_promote = true` sur la prod : un déploiement réussi en staging est automatiquement promu en production sans validation humaine. Une migration défectueuse ou une mauvaise image atteint automatiquement la production. |
| `enable_backup_import` | `false` (par défaut) — définissez `true` uniquement pour le déploiement où vous souhaitez effectuer une restauration | **Critique** | Le job s'exécute à nouveau lorsque `backup_file` ou `backup_format` change, ou lorsque `enable_cloudsql_volume` est désactivé. Une sauvegarde accompagnée d'une note de restauration est ignorée. Avec tout autre fichier, sur un site dont la base de données contient des tables que le job refuse, rien ne se modifie et le déploiement échoue. **Remettez la valeur sur `false` immédiatement après une restauration réussie.** |
| `session_affinity` | `"ClientIP"` pour les applications avec état (stateful) nécessitant des sessions persistantes | **Élevé** | `"None"` pour une application avec état : les requêtes sont réparties aléatoirement entre les pods, entraînant une perte de session — les utilisateurs sont déconnectés ou rencontrent des dysfonctionnements dans les processus multi-étapes. |
| `enable_pod_disruption_budget` | `true` — toujours laisser activé en production | **Élevé** | `false` : lors des mises à niveau des nœuds GKE Autopilot, tous les pods peuvent être expulsés simultanément. Avec `min_instance_count = 1`, l'unique pod est expulsé et l'application devient totalement indisponible pendant la mise à niveau. |
| `pdb_min_available` | `"1"` pour les charges multi-réplicas ; `"0"` pour les charges à réplica unique | **Élevé** | `"1"` avec un déploiement à réplica unique : GKE ne peut pas vider le nœud pour les mises à niveau — le budget ne peut jamais être satisfait avec un seul pod. Les mises à niveau des nœuds sont bloquées indéfiniment et le cluster accumule du retard sur les correctifs de sécurité. |
| `max_instance_count` | Dimensionner selon `≤ Cloud SQL max_connections / connections_per_pod` | **Élevé** | Trop élevé : épuise le pool de connexions Cloud SQL, provoquant `FATAL: sorry, too many clients already` pour tous les pods. Trop bas : limite le débit sous charge, provoquant une mise en file d'attente des requêtes et des pics de latence. |
| `enable_network_segmentation` | `false` au départ ; n'activer qu'après avoir cartographié l'ensemble des flux de trafic inter-espaces de noms | **Élevé** | L'activer sans comprendre les schémas de trafic bloque les communications légitimes de pod à pod. Symptômes : les connexions à la base de données expirent, les jobs d'initialisation se bloquent, les sondes de santé échouent. Déboguez avec `kubectl describe networkpolicy -n NAMESPACE`. |
| `enable_image_mirroring` | `true` (par défaut ; fortement recommandé) | **Élevé** | `false` : les nœuds GKE téléchargent les images depuis des registres externes. Les limites de débit de Docker Hub provoquent `ErrImagePull` lors des pics de déploiement. Dans les environnements VPC-SC, l'accès aux registres externes est bloqué — tous les démarrages de pods échouent. |
| `enable_resource_quota` + `quota_memory_*` / `quota_cpu_*` | Définir des valeurs de quota ≥ à la somme des requêtes de tous les conteneurs dans l'espace de noms | **Élevé** | Valeurs inférieures aux demandes de ressources globales de la charge de travail : l'ordonnancement des pods échoue avec des événements `exceeded quota`. Les jobs d'initialisation et les CronJobs échouent également. L'espace de noms reste inutilisable tant que les quotas ne sont pas augmentés. |
| `enable_auto_password_rotation` + `rotation_propagation_delay_sec` | N'activer qu'après avoir validé le pipeline de rotation ; conserver `rotation_propagation_delay_sec` ≥ `90` | **Élevé** | Trop court : l'ancien identifiant est révoqué avant que tous les pods n'aient redémarré avec la nouvelle version. L'épuisement du pool de connexions provoque des erreurs HTTP 500 jusqu'à ce que tous les pods terminent leur cycle de redémarrage. |
| `workload_type` | `"Deployment"` pour les applications sans état ; `"StatefulSet"` pour celles nécessitant une identité de pod stable | **Élevé** | `"Deployment"` pour une charge nécessitant une identité de volume persistant : les pods reçoivent des PVC différents au redémarrage, provoquant des incohérences de données. `"StatefulSet"` pour une application sans état : surcoût d'ordonnancement inutile et mises à jour progressives plus lentes. |
| Sortie `kubernetes_ready` | Vérifier cette sortie avant de faire dépendre des ressources Kubernetes dans un pipeline | **Élevé** | Lors du premier déploiement d'un cluster intégré, `kubernetes_ready = false` — toutes les ressources Kubernetes sont exclues. Un **second run de déploiement** est nécessaire pour déployer les ressources applicatives. Sauter cette étape laisse l'infrastructure provisionnée sans aucune application déployée. |
| `enable_topology_spread` + `topology_spread_strict` | `topology_spread_strict = false` à moins de disposer de ≥ 3 réplicas répartis sur ≥ 3 zones | **Moyen** | `topology_spread_strict = true` avec moins de 3 réplicas ou zones : les nouveaux pods restent indéfiniment en état `Pending` avec des événements `FailedScheduling` mentionnant des contraintes de topologie. |
| `enable_redis` | `false` pour les applications qui n'utilisent pas Redis | **Moyen** | Laisser `true` pour une application sans Redis : `REDIS_HOST` prend par défaut l'IP du serveur NFS. Si aucun service Redis n'y fonctionne, l'application consigne des erreurs de connexion à chaque démarrage. |
| `secret_rotation_period` | `"2592000s"` (30 jours) — doit inclure le suffixe `s` | **Moyen** | Omettre le suffixe `s` (ex. `"2592000"`) : Secret Manager rejette la configuration au moment du apply. Les notifications de rotation ne sont jamais enregistrées et la rotation automatique ne se déclenche jamais. |
| `backup_retention_days` | `7` pour dev ; `30` pour la production | **Moyen** | `1` ou `0` : quasi aucune fenêtre de récupération — une erreur ne peut être annulée que sous 24 heures. Trop élevé : les coûts de stockage croissent indéfiniment. Équilibrez selon vos exigences de RPO. |
| `configure_service_mesh` | `false` jusqu'à confirmation du bon fonctionnement d'ASM sur le cluster | **Moyen** | Activer sans que les API Fleet/ASM requises soient activées : le déploiement échoue avec `API not enabled`. Activer sur un cluster partagé sans plan de contrôle ASM opérationnel : les pods démarrent mais les conteneurs sidecars restent indéfiniment dans l'état `ContainerCreating`. |

---

### "already exists" lors d'une première installation : le nom est déjà utilisé {#already-exists-at-a-first-installation-the-name-is-in-use}

Chaque nom (service, espace de noms, secrets, buckets, base de données) provient du projet, `application_name` et `tenant_id`. La même application peut donc être déployée **une seule fois par tenant**, sur Cloud Run **ou** sur GKE. Une première installation vérifie cela avant de modifier quoi que ce soit et s'arrête avec, par exemple, `ERROR: the secret ... already exists and holds a value` ou `ERROR: the bucket ... already exists and may belong to a working site`. Rien n'a été supprimé et le premier déploiement continue de fonctionner.

- **Vous en voulez un deuxième :** supprimez le déploiement refusé (cela laisse le premier intact, à l'exception ci-dessous) et déployez à nouveau avec un autre `application_name` ou `tenant_id`.
- **Le premier n'existe plus** et il en reste des traces : sauvegardez ce dont vous avez encore besoin, surtout le bucket de sauvegardes, supprimez à la main les secrets et buckets nommés, puis déployez à nouveau. Une base de données encore présente est réutilisée avec ses données.
- **Le journal du portail indique `Imported ... it already existed live` :** ne supprimez **pas** le déploiement refusé. L'étape de réparation du portail y a ajouté les buckets du premier, et le supprimer les viderait. Retirez-les d'abord de son état (`tofu state rm`) ou contactez le support.
- **Vous mettez à jour un site qui fonctionne :** ne supprimez rien ; aucune donnée n'a été modifiée. Le site a été installé avant le 8 juin 2026 et n'a jamais été mis à jour depuis, la vérification s'exécute donc pour la première fois et trouve les secrets propres au site. Mettez à jour une seule fois en définissant la variable d'environnement `RAD_NAMES_ARE_MINE=true` sur `tofu apply` : la vérification laisse alors tout en l'état. Le portail ne dispose d'aucun champ pour cela ; adressez-vous au support.

Les versions antérieures à décembre 2026 supprimaient les secrets et le bucket de sauvegardes du premier déploiement et indiquaient un succès. Avec une telle version, ne déployez jamais une application une deuxième fois pour le même tenant.

## Sorties {#outputs}

Le module expose les sorties suivantes après un déploiement réussi.

### Informations sur le service {#service-information}

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes |
| `namespace` | Espace de noms Kubernetes où l'application est déployée |
| `service_url` | URL du service — URL externe si LoadBalancer avec IP statique, sinon URL interne du cluster |
| `service_external_ip` | IP externe du LoadBalancer (si une IP statique est réservée) ; `null` lorsqu'elle n'est pas réservée |
| `service_cluster_ip` | ClusterIP du Service Kubernetes de base ; `null` lorsque Cloud Deploy est actif |
| `stage_service_cluster_ips` | Mappage du nom d'étape → ClusterIP pour les Services spécifiques aux étapes lorsque `enable_cloud_deploy = true` ; mappage vide sinon |
| `additional_service_urls` | Mappage des noms de services additionnels vers leurs URL (IP externe du LoadBalancer si disponible, sinon URL interne du cluster) |
| `kubernetes_ready` | `true` lorsque le point de terminaison du cluster GKE est disponible et que toutes les ressources Kubernetes sont déployées. `false` lors du premier déploiement d'un cluster intégré (inline) — une seconde exécution du déploiement est nécessaire. |

### Base de données {#database}

| Sortie | Description |
|---|---|
| `database_instance_name` | Nom de l'instance Cloud SQL ; `null` lorsque `database_type = "NONE"` |
| `database_name` | Nom de la base de données applicative au sein de l'instance |
| `database_user` | Nom de l'utilisateur de la base de données applicative |
| `database_host` | Hôte de la base de données (`127.0.0.1` via Cloud SQL Auth Proxy) |
| `database_port` | Port de la base de données |
| `database_password_secret` | Nom du secret Secret Manager contenant le mot de passe de la base de données |

### Stockage {#storage}

| Sortie | Description |
|---|---|
| `storage_buckets` | Mappage du nom logique du bucket → nom du bucket pour tous les buckets GCS provisionnés ; mappage vide lorsque `create_cloud_storage` vaut `false` |
| `stage_storage_buckets` | Les buckets des stages Cloud Deploy : suffixe de nom → stage → nom du bucket ; aucun élément sous un suffixe sans stage |

### Réseau {#network}

| Sortie | Description |
|---|---|
| `network_name` | Nom du réseau VPC utilisé par le déploiement |
| `network_exists` | Indique si le réseau VPC a été trouvé (`true`/`false`) |
| `regions` | Régions GCP disponibles dans le VPC |
| `region` | Région GCP où l'application est déployée |

### NFS {#nfs}

| Sortie | Description |
|---|---|
| `nfs_server_ip` | IP interne du serveur NFS *(sensible)* ; `null` lorsque NFS est désactivé ou qu'aucun serveur n'existe |
| `nfs_mount_path` | Chemin du système de fichiers du conteneur où le volume NFS est monté |
| `nfs_share_path` | Chemin d'exportation sur le serveur NFS |

### Conteneur et registre {#container--registry}

| Sortie | Description |
|---|---|
| `container_image` | URI pleinement qualifié de l'image de conteneur utilisée par la charge de travail déployée |
| `container_registry` | Nom du dépôt Artifact Registry ; `null` lorsqu'aucun build personnalisé n'est configuré |

### Surveillance {#monitoring}

| Sortie | Description |
|---|---|
| `monitoring_enabled` | Indique si Cloud Monitoring est configuré (`true`/`false`) |
| `monitoring_notification_channels` | Liste des noms de canaux de notification Cloud Monitoring |
| `uptime_check_names` | Liste des noms de configurations de tests de disponibilité |

### Métadonnées de déploiement {#deployment-metadata}

| Sortie | Description |
|---|---|
| `deployment_id` | Identifiant unique de déploiement (suffixe hexadécimal aléatoire généré automatiquement) |
| `tenant_id` | Identifiant du tenant dérivé de `tenant_id` |
| `resource_prefix` | Préfixe de nommage appliqué aux ressources GCP dans ce déploiement |
| `project_id` | ID de projet GCP |
| `project_number` | Numéro de projet GCP |

### Jobs {#jobs}

| Sortie | Description |
|---|---|
| `initialization_jobs` | Mappage de la clé de job → nom du Job Kubernetes pour tous les jobs d'initialisation provisionnés |
| `cron_jobs` | Mappage de la clé de job → nom du CronJob Kubernetes pour tous les jobs cron provisionnés |
| `statefulset_name` | Nom du StatefulSet lorsque `workload_type = "StatefulSet"` (ou `stateful_pvc_enabled = true`) ; `null` sinon |
| `nfs_setup_job` | Nom du Job Kubernetes pour le job de configuration NFS ; `null` lorsqu'il n'est pas créé |
| `db_import_job` | Nom du Job Kubernetes pour le job d'importation de base de données ; `null` lorsqu'il n'est pas créé |

### CI/CD {#cicd}

| Sortie | Description |
|---|---|
| `cicd_enabled` | Indique si le pipeline CI/CD est activé |
| `github_repository_url` | URL du dépôt GitHub connecté à Cloud Build |
| `github_repository_owner` | Propriétaire / organisation du dépôt GitHub |
| `github_repository_name` | Nom du dépôt GitHub |
| `artifact_registry_repository` | Objet contenant `name`, `location` et `url` du dépôt Artifact Registry ; `null` lorsque ni le build personnalisé ni le CI/CD ne sont activés |
| `cloudbuild_trigger_name` | Nom du déclencheur Cloud Build ; `null` lorsque `enable_cicd_trigger` vaut `false` |
| `cloudbuild_trigger_id` | ID du déclencheur Cloud Build ; `null` lorsque `enable_cicd_trigger` vaut `false` |
| `cicd_configuration` | Objet contenant les détails complets du CI/CD (nom/ID du déclencheur, informations sur le dépôt, modèle de branche, URL du registre, e-mail du compte de service) ; `null` lorsqu'aucun déclencheur n'existe |

### VPC Service Controls {#vpc-service-controls}

| Sortie | Description |
|---|---|
| `vpc_sc_enabled` | Indique si le périmètre VPC-SC a été créé avec succès |
| `vpc_sc_perimeter_name` | Nom de la ressource de périmètre de service VPC-SC ; `null` lorsqu'il n'est pas activé |
| `vpc_sc_dry_run_mode` | `true` si VPC-SC est en mode simulation (dry-run, journalisation seule) ; `false` s'il est appliqué activement |
| `audit_logging_enabled` | Indique si Cloud Audit Logs au niveau du projet est activé |
| `artifact_registry_cmek_enabled` | Indique si le chiffrement CMEK d'Artifact Registry est configuré |

---

## Quand un update ne parvient pas à démarrer le site {#when-an-update-fails-to-start-the-site}

Après chaque modification, la mise à jour attend que la nouvelle version soit opérationnelle, pendant au maximum `deployment_timeout` (30 minutes par défaut). Si ce n'est pas le cas, la mise à jour se solde par une erreur indiquant la raison pour laquelle le pod n'est pas prêt. Les nouveaux paramètres sont alors enregistrés. Supprimez la cause et relancez la mise à jour : tant que la nouvelle version n'est pas opérationnelle, chaque mise à jour ultérieure s'exécute de nouveau et se termine par la même erreur, y compris une mise à jour sans modification.

**Lorsqu'un job de configuration échoue,** la mise à jour se termine avec `Error: job: NAMESPACE/JOB is in failed state`, et cette ligne n'indique pas la cause. Le site qui était en cours d'exécution demeure actif. Kubernetes supprime le pod du job, vous devez donc consulter ses logs dans Cloud Logging, à l'aide des deux noms fournis dans l'erreur. La commande couvre la dernière heure ; pour une mise à jour plus ancienne, augmentez la durée `--freshness`, par exemple à `2d`. Des lignes provenant du proxy de base de données s'intercalent ; la cause se trouve dans les lignes propres au job.

```bash
gcloud logging read 'resource.labels.namespace_name="NAMESPACE" resource.labels.pod_name:"JOB-"' \
  --project "$PROJECT" --freshness=1h --order=asc --format='value(textPayload)'
```

**Un site doté du disque partagé s'interrompt pendant le remplacement de son pod.** Avec `enable_nfs = true`, l'ancien pod s'arrête avant que le nouveau ne démarre, car deux pods ne doivent pas travailler sur les mêmes fichiers (`deployment_strategy`, par défaut `Recreate` pour ces sites). Jusqu'à ce que le nouveau pod soit prêt, les visiteurs reçoivent une erreur 502 ou 503 : 86 et 99 secondes sur les sites de test avec n8n et LimeSurvey, davantage pour une application qui démarre lentement ou met à jour sa base de données. Cela se produit uniquement lorsqu'une mise à jour modifie le pod, par exemple une nouvelle version de l'application, et non à chaque mise à jour. Choisissez un moment calme. Un site disposant de son propre disque s'interrompt de la même manière. Un site démuni de disque démarre le nouveau pod avant que l'ancien ne s'arrête, sauf si vous définissez `deployment_strategy` sur `Recreate`. Il en va de même pour chaque étape d'un site avec Cloud Deploy : qu'il soit doté d'un disque ou de `Recreate`, chaque release met cette étape en pause. Derrière la Gateway, une étape sans disque conserve son ancien pod pendant deux minutes supplémentaires, le temps que l'équilibreur de charge détecte le nouveau, ce qui allonge d'autant la durée d'une release.

**Lorsqu'une release est déclarée en échec par Cloud Deploy,** il est possible que le site l'ait tout de même reçue : GKE peut déplacer le nouveau pod vers un autre nœud pendant la release, et une application qui s'arrête avec un code d'erreur lors de son arrêt est alors comptabilisée comme en échec. Comparez l'image exécutée par l'étape avec celle de la release. Si elles sont identiques et que le pod est prêt, le site est à jour ; choisissez **Retry** (Réessayer) sur le déploiement en échec dans la console Cloud Deploy, afin que la release puisse passer à l'étape suivante.

```bash
kubectl get pods -n <stage namespace>
kubectl get deployment -n <stage namespace> -o jsonpath='{.items[*].spec.template.spec.containers[0].image}'
```

**Un site doté de son propre disque** (`stateful_pvc_enabled = true`) s'exécute sous forme de StatefulSet. Kubernetes attend que l'ancien pod devienne prêt avant de le remplacer, et un pod qui refuse de démarrer ne le devient jamais. Par conséquent, la mise à jour supprime elle-même un tel pod, et Kubernetes le redémarre avec le paramètre corrigé. Elle n'effectue cette opération que lorsque le pod est inactif (`CrashLoopBackOff`, par exemple), jamais lorsqu'il est en cours d'exécution, car l'application pourrait se trouver au milieu d'une mise à niveau de base de données. Un pod qui s'exécute mais ne devient jamais prêt relève donc de votre intervention :

```bash
kubectl get pods -n <namespace>
kubectl logs <service name>-0 -n <namespace> --all-containers --tail=50
kubectl delete pod <service name>-0 -n <namespace>   # only when it is not at work
```

Le disque constitue une ressource distincte (un PersistentVolumeClaim). La suppression du pod ne le supprime pas, et le nouveau pod utilise le même disque. Les applications exécutées sous forme de Deployment n'ont pas besoin de cela : dans ce cas, Kubernetes démarre le pod corrigé aux côtés de l'ancien.

---

## Destruction des ressources {#destroying-resources}

Lors de la suppression d'un déploiement App GKE, la plateforme déclenche un démantèlement complet de toutes les ressources Kubernetes, de l'infrastructure GCP et des liaisons de comptes de service gérées par ce module.

**Avant de lancer la destruction :**

1. **Comprendre le comportement de purge** — un paramètre géré par la plateforme détermine si la destruction supprime intégralement les ressources gérées par le module ou les conserve pour prévenir toute perte accidentelle de données. Confirmez le mode applicable avant de procéder à la destruction.
2. **Vérifier les sauvegardes** — confirmez qu'une sauvegarde récente de la base de données existe dans le bucket de sauvegarde GCS avant de supprimer le déploiement, en particulier pour les environnements de production.
3. **Enregistrements DNS** — si des domaines personnalisés sont configurés, supprimez les enregistrements DNS A pointant vers l'IP de l'équilibreur de charge après la suppression du déploiement afin d'éviter les entrées DNS obsolètes.
4. **PVC orphelins** — pour les charges de travail StatefulSet, Kubernetes ne supprime pas automatiquement les PersistentVolumeClaims lors de la suppression d'un StatefulSet. La plateforme gère la suppression des PVC dans le cadre du démantèlement, mais vérifiez dans **Kubernetes Engine → Storage → PersistentVolumeClaims** qu'aucun PVC ne subsiste après la destruction.
5. **Cluster GKE intégré (inline)** — si un cluster intégré a été provisionné par ce déploiement (sans dépendance à Services GCP), le cluster, son VPC et toutes les ressources de sous-réseau sont supprimés. Tous les autres espaces de noms et charges de travail sur ce cluster seront également détruits. Assurez-vous qu'aucune autre charge de travail ne partage le cluster intégré avant d'engager la suppression.
6. **Fichiers sur le volume NFS partagé** — la suppression du déploiement supprime le répertoire propre de l'application, `/share/<service name>`, sur le serveur NFS. Copiez d'abord tout ce que vous souhaitez conserver. Les répertoires des autres applications ne sont pas touchés. Les fichiers restent et les logs affichent un `WARNING` avec le chemin, lorsque l'application est toujours en cours d'exécution, lorsque le cluster est injoignable, lorsque le serveur NFS a changé depuis le premier déploiement, ou lorsque la suppression ne se termine pas. Désactiver `enable_nfs` sur une application en cours d'exécution ne supprime pas ses fichiers. Ne combinez pas cela avec une modification qui remplace la charge de travail, telle qu'un nouveau type de charge de travail : l'application disparaît alors brièvement et ses fichiers peuvent être supprimés. Avec Cloud Deploy, le répertoire de chaque étape (`/share/<service name><stage>`) est supprimé de la même manière lorsque l'étape ou l'ensemble du déploiement est supprimé.

**Délai connu — libération de l'IP statique :**
Après la suppression du Service Kubernetes LoadBalancer, GCP peut conserver l'adresse IP externe sur le sous-réseau VPC pendant 20 à 30 minutes. Si cela se produit pendant le nettoyage, attendez 20 à 30 minutes et réessayez. La deuxième tentative réussira une fois que GCP aura libéré l'adresse réservée.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : App GKE](../labs/App_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Module App CloudRun — Guide de configuration](App_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [App Common — Guide de configuration](App_Common.md) — la configuration partagée par les deux cibles de déploiement.
