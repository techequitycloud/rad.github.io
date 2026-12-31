---
title: "Module App CloudRun — Guide de configuration"
description: "Référence de configuration pour déployer App sur Google Cloud Run avec le module RAD — variables, architecture, réseau et opérations."
---

<!-- translated-from: docs/modules/App_CloudRun.md @ 3499d464 sha256:aa8adc298b59 -->

# Module App CloudRun — Guide de configuration {#app-cloudrun-module--configuration-guide}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/App_CloudRun.png" alt="App CloudRun Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

Ce guide décrit toutes les variables de configuration disponibles dans le module `App CloudRun`, organisées par groupes fonctionnels. Pour chaque variable, il explique les options disponibles, les implications de chaque choix et la manière de valider la configuration obtenue dans la console Google Cloud ou à l'aide de la CLI `gcloud`.

---

## Services GCP déployés {#deployed-gcp-services}

Un déploiement de `App CloudRun` entièrement configuré provisionne et intègre les services GCP suivants :

- **Cloud Run v2** — Exécution de conteneurs sans serveur (serverless) entièrement gérée, avec mise à l'échelle automatique, répartition du trafic et gestion des révisions
- **Cloud Build** — Pipeline de build d'images de conteneurs et déclencheur CI/CD connecté à GitHub
- **Artifact Registry** — Dépôt d'images de conteneurs avec des règles de nettoyage configurables et un chiffrement CMEK optionnel
- **Cloud SQL** — Instance de base de données gérée PostgreSQL, MySQL ou SQL Server avec un sidecar Cloud SQL Auth Proxy
- **Cloud Storage (GCS)** — Buckets d'application avec des montages GCS Fuse optionnels à l'intérieur des conteneurs Cloud Run
- **Cloud Filestore / NFS GCE VM** — Stockage NFS persistant partagé accessible simultanément par toutes les instances Cloud Run
- **Secret Manager** — Stockage sécurisé pour les mots de passe de bases de données, les jetons GitHub et les secrets d'application ; injectés dans les conteneurs sous forme de variables d'environnement
- **Cloud Monitoring** — Tests de disponibilité, règles d'alerte et canaux de notification pour `support_users`
- **Cloud Deploy** *(optionnel)* — Pipeline de livraison progressive multi-environnements avec des portes de validation et des approbations manuelles optionnelles
- **Cloud Armor** *(optionnel)* — Règle de sécurité WAF attachée à l'équilibreur de charge HTTPS placé devant Cloud Run
- **Identity-Aware Proxy** *(optionnel)* — Authentification par identité Google appliquée au niveau de l'équilibreur de charge
- **Certificate Manager** *(optionnel)* — Certificats SSL gérés par Google pour les domaines personnalisés
- **VPC Service Controls** *(optionnel)* — Périmètre d'API restreignant l'accès aux services GCP au réseau VPC et aux identités autorisées
- **Binary Authorization** *(optionnel)* — Signe les images de conteneurs et permet à la politique du projet de les vérifier (ne bloque rien avec la politique par défaut)

---

## Prérequis {#prerequisites}

Avant de déployer App CloudRun :

1. **Un projet GCP** avec la facturation activée.
2. **Le module Services GCP** (fournit un Cloud SQL partagé, un NFS partagé, un Artifact Registry partagé et un VPC partagé). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme le provisionne automatiquement avant votre déploiement s'il n'existe pas déjà dans le projet cible. App CloudRun peut également fonctionner en mode autonome intégré (fully inline) sans le module Services GCP (`require_services_gcp_module = false`), mais chaque déploiement provisionne alors son propre VPC, sa propre machine virtuelle NFS et sa propre instance Cloud SQL.
3. **Permissions IAM** : Le compte de service chargé du déploiement nécessite de larges autorisations au niveau du projet (éditeur de projet ou équivalent) pour créer des services Cloud Run, des utilisateurs Cloud SQL, des buckets GCS et des secrets Secret Manager.
4. Les **secrets Secret Manager** référencés dans `secret_environment_variables` doivent exister avant le déploiement — le déploiement échoue si un secret référencé est absent.
5. Pour la **CI/CD** (`enable_cicd_trigger = true`) : un dépôt GitHub et soit un jeton d'accès personnel GitHub (scopes : `repo`, `admin:repo_hook`), soit un ID d'installation d'application GitHub.
6. Pour **IAP** (`enable_iap = true`) : un client OAuth 2.0 précréé (ID client et secret) depuis **API et services → Écran de consentement OAuth** et **Identifiants**.
7. Pour l'**importation de sauvegarde** (`enable_backup_import = true`) : le fichier de sauvegarde doit être téléchargé dans le bucket de sauvegarde GCS avant le déploiement.

---

## Trouver les noms de votre site {#finding-your-sites-names}

Chaque site possède ses propres noms, ce qui permet d'en faire cohabiter plusieurs dans un même projet. Les guides des applications individuelles les désignent sous les noms de `<service-name>`, `SERVICE_NAME`, etc. Ils se trouvent tous dans la section [Sorties](#outputs) du déploiement ; depuis la ligne de commande :

```bash
gcloud run services list --project=PROJECT_ID --region=REGION
gcloud run jobs list --project=PROJECT_ID --region=REGION
gcloud secrets list --project=PROJECT_ID --filter="name~APPLICATION_NAME"
```

| Nom | Ce que c'est | Exemple (`odoo`, tenant `demo`) |
|---|---|---|
| Nom du service | `application_name` + `tenant_id` + un code court (sortie `service_name`) | `odoodemo1a2b3c4d` |
| Services additionnels | nom du service + `-` + leur nom | `…-redis` |
| Jobs | nom du service + `-` + le nom du job (sortie `initialization_jobs`) | `odoodemo1a2b3c4d-db-init` |
| Base de données et son utilisateur | généralement le nom du service (sorties `database_name`, `database_user`, là où l'application les liste) | `odoodemo1a2b3c4d` |
| Mot de passe de la base de données | un secret (sortie `database_password_secret`, ou la liste ci-dessus) | `secret-cloudsql-…-odoodemo1a2b3c4d` |
| Autres secrets | `secret-` + sortie `resource_prefix` + `-` + `application_name` + `-` + l'objet | `secret-demo1a2b3c4d-odoo-admin-password` |
| Buckets | `gcs-` + nom du service + `-` + l'objet (sortie `storage_buckets`) | `gcs-odoodemo1a2b3c4d-data` |

- **Serveur de fichiers.** Par défaut, une machine virtuelle : `gcloud compute instances list --filter="name~nfs"`. `gcloud filestore instances list` n'affiche quelque chose que lorsque Filestore a été choisi.
- **Redis.** Par défaut, il s'exécute sur cette même machine, n'est accessible qu'à l'intérieur du réseau et demande un mot de passe ; `gcloud redis instances list` est alors vide.
- **Exécution SQL.** La base de données ne possède qu'une adresse privée, de sorte que `gcloud sql connect` ne peut pas l'atteindre. Utilisez **Cloud SQL → votre instance → Cloud SQL Studio** dans la console, avec la base de données, l'utilisateur et le mot de passe du tableau. Studio requiert le rôle Utilisateur de Cloud SQL Studio (`roles/cloudsql.studioUser`) ou des droits équivalents ; sur MySQL, `root` ne peut pas s'y connecter, utilisez donc l'utilisateur propre du site.

---

## Groupe 0 — Métadonnées du module et raccordement à la plateforme {#group-0--module-metadata--platform-wiring}

Ces variables sont consommées par la plateforme de déploiement plutôt que par les ressources Terraform elles-mêmes. Les variables préfixées par `module_*` (`module_storage_buckets`, `module_env_vars`, `module_secret_env_vars`, `module_writable_secret_ids`, `module_explicit_secret_values`) et `scripts_dir` sont renseignées par un module d'application (enveloppe) — tel que `Ghost_CloudRun` — qui appelle `App_CloudRun` en tant que module enfant ; elles doivent être laissées à leurs valeurs par défaut (vides) lors du déploiement de `App_CloudRun` de manière autonome. `additional_cloudrun_sa_roles` est une véritable variable fonctionnelle (elle accorde des rôles IAM supplémentaires) qui partage par coïncidence ce groupe.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `module_description` | *(descriptif du module)* | N'importe quelle chaîne de caractères | Description lisible par l'homme de l'objectif du module, affichée dans l'interface utilisateur de la plateforme. Métadonnées uniquement — ne pas modifier, sauf en cas de personnalisation du module pour un fork. |
| `module_documentation` | `"https://docs.radmodules.dev/docs/modules/App_CloudRun"` | Chaîne d'URL | Lien vers la documentation externe de ce module, affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | Liste de chaînes de noms de modules | Autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `module_services` | `["Cloud Run", …]` | Liste de chaînes de noms de services GCP | Services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `0` | Entier | Crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | `true` / `false` | Lorsque `true`, les frais du module ne peuvent être payés qu'à partir de crédits achetés (abonnement ou recharge), et non à partir de crédits offerts (awards) ou de crédits d'événements. |
| `enable_purge` | `true` | `true` / `false` | N'a aucun effet. La suppression d'un déploiement détruit toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. Définissez `false` pour conserver les ressources après la suppression du module, afin de vous prémunir contre toute perte de données accidentelle. Métadonnées uniquement. |
| `public_access` | `true` | `true` / `false` | Détermine si ce module est répertorié publiquement dans le catalogue de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | `true` / `false` | Lorsque `true`, le déploiement échoue au stade du plan avec une erreur claire si aucun réseau VPC géré par `Services_GCP` n'est détecté dans le projet. `false` permet un déploiement autonome avec des ressources de prérequis intégrées. Les modules d'application le transmettent, à l'exception de PeerTube, Plain Ledger, RadFarm, STL et de l'application d'exemple, qui nécessitent `Services GCP`. |
| `requires_services` | `{ create_postgres = true, create_network_filesystem = true, … }` | Objet de booléens `create_*` | Correspondance explicite des ressources provisionnées par `Services_GCP` dont ce module a besoin, indépendamment des valeurs par défaut actuelles de la propre variable de `Services_GCP`. La plateforme lit cette correspondance — et non `module_services`, qui n'est qu'une liste lisible par l'homme pour l'interface de confirmation du déploiement — pour décider quels basculements de `Services_GCP` `create_*` doivent être activés lorsqu'elle provisionne ou met à jour automatiquement le déploiement partagé `Services_GCP` pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes propres à `Services_GCP` : `create_postgres`, `create_mysql`, `create_redis`, `create_network_filesystem`, `create_filestore_nfs`, `create_google_kubernetes_engine`, `create_firestore`, `enable_alloydb`. Par défaut à `create_postgres = true` et `create_network_filesystem = true` avec toutes les autres à `false`. `create_redis` et `create_filestore_nfs` restent délibérément `false` sur le chemin automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (`create_network_filesystem`) est ce que chaque déploiement automatisé obtient, et le passage à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement plutôt qu'une demande émanant d'une chaîne de dépendances automatisée. |
| `shared_users` | `[]` | Liste d'adresses e-mail | Utilisateurs autorisés à afficher et à déployer ce module, indépendamment du paramètre `public_access`. |
| `technical_support_users` | `[]` | Liste d'adresses e-mail | Utilisateurs responsables de fournir le support technique pour ce module. Le portail de déploiement achemine les demandes de support vers ces adresses. Métadonnées uniquement. |
| `resource_creator_identity` | `"rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com"` | E-mail du compte de service | Compte de service utilisé par Terraform pour créer et gérer les ressources. À remplacer par un compte de service spécifique au projet pour les déploiements de production. Seul le socle `App_CloudRun` se connecte avec ce compte. Les ressources propres de l'application et ses recherches utilisent le compte qui exécute le déploiement ; ce compte a donc besoin des mêmes droits dans le projet, et nommer un autre compte ici ne les remplace pas. |
| `impersonation_service_account` | `""` | E-mail du compte de service | Compte de service dont l'identité doit être empruntée lorsque des scripts shell (découverte, mise en miroir d'images, configuration NFS) appellent les API GCP. Laisser vide pour utiliser le compte qui exécute le déploiement. Ce compte a besoin de droits dans le projet dans les deux cas. |
| `enable_db_cleanup` | `true` | `true` / `false` | Crée le job de nettoyage de la base de données (ainsi que celui de chaque étape Cloud Deploy), qui supprime la base de données de l'application et son propriétaire lors de la destruction du déploiement. Un module appelant dont les données doivent survivre à une destruction le définit à false (c'est le cas de PlainLedger_CloudRun) ; le job n'est alors jamais créé. Le désactiver sur un déploiement en cours d'exécution supprime le job sans l'exécuter. |
| `job_execution_wait_timeout` | `900` | Entier (secondes) | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job d'initialisation ou de configuration de base de données se termine avant d'abandonner. Limite les provisioners `gcloud run jobs execute --wait` afin qu'un job bloqué fasse échouer rapidement l'apply. |
| `module_storage_buckets` | `[]` | Liste d'objets de définition de bucket | Définitions de buckets GCS supplémentaires injectées par un module wrapper ; fusionnées avec `storage_buckets` au moment de l'exécution. Laisser vide lors d'un déploiement autonome. |
| `module_env_vars` | `{}` | Map de `"VAR_NAME" = "value"` | Variables d'environnement en texte clair supplémentaires injectées par un module wrapper ; fusionnées avec `environment_variables`. Laisser vide lors d'un déploiement autonome. |
| `module_secret_env_vars` | `{}` | Map de `"VAR_NAME" = "secret-name"` | Références de variables d'environnement Secret Manager supplémentaires injectées par un module wrapper ; fusionnées avec `secret_environment_variables`. Laisser vide lors d'un déploiement autonome. |
| `module_writable_secret_ids` | `{}` | Map de clé de secret → ID de secret | IDs de secrets Secret Manager pour lesquels le compte de service de la charge de travail a besoin d'un accès `secretVersionAdder` (écriture). Défini par les modules d'application dont les hooks de post-installation écrivent des valeurs en retour dans Secret Manager. |
| `module_explicit_secret_values` | `{}` | Map de `"VAR_NAME" = "value"` | Valeurs de secrets brutes fournies directement par un module wrapper. Les clés doivent correspondre aux entrées de `module_secret_env_vars`. Lorsqu'elles sont fournies, la recherche de la source de données Secret Manager au moment du plan est ignorée pour ces clés, ce qui permet au premier apply de réussir avant que les secrets n'existent. |
| `scripts_dir` | `""` | Chemin de système de fichiers | Répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lorsqu'un module wrapper fournit des scripts personnalisés. |
| `additional_cloudrun_sa_roles` | `[]` | Liste de chaînes de rôles IAM | Rôles IAM supplémentaires accordés au compte de service Cloud Run en plus de l'ensemble standard. À utiliser lorsqu'un module d'application nécessite des permissions GCP non incluses dans la liste des rôles de base (par exemple `roles/datastore.owner` pour la gestion des utilisateurs Firestore). |

---

## Groupe 1 — Projet et identité {#group-1--project--identity}

Ces variables établissent le contexte du projet GCP et les paramètres d'identité partagés qui s'appliquent à l'ensemble des ressources créées par le module. Elles doivent être configurées correctement avant qu'aucun déploiement ne puisse réussir.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `project_id` | *(requis)* | `[a-z][a-z0-9-]{4,28}[a-z0-9]` | L'ID du projet GCP où toutes les ressources seront provisionnées. Tous les prérequis GCP nécessaires (API, réseau, IAM) sont provisionnés automatiquement s'ils n'sont pas déjà présents. En option, `Services GCP` peut être déployé en premier pour provisionner des ressources de plateforme partagées (telles qu'une instance Cloud SQL partagée, un serveur NFS ou un réseau VPC) que plusieurs déploiements dans le même projet pourront ensuite réutiliser. **Tous les noms de ressources, attributions IAM, secrets et appels d'API sont délimités à ce projet.** Modifier cette valeur après le initial déploiement entraînera la recréation de toutes les ressources dans le nouveau projet. |
| `region` | `"us-central1"` | Chaîne de région GCP | La région GCP utilisée lorsqu'aucune association de sous-réseau `Services GCP` ne peut être découverte automatiquement pour le projet. Surcharghez cette valeur lors du déploiement vers un projet dont la région principale n'est pas `us-central1` et où `Services GCP` n'a pas été déployé (ou dont les données de région ne sont pas encore propagées). Exemple : `"europe-west1"`, `"asia-northeast1"`. N'a aucun effet lorsqu'un sous-réseau géré par `Services GCP` est découvert automatiquement avec succès, la région étant alors déduite du sous-réseau. |
| `tenant_id` | `"demo"` | `[a-z0-9-]{1,20}` | Un court libellé ajouté aux noms de ressources (par exemple, service Cloud Run, secrets, instance SQL) pour distinguer ce déploiement des autres dans le même projet. Utilisez des valeurs telles que `prod`, `staging`, `dev`, ou un identifiant de client / tenant. **Ne modifiez pas cette valeur après le initial déploiement** — elle est intégrée aux noms des ressources et la modifier entraînera la recréation de toutes les ressources avec de nouveaux noms, laissant les anciennes orphelines. |
| `support_users` | `[]` | Liste d'adresses e-mail | Les adresses e-mail qui reçoivent les notifications d'alerte Cloud Monitoring (échecs de disponibilité, latence élevée, pics de taux d'erreur). Ces adresses sont ajoutées à un canal de notification dans Cloud Monitoring. Laissez vide pour supprimer tous les e-mails d'alerte. L'ajout d'adresses ici n'accorde aucune permission IAM GCP. |
| `resource_labels` | `{}` | Map de paires `key = "value"` | Libellés clé-valeur appliqués à chaque ressource GCP créée par ce module (service Cloud Run, instance Cloud SQL, buckets GCS, secrets, etc.). Utilisez les libellés pour appliquer des politiques de marquage organisationnelles — par exemple, centre de coûts, environnement, propriété par équipe ou classification de conformité. Les libellés sont visibles dans les rapports de facturation et peuvent être utilisés pour filtrer les ressources dans la console. Les clés et valeurs de libellés GCP doivent être en minuscules, comporter 1 à 63 caractères et peuvent contenir des lettres, des chiffres, des tirets et des underscores. |

### Exploration dans GCP — Group 1 {#exploring-in-gcp--group-1}

**Google Cloud Console :**
- **Confirmation du projet :** Le nom et l'ID du projet s'affichent dans la barre de navigation supérieure. Accédez à **Home → Dashboard** pour confirmer que vous êtes dans le bon projet.
- **Libellés :** Accédez à n'importe quelle ressource (par exemple, **Cloud Run → Services → *votre service***) et sélectionnez l'onglet **Details** pour vérifier que les libellés sont appliqués correctement.
- **Canaux de notification d'alerte :** Accédez à **Monitoring → Alerting → Notification channels** pour confirmer que les adresses e-mail des utilisateurs du support sont enregistrées.

**gcloud CLI :**
```bash
# Confirm the project exists and is active
gcloud projects describe PROJECT_ID

# List all resources in the project with a specific label
gcloud run services list --project=PROJECT_ID \
  --format="table(name,metadata.labels)"

# List Cloud Monitoring notification channels (alert recipients)
gcloud beta monitoring channels list --project=PROJECT_ID \
  --format="table(displayName,type,labels.email_address)"
```

---

## Groupe 2 — Identité de l'application {#group-2--application-identity}

Ces variables définissent l'identité de l'application en cours de déploiement. Elles contrôlent la manière dont l'application est nommée dans les services GCP, la façon dont elle apparaît dans la console et les tableaux de bord de surveillance, ainsi que la manière dont les déploiements sont versionnés et suivis.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `application_name` | `"crapp"` | `[a-z][a-z0-9-]{0,19}` (1 à 20 caractères) | L'identifiant interne de l'application. Utilisé comme nom de base pour le service Cloud Run, le dépôt Artifact Registry, les secrets Secret Manager, la base de données Cloud SQL et les buckets GCS. Doit commencer par une lettre minuscule et ne contenir que des lettres minuscules, des chiffres et des tirets. **Ne modifiez pas cette valeur après le initial déploiement** — elle est intégrée dans les noms des ressources et la modifier entraînera la recréation de toutes les ressources nommées, laissant les originales orphelines. Choisissez un identifiant court et explicite tel que `crm-app`, `payments-api` ou `customer-portal`. |
| `application_display_name` | `"App_CloudRun Application"` | N'importe quelle chaîne | Un nom convivial affiché dans l'interface utilisateur de la plateforme, la liste des services Cloud Run et les tableaux de bord de surveillance. Contrairement à `application_name`, cette valeur peut être mise à jour librement à tout moment sans affecter les noms des ressources. Utilisez un titre descriptif qui aide les opérateurs à identifier le service en un coup d'œil, par exemple `Customer Portal`, `Payment Processing API`. |
| `application_description` | `"App CloudRun Custom Application…"` | N'importe quelle chaîne | Une brève description de l'objectif de l'application. Renseignée dans le champ de description du service Cloud Run et utilisée dans la documentation de la plateforme. Visible dans la console Cloud Run sous les détails du service. Mettez à jour ce champ pour décrire précisément votre application — il est particulièrement utile à des fins d'audit et de gouvernance lorsque plusieurs services existent dans le même projet. |
| `application_version` | `"1.0.0"` | N'importe quelle chaîne (ex. `v1.2.3`, `latest`, `sha-8f2b1a`) | Le tag de version appliqué à l'image conteneur et utilisé pour le suivi du déploiement. Lorsque `container_image_source` est `custom`, l'incrémentation de cette valeur déclenche un nouveau run Cloud Build et crée une nouvelle image taguée dans Artifact Registry. Lors de l'utilisation de `prebuilt`, cette valeur est purement informative. L'utilisation d'une convention de versioning telle que [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`) est fortement recommandée pour maintenir une piste d'audit claire de ce qui est déployé. Évitez d'utiliser `latest` en production car cela rend impossible de déterminer exactement quel code s'exécute. |

### Exploration dans GCP — Group 2 {#exploring-in-gcp--group-2}

**Google Cloud Console :**
- **Nom du service Cloud Run :** Accédez à **Cloud Run → Services** et confirmez que le service est répertorié avec le nom attendu (dérivé de `application_name`).
- **Description du service et nom d'affichage :** Cliquez sur le service, puis sélectionnez l'onglet **Details** pour afficher la description.
- **Dépôt Artifact Registry :** Accédez à **Artifact Registry → Repositories** pour confirmer qu'un dépôt nommé d'après `application_name` a bien été créé.
- **Versions d'image :** Dans le dépôt Artifact Registry, sélectionnez le dépôt pour afficher toutes les versions d'image taguées et confirmer la présence du tag `application_version` attendu.

**gcloud CLI :**
```bash
# Confirm the Cloud Run service exists and view its description
gcloud run services describe APPLICATION_NAME \
  --region=REGION \
  --format="table(metadata.name,metadata.annotations['run.googleapis.com/description'])"

# List all tagged images for the application in Artifact Registry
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

## Groupe 3 — Exécution et mise à l'échelle {#group-3--runtime--scaling}

Ces variables contrôlent la manière dont le conteneur de l'application est sourcé, buildé, déployé et mis à l'échelle sur Cloud Run. Ce sont les paramètres clés qui déterminent le comportement d'exécution de votre application.

> **Choix du runtime et du dimensionnement.** Trois décisions déterminent principalement les coûts et le comportement. **Source de l'image :** `"custom"` effectue un build depuis votre dépôt via Cloud Build (nécessite la connexion GitHub) ; `"prebuilt"` déploie directement l'URI d'une image existante et *exige* `container_image` (vérifié au moment du plan). **Seuil de mise à l'échelle :** `min_instance_count = 0` permet la mise à l'échelle à zéro (scale-to-zero) — la solution la plus économique, mais chaque requête à froid subit une pénalité de démarrage et tout état en mémoire ou sur disque local est perdu entre les requêtes ; définissez `1+` pour les applications sensibles à la latence ou avec état. `max_instance_count` constitue votre plafond de coûts. **Environnement d'exécution :** conservez la valeur par défaut `gen2` — `gen1` ne peut pas monter de volumes NFS ou GCS Fuse (une association `gen1` + `enable_nfs`/`gcs_volumes` est rejetée au moment du plan). `cpu_always_allocated` a pour valeur par défaut `false` (facturation basée sur les requêtes), de sorte que les économies liées à la mise à l'échelle à zéro sont réalisées immédiatement ; ne définissez la valeur `true` que lorsque des traitements en arrière-plan doivent s'exécuter entre les requêtes (planificateurs, workers de files d'attente, WebSockets).

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `deploy_application` | `true` | `true` / `false` | Lorsque `true`, le service Cloud Run est déployé dans le cadre de cette configuration. Définissez sur `false` pour provisionner toute l'infrastructure de support (VPC, Cloud SQL, buckets GCS, secrets) sans déployer le conteneur de l'application. Ceci est utile pour les **workflows privilégiant l'infrastructure** où la base de données et le stockage doivent être alimentés ou configurés avant le démarrage de l'application, ou pour les déploiements par étapes où l'infrastructure est validée indépendamment en premier. |
| `container_image_source` | `"custom"` | `prebuilt` / `custom` | Détermine la manière dont l'image conteneur est obtenue. **`prebuilt`** : déploie directement une image existante à partir de n'importe quel registre de conteneurs accessible (par exemple, Docker Hub, Artifact Registry, GitHub Container Registry) en utilisant l'URI indiqué dans `container_image`. Aucune étape de build n'est effectuée. Utilisez cette option pour les images fournies par des tiers ou construites en externe. **`custom`** : utilise Cloud Build pour construire l'image à partir du code source du dépôt GitHub connecté en utilisant la configuration de `container_build_config`. L'image construite est poussée vers Artifact Registry, puis déployée. |
| `container_image` | `""` | URI d'image conteneur complète | L'URI complet de l'image conteneur à déployer. Requis lorsque `container_image_source` vaut `prebuilt`, ou lorsque `enable_image_mirroring` vaut `true` (en tant qu'image source à mettre en miroir). Exemples : `us-docker.pkg.dev/my-project/my-repo/app:v1.0`, `nginx:1.25`, `ghcr.io/my-org/my-app:latest`. Lors de l'utilisation d'une image de registre public telle que Docker Hub, il est fortement recommandé d'activer `enable_image_mirroring` pour éviter les limitations de débit et garantir la reproductibilité. |
| `container_build_config` | `{ enabled = true }` | Objet | Configuration transmise à Cloud Build lorsque `container_image_source` vaut `custom`. Champs clés : **`enabled`** (`true`/`false`) — définissez sur `false` pour ignorer complètement l'étape de build et déployer la dernière image construite. **`dockerfile_path`** — chemin relatif vers le Dockerfile dans le dépôt (par défaut : `Dockerfile`). **`dockerfile_content`** — contenu de Dockerfile intégré sous forme de chaîne de caractères ; lorsqu'il est défini, ce contenu est écrit dans un fichier au moment du build plutôt que de lire un Dockerfile depuis le dépôt. **`context_path`** — répertoire du contexte de build (par défaut : `.`). **`build_args`** — map de valeurs `ARG` transmises au build Docker (ex. `{ ENV = "prod" }`). **`artifact_repo_name`** — nom du dépôt Artifact Registry vers lequel pousser l'image construite ; laissez vide pour utiliser le dépôt créé automatiquement nommé d'après `application_name`. |
| `enable_image_mirroring` | `true` | `true` / `false` | Lorsque `true`, l'image spécifiée dans `container_image` est copiée dans le dépôt Artifact Registry du projet avant le déploiement. **Fortement recommandé lors de l'utilisation d'images publiques externes** (Docker Hub, GitHub Container Registry, etc.) pour trois raisons : (1) évite les limites de débit de téléchargement du registre à grande échelle ; (2) garantit que l'image reste disponible même si le registre en amont est inaccessible ; (3) vous fournit une copie vérifiable et limitée au projet à des fins d'audit et de conformité. N'a aucun effet lorsque `container_image_source` vaut `custom`, l'image étant déjà construite dans Artifact Registry. |
| `min_instance_count` | `0` | Entier `0`–`1000` | Le nombre minimal d'instances de conteneur maintenues en fonctionnement à tout moment. **`0` (mise à l'échelle à zéro) :** les instances sont arrêtées en l'absence de trafic, ce qui supprime les coûts de calcul inactifs. Le compromis est un délai de **démarrage à froid** (généralement de 1 à 10 secondes) lors de la première requête après une période d'inactivité. **`1` ou plus :** au moins une instance est toujours chaude, ce qui élimine les démarrages à froid. Recommandé pour les applications sensibles à la latence, les API soumises à des exigences de SLA ou les services maintenant des connexions vers Cloud SQL ou Redis. Pour `cpu_always_allocated = false`, définir `min_instance_count` > 0 entraîne des coûts d'instance continus même en cas d'inactivité. |
| `max_instance_count` | `1` | Entier `1`–`1000` | Le nombre maximal d'instances de conteneur que Cloud Run est autorisé à provisionner en cas de charge. Agit comme un plafond de coûts et une protection contre une mise à l'échelle incontrôlée provoquée par des pics de trafic ou des attaques par déni de service. Chaque instance traite les requêtes de manière concurrente (la valeur par défaut de Cloud Run est de 80 requêtes concurrentes par instance). **Définissez cette valeur en fonction de votre trafic de pointe prévu et de vos limites de ressources en aval** — par exemple, une instance Cloud SQL possède une limite de connexions maximale, de sorte que `max_instance_count` × connexions-par-instance ne doit pas la dépasser. |
| `cpu_always_allocated` | `false` | `true` / `false` | **`true` :** Le processeur est alloué au conteneur à tout moment, même lorsqu'il ne traite pas de requête. Cela permet le traitement en arrière-plan, les tâches planifiées au sein du conteneur et les connexions WebSocket. Des coûts sont générés en continu par instance. **`false` (par défaut) :** Le processeur n'est alloué que pendant le traitement des requêtes ; il est bridé à un niveau proche de zéro entre les requêtes. Réduit les coûts pour les charges de travail à faible trafic mais empêche tout calcul en arrière-plan. Définissez `true` pour les applications qui exécutent des threads en arrière-plan ou maintiennent des connexions persistantes (par exemple, des consommateurs de files d'attente de messages). |
| `container_port` | `8080` | Entier `1`–`65535` | Le port TCP sur lequel votre serveur d'application écoute à l'intérieur du conteneur. Cloud Run achemine tout le trafic HTTP(S) entrant vers ce port. **Cela doit correspondre au port sur lequel votre application s'attache réellement** — une inéquation entraînera l'échec de toutes les requêtes avec une erreur de connexion. Valeurs courantes : `8080` (par défaut pour Java, Go, Node.js), `3000` (Node.js/Express), `5000` (Flask/Python), `80` (nginx). |
| `container_protocol` | `"http1"` | `http1` / `h2c` | La version du protocole HTTP que Cloud Run utilise pour communiquer avec votre conteneur. **`http1` :** HTTP/1.1 standard. Compatible avec tous les frameworks web. Utilisez cette option pour les API REST, les applications web et tout service ne nécessitant pas spécifiquement HTTP/2. **`h2c` :** HTTP/2 cleartext (non chiffré). À utiliser pour les **services gRPC** (qui requièrent HTTP/2) ou les services bénéficiant du multiplexage et de la compression d'en-têtes, tels que ceux envoyant des charges utiles volumineuses ou utilisant le streaming serveur. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Objet | Limites de ressources CPU et mémoire pour le conteneur. **`cpu_limit`** : spécifié en millicores — `1000m` = 1 vCPU, `2000m` = 2 vCPU. Cloud Run prend en charge `1000m`, `2000m`, `4000m`, `6000m` et `8000m`. **`memory_limit`** : spécifié sous forme de `Mi` (mébioctets) ou `Gi` (gibioctets), ex. `512Mi`, `1Gi`, `2Gi`, `4Gi`. Cloud Run prend en charge jusqu'à `32Gi`. **Conseils de dimensionnement :** commencez par `1000m` / `512Mi` et augmentez en fonction de l'utilisation du processeur et de la mémoire observée dans Cloud Monitoring. Notez qu'un processeur fractionnaire (inférieur à `1000m`) n'est valide qu'avec `cpu_always_allocated = false` (facturation basée sur les requêtes) ; un processeur toujours alloué nécessite une valeur entière d'au moins 1 vCPU. `cpu_request` et `mem_request` sont facultatifs et prennent les valeurs limites par défaut s'ils ne sont pas spécifiés. |
| `execution_environment` | `"gen2"` | `gen1` / `gen2` | La génération de l'environnement d'exécution Cloud Run. **`gen2` (recommandé) :** s'exécute sur un environnement Linux complet, prend en charge les montages de volumes NFS, les montages GCS Fuse, des tampons réseau plus grands et offre des temps de démarrage plus rapides. Requis lorsque `enable_nfs` ou `gcs_volumes` sont utilisés. **`gen1` :** l'environnement hérité. À n'utiliser que si votre image conteneur repose sur un comportement spécifique à la gen1 (par exemple, certains appels système non pris en charge en gen2). Gen1 ne prend pas en charge les montages NFS. |
| `timeout_seconds` | `300` | Entier `0`–`3600` | La durée maximale en secondes pendant laquelle Cloud Run attendra qu'une seule requête HTTP se termine avant de renvoyer une erreur `504 Gateway Timeout`. **Augmentez** cette valeur pour les opérations de longue durée telles que le traitement de fichiers, les migrations de bases de données, la génération de rapports ou les importations de données volumineuses. **Maintenez une valeur basse** pour les API interactives afin de détecter rapidement les réponses lentes et de libérer les ressources au plus vite. La valeur maximale autorisée est `3600` (1 heure). |
| `enable_cloudsql_volume` | `true` | `true` / `false` | Lorsque `true`, un sidecar Cloud SQL Auth Proxy est injecté dans le service Cloud Run. Le proxy crée un socket Unix sécurisé au chemin défini par `cloudsql_volume_mount_path`, que l'application utilise à la place d'une connexion TCP directe. C'est le moyen **recommandé et le plus sécurisé** de se connecter à Cloud SQL — il utilise l'authentification IAM et chiffre la connexion sans exposer la base de données à l'internet public. Définissez sur `false` uniquement si votre application se connecte à Cloud SQL via une adresse IP privée directement en TCP. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Chemin de système de fichiers | Le chemin à l'intérieur du conteneur où le socket Unix Cloud SQL Auth Proxy est monté. La chaîne de connexion à la base de données de votre application doit référencer ce chemin. Par exemple, une chaîne de connexion PostgreSQL serait `host=/cloudsql/PROJECT:REGION:INSTANCE`. Uniquement pertinent lorsque `enable_cloudsql_volume` vaut `true`. Ne modifiez ceci que si le framework de votre application attend le socket à un chemin spécifique autre que celui par défaut. |
| `traffic_split` | `[]` *(tout le trafic vers la dernière)* | Liste d'objets | Définit la manière dont le trafic entrant est réparti entre les révisions Cloud Run. Laissez vide pour envoyer 100 % du trafic vers la dernière révision (comportement par défaut). Configurez ceci pour des **déploiements canary** (par exemple, 90 % vers la version stable, 10 % vers la nouvelle révision) ou des **déploiements blue-green** (bascule de 100 % vers une révision spécifique à la demande). Chaque entrée nécessite : **`type`** — `TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST` (dernière révision) ou `TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION` (une révision nommée). **`percent`** — pourcentage du trafic (0–100 ; la somme de toutes les entrées doit être exactement de 100). **`revision`** — requis lorsque le type est `REVISION` ; le nom de la révision Cloud Run. **`tag`** — tag d'URL stable optionnel (ex. `canary`, `stable`) qui crée une URL dédiée pour cette révision à des fins de test avant de basculer le trafic. |
| `max_revisions_to_retain` | `7` | Entier `0`–`100` | Le nombre maximal de révisions Cloud Run à conserver après chaque déploiement. Après chaque déploiement, les anciennes révisions sont automatiquement purgées au-delà de cette limite (triées de la plus ancienne à la plus récente). Les révisions servant activement du trafic ne sont jamais supprimées. Définissez sur `0` pour désactiver entièrement la purge automatique et conserver toutes les révisions indéfiniment. Réduire cette valeur limite la consommation de quotas d'API et maintient la liste des révisions gérable. S'applique uniquement aux déploiements hors Cloud Deploy ; les services gérés par Cloud Deploy sont gérés séparément par étape. Doit être compris entre `0` et `100`. |

**Après une mise à jour échouée :** lorsque la nouvelle révision ne démarre pas, la mise à l'exercice se solde par une erreur et les visiteurs restent sur la révision précédente. Supprimez la cause et relancez la mise à jour, sans autre modification : la révision suivante reçoit le libellé `rad-repeat-after` avec le nom de celle qui a échoué, ce qui en fait une nouvelle tentative. Si cet échec se reproduit, la mise à l'exercice se solde à nouveau par une erreur. Un service n'ayant jamais connu de révision en échec ne comporte aucun tel libellé. Les étapes de Cloud Deploy n'en possèdent aucun non plus, car les livraisons créent leurs propres révisions : le plan y avertit que la révision la plus récente a échoué, et vous redéployez une livraison sur cette étape.

### Apps with a database file: one container at a time {#apps-with-a-database-file-one-container-at-a-time}

Lors d'une mise à jour, Cloud Run démarre le nouveau conteneur avant d'arrêter l'ancien, et un ancien conteneur qui était utilisé reste pendant environ cinq minutes de plus. Le disque partagé ne dispose d'aucun verrou de fichier sur Cloud Run. Pour une application qui y conserve un fichier SQLite, cela entraîne une perte de données sans générer d'erreur : lorsque l'ancien conteneur ferme le fichier, il supprime le journal dans lequel le nouveau écrit.

Un module Common définit par conséquent `stop_before_update = true` dans sa sortie `config` lorsque son application conserve des données dans un fichier. `one_owner.tf` ajoute alors un petit conteneur, `rad-one-owner`, au service. Il détient un verrou sur le propre disque de l'application (`.rad-one-owner`), et celle-ci ne démarre qu'après l'avoir obtenu. GKE obtient le même résultat avec la stratégie `Recreate`.

- **Mise à jour :** le nouveau conteneur s'approprie les données. Le verrou de l'ancien conteneur signale alors qu'il n'est plus sain, et Cloud Run met fin à ce conteneur correctement : l'application reçoit le signal de fin et au maximum dix secondes. La nouvelle application démarre une fois que l'ancienne a pris fin. Le site est inaccessible pendant environ 20 à 45 secondes sur les applications mesurées (Hermes : environ 60).
- **Première mise à jour d'un site datant d'avant le verrou :** `scripts/add-one-owner.sh` redémarre d'abord la version en cours d'exécution avec le verrou. La mise à jour prend 7 à 9 minutes, et le site est inaccessible pendant environ 1,5 à 2 minutes, en deux parties. Si la mise à jour est interrompue alors que le site est arrêté, celui-ci reste arrêté : relancez le déploiement et la prochaine exécution terminera le travail.
- **Emplacement du verrou :** sur le disque monté au chemin des données de l'application, le disque partagé ou un bucket. Le module Common nomme ce chemin dans `data_mount_paths`. Un disque partagé situé sur un autre chemin, tel que `/mnt/nfs`, ne reçoit pas le verrou tant que les données résident dans un bucket. Un bucket supplémentaire personnel dans `gcs_volumes` ne le reçoit pas non plus ; un bucket personnel que vous montez sur le chemin des données le reçoit.
- **Déplacement du verrou :** un site provenant d'une version antérieure peut avoir son verrou dans un bucket supplémentaire, ou sur un disque partagé à côté de ses données. Il se déplace vers les données lors de la mise à jour suivante ; modifier `enable_nfs` ou ajouter un bucket supplémentaire par la suite ne le déplace plus. Pour cette unique mise à jour, `scripts/add-one-owner.sh` redémarre d'abord la version en cours d'exécution avec les deux verrous (`rad-old-owner` conserve l'ancien emplacement), de sorte que rien n'ouvre les données alors qu'un conteneur compte encore sur l'ancien emplacement. Mesuré sur Cloud Run avec Qdrant sous charge et PocketBase : aucun enregistrement perdu, inaccessible pendant 19 à 43 secondes. Si la nouvelle version ne peut pas démarrer lors de cette unique mise à jour, le site peut être indisponible pendant environ dix minutes ; aucune donnée n'est perdue et l'ancienne version revient d'elle-même. Le déploiement échoue ensuite au bout d'environ 15 minutes.
- **Un seul bucket de données pour deux sites n'est pas pris en charge.** Ils partageraient un seul verrou, et un site s'emparerait des données de l'autre. Un bucket supplémentaire qui ne se trouve pas sur le chemin des données peut être partagé.
- **Limite de processeur (CPU) de la région :** avant d'arrêter quoi que ce soit, la première mise à jour démarre un petit service de test de la même taille. Si Cloud Run ne parvient pas à le démarrer, la mise à jour échoue et le site n'est pas touché.
- **Échec de mise à jour** (mesuré avec une version de Komga qui ne peut pas démarrer) : l'apply échoue au bout d'environ 12 minutes avec le message « Container failed to become healthy », le site a été inaccessible pendant environ 3 minutes, puis l'ancienne version a de nouveau répondu avec tous ses enregistrements. En détail : le verrou demande à Cloud Run quelle version reçoit les visiteurs. Seule cette version est autorisée à prendre les données, ou la plus récente pendant qu'une mise à jour est en cours. Une nouvelle version s'empare des données au maximum deux fois sans que son application ne réponde ; après quoi, elle laisse les données à l'ancienne version pendant une heure. Une défaillance passagère est résolue au cours de la même mise à jour (mesuré : le premier démarrage a échoué, le second a fonctionné, 158 secondes au total).
- **Après l'échec d'une mise à jour, redéployer les mêmes paramètres ne redémarre pas la nouvelle version.** Le déploiement échoue alors au bout d'environ 20 secondes avec le message « the newest version of ... did not start, and an older one ... is running with all its data ». Lisez le log de la nouvelle version, corrigez la cause, puis modifiez n'importe quel paramètre (une variable d'environnement suffit) et relancez le déploiement.
- **Un locataire (tenant) dont le serveur de fichiers est antérieur au 24 décembre 2026 :** mettez d'abord à jour Services_GCP pour ce locataire. Tant que son serveur de fichiers n'a pas été remplacé, le disque partagé peut se figer pendant plusieurs minutes chaque fois que Cloud Run remplace un conteneur (délégations NFS). Mesuré sur un tel serveur avec huit applications : aucun enregistrement perdu et jamais deux conteneurs avec les données, mais la première mise à jour a pris environ 10 à 12 minutes, une mise à jour normale 1,5 à 9 minutes au lieu de 1 à 2, et une mise à jour de Jellyfin a échoué parce que son disque s'est figé pendant 100 secondes lors de son démarrage (la suivante a fonctionné). Un conteneur dont le disque s'est figé pendant qu'il prenait les données abandonne et l'indique dans le log (« leaves it to the others », « Its app does not start »).
- **Quand Cloud Run ne répond pas :** un conteneur ne chasse jamais un conteneur en cours d'exécution et ne démarre pas sur un disque sans verrou. Un nouveau site s'installe toujours, et un site qui était à zéro conteneur démarre toujours.
- **Autorisation :** le compte de service de l'application lit son propre service (`run.services.get`). Un compte dédié (`dedicated_service_account_id`) obtient `roles/run.viewer` sur ce service uniquement, avant la mise à jour. Si quelqu'un retire l'autorisation, la mise à jour suivante échoue au bout d'environ 12 minutes avec le message « Container failed to become healthy. Startup probes timed out », le log de la nouvelle version indique « Cloud Run does not say which version gets the visitors », et l'ancienne version continue de tourner.
- **Au maximum un conteneur** s'exécute, y compris avec une valeur de `max_instance_count` plus élevée. Ne définissez pas manuellement le dimensionnement à plus d'un conteneur : une mise à jour ne se terminerait alors jamais. Ne répartissez pas les visiteurs entre deux versions.
- **Une version sans le verrou n'a aucune protection.** N'envoyez pas les visiteurs vers une telle version.
- **Limite connue, un site qui passe à zéro (`min_instance_count = 0`) :** lorsque des visiteurs réveillent le site, celui-ci répond normalement au bout de 11 à 57 secondes (Jellyfin jusqu'à 70). Environ 1 fois sur 3, cela prend plus de temps, jusqu'à environ 4 minutes (mesuré sur le code final avec Beszel, Jellyfin, Karakeep et Navidrome : 69 à 233 secondes lors de 40 réveils sur 12). Aucune donnée n'est perdue. La cause est imputable à Cloud Run : lors d'un réveil, il démarre plusieurs conteneurs bien que la limite soit fixée à un (jusqu'à 14 dans un cas), en arrête certains à nouveau, et envoie les visiteurs vers un conteneur qui attend toujours le verrou. Un log d'un tel réveil affiche `Starting new instance. Reason: AUTOSCALING` plusieurs fois par minute, chaque occurrence étant suivie de `[one-owner] owner N is alive; waiting.`. Le verrou réagit de deux manières : un conteneur en attente se termine immédiatement lorsque le conteneur possédant les données a des visiteurs, et il prend le relais lorsque ce dernier n'en a plus eu pendant 15 secondes ou plus. Sans cela, l'attente pouvait atteindre 6,5 minutes. Avec un conteneur toujours actif (`min_instance_count = 1`, la valeur par défaut de toute application dotée d'une base de données, à l'exception de Karakeep), cela n'a pas été observé : 8 660 visites en une heure ont toutes reçu une réponse. Un conteneur toujours actif est facturé en permanence : environ 58 $ par mois pour 1 CPU et 2 Go avec le processeur toujours actif (prix public affiché dans us-central1, calculé, non lu sur une facture).
- **Une application qui a besoin de plus de dix secondes pour s'arrêter** est arrêtée brutalement par Cloud Run. Hermes est de celles-là : son propre log indique alors qu'elle s'est « arrêtée de manière anormale » (« exited uncleanly »). Elle n'a perdu aucun enregistrement lors des tests, et une mise à jour prend environ une minute de plus pour elle.
- **Le service autorise également un seul conteneur.** La limite du service prime sur celle d'une version, de sorte que chaque déploiement ramène le service à un maximum d'un conteneur. Ne l'augmentez pas dans la console.
- **Limite connue :** lorsque Google gèle un conteneur pendant plus de 85 secondes environ, un autre prend le relais. Si le conteneur gelé se réveille ensuite, il peut encore écrire un instant avant que le verrou ne mette fin à son action (au maximum une écriture lors des tests, qui en effectuaient dix par seconde).
- **Coût :** 0,08 CPU et 128 Mo de plus. Avec le processeur toujours actif, cela représente environ 4,40 $ par mois dans us-central1, calculé à partir de la page des tarifs de décembre 2026, et non lu sur une facture.
- Avec Cloud Deploy (`enable_cloud_deploy = true`), il n'y a pas de verrou.

### Explorer dans GCP — Groupe 3 {#exploring-in-gcp--group-3}

**Google Cloud Console :**
- **Déploiement et mise à l'échelle du service :** Accédez à **Cloud Run → Services → *votre service*** pour confirmer que le service est déployé. L'onglet **Révisions** (Revisions) affiche toutes les révisions déployées, leur répartition du trafic et leur configuration de mise à l'échelle.
- **Image de conteneur :** L'onglet **Révisions** (Revisions) indique l'URI de l'image de conteneur utilisée par chaque révision.
- **Limites de ressources et mise à l'échelle :** Cliquez sur une révision et sélectionnez l'onglet **Conteneur(s)** (Container(s)) pour afficher les paramètres de processeur, de mémoire, d'instances minimales/maximales et de concurrence.
- **Environnement d'exécution :** Visible dans l'onglet **Conteneur(s)** (Container(s)) des détails de la révision, sous la rubrique **Environnement d'exécution** (Execution environment).
- **Images Artifact Registry :** Accédez à **Artifact Registry → Répertoires (Repositories) → *application_name*** pour afficher toutes les versions (tags) d'images disponibles.

**gcloud CLI :**
```bash
# Describe the Cloud Run service and view scaling and resource config
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec,spec.traffic)"

# List all revisions and their traffic allocation
gcloud run revisions list \
  --service=SERVICE_NAME \
  --region=REGION \
  --format="table(name,status.conditions[0].status,spec.containerConcurrency,metadata.annotations)"

# View the current traffic split
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="table(spec.traffic)"

# List container images in Artifact Registry
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/APPLICATION_NAME \
  --include-tags \
  --format="table(image,tags,createTime)"

# Confirm revision count after pruning (should be <= max_revisions_to_retain)
gcloud run revisions list \
  --service=SERVICE_NAME \
  --region=REGION \
  --sort-by="~DEPLOYED" \
  --format="table(name,metadata.creationTimestamp)"
```

---

## Groupe 4 — Variables d'environnement et secrets {#group-4--environment-variables--secrets}

Ces variables contrôlent la manière dont la configuration et les identifiants sensibles sont transmis au conteneur en cours d'exécution. Un principe clé ici est la séparation entre la **configuration en clair** (paramètres non sensibles injectés directement sous forme de variables d'environnement) et les **identifiants sensibles** (injectés de manière sécurisée via des références Secret Manager, jamais stockés en clair).

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `environment_variables` | `{}` | Map de `"VAR_NAME" = "value"` | Variables d'environnement en clair injectées dans chaque instance de conteneur au démarrage. À utiliser pour les configurations non sensibles telles que les indicateurs de fonctionnalités (feature flags), les niveaux de journalisation, les URL de base des API ou les paramètres de mode d'application. Exemples : `{ LOG_LEVEL = "info", FEATURE_NEW_UI = "true", API_BASE_URL = "https://api.example.com" }`. **Ne stockez pas de mots de passe, de jetons, de clés d'API ou de valeurs sensibles ici** — ils seraient visibles dans la configuration de la révision Cloud Run et dans la configuration de la plateforme. Utilisez plutôt `secret_environment_variables` pour les valeurs sensibles. Les modifications apportées à cette map déclenchent une nouvelle révision Cloud Run. |
| `secret_environment_variables` | `{}` | Map de `"VAR_NAME" = "secret-name"` | Valeurs sensibles injectées en tant que variables d'environnement à l'aide de références Secret Manager. La clé de la map est le nom de la variable d'environnement exposée au conteneur ; la valeur de la map est le nom d'un secret Secret Manager existant dans le même projet. Cloud Run récupère la **dernière version active** du secret au démarrage de l'instance — la valeur en clair n'est jamais stockée dans la configuration ou l'état. Exemples : `{ DB_PASSWORD = "app-db-password", STRIPE_KEY = "stripe-api-key" }`. Le compte de service Cloud Run doit disposer du rôle IAM `roles/secretmanager.secretAccessor` sur chaque secret référencé (attribué automatiquement par ce module, secret par secret : aucun compte d'exécution ou de build ne détient de rôle Secret Manager au niveau du projet, de sorte qu'un secret n'est lisible qu'une fois que ce module le lui a accordé, y compris pour les secrets référencés uniquement par un job d'initialisation ou cron, un équivalent `additional_services`, un sidecar `additional_containers` ou une étape Cloud Deploy). Si un secret référencé n'existe pas, la révision Cloud Run ne pourra pas être déployée. |
| `service_annotations` | `{}` | Map de `"annotation-key" = "value"` | Annotations de style Kubernetes appliquées directement à la ressource de service Cloud Run. Utilisées pour les paramètres Cloud Run avancés non exposés en tant qu'options de configuration de premier niveau. Rarement nécessaires pour les déploiements standard. Cas d'utilisation exemple : spécification manuelle d'une chaîne de connexion d'instance Cloud SQL via `run.googleapis.com/cloudsql-instances`. Des annotations incorrectes peuvent empêcher le déploiement du service, à n'utiliser donc que lorsque cela est spécifiquement requis. |
| `service_labels` | `{}` | Map de `"key" = "value"` | Libellés (labels) appliqués spécifiquement à la ressource de service Cloud Run, en plus de `resource_labels` qui s'appliquent à toutes les ressources. À utiliser pour l'attribution des coûts au niveau du service, le regroupement opérationnel ou les politiques de balisage qui s'appliquent uniquement au service Cloud Run. Exemple : `{ tier = "frontend", billing-code = "team-a" }`. Ces libellés apparaissent dans les détails du service Cloud Run et peuvent être utilisés pour filtrer les services dans la console. |
| `secret_rotation_period` | `"2592000s"` *(30 jours)* | Chaîne de durée en secondes, ex. `"2592000s"` | Fréquence à laquelle Secret Manager publie un événement de **notification de rotation** via Pub/Sub pour inviter l'application ou un gestionnaire de rotation à mettre à jour la valeur du secret. Valeurs courantes : `"604800s"` (7 jours), `"2592000s"` (30 jours), `"7776000s"` (90 jours). **Important :** ce paramètre ne fait pas pivoter le secret automatiquement — il déclenche uniquement une notification. La logique de rotation proprement dite (génération d'une nouvelle valeur et mise à jour du secret) doit être implémentée séparément, soit via `enable_auto_password_rotation` (pour le mot de passe de la base de données), soit via une Cloud Function personnalisée ou un job Cloud Run. S'applique à tous les secrets gérés par ce module. |
| `secret_propagation_delay` | `30` | Entier (secondes) | Nombre de secondes à attendre après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes (par exemple, le déploiement d'une nouvelle révision Cloud Run). Secret Manager utilise une réplication globale, et un bref délai garantit que la nouvelle version du secret s'est entièrement propagée dans toutes les régions avant que les instances n' tentent de la lire. **Augmentez cette valeur** (par exemple à `60` ou `90`) si vous rencontrez des échecs de déploiement avec des erreurs indiquant qu'une version de secret est introuvable, en particulier dans les déploiements multirégions. |

> **Quel est ce visiteur ?** Derrière les front-ends de Google, chaque requête parvient à l'application depuis une adresse Google ; l'adresse propre du visiteur se trouve dans `X-Forwarded-For`. Une application qui compte les mots de passe erronés par adresse doit le savoir, sans quoi une seule personne bloquerait la connexion pour tout le monde. Écrivez l'un de ces espaces réservés dans le paramètre prévu par l'application : `$(VISITOR_PROXIES)` (les adresses dont les en-têtes comptent, sous forme de liste avec des virgules), `$(VISITOR_HOPS)` (le nombre d'entrées à la fin de l'en-tête écrites par Google : 1, et 2 derrière l'équilibreur de charge), ou `$(VISITOR_HOPS_PLUS_ONE)` pour une image dotée de son propre serveur web en amont. Le module les complète et inclut l'adresse de l'équilibreur de charge. Ne laissez jamais une application faire confiance à tous les proxys (`*`, `true`) : un visiteur pourrait alors usurper une adresse.

### Explorer dans GCP — Groupe 4 {#exploring-in-gcp--group-4}

**Google Cloud Console :**
- **Variables d'environnement :** Accédez à **Cloud Run → Services → *votre service* → Révisions (Revisions)**, sélectionnez la dernière révision, puis cliquez sur **Conteneur(s)** (Container(s)). Les variables d'environnement en clair sont répertoriées sous **Variables d'environnement** (Environment variables). Les références de secrets sont répertoriées séparément sous **Secrets**.
- **Secrets Secret Manager :** Accédez à **Sécurité (Security) → Secret Manager** pour afficher tous les secrets, leurs versions, leurs plannings de rotation et leurs politiques d'accès.
- **Accès IAM aux secrets :** Dans Secret Manager, cliquez sur un secret et sélectionnez l'onglet **Autorisations** (Permissions) pour confirmer que le compte de service Cloud Run dispose des permissions `Secret Accessor`.
- **Planning de rotation :** Dans Secret Manager, cliquez sur un secret et consultez l'onglet **Vue d'ensemble** (Overview) — la période de rotation s'affiche sous **Rotation**.

**gcloud CLI :**
```bash
# View environment variables and secret references on the latest revision
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.containers[0].env)"

# List all Secret Manager secrets in the project
gcloud secrets list --project=PROJECT_ID \
  --format="table(name,createTime,replication.automatic)"

# View the rotation config for a specific secret
gcloud secrets describe SECRET_NAME \
  --project=PROJECT_ID \
  --format="yaml(rotation,labels)"

# Confirm the Cloud Run service account has Secret Accessor access
gcloud secrets get-iam-policy SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"

# List versions of a specific secret
gcloud secrets versions list SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(name,state,createTime)"
```

---

## Groupe 5 — Observabilité et santé {#group-5--observability--health}

Ces variables configurent la manière dont Cloud Run surveille l'intégrité des instances individuelles de conteneurs et dont Cloud Monitoring observe l'application de l'extérieur. Des vérifications d'intégrité (health checks) correctement configurées empêchent les instances défectueuses de traiter du trafic ; les tests de disponibilité et les règles d'alerte signalent les pannes à votre équipe avant que les utilisateurs ne les remarquent.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `startup_probe_config` | `{ enabled = true, path = "/healthz" }` | Objet | Configure la **sonde de démarrage** (startup probe), que Cloud Run utilise pour déterminer quand une instance de conteneur fraîchement démarrée est prête à recevoir du trafic. Cloud Run ne route aucune requête vers l'instance tant que cette sonde n'a pas réussi. Sous-champs : **`enabled`** (`true`/`false`) — à désactiver uniquement pour les conteneurs qui démarrent instantanément et n'ont aucune phase d'initialisation. **`type`** — `HTTP` (par défaut ; envoie une requête HTTP GET vers `path`) ou `TCP` (vérifie que le port accepte les connexions, à utiliser lorsqu'il n'y a pas de point de terminaison HTTP). **`path`** — le chemin HTTP à vérifier, par ex. `/healthz`, `/ready`, `/status`. **`initial_delay_seconds`** — le nombre de secondes à attendre après le démarrage du conteneur avant la première tentative de sonde (par défaut : `10`). **`timeout_seconds`** — le nombre de secondes à attendre la réponse de la sonde avant de la marquer comme échouée (par défaut : `5`). **`period_seconds`** — l'intervalle entre les tentatives de sonde (par défaut : `10`). **`failure_threshold`** — le nombre d'échecs consécutifs avant que l'instance ne soit considérée comme défaillante et redémarrée (par défaut : `10`). Pour les applications à démarrage lent (par exemple celles qui exécutent des migrations de base de données au démarrage), augmentez `failure_threshold` ou `period_seconds` plutôt que `initial_delay_seconds` pour donner au conteneur suffisamment de temps sans bloquer le trafic trop longtemps. |
| `health_check_config` | `{ enabled = true, path = "/healthz" }` | Objet | Configure la **sonde de vivacité** (liveness probe), que Cloud Run utilise pour vérifier périodiquement si une instance de conteneur en cours d'exécution est toujours intègre. Si la sonde échoue `failure_threshold` fois consécutives, Cloud Run redémarre automatiquement le conteneur. Les sous-champs sont similaires à ceux de `startup_probe_config` : **`enabled`**, **`type`** (`HTTP` / `TCP`), **`path`**, **`initial_delay_seconds`** (par défaut : `15`), **`timeout_seconds`** (par défaut : `5`), **`period_seconds`** (par défaut : `30`), **`failure_threshold`** (par défaut : `3`). **Important :** le point de terminaison de vérification d'intégrité doit répondre rapidement et ne doit pas effectuer d'opérations coûteuses (requêtes de base de données, appels d'API externes) — un point de terminaison de santé lent peut provoquer des faux positifs entraînant des redémarrages. Il doit renvoyer `HTTP 200` lorsque l'application est intègre et un code autre que 2xx lorsqu'elle ne l'est pas. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Objet | Configure un **test de disponibilité Google Cloud Monitoring** (uptime check) qui envoie des requêtes HTTP périodiques à l'application depuis plusieurs emplacements mondiaux (généralement 6 points de présence Google dans le monde). Si l'application devient injoignable depuis une majorité d'emplacements, une alerte est déclenchée et envoyée à `support_users`. Désactivé par défaut — définissez `enabled = true` pour provisionner le test ; il n'est créé que lorsque le point de terminaison est accessible publiquement. Sous-champs : **`enabled`** (`true`/`false`). **`path`** — le chemin HTTP à sonder depuis l'extérieur, par ex. `/healthz` ou `/`. **`check_interval`** — la fréquence des sondages, en secondes avec un suffixe `s` (par défaut : `"60s"` ; minimum `"60s"`). **`timeout`** — le temps de réponse maximal avant que le test ne soit marqué comme échoué (par défaut : `"10s"` ; doit être inférieur à `check_interval`). Contrairement aux sondes de démarrage et de vivacité — qui sont des vérifications internes au niveau du conteneur — le test de disponibilité valide l'accessibilité de bout en bout depuis l'internet public. Cela signifie qu'il valide également le DNS, les équilibreurs de charge (load balancers) et les règles Cloud Armor le cas échéant. |
| `alert_policies` | `[]` | Liste d'objets | Une liste de règles d'alerte Cloud Monitoring qui déclenchent des notifications par e-mail à destination de `support_users` lorsque les métriques de l'application dépassent les seuils définis. Laissez vide pour ne déployer aucune règle d'alerte personnalisée. Chaque objet de règle requiert : **`name`** — un libellé descriptif pour la règle (par ex. `"high-latency"`, `"5xx-errors"`). **`metric_type`** — la métrique Cloud Monitoring à surveiller (voir les valeurs courantes ci-dessous). **`comparison`** — `COMPARISON_GT` (supérieur à) ou `COMPARISON_LT` (inférieur à). **`threshold_value`** — le seuil numérique qui déclenche l'alerte. **`duration_seconds`** — la durée pendant laquelle la condition doit être maintenue avant que l'alerte ne se déclenche (utilisez `0` pour alerter immédiatement). **`aggregation_period`** — la fenêtre temporelle pour l'agrégation des métriques (par défaut : `"60s"`). Valeurs `metric_type` courantes pour Cloud Run : `run.googleapis.com/request_latencies` (latence des requêtes en ms), `run.googleapis.com/request_count` (requêtes par seconde, filtrer par `response_code_class` pour les 5xx), `run.googleapis.com/container/cpu/utilizations` (utilisation du processeur, 0-1), `run.googleapis.com/container/memory/utilizations` (utilisation de la mémoire, 0-1). |

### Explorer dans GCP — Groupe 5 {#exploring-in-gcp--group-5}

**Google Cloud Console :**
- **Startup & liveness probes :** Accédez à **Cloud Run → Services → *votre service* → Revisions** (Révisions), sélectionnez la dernière révision, puis cliquez sur **Container(s)**. La configuration des sondes s'affiche sous **Health checks** (Vérifications d'intégrité).
- **Uptime checks :** Accédez à **Monitoring → Uptime checks** pour afficher les tests actifs, leur état actuel (réussi/échoué) et les derniers résultats des tests provenant de chaque emplacement mondial.
- **Alert policies :** Accédez à **Monitoring → Alerting** pour afficher toutes les règles d'alerte configurées, leur état actuel (déclenchée/OK) et les canaux de notification.
- **Incidents :** Accédez à **Monitoring → Alerting → Incidents** pour afficher l'historique des déclenchements d'alertes.

**gcloud CLI :**
```bash
# View health probe configuration on the latest revision
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.containers[0].livenessProbe,spec.template.spec.containers[0].startupProbe)"

# List all uptime checks in the project
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,httpCheck.path,period,timeout,selectedRegions)"

# List all alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].conditionThreshold.filter)"

# View recent uptime check results (pass/fail per location)
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="value(name)" | head -1 | xargs -I{} \
  gcloud monitoring uptime get-config {} --project=PROJECT_ID
```

---

## Groupe 6 — Jobs et tâches planifiées {#group-6--jobs--scheduled-tasks}

Ces variables définissent des charges de travail qui s'exécutent parallèlement au service Cloud Run principal mais en dehors du cycle requête-réponse. Les jobs d'initialisation s'exécutent une seule fois au moment du déploiement pour amorcer l'application ; les jobs cron gèrent le travail de fond récurrent selon une planification ; les services supplémentaires déploient des services Cloud Run complémentaires dont dépend l'application principale.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `initialization_jobs` | `[{ name = "db-init", … }]` | Liste d'objets | Jobs Cloud Run exécutés **une seule fois pendant ou après le déploiement** pour initialiser l'application. La valeur par défaut inclut un job `db-init` qui exécute les scripts d'initialisation de la base de données. Chaque job s'exécute séquentiellement dans l'ordre de la liste, sauf si des dépendances sont spécifiées. Sous-champs clés : **`name`** — identifiant unique du job (utilisé comme nom de job Cloud Run). **`description`** — libellé explicite affiché dans la console. **`image`** — image de conteneur à utiliser pour le job ; utilise par défaut l'image de l'application si laissé vide. **`command`** / **`args`** — la commande du point d'entrée et les arguments à exécuter. **`script_path`** — chemin d'accès à un fichier de script relatif au répertoire de scripts du module ; utilisé à la place de `command`/`args` lors de l'exécution de scripts groupés. **`env_vars`** / **`secret_env_vars`** — variables d'environnement spécifiques au job et références Secret Manager (même format que le groupe 4). **`cpu_limit`** / **`memory_limit`** — limites de ressources pour le conteneur du job (par défaut : `1000m` / `512Mi`). **`timeout_seconds`** — durée maximale du job (par défaut : `600`). **`max_retries`** — nombre de tentatives de nouvelle exécution en cas d'échec (par défaut : `1`). **`task_count`** — nombre de tâches parallèles (par défaut : `1` ; à augmenter pour les charges de travail parallèles). **`mount_nfs`** — indique s'il faut monter le volume NFS (nécessite `enable_nfs = true`). **`mount_gcs_volumes`** — liste des noms de volumes GCS à monter. **`depends_on_jobs`** — liste d'autres noms de jobs qui doivent se terminer avec succès avant l'exécution de ce job. **`execute_on_apply`** — lorsque `true`, le job s'exécute lors du premier déploiement, puis à nouveau lorsque ses paramètres changent. Un job sans `image` propre s'exécute également à nouveau lorsque l'image de l'application change, il doit donc pouvoir être répété en toute sécurité. Un job que vous avez ajouté et qui n'a pas changé depuis sa dernière exécution réussie n'est pas répété, pas même après une restauration (restore). Lorsque `false`, le déploiement crée le job mais ne l'exécute pas. |
| `cron_jobs` | `[]` | Liste d'objets | Tâches planifiées récurrentes déployées en tant que jobs Cloud Run et déclenchées par **Cloud Scheduler** selon un planning cron. Chaque job crée une ressource de job Cloud Run et un job Cloud Scheduler qui l'invoque. Sous-champs clés : **`name`** — identifiant unique du job. **`schedule`** — expression cron, en UTC sauf si **`time_zone`** nomme un autre fuseau horaire tel que `Europe/London`, par ex. `"0 2 * * *"` (tous les jours à 02:00 UTC), `"*/15 * * * *"` (toutes les 15 minutes), `"0 9 * * 1"` (tous les lundis à 09:00 UTC). **`image`** — image de conteneur ; utilise par défaut l'image de l'application si vide. **`command`** / **`args`** / **`script_path`** — comme pour `initialization_jobs`. **`env_vars`** / **`secret_env_vars`** — configuration et secrets spécifiques au job. **`cpu_limit`** / **`memory_limit`** — limites de ressources (par défaut : `1000m` / `512Mi`). **`timeout_seconds`** — durée maximale (par défaut : `600`). **`max_retries`** — tentatives de nouvelle exécution en cas d'échec (par défaut : `3`). **`task_count`** / **`parallelism`** — nombre de tâches et nombre de tâches s'exécutant en parallèle (par défaut : `1` / `0`, ce qui signifie utiliser la valeur par défaut de Cloud Run). **`mount_nfs`** / **`mount_gcs_volumes`** — montages de volumes de stockage. **`paused`** — défini sur `true` pour désactiver le déclencheur du planificateur sans supprimer la définition du job. Utile pour suspendre temporairement un job lors d'une maintenance. |
| `additional_services` | `[]` | Liste d'objets | Services Cloud Run supplémentaires déployés parallèlement à l'application principale. Utilisez cette option pour des **motifs de type sidecar** où un service distinct gère une fonction spécifique — par exemple un processus de worker dédié, un proxy de cache compatible Redis, un consommateur de file d'attente en arrière-plan ou une interface d'administration interne. Chaque service supplémentaire est un service Cloud Run entièrement indépendant. Sous-champs clés : **`name`** — identifiant unique ajouté au nom de l'application (par ex. `worker` produit `APPLICATION_NAME-worker`). **`image`** — URI de l'image du conteneur (obligatoire). **`port`** — port sur lequel le service supplémentaire écoute. **`command`** / **`args`** — substitution du point d'entrée. **`env_vars`** — variables d'environnement en texte clair pour ce service. **`cpu_limit`** / **`memory_limit`** — limites de ressources (par défaut : `1000m` / `512Mi`). **`min_instance_count`** / **`max_instance_count`** — limites de mise à l'échelle (par défaut : `0` / `1`). **`ingress`** — restriction de la source du trafic pour ce service ; la valeur par défaut est `INGRESS_TRAFFIC_INTERNAL_ONLY`, ce qui signifie que seul le service principal et les autres services GCP internes peuvent l'appeler — il n'est pas accessible publiquement. **`output_env_var_name`** — s'il est défini, l'URL de ce service supplémentaire est automatiquement injectée dans le conteneur de l'application **principale** en tant que variable d'environnement portant ce nom, permettant à l'application principale de le découvrir et de l'appeler sans coder en dur les URL. **`volume_mounts`** — volumes NFS ou GCS à monter. **`startup_probe`** / **`liveness_probe`** — configuration de la vérification d'intégrité par service (même structure que les sondes du groupe 5). |
| `additional_containers` | `[]` | Liste d'objets | Conteneurs **sidecar dans le pod** ajoutés au **même** service Cloud Run que l'application principale (révision multi-conteneur), partageant `localhost` et le cycle de vie du pod — distincts de `additional_services`, qui se déploient en tant que services séparés. Utilisez cette option lorsque l'application ou une dépendance doit être atteinte via un protocole non HTTP / de bouclage (loopback) que la mise en réseau de service à service de Cloud Run ne peut pas transporter, par ex. une base de données MongoDB à laquelle l'application se connecte à l'adresse `127.0.0.1:27017`. Le conteneur principal (entrée) ne démarre qu'après que chaque sidecar dont `startup_tcp_port` est défini a lui-même démarré. Sous-champs clés : **`name`** — nom du conteneur sidecar. **`image`** — URI de l'image du conteneur. **`command`** / **`args`** — substitution du point d'entrée. **`env_vars`** — variables d'environnement en texte clair pour le sidecar. **`cpu_limit`** / **`memory_limit`** — limites de ressources. **`mount_nfs`** — monte le volume Filestore partagé (nécessite `enable_nfs = true`) sur `nfs_mount_path`, par exemple pour le répertoire de données d'une base de données. **`startup_tcp_port`** — port TCP interrogé par Cloud Run pour déterminer que le sidecar est prêt avant de démarrer le conteneur principal. Exemple : `[{ name = "mongo", image = "mongo:7", args = ["--dbpath", "/data/db"], mount_nfs = true, nfs_mount_path = "/data/db", startup_tcp_port = 27017 }]`. |

### Explorer dans GCP — Groupe 6 {#exploring-in-gcp--group-6}

**Google Cloud Console :**
- **Initialisation et jobs cron :** Accédez à **Cloud Run → Jobs** pour afficher tous les jobs Cloud Run, leur dernier statut d'exécution et leur historique d'exécution.
- **Historique d'exécution des jobs :** Cliquez sur un job, puis sélectionnez l'onglet **Executions** (Exécutions) pour afficher chaque exécution, son statut (réussie/échouée), sa durée et ses logs.
- **Déclencheurs Cloud Scheduler :** Accédez à **Cloud Scheduler** pour afficher les déclencheurs de jobs cron, leur planning, leur dernière heure d'exécution et leur statut.
- **Services supplémentaires :** Accédez à **Cloud Run → Services** — les services supplémentaires apparaissent en tant que services distincts nommés `APPLICATION_NAME-ADDITIONAL_NAME`.

**gcloud CLI :**
```bash
# List all Cloud Run Jobs in the project
gcloud run jobs list \
  --region=REGION \
  --format="table(name,metadata.creationTimestamp,status.conditions[0].type)"

# View the execution history of a specific job
gcloud run jobs executions list \
  --job=JOB_NAME \
  --region=REGION \
  --format="table(name,status.conditions[0].type,status.startTime,status.completionTime)"

# Describe a specific job execution (useful for debugging failures)
gcloud run jobs executions describe EXECUTION_NAME \
  --region=REGION

# List all Cloud Scheduler jobs (cron triggers)
gcloud scheduler jobs list \
  --location=REGION \
  --format="table(name,schedule,state,lastAttemptTime,status.code)"

# Manually trigger a cron job immediately (for testing)
gcloud scheduler jobs run SCHEDULER_JOB_NAME \
  --location=REGION

# List all Cloud Run services (including additional services)
gcloud run services list \
  --region=REGION \
  --format="table(name,status.url,status.conditions[0].status)"
```

---

## Groupe 7 — CI/CD et intégration GitHub {#group-7--cicd--github-integration}

Ces variables configurent les pipelines automatisés de build et de déploiement. Le module prend en charge deux modèles de pipeline : un modèle simple **Cloud Build** où chaque push de code éligible lance un build et un déploiement directs sur Cloud Run, et un modèle plus avancé **Cloud Deploy** qui introduit un pipeline basé sur la promotion avec des étapes définies et des approbations manuelles facultatives entre elles.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | `true` / `false` | Commutateur principal pour le pipeline CI/CD. Lorsque défini sur `true`, un déclencheur Cloud Build est créé pour surveiller le dépôt GitHub connecté et compiler/déployer automatiquement l'application lors d'un push de code sur la branche configurée. Nécessite `github_repository_url` et au moins l'un des paramètres `github_token` ou `github_app_installation_id`. Lorsque défini sur `false`, les déploiements doivent être déclenchés manuellement (par exemple en lançant un build depuis la console Cloud Build ou en mettant à jour `application_version`). |
| `github_repository_url` | `""` | URL HTTPS complète | L'URL HTTPS du dépôt GitHub à connecter à Cloud Build. Obligatoire lorsque `enable_cicd_trigger` est défini sur `true`. Format : `https://github.com/ORG/REPO`. Le dépôt doit être accessible à l'aide des identifiants fournis dans `github_token` ou via l'application GitHub spécifiée dans `github_app_installation_id`. |
| `github_token` | `""` | Chaîne PAT GitHub *(sensible)* | Un **Personal Access Token (PAT)** GitHub utilisé pour autoriser la connexion GitHub de Cloud Build. Obligatoire lors du **premier déploiement** lorsque `enable_cicd_trigger` est défini sur `true` — Google Cloud utilise ce token pour établir la connexion. Portées requises : `repo` (accès complet au dépôt) et `admin:repo_hook` (pour créer des webhooks). **Une fois la connexion initiale établie**, le token est stocké dans Secret Manager et réutilisé automatiquement ; vous n'avez pas besoin de le fournir à nouveau lors des déploiements ultérieurs. Pour les dépôts d'organisation, préférez `github_app_installation_id` (authentification par application GitHub) à un PAT pour une meilleure traçabilité et une rotation des clés facilitée. Cette valeur est traitée comme sensible et n'est jamais stockée en clair. |
| `github_app_installation_id` | `""` | Chaîne numérique (par ex. `"12345678"`) | L'ID d'installation de l'**application GitHub Cloud Build**, utilisé lors de l'authentification via une application GitHub au lieu d'un PAT. Lorsqu'il est fourni avec `github_token`, la connexion utilise l'authentification par application GitHub (recommandée pour les dépôts au niveau d'une organisation), le PAT n'étant utilisé que comme identifiant d'autorisation lors de la configuration initiale de la connexion. L'ID d'installation se trouve dans les paramètres de votre organisation GitHub sous **Installed GitHub Apps → Cloud Build → Configure**. L'authentification par application GitHub est préférable aux PAT pour les équipes, car elle lie la connexion à l'application plutôt qu'à un compte utilisateur individuel. |
| `cicd_trigger_config` | `{ branch_pattern = "^main$" }` | Objet | Configuration détaillée pour le déclencheur Cloud Build. Sous-champs : **`branch_pattern`** — une expression régulière correspondant aux branches qui activent le build (par défaut : `"^main$"` ne se déclenche que sur les pushs vers `main` ; utilisez `"^(main\|develop)$"` pour les deux). **`included_files`** — liste de motifs de chemins de fichiers ; le build ne se déclenche que si au moins un fichier correspondant a été modifié (par ex. `["src/**", "Dockerfile"]`). Laissez vide pour déclencher sur toute modification de fichier. **`ignored_files`** — liste de motifs de chemins de fichiers à exclure du déclenchement (par ex. `["**.md", "docs/**"]`). **`trigger_name`** — nom personnalisé pour le déclencheur Cloud Build (généré automatiquement s'il est vide). **`description`** — description affichée dans la console Cloud Build. **`substitutions`** — correspondance de paires `_VARIABLE = "value"` passées en tant que variables de substitution aux étapes de build de Cloud Build (par ex. `{ _ENV = "prod", _REGION = "us-central1" }`). |
| `enable_cloud_deploy` | `false` | `true` / `false` | Fait passer le pipeline CI/CD des **déploiements Cloud Build directs** à un pipeline de livraison progressive géré **Google Cloud Deploy**. Lorsque défini sur `true`, un pipeline de livraison et des cibles Cloud Deploy sont créés sur la base de `cloud_deploy_stages`. Les versions (releases) sont promues à travers les étapes dans l'ordre (par ex. dev → staging → prod), avec des approbations manuelles facultatives avant la promotion. Nécessite également que `enable_cicd_trigger` soit défini sur `true` pour l'exécution automatisée du pipeline. Utilisez ceci pour les environnements de production où vous avez besoin de déploiements multi-environnements contrôlés, audités et non pas directs en production. Chaque étape possède sa propre base de données, ses propres buckets et fichiers, et commence vide : ce que le site contient jusqu'à présent reste là où il est et n'est pas copié. |
| `cicd_enable_cloud_deploy` | `false` | `true` / `false` | Contrôle si le déclencheur Cloud Build crée des **versions Cloud Deploy (releases)** (`true`) ou met à jour directement le service Cloud Run (`false`). Définissez sur `true` pour que le pipeline CI/CD alimente Cloud Deploy au lieu de déployer directement. `enable_cloud_deploy` et `cicd_enable_cloud_deploy` doivent tous deux être définis sur `true` pour que l'ensemble du pipeline automatisé (build → version Cloud Deploy → promotion à travers les étapes) fonctionne de bout en bout. |
| `cloud_deploy_stages` | `[dev, staging, prod]` | Liste d'objets | Liste ordonnée des étapes de promotion pour le pipeline de livraison Cloud Deploy. Chaque étape crée une cible Cloud Deploy et un service Cloud Run associé pour cet environnement. Les étapes sont promues dans l'ordre de la liste. **La première étape reste la première :** une mise à jour qui la supprime, la renomme ou place une autre étape avant elle est refusée, car cela échouerait en cours de route. Les étapes suivantes peuvent être ajoutées et supprimées. Un site installé avec la version 13.21 ou antérieure est protégé dès sa prochaine mise à jour ; ne modifiez pas la première étape lors de cette mise à jour. Sous-champs clés : **`name`** — identifiant de l'étape (par ex. `"dev"`, `"staging"`, `"prod"`) ; utilisé pour nommer la cible et le service Cloud Run. **`target_name`** — remplace le nom de la cible Cloud Deploy (par défaut `PIPELINE-NAME`). **`service_name`** — remplace le nom du service Cloud Run pour cette étape (par défaut `APPLICATION_NAME-STAGE`). **`project_id`** — laisser vide ; une étape située dans un autre projet est refusée. **`region`** — déploie cette étape dans une région différente. **`require_approval`** — lorsque défini sur `true`, une approbation manuelle est requise dans la console Cloud Deploy avant qu'une version puisse être promue vers cette étape. **Fortement recommandé pour `prod`**. **`auto_promote`** — lorsque défini sur `true`, la version est automatiquement promue vers l'étape suivante en cas de déploiement réussi, sans intervention manuelle. |
| `enable_binary_authorization` | `false` | `true` / `false` | Signe l'image de conteneur et permet à Cloud Run de vérifier les images par rapport à la politique de Binary Authorization du projet. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque la politique exige des attestations. La politique appartient à l'ensemble du projet et est définie dans `Services_GCP` (`binauthz_evaluation_mode`). Lorsque défini sur `true`, le sous-module `app_security` crée le trousseau de clés de signature KMS, l'attestateur `pipeline-attestor` et, si le projet n'en a pas encore, la politique. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | `ALWAYS_ALLOW` / `REQUIRE_ATTESTATION` / `ALWAYS_DENY` | Action effectuée par la politique. Utilisé uniquement lorsque `enable_binary_authorization` est défini sur `true`, et uniquement lors de la première configuration de Binary Authorization du projet (tant que l'attestateur `pipeline-attestor` n'existe pas) ; une modification ultérieure ici n'a aucun effet. **`ALWAYS_ALLOW` :** toutes les images s'exécutent. **`REQUIRE_ATTESTATION` :** seules les images signées par l'attestateur de la politique s'exécutent. **`ALWAYS_DENY` :** aucune image ne s'exécute, à l'exception de celles exemptées par la politique. La politique s'applique à l'ensemble du projet, les autres applications sont donc également concernées. La plupart des modules d'application ne transmettent pas ce paramètre, c'est pourquoi `ALWAYS_ALLOW` s'y applique. |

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
- **Les sauvegardes d'une étape** se trouvent dans `stages/<stage>/backups/` du bucket de sauvegardes, et les copies de ses buckets dans `stages/<stage>/files/`. Jusqu'à la version 13.21, elles figuraient parmi celles du site dans `backups/` ; celles-ci y restent. Elles sont conservées aussi longtemps que celles du site (`backup_retention_days`), comptées pour chaque étape. Une archive contient la base de données de l'étape et son dossier sur le disque partagé. Les étapes d'une application sans base de données SQL ne disposent d'aucun backup. Pour en restaurer une dans un nouveau site, copiez les deux dossiers dans son bucket de sauvegardes et indiquez `stages/<stage>/backups/backup-<time>.tar.gz` dans `backup_file`.
  Un nouveau site possède ses propres clés, et toutes ses étapes les utilisent : consultez d'abord la section "Clés après une restauration".
  Le job `SERVICE-db-export` appartient au site principal. Lorsque le site ne comporte que des étapes, il se termine correctement et l'indique.
- **Une étape issue de la version 13.19 ou antérieure** utilisait les buckets du site principal, et dans quelques applications, un conteneur auxiliaire utilisait sa base de données. Avec cette mise à jour, elle obtient ses propres éléments vides. Ceux du site principal restent inchangés.

**Qui peut ouvrir une étape.** OpenTofu crée la première étape et l'ouvre aux visiteurs. Cloud Deploy crée chaque étape ultérieure lorsque vous y promouvez une version, et une étape de post-déploiement du pipeline (`open-to-visitors`) l'ouvre. Si cette étape échoue, le déploiement échoue.

- Aucune étape n'est plus ouverte que le site :

  | Ingress du site | Étapes avant la dernière | Dernière étape |
  |---|---|---|
  | `all` | accessible depuis Internet | accessible depuis Internet |
  | `internal` | interne | interne |
  | `internal-and-cloud-load-balancing` (également avec Cloud Armor ou le CDN) | interne | via l'équilibreur de charge |

- Seule la dernière étape se trouve derrière l'équilibreur de charge. Pour consulter une étape précédente depuis Internet, définissez `open_to_internet = true` sur cette étape dans `cloud_deploy_stages`. Son adresse `run.app` contourne alors **l'équilibreur de charge** : pas de règles Cloud Armor, pas de CDN. Sur un site interne, le plan refuse ce paramètre.
- Avec `enable_iap = true`, seule la première étape fonctionne. Les étapes ultérieures restent fermées tant que vous n'y configurez pas IAP manuellement.
- Les déploiements s'exécutent sous le compte du tenant `clouddeploy-sa-…`, créé par Services GCP. Quiconque crée ou promeut une version a besoin du rôle Service Account User sur celui-ci. Le déclencheur de build dispose de ce rôle ; votre propre compte peut ne pas l'avoir. Dans un projet dépourvu de ce compte, l'étape est omise, les étapes ultérieures restent fermées et le plan émet un avertissement.
- Pour ouvrir manuellement une étape fermée :
  `gcloud run services add-iam-policy-binding SERVICE-STAGE --region=REGION --member=allUsers --role=roles/run.invoker`

**Un site créé avant cette modification** nécessite une mise à jour du site, puis une nouvelle version. Une version conserve le pipeline avec lequel elle a été créée, de sorte que la promotion d'une version plus ancienne laisse l'étape fermée.

**Un site interne ou doté d'un équilibreur de charge créé avant cette modification :** sa première étape était ouverte à Internet. La mise à jour du site la rend immédiatement interne, de sorte que son adresse `run.app` cesse de répondre depuis l'extérieur. Les autres étapes précédant la dernière changent lors de la version suivante.

### Explorer dans GCP — Groupe 7 {#exploring-in-gcp--group-7}

**Google Cloud Console :**
- **Cloud Build triggers :** Accédez à **Cloud Build → Triggers** pour afficher le déclencheur, son dépôt connecté, le modèle de branche et le statut du dernier build.
- **Build history :** Accédez à **Cloud Build → History** pour afficher tous les builds précédents, leur statut, leur durée et leurs logs.
- **GitHub connection :** Accédez à **Cloud Build → Repositories (2nd gen)** pour confirmer que la connexion GitHub est établie et que le dépôt est lié.
- **Cloud Deploy pipelines :** Accédez à **Cloud Deploy → Delivery Pipelines** pour afficher le pipeline, ses étapes, sa release actuelle et l'historique des promotions.
- **Cloud Deploy approvals :** Les approbations en attente apparaissent dans la console Cloud Deploy sous la cible concernée — les approbateurs reçoivent une notification par e-mail.
- **Binary Authorization policy :** Accédez à **Security → Binary Authorization** pour afficher la règle d'application actuelle.

**gcloud CLI :**
```bash
# List Cloud Build triggers
gcloud builds triggers list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,github.name,github.push.branch,disabled)"

# View recent Cloud Build build history
gcloud builds list \
  --project=PROJECT_ID \
  --region=REGION \
  --limit=10 \
  --format="table(id,status,source.repoSource.branchName,createTime,duration)"

# List Cloud Deploy delivery pipelines
gcloud deploy delivery-pipelines list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,description,condition.pipelineReadyCondition.status)"

# List Cloud Deploy releases for a pipeline
gcloud deploy releases list \
  --delivery-pipeline=PIPELINE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,buildArtifacts[0].tag,renderState,createTime)"

# List Cloud Deploy rollouts (promotion history per stage)
gcloud deploy rollouts list \
  --delivery-pipeline=PIPELINE_NAME \
  --release=RELEASE_NAME \
  --region=REGION \
  --format="table(name,targetId,state,deployStartTime)"

# View the Binary Authorization policy
gcloud container binauthz policy export \
  --project=PROJECT_ID
```

---

## Groupe 8 — Stockage et système de fichiers — NFS {#group-8--storage--filesystem--nfs}

> **Choosing a storage model (Groups 8 & 9).** Associez le type de stockage au modèle d'accès. Le **NFS (ce groupe)** fournit un système de fichiers POSIX partagé en lecture-écriture simultanée sur toutes les instances — c'est le bon choix lorsque l'application ou ses sidecars ont besoin d'un véritable système de fichiers partagé montable (fichiers médias importés, répertoire de données de base de données sur un sidecar). Le **stockage objet GCS (Groupe 9)** est destiné aux objets gérés par l'application et accessibles via l'API/SDK — moins cher, évolutif à l'infini, sans montage. **GCS Fuse (Groupe 9)** fait le lien entre les deux : un bucket exposé sous forme de chemin de système de fichiers, adapté aux assets principalement en lecture mais avec des contraintes sémantiques liées au système de fichiers (pas de verrouillage POSIX, latence plus élevée). NFS et GCS Fuse nécessitent tous deux `execution_environment = "gen2"`. Lorsqu'un socle `Services_GCP` est présent, `enable_nfs` découvre automatiquement le Filestore partagé et géré ; de manière autonome, il provisionne une unique VM NFS intégrée (un point de défaillance unique) — préférez le socle pour toute charge de production.

Ces variables configurent le stockage partagé **Network File System (NFS)** pour l'application, adossé à Google Cloud Filestore. Le NFS fournit un système de fichiers partagé conforme à la norme POSIX qui est accessible simultanément par toutes les instances Cloud Run, ce qui le rend adapté aux charges de travail nécessitant un état persistant partagé entre plusieurs instances de conteneurs — telles que les fichiers médias importés par les utilisateurs, les caches partagés ou les données applicatives qui doivent survivre aux redémarrages de conteneurs.

> **Prerequisites :** Les montages de volumes NFS nécessitent que `execution_environment` soit défini sur `gen2`. La version Gen1 ne prend pas en charge les montages NFS.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_nfs` | `true` | `true` / `false` | Lorsque `true`, un volume NFS est monté dans le service Cloud Run au chemin défini par `nfs_mount_path`. Le module utilisera une instance Filestore existante si elle est découverte dans le projet (soit nommée via `nfs_instance_name`, soit découverte automatiquement à partir d'un déploiement `Services GCP`). Une VM GCE NFS intégrée est créée **uniquement lorsqu'aucun déploiement `Services GCP` n'existe du tout dans le projet** — si `Services GCP` est présent mais ne fournit ni sa VM NFS (`create_network_filesystem`) ni de Filestore (`create_filestore_nfs`), le plan échoue avec le message "This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again." au lieu de créer une VM intégrée en conflit ou de déployer sans aucun disque monté. **Le NFS fournit un stockage persistant partagé** — les fichiers écrits par une instance sont immédiatement visibles par toutes les autres instances. C'est essentiel pour les applications qui gèrent des imports de fichiers, une configuration partagée ou toute donnée devant persister au-delà de la durée de vie d'un conteneur unique. Définissez sur `false` si votre application est entièrement sans état (stateless) ou utilise GCS/Cloud SQL pour toute la persistance. **Désactiver cette option sur une application en cours d'exécution** ne supprime pas ses fichiers sur le disque partagé, mais l'application ne les voit plus ; ils restent dans `/share/<service name>`. La suppression du déploiement ne les supprime que tant que le disque partagé est activé. Une fois désactivé, le dossier reste également lors de la suppression du déploiement : supprimez-le manuellement sur le serveur de fichiers par la suite, lorsque plus rien de ce qu'il contient n'est nécessaire. Sur un site existant qui conserve ses fichiers dans un bucket à l'adresse `nfs_mount_path`, cette option ne peut pas être activée : le disque partagé vide les masquerait, le plan s'arrête donc. Définissez-la sur `false` dans ce cas. |
| `nfs_mount_path` | `"/mnt/nfs"` | Filesystem path | Le chemin à l'intérieur du conteneur où le volume NFS est monté. Votre application lit et écrit les fichiers partagés dans ce répertoire. Le chemin ne doit pas entrer en conflit avec un répertoire utilisé par l'image de conteneur elle-même. Choix courants : `/mnt/nfs`, `/data`, `/shared`, `/app/storage`. Utilisé uniquement lorsque `enable_nfs` est `true`. Assurez-vous que votre application est configurée pour lire/écrire à cet emplacement — les fichiers écrits ailleurs dans le système de fichiers du conteneur sont éphémères et perdus lors du redémarrage de l'instance. Sur un site existant, ce chemin ne peut pas être modifié : l'application ne retrouverait plus ses fichiers, le plan s'arrête donc et indique le chemin utilisé par le site. |
| `nfs_volume_name` | `"nfs-data-volume"` | String | Le nom du volume Kubernetes/Cloud Run utilisé pour le montage NFS. Modifiez cette valeur lorsqu'un déploiement nécessite un deuxième partage NFS avec un nom de volume distinct — par exemple, pour séparer un volume média (`nfs-media-volume`) d'un volume de données. Les jobs qui montent ce partage NFS référencent le volume par ce nom dans leur configuration `mount_nfs`. Uniquement pertinent lorsque `enable_nfs` est `true`. |
| `nfs_instance_name` | `""` *(auto-discover)* | String | Le nom d'un serveur NFS (VM GCE) existant spécifique auquel se connecter. Lorsqu'il est défini, le module cible directement cette instance et ignore la découverte automatique. Laissez vide pour permettre au module de découvrir automatiquement une instance NFS gérée par `Services GCP` dans le projet, ou de créer une nouvelle VM NFS intégrée lorsqu'aucun déploiement `Services GCP` n'existe du tout dans le projet. Utilisez cette option lorsque vous disposez de plusieurs serveurs NFS dans le projet et devez contrôler explicitement auquel ce déploiement se connecte, ou lorsque la découverte automatique sélectionnerait la mauvaise instance. |
| `nfs_instance_base_name` | `"app-nfs"` | String | Le nom de base d'une nouvelle VM GCE NFS intégrée créée lorsqu'aucun serveur NFS existant n'est trouvé dans le projet. L'ID de déploiement est ajouté automatiquement pour garantir l'unicité (par ex. `app-nfs-prod`). Modifiez cette valeur uniquement si le nom par défaut entre en conflit avec une ressource existante ou si votre convention de nommage exige un préfixe différent. Uniquement pertinent lorsqu'aucune instance NFS existante n'est découverte et que le module doit en provisionner une. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

### Explorer dans GCP — Groupe 8 {#exploring-in-gcp--group-8}

**Google Cloud Console :**
- **NFS instance (Filestore) :** Si vous utilisez Cloud Filestore, accédez à **Filestore → Instances** pour confirmer que l'instance existe, ainsi que son palier, sa capacité et son adresse IP.
- **NFS instance (GCE VM) :** Si vous utilisez une VM GCE NFS, accédez à **Compute Engine → VM Instances** et filtrez par le nom de l'instance pour confirmer qu'elle est en cours d'exécution.
- **Volume mount on Cloud Run :** Accédez à **Cloud Run → Services → *your service* → Revisions**, sélectionnez la révision la plus récente, puis cliquez sur **Volumes** pour confirmer que le volume NFS est répertorié et monté au chemin attendu.
- **NFS connectivity test :** Vérifiez les logs Cloud Run (**Cloud Run → Services → *your service* → Logs**) pour détecter d'éventuelles erreurs de montage NFS au démarrage du conteneur.

**gcloud CLI :**
```bash
# List Filestore instances in the project
gcloud filestore instances list \
  --project=PROJECT_ID \
  --format="table(name,tier,networks[0].ipAddresses[0],fileShares[0].capacityGb,state)"

# Describe a specific Filestore instance
gcloud filestore instances describe INSTANCE_NAME \
  --zone=ZONE \
  --project=PROJECT_ID

# List GCE VM instances (for inline NFS VMs)
gcloud compute instances list \
  --project=PROJECT_ID \
  --filter="name:nfs" \
  --format="table(name,zone,status,networkInterfaces[0].networkIP)"

# View volume configuration on the Cloud Run service
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.volumes,spec.template.spec.containers[0].volumeMounts)"

# View Cloud Run startup logs to check for NFS mount errors
gcloud logging read \
  "resource.type=cloud_run_revision AND resource.labels.service_name=SERVICE_NAME AND severity>=WARNING" \
  --project=PROJECT_ID \
  --limit=20 \
  --format="table(timestamp,severity,textPayload)"
```

---

## Groupe 9 — Stockage, système de fichiers et registre d'images {#group-9--storage-filesystem--image-registry}

Ces variables configurent **Google Cloud Storage (GCS)** et la gestion du cycle de vie des images **Artifact Registry** pour l'application. GCS propose deux modes d'intégration distincts : le **stockage d'objets** standard (des buckets que l'application lit et écrit via l'API GCS ou des bibliothèques clientes) et les points de montage **GCS Fuse** (des buckets présentés sous forme de chemin de système de fichiers POSIX directement à l'intérieur du conteneur). Une option de chiffrement KMS est disponible pour les buckets nécessitant des clés de chiffrement gérées par le client (CMEK). Les variables de politique de nettoyage Artifact Registry situées à la fin de ce groupe régissent la purge automatique des images pour le référentiel créé de manière intégrée (inline).

> **Prérequis :** Les montages de volumes GCS Fuse nécessitent que `execution_environment` soit défini sur `gen2`.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `create_cloud_storage` | `true` | `true` / `false` | Commutateur principal pour le provisionnement des buckets GCS. Lorsque défini sur `true`, tous les buckets définis dans `storage_buckets` sont créés. À définir sur `false` lorsque les buckets sont gérés en externe, existent déjà, ou lorsque ce déploiement doit partager des buckets provisionnés par un autre module ou déploiement (par exemple, un déploiement `Services GCP` partagé). Lorsque défini sur `false`, la variable `storage_buckets` est ignorée, mais `gcs_volumes` peut toujours référencer des buckets gérés en externe. |
| `storage_buckets` | `[]` | List of objects | Définit les buckets GCS à provisionner pour l'application. Le nom de chaque bucket est automatiquement préfixé par l'ID du projet et le nom de l'application pour garantir son unicité. Utilisé uniquement lorsque `create_cloud_storage` est défini sur `true`. Sous-champs clés par entrée de bucket : **`name_suffix`** — le suffixe ajouté au nom de bucket généré automatiquement (par exemple, `"data"` produit `PROJECT-APPLICATION-data`). **`location`** — l'emplacement GCS du bucket ; il peut s'agir d'une région (`"us-central1"`), d'une double région (`"US-EAST1+US-WEST1"`) ou d'une multirégion (`"US"`, `"EU"`, `"ASIA"`). La multirégion offre une plus haute disponibilité mais à un coût supérieur. **`storage_class`** — `"STANDARD"` (par défaut ; pour les données fréquemment consultées), `"NEARLINE"` (pour les données consultées moins d'une fois par mois), `"COLDLINE"` (consultées moins d'une fois par trimestre), `"ARCHIVE"` (pour les sauvegardes à long terme, rarement consultées). À choisir en fonction de la fréquence d'accès pour optimiser les coûts. **`force_destroy`** — lorsque défini sur `true`, le bucket et tout son contenu sont supprimés lors de la destruction du déploiement (par défaut : `true`). **Définissez sur `false` pour les buckets contenant des données qui doivent être conservées** au-delà du cycle de vie du déploiement. **`versioning_enabled`** — lorsque défini sur `true`, GCS conserve les versions précédentes des objets lors d'une mise à jour ou d'une suppression, permettant la récupération en cas d'écrasement accidentel. Recommandé pour les buckets stockant des données importantes. **`lifecycle_rules`** — liste des règles de cycle de vie des objets (par exemple, supprimer automatiquement les objets de plus de 90 jours, effectuer une transition vers Coldline après 30 jours). **`public_access_prevention`** — `"enforced"` (par défaut ; bloque tout accès public même si des listes ACL sont configurées) ou `"inherited"` (s'en remet à la règle d'organisation). Conservez la valeur `"enforced"` sauf si le bucket doit explicitement servir du contenu public. **`uniform_bucket_level_access`** — lorsque défini sur `true`, désactive les listes ACL par objet et applique un contrôle d'accès basé exclusivement sur IAM. Recommandé pour tous les nouveaux buckets. Avec Cloud Deploy, chaque stage possède ses propres buckets, et une application qui accède à son bucket à l'aide d'une clé de stockage peut utiliser ceux de tous les stages. |
| `gcs_volumes` | `[]` | Liste d'objets | Buckets GCS à monter en tant que **volumes de système de fichiers** à l'intérieur du conteneur à l'aide de GCS Fuse. Cela permet à l'application de lire et d'écrire des objets GCS à l'aide d'opérations d'E/S de fichiers standard (open, read, write, ls) sans utiliser directement l'API GCS. Sous-champs clés : **`name`** — un nom logique pour le volume (référencé dans `mount_gcs_volumes` dans les jobs). **`bucket_name`** — le nom du bucket GCS à monter ; il peut s'agir d'un bucket créé par `storage_buckets` ou de tout bucket existant auquel le compte de service Cloud Run a accès. Laisser vide pour utiliser le bucket au nom automatique. **`mount_path`** — le chemin du système de fichiers à l'intérieur du conteneur où le bucket apparaît (par exemple, `/mnt/gcs`, `/app/uploads`). **`readonly`** — lorsque défini sur `true`, le montage est en lecture seule ; le conteneur ne peut pas écrire dans le bucket via ce montage. **`mount_options`** — options GCS Fuse avancées (par défaut : `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). **Remarque sur les performances :** GCS Fuse a une latence plus élevée qu'un système de fichiers natif et ne convient pas aux charges de travail nécessitant des lectures/écritures aléatoires à faible latence (par exemple, les bases de données). Il est bien adapté à la lecture de fichiers volumineux, à la diffusion de ressources statiques ou à l'écriture de fichiers journaux. |
| `manage_storage_kms_iam` | `false` | `true` / `false` | Chiffre les buckets de stockage de l'application avec une clé Cloud KMS du projet et accorde au compte de stockage de Google `roles/cloudkms.cryptoKeyEncrypterDecrypter` sur celle-ci. Il est désormais sûr de définir cette option sur `true` lors du premier déploiement — le sous-module `app_cmek` du module crée automatiquement le trousseau de clés (keyring) KMS `${project_id}-cmek-keyring` et la clé CryptoKey `storage-key` s'ils n'existent pas déjà avant d'appliquer l'attribution IAM. Si `Services GCP` a été déployé avec `enable_cmek = true`, le même nom de trousseau de clés bien connu est partagé et aucune ressource en double n'est créée. La clé et le droit de l'utiliser sont partagés par toutes les applications du projet. Le droit est donc conservé lorsque vous supprimez une application ou désactivez le paramètre, et les fichiers stockés jusque-là restent chiffrés et lisibles. Jusqu'à la version 13.20, ce droit était retiré : les fichiers chiffrés de chaque application répondaient par `Permission denied on Cloud KMS key`. Solution de contournement : activez le paramètre pour une application et mettez-la à jour. |
| `enable_artifact_registry_cmek` | `false` | `true` / `false` | Lorsque défini sur `true`, crée une clé KMS Artifact Registry dans le trousseau de clés CMEK du projet et accorde à l'identité de service Artifact Registry le rôle `roles/cloudkms.cryptoKeyEncrypterDecrypter`, permettant le chiffrement au repos des images de conteneur avec une clé gérée par le client. Peut être activé en toute sécurité dès le premier déploiement — la clé est créée automatiquement par le module. Fonctionne de concert avec `manage_storage_kms_iam` pour fournir une base de chiffrement CMEK cohérente entre le stockage et le registre d'images. |
| `max_images_to_retain` | `7` | Entier `0`–`100` | Le nombre maximal d'images de conteneur les plus récentes à conserver dans le référentiel Artifact Registry **créé de manière intégrée** pour ce déploiement. Il s'agit d'une politique KEEP qui agit comme un filet de sécurité : elle empêche les politiques DELETE ci-dessous de supprimer les N images les plus récentes, même si elles sont anciennes ou sans tag (untagged). S'applique uniquement au référentiel intégré créé par ce module (pas à un référentiel `Services GCP` partagé) et est délimité aux images de ce déploiement par `package_name_prefix`. À définir sur `0` pour désactiver entièrement la protection de conservation. |
| `delete_untagged_images` | `true` | `true` / `false` | Lorsque défini sur `true`, supprime automatiquement les images de conteneur sans tag (couches de build orphelines et artefacts intermédiaires) du référentiel Artifact Registry créé de manière intégrée. Les images protégées par `max_images_to_retain` ne sont jamais supprimées, quel que soit l'état de leur tag. N'affecte que les images associées au nom d'application de ce déploiement — les autres noms d'images du même référentiel ne sont pas modifiés. Désactivez cette option (`false`) uniquement si votre pipeline de build s'appuie intentionnellement sur des manifestes sans tag comme intermédiaires. |
| `image_retention_days` | `30` | Entier `0`–`3650` | Nombre de jours après lesquels les images de conteneur peuvent être supprimées du référentiel Artifact Registry créé de manière intégrée. Les images comprises dans le décompte `max_images_to_retain` sont toujours conservées, quel que soit leur âge. N'affecte que les images associées au nom d'application de ce déploiement. À définir sur `0` pour désactiver la suppression basée sur l'âge. **Pour les environnements de production**, une valeur de `30` à `90` jours conserve un historique raisonnable pour les retours arrière tout en évitant une croissance illimitée du registre. Doit être comprise entre `0` et `3650` (10 ans). |

**Ce qu'un bucket conserve après une modification ou une suppression.** Chaque bucket d'une application conserve l'ancienne version d'un fichier remplacé ou supprimé pendant 30 jours, et Cloud Storage conserve les objets supprimés ainsi qu'un bucket supprimé pendant 7 jours supplémentaires (suppression différée / soft delete). Le bucket des sauvegardes dispose uniquement de la suppression différée, car le job de sauvegarde supprime lui-même les anciennes sauvegardes. Cela consomme du stockage pour ce qui a été remplacé ou supprimé pendant cette période ; une application qui réécrit souvent de gros fichiers paie davantage. Pour lire une ancienne version : `gcloud storage ls --all-versions gs://BUCKET/PATH`, puis `gcloud storage cp "gs://BUCKET/PATH#GENERATION" .`. Pour restaurer un bucket supprimé dans la semaine, avec ses fichiers :

```bash
gcloud storage ls --soft-deleted --buckets          # the names
curl -s -H "Authorization: Bearer $(gcloud auth print-access-token)" \
  "https://storage.googleapis.com/storage/v1/b?project=PROJECT_ID&softDeleted=true&fields=items(name,generation)"
gcloud storage restore "gs://BUCKET#GENERATION"     # the bucket, empty at first
gcloud storage restore "gs://BUCKET/**"             # its files
```

La destruction du déploiement supprime toujours ses buckets ; cette semaine constitue le seul moyen de les récupérer. Les fichiers d'un déploiement supprimé sont facturés pendant ces 7 jours supplémentaires. Un nouveau déploiement portant le même nom crée de nouveaux buckets vides ; restaurez les anciens au préalable ou copiez-en les fichiers au préalable.

### Explorer dans GCP — Groupe 9 {#exploring-in-gcp--group-9}

**Google Cloud Console :**
- **Buckets GCS :** Accédez à **Cloud Storage → Buckets** pour vérifier que les buckets sont créés avec les noms, emplacements et classes de stockage attendus. Cliquez sur un bucket pour afficher sa configuration, y compris le versioning, les règles de cycle de vie et les paramètres d'accès.
- **Prévention de l'accès public :** Dans les détails du bucket, l'onglet **Permissions** indique si la prévention de l'accès public est activée.
- **Points de montage GCS Fuse :** Accédez à **Cloud Run → Services → *votre service* → Révisions** (Revisions), sélectionnez la dernière révision et cliquez sur **Volumes** pour vérifier que les volumes GCS sont montés aux chemins attendus.
- **Chiffrement KMS :** Dans les détails du bucket, l'onglet **Configuration** indique le type de chiffrement et la clé si le chiffrement géré par le client est activé.
- **Politiques de nettoyage d'Artifact Registry :** Accédez à **Artifact Registry → Repositories → *votre référentiel* → Cleanup Policies** pour vérifier que les politiques KEEP et DELETE sont configurées correctement pour ce déploiement.

**gcloud CLI :**
```bash
# List all GCS buckets in the project
gcloud storage buckets list \
  --project=PROJECT_ID \
  --format="table(name,location,storageClass,iamConfiguration.publicAccessPrevention)"

# Describe a specific bucket (versioning, lifecycle, encryption)
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="yaml(versioning,lifecycle,encryption,iamConfiguration)"

# View GCS volume mounts on the Cloud Run service
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.volumes,spec.template.spec.containers[0].volumeMounts)"

# List objects in a bucket (validate application is writing correctly)
gcloud storage ls gs://BUCKET_NAME/ --recursive

# Check IAM policy on a KMS key
gcloud kms keys get-iam-policy KEY_NAME \
  --keyring=KEYRING_NAME \
  --location=LOCATION \
  --project=PROJECT_ID \
  --format="table(bindings.role,bindings.members)"

# View Artifact Registry cleanup policies for the inline repository
gcloud artifacts repositories describe REPO_NAME \
  --location=REGION \
  --project=PROJECT_ID \
  --format="yaml(cleanupPolicies)"

# List container images to confirm cleanup is working (count should stay <= max_images_to_retain after builds)
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --include-tags \
  --format="table(image,tags,createTime,updateTime)"
```

---

## Groupe 10 — Cache Redis {#group-10--redis-cache}

Ces variables configurent la connectivité Redis pour l'application. Plutôt que de provisionner directement une instance Redis, le module injecte les détails de connexion Redis sous forme de variables d'environnement (`REDIS_HOST`, `REDIS_PORT` et éventuellement `REDIS_AUTH`) dans le conteneur Cloud Run. L'application est chargée de lire ces variables et d'établir la connexion. Cette conception permet au module de se connecter à n'importe quel service compatible Redis — Google Cloud Memorystore, une VM Redis auto-hébergée ou un fournisseur Redis tiers.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_redis` | `true` | `true` / `false` | Lorsque `true`, les variables d'environnement `REDIS_HOST` et `REDIS_PORT` sont injectées dans le conteneur Cloud Run. L'application doit être configurée pour utiliser ces variables pour sa connexion Redis. Lorsque `false`, aucune variable d'environnement Redis n'est injectée et l'application doit gérer sa propre configuration de cache de manière indépendante. **Si `enable_redis` est `true` et que `redis_host` est laissé vide**, le module utilise par défaut l'adresse IP du serveur NFS comme hôte Redis — ceci est utile dans les déploiements où un service compatible Redis s'exécute sur la même VM que le serveur NFS (un modèle courant dans les environnements `Services GCP` partagés). |
| `redis_host` | `""` *(par défaut, l'adresse IP du serveur NFS)* | Adresse IP ou nom d'hôte | Le nom d'hôte ou l'adresse IP du serveur Redis, injecté en tant que variable d'environnement `REDIS_HOST`. Utilisé uniquement lorsque `enable_redis` est `true`. **Laissez vide** pour revenir à l'adresse IP du serveur NFS (adapté aux environnements partagés à une seule VM). **Définissez explicitement** lors de la connexion à une instance Redis dédiée telle que : Google Cloud Memorystore pour Redis (utilisez l'adresse IP privée de l'instance — trouvez-la dans **Memorystore → Redis → *instance* → Primary endpoint**), une VM GCE Redis ou un fournisseur Redis externe. Le service Cloud Run communique avec cet hôte sur le réseau VPC — assurez-vous que l'instance est joignable depuis le VPC de Cloud Run à l'aide de `vpc_egress_setting` et que les règles de pare-feu autorisent le trafic sur `redis_port`. |
| `redis_port` | `"6379"` | Numéro de port sous forme de chaîne de caractères | Le port TCP du serveur Redis, injecté en tant que variable d'environnement `REDIS_PORT`. La valeur par défaut `6379` est le port Redis standard et convient à la plupart des déploiements, y compris Cloud Memorystore. Ne le modifiez que si votre instance Redis est configurée pour écouter sur un port non standard. Utilisé uniquement lorsque `enable_redis` est `true`. |
| `redis_auth` | `""` *(aucune authentification)* | Chaîne de mot de passe *(sensible)* | Le mot de passe d'authentification pour le serveur Redis. Lorsqu'il est défini, cette valeur est stockée dans Secret Manager et injectée de manière sécurisée dans le conteneur — elle n'est jamais stockée en texte clair. Laissez vide si l'instance Redis ne nécessite pas d'authentification (acceptable pour les environnements de développement ou les instances accessibles uniquement au sein d'un VPC privé). **Pour les déploiements de production utilisant Cloud Memorystore avec l'authentification (AUTH) activée**, définissez cette valeur sur la chaîne d'authentification de l'instance (trouvée dans **Memorystore → Redis → *instance* → AUTH string**). Pour un Redis auto-hébergé, définissez cette valeur sur celle configurée dans la directive `requirepass`. L'activation de l'authentification est fortement recommandée pour toute instance Redis accessible sur un réseau, même privé, car elle offre une défense en profondeur. |

**Le Redis partagé du tenant et son mot de passe.** Lorsque `redis_host` et `redis_auth` sont tous les deux vides, l'application utilise le Redis situé sur le serveur de fichiers du tenant. `Services_GCP` conserve un mot de passe pour ce Redis dans Secret Manager (`redis-on-nfs-auth-<tenant prefix>`). Lorsque ce secret existe, le déploiement obtient :

| Nom | Type | Valeur |
|---|---|---|
| `REDIS_URL` | référence de secret | `redis://default:<password>@<host>:<port>/<own database>`, conservé dans le propre secret `secret-<service>-redis-url` du déploiement |
| `RAD_REDIS_PASSWORD` | référence de secret | le mot de passe seul (le secret du tenant) |
| `RAD_REDIS_USERNAME` | en clair | `default` |
| `RAD_REDIS_AUTH_REQUIRED` | en clair | `true` dès que le serveur demande le mot de passe, sinon `false` |

Le mot de passe ne figure pas dans l'état Terraform du déploiement, ni dans un plan, ni dans les paramètres d'une révision ou d'un pod : une commande locale lit le secret du tenant et écrit le secret d'adresse du déploiement. Le nom d'utilisateur `default` est toujours envoyé, car un Redis sans mot de passe accepte `default` avec n'importe quel mot de passe, et refuse un mot de passe qui arrive sans nom. Ainsi, le même déploiement fonctionne avant et après que le serveur ne commence à demander le mot de passe.

**Lorsque le déploiement est supprimé, ses propres bases de données Redis sont vidées.** L'action de suppression (destroy) effectue cette opération en dernier, une fois que l'application a disparu, et uniquement pour le bloc de dix bases de données qui appartient à ce déploiement (et à chacune de ses étapes Cloud Deploy). Deux déploiements peuvent obtenir le même bloc, c'est pourquoi la suppression s'assure d'abord que personne d'autre ne l'utilise : aucun autre service Cloud Run ou workload GKE du projet, et aucune connexion ouverte. Si quelqu'un l'utilise, ou si cela ne peut pas être déterminé, les clés sont conservées et le journal de suppression indique pourquoi. Il ne vide jamais les bases de données 0 à 9, un Redis fourni avec `redis_host`, ni quoi que ce soit lors d'une mise à jour, et il n'interrompt jamais une suppression. Avec `enable_db_cleanup = false`, les bases de données sont conservées, tout comme la base de données de l'application.

Ce que le mot de passe **ne** fournit **pas** : les déploiements d'un même tenant le partagent, il ne constitue donc pas une barrière entre eux ; la connexion n'est pas chiffrée ; et le mot de passe n'est pas renouvelé. Si le secret du tenant est modifié manuellement, un apply ne renouvelle pas le secret d'adresse d'un déploiement : supprimez `secret-<service>-redis-url` (ou marquez `null_resource.redis_url_version` comme corrompu/taint) et relancez apply.

### Explorer dans GCP — Groupe 10 {#exploring-in-gcp--group-10}

**Google Cloud Console :**
- **Instance Memorystore Redis :** Accédez à **Memorystore → Redis** pour vérifier que l'instance existe, ainsi que son adresse IP, son port et son état d'authentification (AUTH).
- **Variables d'environnement Redis sur Cloud Run :** Accédez à **Cloud Run → Services → *votre service* → Révisions** (Revisions), sélectionnez la dernière révision, cliquez sur **Conteneur(s)** (Container(s)) et consultez la section **Variables d'environnement** (Environment variables) pour vérifier que `REDIS_HOST` et `REDIS_PORT` sont présentes.
- **Connectivité VPC :** Accédez à **VPC Network → Pare-feu** (Firewall) et vérifiez qu'une règle autorise le trafic TCP de la plage VPC du service Cloud Run vers l'adresse IP de l'instance Redis sur le port configuré.

**gcloud CLI :**
```bash
# List Cloud Memorystore Redis instances
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,tier,memorySizeGb,state,authEnabled)"

# Describe a specific Memorystore instance (includes IP and AUTH info)
gcloud redis instances describe INSTANCE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="yaml(host,port,authEnabled,transitEncryptionMode,state)"

# Confirm REDIS_HOST and REDIS_PORT are set on the Cloud Run revision
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A2 "REDIS"

# Test Redis connectivity from a VM inside the VPC ("NOAUTH" also means it is reachable)
# redis-cli -h REDIS_HOST -p REDIS_PORT ping
```

---

## Groupe 11 — Backend de base de données {#group-11--database-backend}

> **Choisir le backend de base de données.** Décidez d'abord *si* vous en avez besoin : `database_type = "NONE"` ignore tout provisionnement de base de données (et désactive les fonctionnalités dépendantes — importation de sauvegarde, SQL personnalisé, rotation automatique, le volume Cloud SQL —, chacune étant rejetée au moment du plan si elle est laissée activée avec `NONE`). Si vous avez besoin d'une base de données, choisissez le moteur requis par votre application (`POSTGRES`/`MYSQL`, ou une variante avec version épinglée comme `POSTGRES_15`). **Épinglez la version pour la production** — `database_type` est effectivement immuable : la modifier après le premier déploiement *remplace l'instance Cloud SQL et détruit ses données*. L'emplacement de l'instance est automatique : avec un socle `Services_GCP`, le module crée uniquement une base de données et un utilisateur dans l'instance partagée (aucun coût d'instance par déploiement) ; en mode autonome, il provisionne une instance dédiée. Les options de famille de moteurs (`enable_postgres_extensions`, `enable_mysql_plugins`) doivent correspondre au moteur choisi ; toute inéquation est détectée au moment du plan.

Ces variables configurent le backend de base de données Cloud SQL pour l'application. Le module prend en charge PostgreSQL, MySQL et SQL Server. Il peut provisionner automatiquement une nouvelle instance Cloud SQL, se connecter à une instance existante ou ignorer entièrement le provisionnement de la base de données. Les identifiants de la base de données sont générés de manière sécurisée et injectés dans l'application via Secret Manager — l'application reçoit `DB_HOST`, `DB_NAME`, `DB_USER` et `DB_PASSWORD` en tant que variables d'environnement.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | Voir les options ci-dessous | Le moteur de base de données Cloud SQL à provisionner. Utilisez `"NONE"` pour ignorer complètement le provisionnement de la base de données (pour les applications sans état ou utilisant une base de données externe). Les **alias génériques** (`POSTGRES`, `MYSQL`) déclenchent le déploiement de la dernière version prise en charge gérée par Cloud SQL. Les **valeurs avec version épinglée** déploient une version spécifique du moteur et sont recommandées pour les environnements de production où la cohérence des versions entre les déploiements importe. Options prises en charge : `NONE` — pas de base de données ; `POSTGRES` / `POSTGRESQL` / `POSTGRES_15` / `POSTGRES_14` / `POSTGRES_13` / `POSTGRES_12` / `POSTGRES_11` / `POSTGRES_10` / `POSTGRES_9_6` ; `MYSQL` / `MYSQL_8_0` / `MYSQL_5_7` / `MYSQL_5_6` ; `SQLSERVER` / `SQLSERVER_2019_ENTERPRISE` / `SQLSERVER_2019_STANDARD` / `SQLSERVER_2017_ENTERPRISE` / `SQLSERVER_2017_STANDARD`. **Remarque :** modifier `database_type` après le déploiement initial tentera de remplacer l'instance Cloud SQL, ce qui entraînera une perte de données à moins qu'une sauvegarde ne soit restaurée au préalable. |
| `sql_instance_name` | `""` *(auto-découverte)* | Chaîne (String) | Le nom d'une instance Cloud SQL existante spécifique à laquelle se connecter. Lorsqu'elle est définie, le module utilise directement cette instance et ignore l'auto-découverte ainsi que la création d'instance. Laissez vide pour permettre au module de découvrir automatiquement une instance gérée par `Services GCP` dans le projet, ou d'en créer une nouvelle si aucune n'est trouvée. Utilisez cette option lorsque vous possédez plusieurs instances Cloud SQL dans le projet et devez en cibler une explicitement, ou lorsque vous réutilisez une instance partagée entre plusieurs déploiements d'applications. L'instance nommée doit déjà exister et disposer d'un `database_type` compatible. |
| `sql_instance_base_name` | `"app-sql"` | Chaîne (String) | Le nom de base d'une nouvelle instance Cloud SQL créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté automatiquement pour garantir l'unicité (par ex. `app-sql-prod`). Ne modifiez ceci que si le nom par défaut entre en conflit avec une ressource existante ou si votre convention de nommage exige un préfixe différent. Uniquement pertinent lorsque `sql_instance_name` est vide et qu'aucune instance existante n'est auto-découverte. |
| `application_database_name` | `"crappdb"` | `[a-z][a-z0-9_]{0,62}` (1 à 63 caractères) | Le nom de la base de données créée au sein de l'instance Cloud SQL. Injecté dans le conteneur de l'application en tant que variable d'environnement `DB_NAME`. Doit commencer par une lettre minuscule et contenir uniquement des lettres minuscules, des chiffres et des underscores. Choisissez un nom qui reflète l'application et l'environnement, par ex. `crm_prod`, `payments_staging`. Utilisé uniquement lorsque `database_type` n'est pas `NONE`. **Ne pas modifier après le déploiement initial** — renommer la base de données nécessite une migration manuelle des données. |
| `application_database_user` | `"crappuser"` | `[a-z][a-z0-9_]{0,31}` (1 à 32 caractères) | Le nom d'utilisateur de la base de données créé pour l'application. Injecté dans le conteneur de l'application en tant que variable d'environnement `DB_USER`. Doit commencer par une lettre minuscule et contenir uniquement des lettres minuscules, des chiffres et des underscores. Utilisez un nom explicite tel que `crm_svc` ou `app_user`. Le mot de passe correspondant est généré automatiquement, stocké dans Secret Manager et injecté sous la forme `DB_PASSWORD`. Utilisé uniquement lorsque `database_type` n'est pas `NONE`. |
| `db_password_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel le secret du mot de passe de la base de données est également exposé aux côtés du standard `DB_PASSWORD`. Destiné aux modules wrappers enveloppant des applications qui attendent un nom de variable de mot de passe non standard (par ex. WordPress requiert `WORDPRESS_DB_PASSWORD`). Laissez vide pour injecter le mot de passe uniquement sous la forme `DB_PASSWORD`. Lorsqu'il est défini, `DB_PASSWORD` et la variable nommée pointent tous deux vers la même version de secret Secret Manager — modifier cette valeur sur un déploiement existant n'affecte pas le mot de passe de la base de données lui-même. |
| `database_password_length` | `32` | Entier `16`–`64` | La longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Des mots de passe plus longs offrent une entropie nettement supérieure et sont plus difficiles à compromettre par force brute. **Minimum recommandé pour la production : `32`**. Le mot de passe est généré une seule fois lors du premier déploiement, stocké dans Secret Manager et soumis à une rotation automatique si `enable_auto_password_rotation` est activé. La modification de cette valeur lors d'un déploiement ultérieur génère un nouveau mot de passe uniquement si une rotation est déclenchée — cela ne modifie pas rétroactivement la longueur du mot de passe existant. |
| `enable_postgres_extensions` | `false` | `true` / `false` | Lorsque `true`, active l'installation d'extensions PostgreSQL dans la base de données de l'application après le provisionnement. S'applique uniquement lorsque `database_type` est une variante PostgreSQL. Définissez sur `false` si aucune extension n'est requise ou si les extensions sont gérées par l'application au démarrage. |
| `postgres_extensions` | `[]` | Liste de chaînes de noms d'extensions | Les extensions PostgreSQL à installer dans la base de données de l'application. Nécessite `enable_postgres_extensions = true` et un `database_type` PostgreSQL. Extensions courantes : `postgis` (données géospatiales), `uuid-ossp` (génération d'UUID), `pg_trgm` (recherche textuelle par trigrammes), `pgcrypto` (fonctions cryptographiques), `hstore` (stockage clé-valeur), `pg_stat_statements` (suivi des performances des requêtes). Assurez-vous que l'extension est prise en charge par la version de Cloud SQL PostgreSQL utilisée. |
| `enable_mysql_plugins` | `false` | `true` / `false` | Lorsque `true`, active l'installation de plugins MySQL dans la base de données de l'application après le provisionnement. S'applique uniquement lorsque `database_type` est une variante MySQL. Définissez sur `false` si aucun plugin n'est requis ou si les plugins sont gérés par l'application au démarrage. |
| `mysql_plugins` | `[]` | Liste de chaînes de noms de plugins | Les plugins MySQL à installer dans la base de données de l'application. Nécessite `enable_mysql_plugins = true` et un `database_type` MySQL. Plugins courants : `audit_log` (journalisation d'audit pour la conformité), `validate_password` (application de la robustesse des mots de passe). Vérifiez la disponibilité du plugin pour votre version spécifique de MySQL dans Cloud SQL avant de l'activer. |
| `enable_auto_password_rotation` | `false` | `true` / `false` | Lorsque `true`, déploie un mécanisme automatisé de rotation des mots de passe consistant en un job de rotation Cloud Run et un déclencheur Eventarc qui s'active lorsque Secret Manager publie une notification de rotation. Le job de rotation génère un nouveau mot de passe de base de données, met à jour à la fois l'utilisateur Cloud SQL et le secret Secret Manager, puis redémarre le service Cloud Run pour qu'il prenne en compte les nouveaux identifiants. La fréquence de rotation est régie par `secret_rotation_period` (Groupe 4). **Recommandé pour les environnements de production** afin de limiter le rayon d'impact en cas de fuite d'un identifiant de base de données. S'applique uniquement lorsque `database_type` n'est pas `NONE`. |
| `rotation_propagation_delay_sec` | `90` | Entier (secondes) | Le nombre de secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer le service Cloud Run. Ce délai permet à la réplication globale de Secret Manager de se terminer afin que la nouvelle version du secret soit disponible dans toutes les régions avant que les instances ne tentent de la lire. **Augmentez cette valeur** (par ex. à `120`) dans les déploiements multi-régions ou si vous observez des échecs de rotation où les instances démarrent avec les nouveaux identifiants avant que le secret n'ait été entièrement propagé. Utilisé uniquement lorsque `enable_auto_password_rotation` est `true`. |
| `db_host_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel l'hôte de la base de données est également exposé aux côtés du standard `DB_HOST`. Destiné aux modules wrappers enveloppant des applications qui attendent un nom de variable d'hôte non standard (par ex. `NC_DB_HOST` de Nextcloud). Laissez vide pour injecter l'hôte uniquement sous la forme `DB_HOST`. |
| `db_user_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel l'utilisateur de la base de données est également exposé aux côtés du standard `DB_USER`. Laissez vide pour injecter l'utilisateur uniquement sous la forme `DB_USER`. |
| `db_name_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel le nom de la base de données est également exposé aux côtés du standard `DB_NAME`. Laissez vide pour injecter le nom uniquement sous la forme `DB_NAME`. |
| `db_port_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel le port de la base de données est également exposé aux côtés du standard `DB_PORT`. Laissez vide pour injecter le port uniquement sous la forme `DB_PORT`. |
| `service_url_env_var_name` | `""` *(désactivé)* | Nom de variable d'environnement (chaîne) | Un nom de variable d'environnement supplémentaire sous lequel l'URL du service Cloud Run est également exposée aux côtés du standard `CLOUDRUN_SERVICE_URL`. Utile pour les applications qui construisent des URL absolues à partir d'une variable spécifique (par ex. `NC_PUBLIC_URL`, `URL` d'Outline). Laissez vide pour injecter l'URL uniquement sous la forme `CLOUDRUN_SERVICE_URL`. |

### Explorer dans GCP — Groupe 11 {#exploring-in-gcp--group-11}

**Google Cloud Console :**
- **Instance Cloud SQL :** Accédez à **SQL** pour confirmer l'existence de l'instance, son moteur de base de données, sa version, sa région et son nom de connexion.
- **Bases de données et utilisateurs :** Cliquez sur l'instance, puis sélectionnez les onglets **Databases** (Bases de données) et **Users** (Utilisateurs) pour confirmer que la base de données et l'utilisateur de l'application ont été créés.
- **Identifiants de base de données dans Secret Manager :** Accédez à **Security → Secret Manager** (Sécurité → Secret Manager) et filtrez par le nom de l'application pour trouver le secret `DB_PASSWORD`. Affichez ses versions et son calendrier de rotation.
- **Job de rotation des mots de passe :** Accédez à **Cloud Run → Jobs** et recherchez un job de rotation portant le nom de l'application. Accédez à **Eventarc → Triggers** (Triggers) pour confirmer que le déclencheur de rotation est configuré.
- **Variables d'environnement de base de données sur Cloud Run :** Accédez à **Cloud Run → Services → *your service* → Revisions → Container(s)** (Cloud Run → Services → *votre service* → Révisions → Conteneur(s)) et confirmez que `DB_HOST`, `DB_NAME`, `DB_USER` apparaissent en tant que variables d'environnement en texte clair et que `DB_PASSWORD` apparaît en tant que référence de secret.

**gcloud CLI :**
```bash
# List Cloud SQL instances in the project
gcloud sql instances list \
  --project=PROJECT_ID \
  --format="table(name,databaseVersion,region,settings.tier,state)"

# Describe a specific Cloud SQL instance (connection name, IP, flags)
gcloud sql instances describe INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="yaml(connectionName,ipAddresses,databaseVersion,settings)"

# List databases on a Cloud SQL instance
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,charset,collation)"

# List users on a Cloud SQL instance
gcloud sql users list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,host,type)"

# List Secret Manager secrets related to the database
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name:db" \
  --format="table(name,createTime)"

# List Eventarc triggers (password rotation trigger)
gcloud eventarc triggers list \
  --location=REGION \
  --project=PROJECT_ID \
  --format="table(name,eventFilters,destination.cloudRun.service)"
```

---

## Groupe 12 — Sauvegarde et maintenance {#group-12--backup--maintenance}

Ces variables configurent la planification des sauvegardes automatiques de base de données et l'importation de sauvegarde ponctuelle. Le module provisionne un job Cloud Run pour effectuer des dumps de base de données, un déclencheur Cloud Scheduler pour l'exécuter selon un calendrier défini et un bucket GCS pour stocker les fichiers de sauvegarde résultants. Un mécanisme d'importation ponctuelle distinct permet de restaurer une sauvegarde existante dans la base de données lors du déploiement — ce qui est utile pour initialiser un nouvel environnement avec des données de production.

> **Remarque :** Les opérations de sauvegarde et d'importation s'appliquent uniquement lorsque `database_type` n'est pas `NONE`.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Expression cron Unix (UTC) | Le calendrier cron qui contrôle l'exécution du job de sauvegarde automatique de la base de données. Toutes les heures sont en **UTC**. Le job de sauvegarde effectue un dump de la base de données et écrit la sortie dans le bucket de sauvegarde GCS du module. Exemples de plannings courants : `"0 2 * * *"` — tous les jours à 02:00 UTC ; `"0 */6 * * *"` — toutes les 6 heures ; `"0 2 * * 0"` — chaque semaine le dimanche à 02:00 UTC ; `"0 2 1 * *"` — chaque mois le 1er à 02:00 UTC. **Choisissez un planning qui correspond à votre objectif de point de récupération (RPO)** — par exemple, une sauvegarde quotidienne signifie que vous pouvez perdre jusqu'à 24 heures de données dans le pire des cas. Pour les bases de données de production critiques, envisagez un planning horaire ou toutes les 6 heures. Planifiez la sauvegarde pendant les périodes de faible trafic afin de minimiser l'impact sur les performances de la base de données. |
| `backup_retention_days` | `7` | Entier positif | Le nombre de jours pendant lesquels les fichiers de sauvegarde sont conservés dans le bucket de sauvegarde GCS avant que le prochain job de sauvegarde ne les supprime. Définir une période de rétention plus longue augmente les coûts de stockage mais offre une fenêtre de récupération plus large. **Conseils par environnement :** développement — `7` jours suffisent généralement ; staging — `14` à `30` jours ; production — `30` à `90` jours ou plus selon les exigences de conformité. Certains cadres réglementaires (par ex. PCI-DSS, HIPAA) imposent des périodes minimales de rétention des sauvegardes — vérifiez vos exigences avant de réduire cette valeur. |
| `backup_include_buckets` | `true` | `true` / `false` | Sauvegarde également les fichiers que l'application conserve dans ses buckets Cloud Storage : une copie dans `files/` du bucket de sauvegardes, maintenue à jour par chaque sauvegarde et recopiée par une restauration dans un bucket vide. Double approximativement le coût de stockage de ces fichiers. |
| `enable_backup_import` | `false` | `true` / `false` | Lorsque `true`, un job d'importation de base de données ponctuel est exécuté lors du déploiement, restaurant le fichier de sauvegarde spécifié par `backup_file` à partir de la source définie par `backup_source`. Cette fonction est conçue pour **initialiser un nouvel environnement** avec des données provenant d'une sauvegarde existante — par exemple, peupler un environnement de staging avec une copie des données de production, ou restaurer une base de données après un nouveau déploiement. **Configurez `backup_source`, `backup_file` et `backup_format` avant l'activation.** Le job d'importation s'exécute après le provisionnement de la base de données. **PostgreSQL :** une sauvegarde n'est restaurée que dans une base de données vide ; si des tables existent déjà, le job s'arrête sans rien modifier et l'indique. Le bucket de sauvegardes est créé par le module, effectuez donc la restauration en deux étapes : déployez sous un nouveau `application_name` avec `deploy_application = false`, copiez la sauvegarde dans le nouveau bucket de sauvegardes, puis définissez `enable_backup_import = true`, `deploy_application = true` et, pour une archive créée par le job de sauvegarde de ce module, `backup_format = "auto"`. **MySQL :** un fichier `mysqldump` remplace les tables qu'il contient, de sorte que les données actuelles qu'elles renferment sont perdues. Les paramètres du serveur et l'ancien nom d'utilisateur de la base de données (`DEFINER`) présents dans le fichier sont ignorés. Un dump avec des déclencheurs ou des fonctions stockées nécessite également le paramètre Cloud SQL `log_bin_trust_function_creators`. |
| `backup_source` | `"gcs"` | `gcs` / `gdrive` | La source à partir de laquelle le fichier de sauvegarde est récupéré pour l'importation. **`gcs`** : récupère le fichier de sauvegarde du bucket de sauvegarde GCS provisionné par le module. Le fichier doit être importé dans le bucket avant le déploiement. **`gdrive`** : récupère le fichier de sauvegarde à partir d'un emplacement Google Drive. Utile lorsque les fichiers de sauvegarde sont stockés dans un Google Drive partagé plutôt que sur GCS. Utilisé uniquement lorsque `enable_backup_import` est `true`. |
| `backup_file` | `"backup.sql"` | Chaîne de nom de fichier | Le nom du fichier de sauvegarde à importer dans la base de données. Le fichier doit exister au niveau de la source configurée (`backup_source`) avant le début du déploiement. Pour GCS, le fichier doit être présent dans le bucket de sauvegarde du module. Exemples : `"backup.sql"`, `"2024-01-15-dump.sql.gz"`, `"production-snapshot.tar"`. Utilisé uniquement lorsque `enable_backup_import` est `true`. Assurez-vous que le nom du fichier correspond exactement au fichier présent dans la source, y compris son extension — une non-correspondance entraînera l'échec du job d'importation. |
| `backup_format` | `"sql"` | `sql` / `tar` / `gz` / `tgz` / `tar.gz` / `zip` / `auto` | Le format du fichier de sauvegarde à importer. Doit correspondre au format réel de `backup_file`. **`sql`** : dump SQL en texte clair (par ex. sortie `pg_dump` ou `mysqldump`). **`gz`** : dump SQL compressé au format gzip. **`tar`** / **`tgz`** / **`tar.gz`** : archive tar (éventuellement compressée). **`zip`** : archive ZIP. **`auto`** : le job d'importation tente de détecter automatiquement le format à partir de l'extension de fichier — à utiliser lorsque le format peut varier entre les exécutions, mais des valeurs explicites sont préférées pour des raisons de fiabilité. Avec `sql`, un fichier du bucket dont le nom se termine par `.tar.gz`, `.tgz`, `.tar` ou `.zip` est tout de même lu comme l'archive qu'il est. Jusqu'à la version 13.16, ce n'est pas le cas : la restauration d'une sauvegarde de ce module s'arrête alors avec une erreur de base de données à moins que vous ne définissiez `auto`, ce qui est correct dans toutes les versions. Utilisé uniquement lorsque `enable_backup_import` est `true`. |

**Les fichiers des buckets font partie de la sauvegarde (`backup_include_buckets`, activé par défaut).** Après la sauvegarde de la base de données, le job copie les fichiers que l'application conserve dans ses buckets dans le dossier `files/<bucket>/` du bucket de sauvegardes, de bucket à bucket. Il s'agit d'une copie unique maintenue à jour, et non d'une copie par sauvegarde : un fichier modifié dans l'application est modifié à cet endroit lors de la sauvegarde suivante, et un fichier supprimé dans l'application y reste. Le job indique `files copied: x of y` pour chaque bucket. Si la copie ne se termine pas, la sauvegarde de la base de données reste complète et la sauvegarde suivante se poursuit avec la copie.

- **Coût :** les fichiers sont stockés deux fois. Définissez `backup_include_buckets = false` si les buckets sont volumineux et que vous les protégez d'une autre manière.
- **Secrets :** tout ce qu'une application conserve dans son bucket se retrouve également dans le bucket de sauvegardes, par exemple la clé de signature de Dify (`privkeys/`). Accordez l'accès au bucket de sauvegardes avec autant de soin qu'à celui propre à l'application.
- **Restauration dans un nouveau site :** copiez le dossier `files/` dans le bucket de sauvegardes du nouveau site avec le fichier de sauvegarde (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`). La restauration recopie les fichiers uniquement dans un bucket qui est vide, et l'indique dans le cas contraire ; effectuez la restauration avant que l'application ne soit déployée (`deploy_application = false`), comme pour la base de données.
- La copie date de la dernière sauvegarde qui l'a terminée, et non du fichier de sauvegarde que vous restaurez.

**Le mot de passe de la base de données ne figure pas dans la sauvegarde.** De nombreuses applications l'écrivent dans un fichier de configuration sur le disque partagé ou sur leur propre disque. Un tel fichier est inclus dans l'archive avec `NOT-IN-THE-BACKUP` à la place du mot de passe ; le propre fichier de l'application n'est pas modifié, et le journal du job nomme chaque fichier. Une restauration sur un nouveau site ne nécessite rien de plus : ce site possède son propre mot de passe, que l'application prend en charge dès son démarrage. Lors d'une restauration sur un site déjà en cours d'exécution (MySQL uniquement ; PostgreSQL nécessite une base de données vide), le job de restauration insère le mot de passe propre au site dans ces fichiers et nomme chacun d'eux. Il laisse un fichier tel quel, et l'indique, lorsque le fichier désigne un autre utilisateur de base de données (sauvegarde d'un autre site) ou lorsque le mot de passe contient un caractère spécial. **Redémarrez ensuite le site une seule fois** (`gcloud run services update <service> --region=<region> --update-labels=restarted=$(date +%s)`) : jusque-là, il répond par des erreurs de base de données. Si vous copiez manuellement un fichier de configuration hors d'une archive, insérez-y le mot de passe actuel ; il se trouve dans Secret Manager. Le job reconnaît un fichier de configuration par son extension (telle que `.php`, `.ini`, `.env`, `.json`) ou, lorsqu'il n'en a pas, par son nom (`config`, `settings`, `env` et consorts) ou par un dossier parent nommé `config`, `conf` ou `etc`. Sont exclus : un fichier de configuration portant un autre nom, les fichiers de plus de 1 Mo, un mot de passe que l'application stocke de manière chiffrée ou dans sa base de données, ainsi que les fichiers des buckets. Les sauvegardes effectuées avant cette modification conservent le mot de passe de leur époque ; pour FreeScout, il s'agit de toute sauvegarde réalisée avant l'inclusion de son fichier `config/config`.

**Fichiers SQLite aux côtés de la base de données SQL.** Une application dotée d'une base de données SQL peut également conserver un fichier SQLite sur le disque partagé (index vectoriel d'Open WebUI). Il est lu pendant que l'application écrit, de sorte que la copie dans `nfs_files/` risque de ne pas s'ouvrir. L'archive contient par conséquent également `sqlite_copies/` : une copie que SQLite a générée et vérifiée, que la restauration place à la suite du fichier. Si aucune copie saine ne peut être créée, ou si les fichiers dépassent 512 Mo au total, le journal le signale par un avertissement (WARNING) et la sauvegarde de la base de données est réalisée comme à l'accoutumée.

**Un site sans base de données SQL (`database_type = "NONE"`) dispose d'une sauvegarde de ses fichiers.** Une application qui conserve tout dans des fichiers — SQLite ou un autre stockage sur le disque partagé, ou uniquement des buckets — n'a pas de base de données à dumper. Un tel site bénéficie du job `SERVICE-files-export` à la place de `SERVICE-db-export`, lancé selon le même planning (`backup_schedule`), conservé aussi longtemps (`backup_retention_days`) et stocké au même endroit (`backups/backup-<time>.tar.gz` dans le bucket de sauvegardes). L'archive contient :

- `nfs_files/` — chaque fichier du dossier du site sur le disque partagé. Le job monte le dossier en lecture seule et le lit pendant que l'application s'exécute. Un fichier en cours d'écriture par l'application à cet instant se retrouve dans l'archive tel qu'il a été lu : **comme après une coupure de courant**. La plupart des applications s'en remettent lors de leur prochain démarrage, tout comme après un plantage, mais les dernières secondes de travail peuvent manquer.
- `sqlite_copies/` — pour chaque fichier de base de données SQLite, une copie que le job a ouverte et vérifiée (`PRAGMA integrity_check`). Une base de données dotée d'un journal de retour arrière (rollback journal) est copiée avec la sauvegarde propre à SQLite, de sorte que la copie correspond à un instant t. Une base de données dotée d'un journal des transactions (WAL) est copiée avec son journal, comme après une coupure de courant, et SQLite répare la copie lorsque le job l'ouvre. **Si une copie n'est pas saine, l'ensemble de la sauvegarde échoue** et aucune archive n'est stockée. Les fichiers de base de données dépassant 1 Go au total ne sont pas copiés séparément ; le journal les énumère.
- Les buckets sont copiés tel que décrit ci-dessus. Un site ne comportant que des buckets n'a pas d'archive, seulement cette copie ; dans ce cas, le job échoue si la copie n'est pas complète.

**Un serveur de base de données à l'intérieur du site.** Un module d'application dont le site exécute son propre serveur de base de données en tant que second conteneur (MongoDB de LibreChat) définit `module_backup_helper` : un second conteneur dans le job de sauvegarde et dans le job de restauration. Dans le job de sauvegarde, il prépare ce qui ne peut pas être simplement lu sur le disque (un dump, réalisé à partir d'une copie vérifiée des fichiers) et l'archive conserve ces éléments sous `helper_files/`, tandis que les fichiers en direct de ce serveur sont ignorés. Dans le job de restauration, il les recharge une fois les fichiers rétablis et avant le démarrage de l'application. Si l'assistant échoue, le job échoue. Une sauvegarde contenant `helper_files/` est refusée par un site dépourvu d'assistant. `module_backup_helper` est défini par le module d'application, et non par le propriétaire d'un site ; consultez [LibreChat_CloudRun](LibreChat_CloudRun.md).

Le job nécessite le disque partagé ou un bucket ; un site ne possédant ni l'un ni l'autre n'a rien à sauvegarder et ne se voit attribuer aucun job. Une base de données s'exécutant dans un conteneur du site et maintenant des fichiers ouverts sur le disque (par exemple MongoDB) n'apparaît dans l'archive que comme après une coupure de courant.

**Une sauvegarde échouée est une exécution échouée.** Le job se termine par `=== Backup FAILED: there is no new backup ===` et un code de sortie non nul. Vous le constatez dans **Cloud Run → Jobs → SERVICE-files-export → Executions** (une exécution en rouge ; le journal en explique la raison) et à l'aide de la commande ci-dessous. Les dernières bonnes archives sont conservées : les anciennes ne sont supprimées qu'une fois qu'une nouvelle est complète.

**La restauration d'un tel site** s'effectue dans un **nouveau** site, avant le démarrage de son application :

1. Déployez le nouveau site avec `deploy_application = false`. Cette action crée ses buckets et son dossier vide sur le disque partagé.
2. Copiez l'archive et le dossier `files/` dans le bucket de sauvegardes du nouveau site (`gcloud storage cp gs://OLD-BACKUPS/backups/backup-<time>.tar.gz gs://NEW-BACKUPS/backups/` et `gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`).
3. Mettez à jour avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"` et `backup_file = "backups/backup-<time>.tar.gz"`. Le job `SERVICE-files-import` décompresse l'archive, replace chaque copie de base de données vérifiée à l'emplacement de son fichier, recopie les fichiers des buckets, et ce n'est qu'alors que l'application démarre.

La restauration **ne décompresse jamais par-dessus des fichiers** : si le dossier du site contient déjà un fichier — parce que l'application s'est exécutée — le job s'arrête avec une erreur et ne modifie rien. Il rédige une note (`restore-notes/`) afin qu'une seconde mise à jour avec `enable_backup_import` toujours activé ne produise aucun effet. Les comptes que l'application conserve dans ses fichiers reviennent avec les mots de passe de l'ancien site ; une application qui tire son administrateur des paramètres du site (c'est le cas de LubeLogger) accepte le mot de passe du nouveau site. La restauration à partir de Google Drive (`backup_source = "gdrive"`) n'est pas disponible pour un site sans base de données.

**Un site ne comportant que des buckets** (sans disque partagé) n'a pas d'archive, il n'y a donc rien à nommer dans `backup_file` : laissez ce paramètre tel quel. Effectuez les étapes 1 et 3 ci-dessus, et à l'étape 2, copiez uniquement le dossier `files/`. Le job recupère chaque bucket depuis `files/<bucket>/`. Ici, les buckets constituent tout ce que le site possède, le job se montre donc strict : si l'un des buckets du site contient déjà un fichier, ou si `files/` ne contient aucune copie, il s'arrête avec une erreur et ne modifie rien. Une base de données SQLite qu'une application conserve dans un bucket (PocketBase, Actual Budget, Kavita, Emby, Audiobookshelf, PhotoPrism) est copiée séparément : le job extrait la base de données accompagnée de son journal ou de son journal de transactions (WAL) tels qu'ils se présentaient à un instant donné, l'ouvre, la vérifie et stocke un fichier vérifié. Si aucune copie saine ne peut être créée, la dernière bonne copie est conservée et l'exécution se solde par un échec. Une base de données de plus de 1 Go, ainsi que tout autre stockage ouvert dans un bucket (le stockage de Qdrant), est copié fichier par fichier pendant que l'application s'exécute et n'est pas vérifié : comme après une coupure de courant. La copie contient ce que l'application avait écrit **dans le bucket** jusque-là, et un bucket monté accuse un retard par rapport à l'application. Mesures constatées : Actual Budget, Audiobookshelf et PhotoPrism écrivent une modification en quelques secondes ; PocketBase et Kavita ont nécessité entre deux et cinq minutes ; avec Emby, un nouvel utilisateur n'apparaissait toujours pas dans le bucket après une demi-heure. Une sauvegarde effectuée durant cet intervalle ne contient pas la modification, bien que son journal indique que la copie est `ok` : ce terme signifie que la copie s'ouvre et est intègre. Avec Actual Budget, Emby, Kavita, PhotoPrism et PocketBase, un redémarrage normal, tel qu'effectué à chaque mise à jour, a préservé ce qui venait d'être sauvegardé juste avant. Un plantage peut faire perdre ce qui n'a pas encore été écrit. Une application dont les données doivent être à jour à la seonde près trouve sa place sur le disque partagé ou dans une base de données SQL.

**Une base de données avec PostGIS** (Directus, Medusa, Twenty, Cyclos) est restituée intégralement, à une exception près : si une personne a ajouté ses propres systèmes de coordonnées à la table `spatial_ref_sys` de PostGIS, le job de restauration s'arrête, car seul l'administrateur de la base de données est autorisé à écrire dans cette table. Le journal indique alors `permission denied for table spatial_ref_sys`. Aucune installation standard n'en ajoute.

**Ma sauvegarde fonctionne-t-elle ?** Examinez les dernières exécutions et l'archive la plus récente. `X` au début d'une ligne signifie que l'exécution a échoué ; « matched no objects » (aucun objet correspondant) indique qu'il n'y a tout simplement pas de sauvegarde.

```bash
# a site without a SQL database: SERVICE-files-export instead of SERVICE-db-export
gcloud run jobs executions list --job=SERVICE-db-export --region=REGION --project=PROJECT_ID --limit=3; \
gcloud storage ls --long "gs://gcs-SERVICE-backups/backups/**" | grep gs:// | sort -k2 | tail -n 1
```

**Taille d'une sauvegarde.** Le job de sauvegarde transmet en flux continu le dump de la base de données et les fichiers du disque partagé vers le bucket, de sorte que la taille d'un site n'est pas limitée par la mémoire ou le disque du job. Mesures constatées : une base de données de 1 Go avec 3 Go de fichiers prend environ 8 minutes. Pendant la réalisation d'une sauvegarde, ses parties résident dans le dossier `unfinished-backups/` du bucket ; seule une archive complète ayant été relue une seule fois apparaît dans `backups/`. Le job supprime les restes d'exécutions interrompues après un délai d'un jour. Les fichiers qui changent pendant la sauvegarde sont comptabilisés dans le journal du job.

**Restauration d'une sauvegarde volumineuse.** Le job d'importation lit l'archive directement depuis le bucket, sa taille n'a donc aucune incidence sur la mémoire ou le disque. La mise à jour attend jusqu'à 2 heures pour y parvenir. Une archive de 3 Go avec une base de données de 1 Go a pris 9 minutes. Seul l'élément `zip` est décompressé en premier dans le job et doit y trouver sa place. L'archive est lue jusqu'à sa fin avant qu'aucun changement ne soit opéré, de sorte qu'une archive endommagée laisse le site dans l'état où il était.

**Comptes après une restauration.** Une restauration restitue les comptes présents dans la sauvegarde. Les utilisateurs se connectent avec les mots de passe de l'ancien site, et il en va de même pour l'administrateur : le mot de passe figurant dans le secret d'administration du nouveau site ne fonctionne pas, car les données restaurées conservent l'ancien. Certaines applications redéfinissent le mot de passe de l'administrateur à partir du secret à chaque démarrage (comportement observé avec Radicale et Tolgee) : dans ce cas, c'est le mot de passe du nouveau site qui prévaut. Si l'un est refusé, essayez l'autre. **Avant de supprimer l'ancien site, copiez son mot de passe administrateur ou définissez-en un nouveau dans le site restauré :** la suppression efface le secret de l'ancien site. Connectez-vous avec l'ancien mot de passe et modifiez-le dans l'application. Pour que Secret Manager reste correct, ajoutez le mot de passe que vous utilisez désormais en tant que nouvelle version de ce secret.

**Applications dotées d'une seconde base de données.** Deux applications conservent des données dans une seconde base de données SQL en plus de la leur : Dify (les plugins installés) et ToolJet (les tables créées par les utilisateurs dans ToolJet Database). Chaque sauvegarde contient les deux bases de données dans la même archive (`database.sql` et `databases/<label>.sql`), et une restauration charge l'ensemble. Dans un nouveau site, la restauration crée elle-même la seconde base de données. Si l'une ou l'autre des bases de données du site contient déjà des tables, la restauration s'arrête avant de modifier quoi que ce soit. Si la seconde base de données ne peut pas être lue, la sauvegarde échoue ; elle n'est pas omise silencieusement.

- Une sauvegarde réalisée avant cette modification ne contient que la première base de données. Elle est restaurée comme auparavant, avec un avertissement (WARNING) qui nomme la base de données restant vide.
- Une restauration à partir de Google Drive, ou d'un fichier `.sql`, `.gz` ou `.zip`, restitue uniquement la première base de données et l'indique. Dans les deux cas, copiez l'archive dans le bucket de sauvegardes et utilisez `backup_source = "gcs"`.

**Protégez les sauvegardes comme le site lui-même.** Les jobs de sauvegarde n'ajoutent pas les clés de Secret Manager à une archive. Une archive peut malgré tout contenir des clés, de deux manières. De nombreuses applications génèrent leurs propres clés et les conservent parmi leurs données : dans la base de données, ou dans un fichier sur le disque partagé ou sur un disque qui leur est propre. Une telle clé se trouve dans la sauvegarde, car sans elle le site restauré ne pourrait pas utiliser ce que la clé protège. De plus, certaines applications écrivent une clé obtenue de Secret Manager dans un fichier de configuration parmi leurs données ; lorsqu'un tel fichier contient également des paramètres ou des clés qui n'existent nulle part ailleurs, il est conservé dans la sauvegarde. Traitez par conséquent une archive comme vous traitez le site en cours d'exécution : quiconque peut la lire peut lire les comptes et les enregistrements qu'elle renferme, et avec une telle clé, accéder également à ce que l'application a stocké de manière chiffrée, ou agir en tant que site. N'accordez l'accès en lecture au bucket de sauvegardes qu'aux personnes habilitées à administrer le site, et protégez de la même manière toute copie que vous effectuez d'une archive.

**Clés après une restauration.** Certaines applications chiffrent une partie de ce qu'elles stockent (identifiants enregistrés, secrets d'authentification à deux facteurs, champs chiffrés) à l'aide d'une clé générée par le module et conservée dans un secret du site. La clé ne figure **pas** dans une sauvegarde, et un nouveau site génère sa propre clé : après une restauration dans celui-ci, les comptes et les enregistrements sont présents, mais ce qui était stocké sous l'ancienne clé ne peut pas être lu, et la plupart des applications ne le signalent pas. Pour les applications dont le module déclare de telles clés (leurs guides les nomment, et la sortie `data_key_secrets` nomme les secrets), la plateforme procède de trois manières :

- **Chaque sauvegarde consigne une empreinte numérique de chaque clé** (les 8 premiers caractères de son SHA-256, jamais la clé) sous forme de libellé `rad-data-keys` de l'objet de sauvegarde, et le journal du job de sauvegarde énumère les secrets à conserver. Conservez les valeurs de ces secrets là où sont gardées les copies de vos sauvegardes : `gcloud secrets versions access latest --secret=NAME`. Une copie de bucket à bucket conserve le libellé ; un téléchargement suivi d'un import ne le conserve pas.
- **Une restauration compare** les clés de son site avec les empreintes figurant sur la sauvegarde avant d'effectuer le moindre changement. Si elles diffèrent, elle s'arrête en affichant une erreur qui nomme chaque clé, ce qui est stocké sous celle-ci, les deux empreintes ainsi que les pistes de résolution. Une sauvegarde dépourvue de libellé (réalisée avant l'existence de cette fonction, ou importée manuellement) est restaurée avec un avertissement (WARNING) qui nomme les clés qui n'ont pas pu être vérifiées. Une restauration à partir de Google Drive ne peut pas effectuer cette comparaison et émet un avertissement.
- **Un site peut se voir attribuer les anciennes clés :** définissez `restore_data_keys = { NAME = "the old key" }` lors du **premier** déploiement du site dans lequel vous restaurez. Une clé n'est récupérée que lors de la création du secret du site : sur un site existant, le paramètre ne modifie rien, de sorte qu'un site contenant déjà des données sous sa propre clé les conserve. La valeur est conservée dans l'état du déploiement, tout comme celle générée ; le plan l'affiche sous la forme `(sensitive value)` et aucun job ne l'imprime.

Si le site existe déjà, ajoutez l'ancienne clé en tant que nouvelle version du secret du site (`gcloud secrets versions add SECRET --data-file=-`, la valeur étant lue sur l'entrée standard). La nouvelle clé est lue lors du prochain démarrage de l'application : mettez à nouveau à jour le site (le job de restauration s'exécute alors, car sa première exécution a échoué) et démarrez une nouvelle révision du service. Pour effectuer une restauration **sans** les anciennes clés de manière intentionnelle, placez un objet vide à côté de la sauvegarde, tel que l'indique l'erreur (`echo -n | gsutil cp - gs://BUCKET/backups/backup-TIME.tar.gz.other-keys`), et mettez à jour à nouveau : la restauration se poursuit et signale ce qui ne peut pas être lu.

**Remplacement des données d'un site en cours d'exécution (MySQL uniquement).** Une restauration s'effectue dans une base de données vide ; effectuez la restauration dans un nouveau site pour préserver les données de l'ancien. Pour réinjecter intentionnellement une sauvegarde dans le même site, laissez d'abord l'importation refuser l'opération une première fois : son journal affiche une commande qui crée un objet vide à côté de la sauvegarde (`BACKUP.GENERATION.DATABASE.replace-data`). Créez-le et relancez la mise à jour (après une restauration qui s'est bien déroulée : mettez à jour une première fois avec `enable_backup_import = false`, puis avec `true`). **Tout ce qui a été enregistré depuis la sauvegarde est alors perdu**, et les fichiers de la sauvegarde remplacent ceux portant le même nom sur le disque partagé ; un bucket qui n'est pas vide est laissé tel quel. L'autorisation ne compte qu'une seule fois, uniquement pour cet import de la sauvegarde et exclusivement pour cette base de données : le job la supprime avant la première modification. Si la restauration s'interrompt après cela, l'exécution suivante le signale, et vous devez soit accorder à nouveau l'autorisation, soit restaurer dans un nouveau site. PostgreSQL, ainsi qu'une sauvegarde provenant de Google Drive, ne sont jamais restaurés par-dessus des données existantes.

Une valeur choisie par un utilisateur (et non générée) est mentionnée dans ces messages sans être comparée : une empreinte courte d'un mot de passe choisi faciliterait sa devinette. Il en va de même pour une clé que l'application compare elle-même lors de son démarrage (Grafana), ainsi que pour un élément dont peu de choses dépendent, comme les jetons d'API (API tokens) qu'il convient de recréer : une restauration ne s'interrompt pas pour de tels éléments.

### Explorer dans GCP — Groupe 12 {#exploring-in-gcp--group-12}

**Google Cloud Console :**
- **Backup schedule (Cloud Scheduler) :** Accédez à **Cloud Scheduler** pour confirmer que le déclencheur du job de sauvegarde existe, ainsi que son planning, l'heure de sa dernière exécution et son statut (activé/en pause).
- **Backup job (Cloud Run Jobs) :** Accédez à **Cloud Run → Jobs** pour confirmer que le job de sauvegarde existe. Cliquez sur le job et sélectionnez **Executions** (Exécutions) pour afficher les exécutions passées, leur statut et leur durée.
- **Backup files (GCS bucket) :** Accédez à **Cloud Storage → Buckets** et recherchez le bucket de sauvegarde (nommé d'après l'application avec un suffixe `-backup`). Cliquez sur le bucket pour confirmer que les fichiers de sauvegarde sont écrits et pour vérifier que les règles de cycle de vie sont appliquées.
- **Import job :** Après avoir activé `enable_backup_import`, accédez à **Cloud Run → Jobs → Executions** (Exécutions) pour confirmer que le job d'importation s'est exécuté avec succès. Consultez les logs pour détecter d'éventuelles erreurs.

**gcloud CLI :**
```bash
# List Cloud Scheduler jobs (backup triggers)
gcloud scheduler jobs list \
  --location=REGION \
  --project=PROJECT_ID \
  --format="table(name,schedule,state,lastAttemptTime)"

# View the last execution of the backup Cloud Run Job
gcloud run jobs executions list \
  --job=BACKUP_JOB_NAME \
  --region=REGION \
  --format="table(name,status.conditions[0].type,status.startTime,status.completionTime)"

# List backup files in the GCS backup bucket
gcloud storage ls gs://BACKUP_BUCKET_NAME/ \
  --recursive \
  --format="table(name,size,timeCreated)"

# View the lifecycle rules on the backup bucket (confirm retention policy)
gcloud storage buckets describe gs://BACKUP_BUCKET_NAME \
  --format="yaml(lifecycle)"

# Manually trigger the backup job immediately (for testing)
gcloud scheduler jobs run SCHEDULER_JOB_NAME \
  --location=REGION
```

---

## Groupe 13 — Initialisation personnalisée et SQL {#group-13--custom-initialisation--sql}

Ces variables permettent l'exécution de scripts SQL personnalisés sur la base de données de l'application lors du déploiement. Cela offre un mécanisme flexible pour appliquer des modifications de schéma, installer des procédures stockées, créer des rôles ou charger des données de initiales (seed data) qui ne peuvent pas être gérées par le framework de migration propre à l'application. Les scripts sont récupérés depuis un bucket GCS et exécutés dans l'ordre lexicographique (alphabétique), ce pour quoi il est simple de versionner et de séquencer les migrations.

> **Remarque :** Les scripts SQL personnalisés ne s'exécutent que lorsque `database_type` n'est pas `NONE`. Le compte de service Cloud Run doit disposer d'un accès en lecture au bucket GCS contenant les scripts.

> **Sur un nouveau site, installez d'abord l'application puis activez les scripts SQL personnalisés ensuite.** Les scripts s'exécutent avant le premier démarrage de l'application. Un script qui crée une table puis arrête les applications qui s'attendent à une base de données vide : Umami, par exemple, se termine par « The database schema is not empty » (P3005) et ne devient jamais prêt. Laissez donc `enable_custom_sql_scripts` sur `false` pour le premier déploiement, vérifiez que le site s'ouvre, puis définissez-le sur `true` et mettez à jour. Si un nouveau site est déjà bloqué de cette manière, supprimez-le et déployez-le à nouveau sans SQL personnalisé.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | `true` / `false` | Lorsque `true`, le module récupère les fichiers de script SQL du bucket GCS et du chemin spécifiés par `custom_sql_scripts_bucket` et `custom_sql_scripts_path`, puis les exécute sur la base de données de l'application dans l'ordre lexicographique. Les scripts s'exécutent dans le cadre du processus de déploiement via un job Cloud Run. Ceci est destiné aux **migrations de schémas, à l'installation de procédures stockées, à la création de rôles ou au chargement de données de initiales** qui doivent être effectués au niveau de l'infrastructure plutôt qu'au sein de l'application. Définissez sur `false` si votre application gère ses propres migrations de schémas au démarrage (par exemple via Flyway, Liquibase, des migrations Django ou Alembic). **Important :** les scripts sont réexécutés à chaque déploiement si `execute_on_apply` est configuré — concevez les scripts pour qu'ils soient idempotents (sûrs à exécuter plusieurs fois) afin d'éviter les erreurs lors d'exécutions répétées. Une instruction qui échoue arrête le script et la mise à jour ; ce qui s'est exécuté avant reste en l'état. Sur un nouveau site, les scripts s'exécutent avant le premier démarrage de l'application : un script qui crée des tables peut arrêter une application qui s'attend à une base de données vide, installez donc d'abord et activez ceci ensuite. |
| `custom_sql_scripts_bucket` | `""` | Nom du bucket GCS | Le nom du bucket GCS contenant les fichiers de script SQL à exécuter. Le bucket doit exister avant le déploiement et le compte de service Cloud Run doit disposer au minimum de `roles/storage.objectViewer` sur ce bucket. Il peut s'agir du propre bucket d'application provisionné par le module (par exemple `PROJECT-APPLICATION-data`) ou d'un bucket de scripts dédié partagé entre plusieurs déploiements. Requis lorsque `enable_custom_sql_scripts` est `true`. |
| `custom_sql_scripts_path` | `""` | Chaîne de préfixe de chemin GCS | Le préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont récupérés. Tous les fichiers `.sql` trouvés sous ce préfixe sont exécutés dans **l'ordre lexicographique (alphabétique)**. Utilisez une convention de nommage telle que `001_create_tables.sql`, `002_add_indexes.sql`, `003_seed_data.sql` pour contrôler précisément l'ordre d'exécution. Exemples : `"init/"` — exécute tous les fichiers `.sql` dans le dossier `init/` ; `"migrations/v2/"` — exécute tous les fichiers `.sql` dans un sous-dossier versionné. Requis lorsque `enable_custom_sql_scripts` est `true`. Assurez-vous qu'aucun fichier `.sql` indésirable n'existe sous le préfixe, car tous les fichiers correspondants seront exécutés. |
| `custom_sql_scripts_use_root` | `false` | `true` / `false` | Contrôle quel utilisateur de base de données exécute les scripts SQL personnalisés. **`false` (par défaut) :** les scripts s'exécutent en tant qu'utilisateur de base de données de l'application (`application_database_user`), qui possède des autorisations limitées à la base de données de l'application uniquement. C'est le **paramètre recommandé** pour la plupart des scripts. **`true` :** les scripts s'exécutent en tant que compte de base de données root (superutilisateur). À activer uniquement lorsque les scripts nécessitent des privilèges élevés non disponibles pour l'utilisateur de l'application — par exemple, la création d'extensions PostgreSQL (`CREATE EXTENSION`), la création de rôles supplémentaires (`CREATE ROLE`) ou la modification de la configuration au niveau de la base de données. **À utiliser avec précaution :** l'exécution de code SQL arbitraire en tant que root comporte un risque plus élevé de modifications accidentelles ou destructrices de l'instance de base de données. |

### Explorer dans GCP — Groupe 13 {#exploring-in-gcp--group-13}

**Google Cloud Console :**
- **Script execution job :** Accédez à **Cloud Run → Jobs** et recherchez le job de scripts SQL (nommé d'après l'application). Sélectionnez le job et cliquez sur **Executions** (Exécutions) pour afficher l'historique des exécutions, le statut et les logs.
- **Script files in GCS :** Accédez à **Cloud Storage → Buckets → *bucket de scripts*** et confirmez que les fichiers `.sql` attendus existent au préfixe de chemin configuré.
- **IAM access on the bucket :** Dans les détails du bucket, sélectionnez l'onglet **Permissions** et confirmez que le compte de service Cloud Run dispose au minimum d'un accès `Storage Object Viewer`.
- **Script execution logs :** Dans les détails de l'exécution du job, cliquez sur **Logs** pour afficher la sortie SQL et confirmer que les scripts se sont exécutés avec succès ou pour diagnostiquer les échecs.

**gcloud CLI :**
```bash
# Confirm SQL script files exist in the GCS bucket at the configured path
gcloud storage ls gs://BUCKET_NAME/SCRIPTS_PATH \
  --recursive

# Check the Cloud Run service account has access to the scripts bucket
gcloud storage buckets get-iam-policy gs://BUCKET_NAME \
  --format="table(bindings.role,bindings.members)"

# List executions of the SQL scripts Cloud Run Job
gcloud run jobs executions list \
  --job=SQL_SCRIPTS_JOB_NAME \
  --region=REGION \
  --format="table(name,status.conditions[0].type,status.startTime,status.completionTime)"

# View logs from the most recent SQL scripts job execution
gcloud logging read \
  "resource.type=cloud_run_job AND resource.labels.job_name=SQL_SCRIPTS_JOB_NAME" \
  --project=PROJECT_ID \
  --limit=50 \
  --order=asc \
  --format="table(timestamp,severity,textPayload)"
```

---

## Groupe 14 — Accès et réseau {#group-14--access--networking}

> **Choisir l'accès et le réseau.** Deux axes indépendants. **L'ingress** contrôle qui peut atteindre le service : `"all"` pour une application publique ; `"internal"` pour les backends uniquement VPC ; `"internal-and-cloud-load-balancing"` chaque fois qu'un équilibreur de charge le place en façade — et c'est un appairage obligatoire avec `enable_cloud_armor` (Groupe 16), puisque `"all"` laisse l'URL `*.run.app` accessible publiquement et contourne entièrement le WAF. **L'egress** contrôle le trafic sortant : conservez `"PRIVATE_RANGES_ONLY"` si l'application communique uniquement avec des ressources VPC privées (Cloud SQL, Memorystore, NFS) ; passez à `"ALL_TRAFFIC"` si elle appelle des API externes, des services SaaS ou des webhooks, sous peine de voir ces appels expirer silencieusement. Laissez `network_name` vide pour découvrir automatiquement le réseau VPC `Services_GCP` unique ; ne le définissez que lorsque le projet en compte plusieurs.

Ces variables contrôlent la manière dont le trafic atteint le service Cloud Run et comment le service se connecte en mode sortant vers d'autres ressources GCP. Une configuration correcte ici est essentielle à la fois pour la sécurité (en restreignant l'exposition à l'internet public) et pour la connectivité (en garantissant que le service peut atteindre des instances Cloud SQL, Memorystore ou des volumes NFS privés via le VPC).

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `ingress_settings` | `"all"` | `all` / `internal` / `internal-and-cloud-load-balancing` | Contrôle quelles sources de trafic sont autorisées à invoquer le service Cloud Run. **`all` :** Le service est accessible publiquement depuis Internet. À utiliser pour les applications publiques. **`internal` :** Seul le trafic provenant du même réseau VPC ou d'autres services internes Google (par exemple Cloud Tasks, Pub/Sub push) peut atteindre le service. À utiliser pour les API de backend, les workers ou tout service ne devant pas être exposé directement à Internet. **`internal-and-cloud-load-balancing` :** Restreint l'accès direct à Internet mais autorise le trafic arrivant via un équilibreur de charge Google Cloud Load Balancer (GCLB). C'est le paramètre correct lors de l'utilisation de `enable_cloud_armor = true`, car le GCLB se place en façade du service et fournit la terminaison SSL, les règles de WAF et le CDN. La modification de ce paramètre prend effet lors du prochain déploiement sans nécessiter de nouvelle révision. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | `ALL_TRAFFIC` / `PRIVATE_RANGES_ONLY` | Contrôle quel trafic sortant du service Cloud Run est acheminé via le réseau VPC configuré. **`PRIVATE_RANGES_ONLY` (par défaut) :** Seul le trafic destiné aux plages d'IP privées de la RFC 1918 (par exemple `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) est envoyé via le VPC. Le trafic Internet public sort directement de Cloud Run sans traverser le VPC. Cela convient à la plupart des charges de travail où l'application doit accéder à Cloud SQL, Memorystore ou NFS via une IP privée tout en appelant également des API publiques externes. **`ALL_TRAFFIC` :** Tout le trafic sortant — y compris les requêtes Internet publiques — est acheminé via le VPC. Requis lorsque l'accès Internet sortant doit être contrôlé via une passerelle Cloud NAT, lorsqu'une connectivité sur site est nécessaire via VPN ou Interconnect, ou lorsque les règles d'egress imposent que tout le trafic sorte par un chemin réseau spécifique. Notez que `ALL_TRAFFIC` peut augmenter la latence pour les appels aux API publiques de Google et aux services externes. |
| `network_name` | `""` *(découvert automatiquement)* | Chaîne du nom du réseau VPC | Le nom du réseau VPC auquel attacher le service Cloud Run pour le routage de l'egress et l'egress VPC direct (Direct VPC Egress). Laissez vide pour permettre au module de découvrir automatiquement le réseau unique géré par Services GCP dans le projet. **Spécifiez une valeur** lorsqu'il existe plusieurs réseaux gérés par Services GCP dans le projet, ou lorsque vous souhaitez attacher le service à un réseau spécifique. Le réseau doit exister dans le même projet. La modification de cette valeur déclenchera une nouvelle révision Cloud Run. |
| `prereq_subnet_cidr_override` | `""` | Chaîne CIDR | Remplacement pour le sous-réseau primaire VPC intégré créé lorsqu'aucun réseau `Services GCP` n'existe. Lorsqu'il est vide (par défaut), le socle dérive un unique `/24` par déploiement à partir de l'ID de déploiement aléatoire. Définissez sur la valeur précédemment appliquée (par exemple `"10.200.0.0/24"`) sur les déploiements autonomes existants pour éviter le remplacement de la ressource. N'a aucun effet lorsqu'un réseau géré par `Services GCP` est utilisé. |

### Explorer dans GCP — Groupe 14 {#exploring-in-gcp--group-14}

**Google Cloud Console :**
- **Ingress settings :** Accédez à l'onglet **Cloud Run → Services → *votre service* → Details** (Détails). Sous **Networking** (Mise en réseau), confirmez que le paramètre d'entrée (ingress) correspond à la valeur configurée.
- **VPC egress :** Dans la même section **Networking** (Mise en réseau), confirmez que le rattachement au réseau VPC et le paramètre de sortie (egress) s'affichent correctement.

**gcloud CLI :**
```bash
# Confirm ingress and VPC egress settings on the Cloud Run service
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.metadata.annotations,spec.traffic)"

# List Direct VPC Egress configuration on the service revision
gcloud run services describe SERVICE_NAME \
  --region=REGION \
  --format="yaml(spec.template.spec.vpcAccess)"
```

---

## Group 15 — Identity-Aware Proxy {#group-15--identity-aware-proxy}

Ces variables configurent Identity-Aware Proxy (IAP) en amont du service Cloud Run, en exigeant une authentification d'identité Google avant que les utilisateurs ne puissent accéder à l'application. IAP applique le contrôle d'accès au niveau du proxy — aucune modification du code de l'application n'est nécessaire pour ajouter l'authentification. Son utilisation est recommandée pour les outils internes, les interfaces d'administration ou toute application pour laquelle l'accès doit être restreint à des identités Google connues. `enable_iap` est l'interrupteur principal ; `iap_authorized_users` et `iap_authorized_groups` définissent qui est autorisé à accéder.

> **Remarque :** Pour qu'IAP fonctionne correctement, `ingress_settings` (Groupe 14) doit être défini sur `internal-and-cloud-load-balancing` lorsque le service est placé derrière un GCLB, ou sur `all` pour les services Cloud Run directement protégés par IAP.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_iap` | `false` | `true` / `false` | Active Identity-Aware Proxy (IAP) en amont du service Cloud Run. Lorsque la valeur est `true`, toutes les requêtes adressées au service doivent porter un identifiant d'identité Google valide — les requêtes non authentifiées sont redirigées vers une page de connexion Google. IAP applique l'accès au niveau du proxy, ce qui signifie **qu'aucune modification du code de l'application n'est nécessaire** pour ajouter l'authentification. Utilisez IAP pour les outils internes, les interfaces d'administration ou toute application où l'accès doit être restreint à des identités Google connues. Lorsqu'il est activé, configurez `iap_authorized_users` et `iap_authorized_groups` pour définir qui peut accéder à l'application. |
| `iap_authorized_users` | `[]` | Liste de chaînes `"user:email"` ou `"serviceAccount:email"` | Utilisateurs individuels ou comptes de service auxquels le rôle `IAP-secured Web App User` a été attribué, leur permettant d'accéder à l'application via IAP. Actif uniquement lorsque `enable_iap` est à `true`. Chaque entrée doit utiliser le format de membre IAM : `"user:alice@example.com"` pour un compte Google, ou `"serviceAccount:ci-runner@project.iam.gserviceaccount.com"` pour un compte de service (par exemple, pour permettre aux pipelines CI/CD ou aux agents de test de santé de contourner la page de connexion). L'ajout d'une adresse ici **n'accorde** aucune autre permission IAM GCP sur le projet — cela contrôle uniquement l'accès à l'application protégée par IAP. Pour la gestion des accès au niveau d'une équipe, préférez `iap_authorized_groups` aux entrées d'utilisateurs individuels. |
| `iap_authorized_groups` | `[]` | Liste de chaînes `"group:name@domain"` | Google Groups (Google Groupes) auxquels le rôle `IAP-secured Web App User` a été attribué. Actif uniquement lorsque `enable_iap` est à `true`. Chaque entrée doit utiliser le format de membre IAM : `"group:engineering@example.com"`. L'utilisation de groupes est l'approche recommandée pour accorder l'accès à des équipes, car l'appartenance peut être gérée de manière centralisée dans Google Workspace ou Cloud Identity sans nécessiter de nouveau déploiement. Il est possible de combiner `iap_authorized_groups` et `iap_authorized_users` — l'accès est accordé à l'union des deux listes. |

> **Les personnes autorisées le sont uniquement pour cette application.** Une personne autorisée à accéder à une application Cloud Run ne passe pas la connexion Google d'une autre application. Jusqu'à la version 11, la permission était accordée pour l'ensemble du projet, et donc pour toutes les applications dotées d'IAP.
>
> **Mise à niveau depuis la version 11 ou antérieure : mettez à jour toutes les applications Cloud Run dotées d'IAP dans le projet en même temps.** La mise à niveau retire la permission au niveau du projet pour ces personnes. Une application qui n'a pas encore été mise à jour dépend toujours de cette permission, de sorte que ces personnes ne peuvent pas y accéder tant qu'elle n'a pas été mise à niveau à son tour. L'application mise à niveau conserve ses utilisateurs ; Google peut avoir besoin de quelques minutes pour propager le changement.
>
> **Les applications sur GKE** accordent toujours la permission pour l'ensemble du projet. Une personne autorisée à accéder à une application GKE avec IAP passe donc également la connexion Google des applications Cloud Run de ce projet. Si cette même personne figure sur la liste d'une application GKE, la mise à jour ou la suppression de cette application, ou la mise à niveau d'une application Cloud Run de la version 11 ou antérieure, peut modifier son accès ailleurs : mettez à jour l'application GKE par la suite pour le rétablir.

### Explorer dans GCP — Groupe 15 {#exploring-in-gcp--group-15}

**Google Cloud Console :**
- **IAP status :** Accédez à **Security (Sécurité) → Identity-Aware Proxy**. Le service Cloud Run doit apparaître dans la liste avec IAP activé. La colonne **Access** (Accès) indique le nombre de principaux autorisés.
- **IAP authorised members :** Cliquez sur l'entrée du service dans la console IAP et sélectionnez l'onglet **Principals** (Principaux) pour vérifier que les utilisateurs, comptes de service et groupes attendus sont répertoriés avec le rôle `IAP-secured Web App User`.

**gcloud CLI :**
```bash
# Check which principals have IAP access to the Cloud Run service
gcloud iap web get-iam-policy \
  --project=PROJECT_ID \
  --resource-type=cloud-run \
  --service=SERVICE_NAME \
  --region=REGION

# Verify IAP is enabled on the backend service (when using a load balancer)
gcloud compute backend-services list \
  --project=PROJECT_ID \
  --format="table(name,iap.enabled)"
```

---

## Groupe 16 — Cloud Armor et CDN {#group-16--cloud-armor--cdn}

Ces variables configurent un équilibreur de charge HTTPS global (Global HTTPS Load Balancer) en amont du service Cloud Run, avec une protection WAF Cloud Armor optionnelle, une terminaison SSL pour domaine personnalisé et une mise en cache en périphérie (edge caching) avec Cloud CDN. L'activation de ce groupe est requise dès lors que l'application a besoin d'un domaine personnalisé stable avec un certificat SSL géré par Google, d'une protection contre les DDoS, de contrôles d'accès par IP ou d'un contenu statique mis en cache à l'échelle mondiale. Ces quatre variables fonctionnent ensemble comme une unité — `enable_cloud_armor` est l'interrupteur principal, et les autres variables affinent son comportement.

> **Remarque :** Le provisionnement d'un équilibreur de charge HTTPS global et d'une règle Cloud Armor entraîne des coûts GCP supplémentaires en plus de la tarification Cloud Run. Consultez la [page de tarification Cloud Armor](https://cloud.google.com/armor/pricing) avant d'activer cette fonctionnalité en production.

> **Remarque :** Lorsque `enable_cloud_armor` est à `true`, définissez `ingress_settings` (Groupe 14) sur `internal-and-cloud-load-balancing` pour vous assurer que le service Cloud Run accepte uniquement le trafic qui est passé par l'équilibreur de charge et la règle Cloud Armor.

> **Ce que bloquent les règles.** Elles stoppent les attaques courantes par injection SQL, scripts, chemins de fichiers et commandes, et laissent passer les connexions ordinaires, les textes et les téléchargements. Elles ne remplacent pas les mises à jour de l'application elle-même, et les longs textes remplis de commandes shell peuvent être rejetés.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_cloud_armor` | `false` | `true` / `false` | Interrupteur principal pour la pile de l'équilibreur de charge. Lorsque la valeur est `true`, le module provisionne un équilibreur de charge HTTPS global avec un backend NEG sans serveur (serverless NEG) ciblant le service Cloud Run, un certificat SSL géré par Google pour chaque domaine de `application_domains`, et une politique de sécurité Cloud Armor. Cela est requis pour la **terminaison HTTPS de domaine personnalisé**, la **protection contre les DDoS**, les **règles WAF** et le **CDN**. Lorsque la valeur est `false`, le service Cloud Run est accessible directement via son URL `*.run.app` et toutes les autres variables de ce groupe sont sans effet. L'activation de cette option après le déploiement initial crée de nouvelles ressources GCP mais n'affecte pas la révision du service Cloud Run elle-même. |
| `admin_ip_ranges` | `[]` | Liste de chaînes CIDR (ex. `["203.0.113.0/24"]`) | Plages d'adresses IP CIDR qui bénéficient d'une règle Cloud Armor prioritaire les exemptant des règles d'inspection WAF. Les requêtes provenant de ces plages sont autorisées sans condition, en contournant toute règle `deny` ou WAF de la politique de sécurité. Utilisez cette option pour les réseaux de confiance tels que les IP de sortie de bureau d'entreprise, les IP de runners CI/CD ou les sources de sondes de surveillance qui déclencheraient autrement des règles WAF. Laissez vide pour appliquer les règles WAF uniformément à tout le trafic. Uniquement effectif lorsque `enable_cloud_armor` est à `true`. **N'ajoutez pas de plages excessivement larges** (ex. `0.0.0.0/0`), car cela anéantirait l'objectif de la politique WAF. |
| `application_domains` | `[]` | Liste de chaînes de noms de domaine (ex. `["app.example.com", "www.example.com"]`) | Noms de domaine personnalisés à associer à l'équilibreur de charge. Un certificat SSL géré par Google est provisionné automatiquement pour chaque domaine, gérant l'émission et le renouvellement des certificats sans intervention manuelle. Après le déploiement, l'adresse IP externe de l'équilibreur de charge est disponible dans les sorties de déploiement — **les enregistrements DNS A de chaque domaine doivent pointer vers cette IP** avant que le certificat ne puisse être émis et que le domaine ne serve du trafic. Le provisionnement du certificat prend généralement entre 10 et 60 minutes après la propagation DNS. Laissez vide si vous n'avez pas besoin de domaine personnalisé et que vous vous contentez de l'URL `*.run.app` par défaut. Utilisé uniquement lorsque `enable_cloud_armor` est à `true`. |
| `enable_cdn` | `false` | `true` / `false` | Active Cloud CDN sur le backend de l'équilibreur de charge, mettant en cache les réponses HTTP sur le réseau mondial en périphérie de Google. Lorsque la valeur est `true`, les réponses pouvant être mises en cache (celles avec des en-têtes `Cache-Control` appropriés) sont servies depuis le PoP en périphérie le plus proche, ce qui réduit la latence pour les utilisateurs géographiquement dispersés et allège la charge sur l'origine Cloud Run. S'applique uniquement lorsque `enable_cloud_armor` est à `true`. **Recommandé pour** les applications servant des ressources statiques, des images ou des réponses d'API publiques qui changent rarement. **Non recommandé pour** les applications dotées de réponses basées sur des sessions ou fortement personnalisées où la mise en cache amènerait les utilisateurs à recevoir un contenu incorrect. Assurez-vous que votre application définit des en-têtes `Cache-Control` corrects pour contrôler ce qui est mis en cache ou non en périphérie. |

### Explorer dans GCP — Groupe 16 {#exploring-in-gcp--group-16}

**Google Cloud Console :**
- **Load balancer :** Accédez à **Network services → Load balancing** et vérifiez qu'un équilibreur de charge HTTPS portant le nom de l'application est répertorié. Cliquez dessus pour afficher les frontends, les backends et la stratégie Cloud Armor associée.
- **Certificats SSL :** Dans les détails de l'équilibreur de charge, sélectionnez l'onglet **Frontend**. Chaque entrée de domaine doit afficher un certificat géré par Google avec le statut `ACTIVE`. Un statut `PROVISIONING` indique que le DNS ne s'est pas encore propagé ou que le certificat est toujours en cours d'émission.
- **Stratégie Cloud Armor :** Accédez à **Network security → Cloud Armor policies** et vérifiez que la stratégie est attachée au backend de l'équilibreur de charge. Examinez la liste des règles pour confirmer que les exemptions de plages IP d'administration et les règles WAF sont configurées comme prévu.
- **Statut CDN :** Dans les détails de l'équilibreur de charge, sélectionnez l'onglet **Backend** et vérifiez que **Cloud CDN** apparaît comme activé sur le service de backend.
- **IP de l'équilibreur de charge :** Dans la configuration du **Frontend**, notez l'adresse IP externe. Vérifiez que vos enregistrements A DNS se résolvent vers cette IP à l'aide de `dig` ou `nslookup`.

**gcloud CLI :**
```bash
# List HTTPS load balancers in the project
gcloud compute forwarding-rules list \
  --project=PROJECT_ID \
  --filter="loadBalancingScheme=EXTERNAL_MANAGED" \
  --format="table(name,IPAddress,target)"

# Describe the backend service to confirm CDN and Cloud Armor policy attachment
gcloud compute backend-services describe BACKEND_SERVICE_NAME \
  --global \
  --format="yaml(enableCDN,securityPolicy)"

# List Cloud Armor security policies and their rules
gcloud compute security-policies describe POLICY_NAME \
  --project=PROJECT_ID \
  --format="yaml(rules)"

# Check SSL certificate status for custom domains
gcloud compute ssl-certificates list \
  --project=PROJECT_ID \
  --format="table(name,managed.domains,managed.status,managed.domainStatus)"

# Confirm DNS resolves to the load balancer IP
dig +short app.example.com
```

---

## Groupe 17 — VPC Service Controls et journalisation d'audit {#group-17--vpc-service-controls--audit-logging}

Ces variables contrôlent l'application du périmètre des VPC Service Controls (VPC-SC) et la journalisation d'audit au niveau du projet. Définir `enable_vpc_sc = true` amène le module à **provisionner lui-même** un périmètre VPC-SC complet via `App_Common/modules/app_vpc_sc` — Services_GCP et une stratégie Access Context Manager préexistante ne sont **plus requis**. `enable_audit_logging` étend la capture des journaux d'audit par défaut limitée à `ADMIN_WRITE` pour inclure `ADMIN_READ`, `DATA_READ` et `DATA_WRITE` pour tous les services GCP, ainsi que des surcharges par service pour Secret Manager et Cloud KMS.

> **Remarque :** Déployez VPC-SC **d'abord en mode simulation (dry-run)** (`vpc_sc_dry_run = true`, la valeur par défaut). Le périmètre est créé et les violations sont consignées dans les journaux, mais les appels d'API ne sont pas bloqués. Examinez les journaux de simulation (voir l'extrait gcloud ci-dessous) avant de basculer `vpc_sc_dry_run = false` pour appliquer le périmètre.

> **Remarque :** VPC-SC requiert une organisation GCP. Les projets autonomes (Qwiklab, comptes Google personnels) n'ont pas d'organisation et `enable_vpc_sc = true` émettra une ligne de journal `WARNING: VPC Service Controls skipped …` et ne créera aucune ressource de périmètre. Les projets imbriqués dans des dossiers nécessitent que `organization_id` soit défini explicitement car il ne peut pas être découvert automatiquement à partir des métadonnées du projet.

| Variable | Valeur par défaut | Options / Format | Description et implications |
|---|---|---|---|
| `enable_vpc_sc` | `false` | `true` / `false` | Lorsque `true`, le module provisionne un périmètre VPC-SC complet autour des API GCP qu'il consomme — politique d'accès (réutilisée si elle existe déjà au niveau de l'organisation), quatre niveaux d'accès (réseau VPC, IP d'administration, agent de service IAP, SA Cloud Build CI/CD) et un périmètre de service `PERIMETER_TYPE_REGULAR` restreignant Cloud Run, Cloud SQL, Secret Manager, Cloud Storage, Artifact Registry, Cloud Build, KMS, Pub/Sub, Redis, Filestore, Firestore, IAP, Certificate Manager et Compute. Il s'agit principalement d'un contrôle de **prévention de l'exfiltration de données** — il bloque l'accès aux API depuis l'extérieur du périmètre, indépendamment des autorisations IAM. Ignore automatiquement l'opération avec un avertissement lorsque le projet n'a pas d'organisation (autonome), lorsqu'il est imbriqué dans un dossier sans `organization_id` explicite, ou lorsque `admin_ip_ranges` est vide (protection contre le verrouillage). Les noms de périmètre et de niveau d'accès portent le suffixe `deployment_id` pour éviter les collisions entre les déploiements. |
| `vpc_sc_dry_run` | `true` | `true` / `false` | Lorsque `true`, les violations de périmètre sont consignées mais **non appliquées** — recommandé pour le déploiement initial de chaque déploiement. Vérifiez que le journal de simulation est exempt d'appels refusés avant de basculer vers `false` pour activer l'application. Rebasculer vers `true` désactive l'application sans supprimer le périmètre. Efficace uniquement lorsque `enable_vpc_sc = true`. |
| `vpc_cidr_ranges` | `[]` | Liste de chaînes CIDR | Plages CIDR de sous-réseau VPC explicites à inclure dans le niveau d'accès au réseau VPC. Lorsqu'elle est vide (par défaut), le module découvre automatiquement les sous-réseaux du réseau VPC utilisé pour ce déploiement (voir `network_name` dans le groupe 14) et utilise leurs plages CIDR. Utilise `10.0.0.0/8` par défaut si ni une liste explicite ni un réseau auto-découvrable n'est disponible. Efficace uniquement lorsque `enable_vpc_sc = true`. |
| `organization_id` | `""` | ID d'organisation GCP numérique (par ex. `"123456789012"`) | ID d'organisation GCP utilisé pour le parent de la politique Access Context Manager. Découvert automatiquement à partir du projet lorsqu'il se trouve directement sous une organisation. **Doit être défini explicitement lorsque le projet est imbriqué sous un dossier** — l'ID d'organisation ne peut pas être découvert automatiquement pour les projets imbriqués dans des dossiers et `enable_vpc_sc = true` enregistrera un avertissement et ignorera le provisionnement jusqu'à ce qu'il soit fourni. Laissez vide pour les projets sans organisation (autonomes) — VPC-SC n'est pas disponible dans ce cas, de toute façon. |
| `enable_audit_logging` | `false` | `true` / `false` | Lorsque `true`, le module active des journaux d'audit Cloud détaillés pour l'ensemble du projet : `ADMIN_READ`, `DATA_READ` et `DATA_WRITE` pour tous les services GCP, ainsi que des surcharges explicites par service pour Secret Manager et Cloud KMS afin de garantir que l'accès sensible est toujours journalisé. Équivalent à `Services GCP enable_audit_logging = true`. **Recommandé pour** les environnements sensibles en matière de conformité (PCI, HIPAA, SOC 2). **Compromis :** Augmente considérablement le volume de stockage Cloud Logging et les coûts associés — les applications avec un débit de requêtes élevé ou une utilisation intensive de Secret Manager / KMS doivent budgétiser l'ingestion supplémentaire de journaux. Sûr à basculer à tout moment ; n'affecte pas les charges de travail en cours d'exécution. |

> **Remarque :** `admin_ip_ranges` (Groupe 16) a un **double objectif** : outre l'exemption des IP de confiance des règles WAF de Cloud Armor, ces mêmes CIDR sont utilisés comme CIDR de niveau d'accès administrateur dans le périmètre VPC-SC lorsque `enable_vpc_sc = true`. Un `admin_ip_ranges` vide amènera `enable_vpc_sc = true` à ignorer le provisionnement avec un avertissement, afin d'éviter un verrouillage administrateur.

### Explorer dans GCP — Groupe 17 {#exploring-in-gcp--group-17}

**Google Cloud Console :**
- **Périmètre VPC-SC :** Accédez à **Security → VPC Service Controls**. Confirmez qu'un périmètre nommé `perimeter_<project_id>_<deployment_id>` existe et que sa liste **Restricted services** inclut les API utilisées par ce module (Cloud Run, Cloud SQL, Cloud Storage, Secret Manager, Artifact Registry, Cloud Build, KMS, Pub/Sub, etc.).
- **Statut de simulation (dry-run) :** Sur la page des détails du périmètre, la bannière **Dry-run** indique si le périmètre est en mode journalisation seule. Basculez `vpc_sc_dry_run = false` après avoir examiné les journaux pour passer à l'application.
- **Appartenance au périmètre :** Dans les détails du périmètre, confirmez que le projet est répertorié sous **Projects** et que les quatre niveaux d'accès attendus (`vpc_access_*`, `admin_access_*`, `iap_access_*`, `cicd_access_*`) sont attachés.
- **Journaux d'audit VPC-SC :** Accédez à **Logging → Logs Explorer** et filtrez par `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"` pour identifier tout appel d'API refusé par le périmètre.
- **Journalisation d'audit du projet :** Lorsque `enable_audit_logging = true`, accédez à **IAM & Admin → Audit Logs** et confirmez que **Admin Read**, **Data Read** et **Data Write** sont activés pour les services concernés.

**gcloud CLI :**
```bash
# List VPC-SC access policies in the organisation
gcloud access-context-manager policies list \
  --organization=ORGANIZATION_ID

# List VPC-SC perimeters under the access policy
gcloud access-context-manager perimeters list \
  --policy=POLICY_NAME \
  --format="table(name,status.resources,status.restrictedServices)"

# Describe a specific perimeter to verify restricted services and project membership
gcloud access-context-manager perimeters describe PERIMETER_NAME \
  --policy=POLICY_NAME \
  --format="yaml(status.resources,status.restrictedServices,status.accessLevels,useExplicitDryRunSpec)"

# Check VPC-SC dry-run / enforcement violation logs for this project
gcloud logging read \
  'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project=PROJECT_ID \
  --limit=20 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName,protoPayload.metadata.vpcServiceControlsUniqueId,protoPayload.metadata.dryRun)"

# Confirm project-level audit config (enable_audit_logging)
gcloud projects get-iam-policy PROJECT_ID \
  --format="yaml(auditConfigs)"
```

---

## Isolation in a Shared Project — Dedicated Account and Fence {#isolation-in-a-shared-project--dedicated-account-and-fence}

Les applications qui partagent un même projet s'exécutaient jusqu'à présent sous un compte de service partagé entre locataires (`cloudrun-sa-<tenant>`). Ce compte détient des droits à l'échelle du projet sur l'ensemble des secrets et des buckets, ainsi que sur le déploiement de n'importe quel service Cloud Run. Par conséquent, n'importe quelle application pouvait lire les identifiants et les données des autres applications. Deux paramètres permettent d'isoler une application sans pour autant lui attribuer son propre projet.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `dedicated_service_account_id` | `""` | L'application s'exécute sous son propre compte de service, doté uniquement de rôles de niveau projet pour le réseau, le client Cloud SQL et la journalisation, ainsi que d'un accès à ses propres secrets, buckets et jobs. L'application n'a plus *besoin* des droits du compte partagé. |
| `fence_enabled` | `false` | Empêche quiconque d' *avoir* ces droits sur les ressources appartenant à l'application (`fence.tf`). Nécessite un compte dédié. |
| `fence_administrators` | `[]` | Personnes (e-mails) qui peuvent toujours accéder aux ressources cloisonnées de l'application : la personne qui la déploie et les administrateurs de secours (break-glass). |
| `fence_secret_ids` | `[]` | Secrets créés par le module appelant pour l'application, en plus de son mot de passe de base de données. Ne listez jamais un secret lu également par une autre application. |

**Rôle du cloisonnement :**

1. **Étiquetage des ressources de l'application.** Une clé de tag limitée au projet, `fence-<service>` = `fenced`, est associée à :
   - le service Cloud Run de l'application et chacun de ses jobs ;
   - ses buckets, et par conséquent leurs objets ;
   - le secret de son mot de passe de base de données et `fence_secret_ids`.
2. **Ajout d'une règle de refus IAM** (IAM deny policy) nommée `fence-<service>` au projet. Sur toute ressource portant ce tag, personne à l'exception du compte dédié de l'application et de `fence_administrators` ne peut :
   - lire ou modifier un secret ;
   - lire ou écrire un objet ;
   - signer avec une clé ;
   - mettre à jour, exécuter ou rediriger le service ou ses jobs.

   Le refus (deny) prime sur toutes les autorisations, y compris les attributions à l'échelle du projet.

**Ressources détenues par un module appelant.** Si le module appelant crée d'autres ressources pour l'application (un trousseau de clés KMS, par exemple), associez-leur la sortie `fence_tag_value` dès leur création, à l'aide de `google_tags_location_tag_binding`. RadFarm_CloudRun procède ainsi pour son trousseau de clés de signature dans `console.tf`.

**Attributions accordées par un module appelant au compte de l'application.** Désignez le compte par sa sortie `service_account_email`, et jamais par une chaîne construite par le module appelant (`"<id>@<project>.iam.gserviceaccount.com"`). Le compte est créé au sein de ce module par gcloud (`ensure_cloudrun_sa`), et seule la sortie garantit cet ordre : une attribution construite à partir d'une chaîne est appliquée en parallèle de la création, et lors d'un premier déploiement, l'IAM du projet la refuse avec `Service account ... does not exist` (PlainLedger_CloudRun, 27/11/2026). La valeur correspond à la même chaîne, connue au stade du plan (plan), de sorte que le passage d'une attribution existante à cette sortie ne modifie en rien le plan.

**Adoption, application par application :**

1. Définissez `dedicated_service_account_id`, appliquez (apply), puis vérifiez que l'application fonctionne toujours. Chaque job et chaque planificateur (scheduler) doivent s'exécuter sous le compte dédié : `gcloud run jobs describe` le démontre.
2. Définissez `fence_enabled = true` et `fence_administrators = ["you@example.com"]`, puis appliquez (apply). La personne qui déploie a besoin de `roles/resourcemanager.tagAdmin` et `roles/iam.denyAdmin` sur le projet.
3. Testez depuis l'extérieur du cloisonnement. En empruntant l'identité du compte partagé, la lecture de l'un des secrets de l'application doit échouer avec `PERMISSION_DENIED`.

**Ce qu'aucune application isolée ne peut cloisonner :** un identifiant partagé par plusieurs applications.
- **Le mot de passe root de l'instance Cloud SQL partagée**, utilisé par les jobs de base de données de chaque application.
- **Les secrets lus par plusieurs applications**, tels qu'un mot de passe SMTP.

Ces éléments restent hors de tout cloisonnement tant que chaque application continue d'en avoir besoin. Pour la base de données, cela signifie que les jobs de schéma de chaque application s'exécutent en tant que propriétaire de leur propre base de données plutôt qu'en tant que `root`.

## Deployment Prerequisites & Dependency Analysis {#deployment-prerequisites--dependency-analysis}

Cette section résume toutes les dépendances externes nécessaires au déploiement de `App CloudRun`. Les dépendances sont regroupées par mode de défaillance afin de vous aider à identifier ce qui doit être en place avant le déploiement, ce qui ne fonctionnera pas silencieusement et ce qui requiert une action manuelle post-déploiement.

> **Notation :** *Auto-provisionné* (Self-provisioned) signifie que le module (ou sa bibliothèque `App Common`) crée la ressource automatiquement lors du premier déploiement — aucun prérequis manuel n'est nécessaire.

---

### Tier 1 — Hard Prerequisites {#tier-1--hard-prerequisites}

Ces configurations empêcheront le déploiement de réussir ou empêcheront le service Cloud Run d'atteindre un état sain si le prérequis indiqué n'est pas rempli.

| Fonctionnalité | Variable(s) | Exigence |
|---|---|---|
| **Références Secret Manager** | `secret_environment_variables` | Chaque secret nommé dans la table doit exister dans Secret Manager **avant le déploiement**. Créez d'abord le secret dans Secret Manager, puis déployez. |
| **Scripts SQL personnalisés** | `enable_custom_sql_scripts = true` | Le bucket GCS spécifié dans `custom_sql_scripts_bucket` doit exister et tous les fichiers `.sql` doivent y être importés dans `custom_sql_scripts_path` avant le déploiement. Le bucket d'application du module peut servir de bucket de scripts, mais les fichiers de scripts doivent y être placés manuellement avant le premier déploiement. |
| **Import de sauvegarde de base de données** | `enable_backup_import = true` | Le fichier de sauvegarde nommé dans `backup_file` doit exister à la source configurée — soit le bucket de sauvegarde GCS du module, soit un emplacement Google Drive — avant le déploiement. Un fichier manquant provoque l'échec immédiat du job Cloud Run d'importation dès son déclenchement. |
| **Pipeline CI/CD** | `enable_cicd_trigger = true` | Un dépôt GitHub doit être accessible et un jeton d'accès personnel GitHub (scopes : `repo` et `admin:repo_hook`) ou un identifiant d'installation d'application GitHub doit être fourni. Sans identifiants valides, la connexion GitHub Cloud Build ne peut pas être établie et le déploiement échouera. |
| **Build de conteneur personnalisé** | `container_image_source = "custom"` | Nécessite la même connexion au dépôt GitHub et les mêmes identifiants que `enable_cicd_trigger`. Cloud Build échouera pendant le déploiement si le dépôt est inaccessible ou si les identifiants sont absents. |
| **VPC Service Controls (projets imbriqués dans un dossier)** | `enable_vpc_sc = true` + projet imbriqué sous un dossier | L'ID d'organisation du projet ne peut pas être découvert automatiquement lorsque le projet se trouve sous un dossier plutôt que directement sous une organisation. `organization_id` doit être fourni explicitement, faute de quoi le périmètre est ignoré avec un avertissement. Pour les projets situés directement sous une organisation ou pour les projets autonomes, ce prérequis ne s'applique pas — consultez le §17 pour la matrice complète d'évitement automatique. |
| **VPC Service Controls (protection contre le verrouillage administrateur)** | `enable_vpc_sc = true` | `admin_ip_ranges` doit contenir au moins une plage CIDR avant la création du périmètre. Une liste vide entraîne l'ignorance du périmètre avec un avertissement, afin d'éviter un scénario de verrouillage administrateur où aucune identité extérieure au VPC ne peut atteindre les API. |

---

### Tier 2 — Silent Failures {#tier-2--silent-failures}

Ces configurations se déployent avec succès mais ne fonctionnent pas correctement à l'exécution. Aucune erreur immédiate ne permet d'identifier le problème.

| Fonctionnalité | Variable(s) | Mode de défaillance | Résolution |
|---|---|---|---|
| **Cache Redis** | `enable_redis = true` + `redis_host` explicite | Les variables d'environnement `REDIS_HOST` et `REDIS_PORT` sont injectées dans le conteneur, mais l'application ne peut pas se connecter si aucun service Redis n'existe à l'adresse spécifiée. Le déploiement lui-même réussira sans erreur. | Provisionnez une instance Cloud Memorystore ou une VM Redis et définissez `redis_host` sur son IP privée — le module ne découvre **pas** Memorystore. Laisser `redis_host` vide ne fonctionne que lorsqu'une **VM GCE** NFS `Services GCP` existe (elle héberge Redis en même temps) ; une instance gérée Memorystore ou Filestore n'est jamais découverte. |
| **Rotation de secrets** | `secret_rotation_period` | La notification de rotation Pub/Sub est planifiée et se déclenche à l'intervalle configuré, mais **aucune valeur de secret n'est réellement modifiée**. La notification n'est qu'un déclencheur — le gestionnaire qui génère une nouvelle valeur et met à jour le secret doit être implémenté séparément. | Utilisez `enable_auto_password_rotation = true` pour le mot de passe de la base de données (géré automatiquement par ce module), ou déployez une Cloud Function distincte ou un job Cloud Run distinct qui s'abonne au topic Pub/Sub de rotation. |

---

### Tier 3 — Soft Prerequisites {#tier-3--soft-prerequisites}

Ces fonctionnalités se déplochent correctement, mais nécessitent une étape manuelle avant d'être pleinement opérationnelles.

| Fonctionnalité | Variable(s) | Action requise |
|---|---|---|
| **Domaine personnalisé** | `application_domains` (avec `enable_cloud_armor = true`) | Après le déploiement, créez des **enregistrements DNS A** pour chaque domaine pointant vers l'adresse IP externe de l'équilibreur de charge (affichée dans les sorties de déploiement). L'approvisionnement du certificat SSL géré par Google démarre automatiquement après la propagation DNS et prend généralement entre 10 et 60 minutes. L'application ne sera pas accessible sur le domaine personnalisé tant que le certificat n'aura pas atteint le statut `ACTIVE`. |
| **Identity-Aware Proxy** | `enable_iap = true` | Le projet doit déjà disposer d'une marque OAuth IAP (écran de consentement). Une sonde au moment du plan (`data.external.iap_brand_probe`, adossée à `scripts/check-iap-brand.sh`) fait échouer le **plan** lorsque le projet n'a pas de marque, car l'activation d'IAP détruit la liaison `allUsers`/`run.invoker` du service lors du même apply et un échec ultérieur laisserait le service injoignable par quiconque. Créez-en une d'abord avec `gcloud iap oauth-brands create --application_title=... --support_email=...`. La sonde renvoie `unknown` et est autorisée à passer lorsqu'elle ne peut pas déterminer la réponse (pas de gcloud, pas de permission, API désactivée). |
| **Mise en lots des fichiers de sauvegarde** | `enable_backup_import = true` | Le fichier de sauvegarde doit être importé dans le bucket de sauvegarde GCS (ou Google Drive) **avant** le déploiement qui active cet indicateur. |

---

### Previously Manual — Now Self-Provisioned {#previously-manual--now-self-provisioned}

Les éléments suivants étaient documentés comme des prérequis stricts dans les versions précédentes de ce module. Ils sont désormais gérés automatiquement et ne nécessitent aucune ressource préexistante.

| Fonctionnalité | Variable(s) | Mode de gestion actuel |
|---|---|---|
| **Attestateur Binary Authorization, politique et clé KMS** | `enable_binary_authorization = true` | `App_Common/modules/app_security` crée de manière idempotente le trousseau de clés de signature KMS (`${project_id}-binauthz-keyring`), la clé `binauthz-signer`, la note Container Analysis `pipeline-attestor`, l'attestateur et la politique Binary Authorization via des scripts shell. Si `Services_GCP` a provisionné ces ressources en premier, les scripts détectent leur existence et ignorent la création. La signature d'image s'exécute automatiquement après chaque build. |
| **Trousseau CMEK pour le chiffrement du stockage** | `manage_storage_kms_iam = true` | `App_Common/modules/app_cmek` crée de manière idempotente le trousseau de clés KMS `${project_id}-cmek-keyring` et sa clé CryptoKey `storage-key` avant l'application de la liaison IAM de stockage. Il est désormais sûr de définir `manage_storage_kms_iam = true` lors du premier déploiement sans aucune ressource KMS préexistante. Si `Services_GCP` est déployé avec `enable_cmek = true`, les deux modules ciblent le même nom de trousseau connu : celui qui s'exécute en premier le crée ; le second ne fait rien (no-op). La liaison KMS de l'agent de service GCS est réaffirmée de manière proactive par `assert_gcs_kms_binding.sh` — cela résout le problème de la poule et de l'œuf où une liaison dériver (drift) provoquait auparavant des erreurs "Permission denied on Cloud KMS key" lors du déploiement et bloquait l'opération même qui l'aurait restaurée. |
| **Agent de service PSA pour Cloud SQL intégré** | Cloud SQL intégré (`database_type != "NONE"`, pas de VPC `Services GCP`) | GCP accorde automatiquement `roles/servicenetworking.serviceAgent` lorsque `servicenetworking.googleapis.com` est activé, mais l'octroi est asynchrone et peut accuser un retard au-delà de l'attente de 60 s d'activation de l'API sur les nouveaux projets (y compris Qwiklabs). Le module provisionne désormais explicitement `google_project_service_identity.servicenetworking_sa` et accorde `google_project_iam_member.servicenetworking_service_agent` avant de créer la connexion PSA, de sorte que l'appel interne `compute.globalAddresses.list` de l'API Service Networking ne soit jamais bloqué par une liaison IAM manquante. |
| **Périmètre VPC Service Controls, politique d'accès et niveaux d'accès** | `enable_vpc_sc = true` | `App_Common/modules/app_vpc_sc` découvre automatiquement l'ID d'organisation, réutilise toute politique Access Context Manager existante (ou en crée une nouvelle), provisionne quatre niveaux d'accès par déploiement (VPC, IP admin, IAP, CI/CD) et crée un périmètre de service `PERIMETER_TYPE_REGULAR` couvrant chaque API GCP touchée par ce module. Par défaut à `vpc_sc_dry_run = true` pour que les violations soient uniquement journalisées (log-only) jusqu'à ce que vous validiez et basculiez vers l'application stricte (enforcing). Ignore automatiquement avec un avertissement clair les projets autonomes, les projets imbriqués dans des dossiers sans `organization_id`, et les déploiements sans `admin_ip_ranges`. |

---

### Dependency on `Services GCP` for Shared Resources {#dependency-on-services-gcp-for-shared-resources}

`Services GCP` est déclaré comme une dépendance de module (dépendance vis-à-vis de `Services GCP`) mais n'est **pas requis** pour un déploiement autonome. Le module auto-provisionne toute l'infrastructure nécessaire de manière intégrée (inline) lorsque `Services GCP` n'a pas été déployé. Cependant, il est fortement recommandé de déployer `Services GCP` en premier lorsque plusieurs modules d'application partagent le même projet GCP — cela centralise l'infrastructure partagée, réduit le coût par déploiement et simplifie la gestion continue.

| Ressource | Sans `Services GCP` | Avec `Services GCP` |
|---|---|---|
| **Réseau VPC** | Le module auto-provisionne un VPC intégré (inline), un sous-réseau, Cloud NAT et Cloud Router. Les instances Cloud SQL intégrées rejoignent le VPC via Private Service Access (PSA). | Le module se connecte au VPC partagé géré de manière centralisée. Évite la consommation de quotas de VPC et d'adresses IP par projet ; simplifie la gestion des pare-feux dans tous les déploiements. Aucun VPC intégré ni aucune instance Cloud SQL intégrée ne sont créés dans ce mode — consultez la note sous le tableau. |
| **Instance Cloud SQL** | Le module auto-provisionne une instance Cloud SQL dédiée par déploiement. Chaque déploiement engendre le coût total de l'instance. | Le module découvre et se connecte à l'instance Cloud SQL partagée, ne provisionnant qu'une base de données et un utilisateur séparés en son sein. Élimine le coût d'instance par déploiement pour les projets comportant plusieurs déploiements d'applications. |
| **NFS / Filestore** | Le module auto-provisionne une machine virtuelle GCE NFS intégrée lorsque `enable_nfs = true`. La machine virtuelle est un point de défaillance unique sans sauvegardes gérées. | Le module découvre l'instance Filestore gérée de manière centralisée. Fournit un NFS de niveau entreprise avec un débit garanti et des instantanés gérés. |
| **Redis / Memorystore** | `enable_redis = true` avec un paramètre `redis_host` vide se replie sur l'adresse IP de la machine virtuelle NFS — ne fonctionne que si un service compatible Redis est co-localisé sur cette machine virtuelle. Un paramètre `redis_host` explicite doit être défini pour se connecter à toute instance Redis dédiée. | Un `redis_host` vide utilise la machine virtuelle NFS `Services GCP` (`create_network_filesystem`), qui exécute également Redis. Un Memorystore (`create_redis`) n'est **pas** découvert automatiquement : définissez `redis_host` sur son IP. Sans l'un ni l'autre, le plan échoue (voir ci-dessous). |
| **Artifact Registry** | Le module auto-crée un référentiel Artifact Registry par déploiement. | Le module découvre et utilise le registre partagé, permettant la réutilisation des images et des politiques d'analyse des vulnérabilités cohérentes dans tous les déploiements. |
| **Binary Authorization** | `app_security` auto-provisionne automatiquement l'attestateur, la clé KMS et la politique (voir ci-dessus). | `Services GCP` (avec `enable_binary_authorization = true`) provisionne les mêmes ressources de manière centralisée avec un paramètre `binauthz_evaluation_mode` configurable (`ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`). Le mode défini ici est la politique du projet. Avec la valeur par défaut, `ALWAYS_ALLOW`, aucune image n'est refusée. |
| **Chiffrement CMEK** | `app_cmek` auto-provisionne automatiquement `${project_id}-cmek-keyring` et `storage-key` (voir ci-dessus). | `Services GCP` (avec `enable_cmek = true`) provisionne le trousseau de clés avec une période de rotation configurable et applique CMEK sur Cloud SQL, Artifact Registry et d'autres ressources partagées simultanément, fournissant une base de chiffrement cohérente sur toute l'infrastructure partagée. |
| **Périmètre VPC Service Controls** | `app_vpc_sc` auto-provisionne la politique d'accès, quatre niveaux d'accès et le périmètre `PERIMETER_TYPE_REGULAR` étendu à ce déploiement (suffixé par `deployment_id`) — voir ci-dessus. | `Services GCP` peut héberger un seul périmètre partagé à travers tous les déploiements du projet, fournissant des règles d'entrée/sortie cohérentes et une application plus simple. Recommandé pour les organisations qui gèrent déjà VPC-SC de manière centralisée ; sinon, le périmètre auto-provisionné par déploiement est suffisant. |
| **Journalisation d'audit du projet** | `enable_audit_logging = true` configure `google_project_iam_audit_config` pour `allServices` ainsi que les surcharges de Secret Manager et de KMS. Ne nécessite aucune infrastructure supplémentaire. | `Services GCP` (avec `enable_audit_logging = true`) provisionne les mêmes configurations d'audit une seule fois au niveau du projet — recommandé lorsque plusieurs déploiements partagent le projet, pour éviter les ressources de configuration d'audit IAM en double. |

> **Les deux colonnes s'excluent mutuellement et ne constituent pas un repli par ressource.** Le comportement "Sans `Services GCP`" s'applique uniquement lorsqu'aucun réseau VPC n'est découvert. Sur le chemin par défaut (`network_name = ""`), la découverte correspond spécifiquement à un réseau géré par `Services GCP`, de sorte que "aucun réseau trouvé" et "aucun déploiement `Services GCP`" coïncident. Définir explicitement `network_name` sur n'importe quel VPC existant satisfait également la vérification du réseau, mais cela ne vous donne **pas** la colonne "Avec" : les mécanismes de repli intégrés sont supprimés tandis que la découverte de Cloud SQL, NFS et du registre ne trouve toujours rien (Cloud SQL et NFS filtrent sur `managed-by=services-gcp` ; la découverte du registre filtre sur `labels.module=services-gcp`, en se repliant sur une correspondance de nom `shared-repo-` sans filtre d'étiquette), de sorte qu'avec les valeurs par défaut d'origine (`database_type = "POSTGRES"`, `enable_nfs = true`), les préconditions ci-dessous font échouer le plan. Chaque garde est conditionnelle, de sorte qu'un déploiement ne nécessitant aucune de ces ressources — pas de base de données, pas de NFS, une image pré-construite, pas de CI/CD — n'en déclenche aucune et s'applique sur un VPC arbitraire. Une fois ce réseau trouvé, ce module ne créera jamais d'instance Postgres intégrée, d'instance MySQL, de machine virtuelle NFS ou de référentiel Artifact Registry, même si `Services GCP` a été déployé sans cette ressource particulière. Chacune de ces ressources intégrées partagerait le nom exact préfixé par le locataire de `Services GCP`, de sorte qu'un repli silencieux par ressource risque d'entraîner une collision ultérieure lors d'une suppression (destroy) dans laquelle l'apply de ce module supprime la ressource partagée que `Services GCP` suit toujours dans son propre état. À la place, les préconditions font échouer le **plan** avec un message explicite nommant le paramètre `Services GCP` à activer (`create_postgres`, `create_mysql`, `create_network_filesystem`, ou un registre partagé découvrable) ; voir la note suivante. Définissez `requires_services` (Groupe 0) pour que la plateforme active les bons basculeurs `create_*` lorsqu'elle auto-provisionne `Services GCP` pour vous.

> **Ce qu'un site a créé pour lui-même est conservé.** Un site sans `Services GCP` possède sa propre instance de base de données ou son propre serveur de fichiers. Une mise à jour ne les supprime jamais en raison de ce qui est trouvé d'autre dans le projet : le plan s'arrête avec un message, avant que quoi que ce soit ne change, lorsque `network_name`, `sql_instance_name` ou un autre de ces noms pointe ailleurs, ou lorsque `Services GCP` a été ajouté plus tard. Nommer la propre instance de base de données du site est sans danger. Pour déplacer un tel site vers `Services GCP`, faites une sauvegarde, déployez à nouveau le site sous un autre `tenant_id` avec cette sauvegarde, et supprimez l'ancien site.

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

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

> **De nombreuses combinaisons invalides sont détectées lors du plan.** Le module intègre 32 préconditions inter-variables (`validation.tf`) ainsi que des blocs `validation` par variable, de sorte qu'une large catégorie de mauvaises configurations échoue au moment du **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée. Les lignes ci-dessous marquées **🛡 plan-time** sont rejetées d'emblée — vous n'atteignez jamais la conséquence décrite. Les lignes non marquées sont des risques *d'exécution* ou *opérationnels* (un port erroné, une sauvegarde obsolète laissée active, un renommage destructeur) que le module ne peut pas décider pour vous en toute sécurité ; elles restent de votre responsabilité. Un plan propre confirme que les règles de valeur/combinaison ont été validées ; il ne garantit pas qu'un port correspond à votre application ou qu'un renommage est intentionnel.

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `container_image_source` + `container_image` | `"custom"` (build depuis les sources), ou `"prebuilt"` **avec** un `container_image` non vide | **High** 🛡 plan-time | `"prebuilt"` avec un `container_image` vide n'a pas d'URI d'image à déployer — désormais rejeté au moment du plan. |
| `enable_cdn` + `enable_cloud_armor` | Activer le CDN uniquement avec Cloud Armor | **Medium** 🛡 plan-time | `enable_cdn = true` avec `enable_cloud_armor = false` n'a pas de répartiteur de charge (load balancer) auquel attacher le CDN — le paramètre était ignoré en silence ; il est désormais rejeté au moment du plan. |
| `cicd_enable_cloud_deploy` + `enable_cloud_deploy` | Définir les deux ensemble, ou aucun | **Medium** 🛡 plan-time | Router des builds CI/CD via Cloud Deploy sans `enable_cloud_deploy = true` laisse le build sans pipeline de livraison vers lequel publier — désormais rejeté au moment du plan. |
| `mount_nfs` (jobs/sidecars) + `enable_nfs` | Activer NFS lorsqu'un job ou sidecar le monte | **High** 🛡 plan-time | Un job/sidecar avec `mount_nfs = true` alors que `enable_nfs = false` (et aucun serveur NFS détectable) référence un volume qui n'existe pas — désormais rejeté au moment du plan. |
| `enable_postgres_extensions` / `enable_mysql_plugins` + `database_type` | Faire correspondre l'option à la famille de moteur | **Medium** 🛡 plan-time | Activer des extensions Postgres sur un moteur MySQL (ou inversement) est rejeté au moment du plan. *(Défaut corrigé : les listes autorisées incluent désormais correctement `POSTGRES_15` et `MYSQL_8_0`, qui étaient auparavant rejetées par erreur.)* |
| `application_name` | Court, en minuscules, avec des tirets (ex. `"myapp"`, `"payments-api"`) | **Critical** | Intégré dans le nom de chaque ressource GCP (service Cloud Run, secrets, instance SQL, buckets GCS). **Ne jamais modifier après le premier déploiement** — toutes les ressources nommées sont détruites et recréées, entraînant une perte de données complète et une nouvelle base de données vide. |
| `tenant_id` | Faire correspondre l'environnement : `"prod"`, `"staging"`, `"dev"` | **Critical** | Intégré dans tous les noms de ressources aux côtés de `application_name`. **Ne jamais modifier après le premier déploiement** — même conséquence que la modification de `application_name` : recréation complète des ressources et perte de données. |
| `enable_cloudsql_volume` | `true` (injecter le sidecar Cloud SQL Auth Proxy — le chemin sécurisé) | **High** | La valeur par défaut est `true` — correcte pour les applications qui utilisent Cloud SQL. **Définir sur `false` pour les applications qui n'utilisent pas Cloud SQL** (ex. services sans état ou applications avec une base de données externe) : le laisser à `true` injecte un conteneur sidecar inutilisé, augmentant le temps de démarrage à froid et la consommation de ressources. Définir `false` lorsque Cloud SQL est nécessaire oblige les applications à joindre directement l'IP privée — les règles de pare-feu doivent l'autoriser et l'authentification IAM est perdue. |
| `container_port` | Doit correspondre exactement au port sur lequel le serveur d'application écoute (ex. `8080`, `3000`, `5000`) | **Critical** | Inadéquation de port : la sonde de démarrage (startup probe) de Cloud Run échoue immédiatement sur chaque instance. Toutes les requêtes renvoient HTTP 502. Le service ne devient jamais sain et redémarre continuellement. |
| `execution_environment` | `"gen2"` (toujours ; requis pour les montages NFS et GCS Fuse) | **High** 🛡 plan-time | `"gen1"` avec `enable_nfs = true` ou `gcs_volumes` configuré est rejeté au moment du plan (gen1 ne prend pas en charge les montages NFS/GCS Fuse), plutôt que d'échouer silencieusement lors du montage du volume au démarrage du conteneur. |
| `ingress_settings` | `"internal-and-cloud-load-balancing"` lorsque `enable_cloud_armor = true` ; `"all"` pour les services publics sans répartiteur de charge | **High** | `"all"` avec `enable_cloud_armor = true` : l'URL Cloud Run `*.run.app` reste accessible publiquement, contournant complètement le répartiteur de charge et le WAF Cloud Armor. Les attaquants peuvent joindre l'application directement, rendant l'investissement WAF inutile. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` pour les applications nécessitant uniquement des ressources VPC privées ; `"ALL_TRAFFIC"` pour les applications appelant des API externes via Cloud NAT | **High** | `"PRIVATE_RANGES_ONLY"` bloque tout le trafic sortant vers les IP publiques, y compris Redis externe, les API tierces et les webhooks SaaS. Les applications qui appellent des services externes doivent définir `"ALL_TRAFFIC"`. Symptôme : délais d'attente (timeouts) de connexion silencieux vers tout ce qui se trouve en dehors de la RFC 1918. |
| `enable_iap` + `iap_authorized_users` / `iap_authorized_groups` | Définir `enable_iap = true` uniquement après avoir renseigné au moins un utilisateur ou groupe | **Critical** 🛡 plan-time | `enable_iap = true` avec les deux listes vides exclurait tout le monde (100 % de HTTP 403, y compris vous) — désormais rejeté au moment du plan, afin de ne pas pouvoir déployer un service inaccessible. Ajoutez au moins votre propre e-mail à `iap_authorized_users`. |
| `enable_cloud_armor` + `ingress_settings` | Toujours associer `enable_cloud_armor = true` à `ingress_settings = "internal-and-cloud-load-balancing"` | **High** | `enable_cloud_armor = true` avec `ingress_settings = "all"` : Cloud Armor protège le chemin du répartiteur de charge, mais l'URL `*.run.app` le contourne entièrement. Les clients qui découvrent l'URL directe échappent à toutes les règles du WAF et aux limites de débit (rate limits). |
| `min_instance_count` | `1` pour les applications de production sensibles à la latence ou avec état ; `0` pour le développement/batch | **High** | `0` pour les applications avec état (bases de données, sessions persistantes) : lors d'une mise à l'échelle à zéro (scale-to-zero), tout état en mémoire ou sur disque local est perdu lorsque l'instance s'arrête. À la requête suivante, la nouvelle instance démarre à froid sans état antérieur. Risque de perte de données ou d'état de session corrompu. |
| `enable_backup_import` | `false` (par défaut) — définir `true` uniquement lorsque vous souhaitez restaurer | **Critical** | Laisser `enable_backup_import = true` après une restauration réussie : le job s'exécute à nouveau après une exécution échouée, et lorsque `backup_file`, `backup_format` ou `backup_source` change. Une sauvegarde avec une note de restauration est laissée tranquille. Avec tout autre fichier, et avec tout fichier provenant de Google Drive, sur un site dont la base de données possède des tables que le job refuse, cela ne change rien et le déploiement échoue. **Toujours réinitialiser à `false` immédiatement après une restauration réussie.** |
| `backup_file` | Doit correspondre exactement au nom de fichier présent dans la source de sauvegarde (extension comprise) | **High** | Inadéquation de nom de fichier : le job Cloud Run d'importation échoue immédiatement avec une erreur « fichier non trouvé ». Aucune donnée n'est importée mais l'apply du déploiement réussit — l'échec est uniquement visible dans les journaux d'exécution du job. |
| `secret_rotation_period` | `"2592000s"` (30 jours) — doit inclure le suffixe `s` | **High** 🛡 plan-time | Omettre le suffixe `s` (ex. `"2592000"`) est rejeté au moment du plan par la validation du format de la variable, plutôt que d'être accepté et d'échouer silencieusement à enregistrer la notification de rotation. |
| `enable_auto_password_rotation` + `rotation_propagation_delay_sec` | Activer uniquement après avoir validé le pipeline de rotation ; garder `rotation_propagation_delay_sec` ≥ `90` | **High** | `rotation_propagation_delay_sec` trop court (ex. `10`) : l'ancienne version du mot de passe de la base de données est désactivée avant que tous les pods en cours d'exécution n'aient redémarré avec les nouveaux identifiants. La saturation du pool de connexions provoque des erreurs HTTP 500 jusqu'à ce que tous les pods terminent un cycle complet de redémarrage. |
| `enable_binary_authorization` + `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` ne bloque rien ; passer à `"REQUIRE_ATTESTATION"` uniquement une fois que le pipeline CI produit des attestations valides | **Critical** | `"REQUIRE_ATTESTATION"` sans pipeline CI attestant les images : **toutes les nouvelles révisions échouent au déploiement** avec `Image is not attested`. Les retours arrière (rollbacks) sont également bloqués. `"ALWAYS_DENY"` bloque immédiatement tous les déploiements, y compris les correctifs d'urgence (hotfixes). |
| `enable_vpc_sc` + `vpc_sc_dry_run` | Toujours activer avec `vpc_sc_dry_run = true` d'abord ; examiner les journaux d'audit avant d'appliquer (enforce) | **Critical** | `vpc_sc_dry_run = false` lors de la première activation : tout principal, IP ou service ne figurant pas explicitement dans le niveau d'accès est immédiatement bloqué. Le SA Cloud Build, le SA Cloud Run et votre IP d'administrateur doivent tous se trouver dans un niveau d'accès avant l'application — sinon Cloud Build, les déploiements et l'application en cours d'exécution échouent tous simultanément. |
| `organization_id` | Requis pour les projets imbriqués dans des dossiers lorsque `enable_vpc_sc = true` | **High** | Projet imbriqué dans un dossier sans `organization_id` : le périmètre VPC-SC est ignoré en silence avec un avertissement. Aucune erreur n'est levée, mais aucun périmètre n'est créé — le contrôle de sécurité souhaité est absent. |
| `cloud_deploy_stages` étape prod | `require_approval = true` sur l'étape de production | **Critical** | `require_approval = false` combiné avec `auto_promote = true` sur l'étape de production : un déploiement réussi en staging est automatiquement promu en production sans aucune révision humaine. Un build cassé ou une mauvaise migration atteint automatiquement la production. |
| `enable_image_mirroring` | `true` (par défaut ; fortement recommandé) | **High** | `false` : Cloud Run extrait les images directement depuis des registres externes (Docker Hub, GHCR). Soumis aux limites de taux de téléchargement (pull rate limits, HTTP 429 pendant les déploiements). Dans les environnements VPC-SC, l'accès aux registres externes est bloqué — les nouvelles révisions échouent avec `ImagePullBackOff` et le service ne peut pas être mis à jour. |
| `database_type` | Valeur épinglée à une version pour la production (ex. `"POSTGRES_15"`) plutôt qu'un générique `"POSTGRES"` | **Critical** | **Modifier `database_type` après le premier déploiement remplace l'instance Cloud SQL** — toutes les données de la base de données existante sont détruites. Ne jamais modifier ceci après le premier apply sans une sauvegarde validée et un plan de restauration testé. |
| `application_database_name` | Minuscules, lié à l'application (ex. `"myappdb"`) — ne jamais modifier après le premier déploiement | **Critical** | La modification crée une nouvelle base de données vide avec le nouveau nom ; la base de données d'origine avec toutes ses données devient orpheline sur l'instance. L'application démarre sur un schéma vide et échoue à chaque appel de base de données. |
| `storage_buckets[].force_destroy` | `false` pour les buckets de production contenant des données utilisateur | **Critical** | `true` sur un bucket de production : la suppression du déploiement supprime définitivement tout le contenu du bucket sans récupération possible. `false` sur un bucket temporaire qui doit être supprimé : la suppression du déploiement échoue tant que le bucket n'est pas vidé manuellement. |
| `startup_probe_config.path` | Un point de terminaison rapide et léger qui renvoie HTTP 200 lorsque l'application est prête (ex. `"/healthz"`) | **Critical** | Mauvais chemin (renvoie 404 ou 500) : Cloud Run ne considère jamais l'instance comme saine et ne lui achemine jamais de trafic. L'instance redémarre continuellement. Le service est hors ligne pour tous les utilisateurs. |
| `enable_redis` | `false` pour les applications n'utilisant pas Redis | **Medium** | Laissé à la valeur par défaut `true` pour une application sans Redis : `REDIS_HOST` utilise par défaut l'IP du serveur NFS. Si aucun service compatible Redis ne s'y exécute, l'application enregistre des erreurs de connexion à chaque démarrage. Définir explicitement `false` pour les applications n'utilisant pas Redis. |
| `max_revisions_to_retain` | `7` (par défaut) — suffisant pour la plupart des besoins de retour arrière | **Low** | `0` : toutes les anciennes révisions sont purgées immédiatement. Le retour arrière vers n'isporte quelle révision antérieure est impossible — seule la révision actuellement servie est conservée. Trop élevé (ex. `100`) : le quota de l'API de liste des révisions Cloud Run est consommé plus rapidement et la console est difficile à naviguer. |
| `secret_propagation_delay` | `30` secondes (par défaut) ; augmenter à `60`–`90` pour les déploiements multi-régions | **Medium** | Trop court dans les configurations multi-régions : une nouvelle révision Cloud Run démarre avant que la nouvelle version du secret ne se soit répliquée globalement. L'instance lit l'ancien identifiant (potentiellement tout juste pivoté) et ne parvient pas à s'authentifier. À augmenter si vous observez des erreurs intermittentes de type secret-introuvable (secret-not-found) lors de déploiements frais. |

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

### Service Information {#service-information}

| Sortie | Description |
|---|---|
| `service_name` | Nom du service Cloud Run |
| `service_url` | URL HTTPS du service Cloud Run (URL `.run.app`) |
| `service_location` | Région GCP où le service Cloud Run est déployé |
| `stage_services` | Table de correspondance nom d'étape → `{ name, uri }` pour les déploiements multi-étapes Cloud Deploy ; table vide lorsque `enable_cloud_deploy` vaut `false` |

### Load Balancer {#load-balancer}

| Sortie | Description |
|---|---|
| `load_balancer_ip` | Adresse IP externe statique de l'équilibreur de charge HTTPS ; `null` lorsque `enable_cloud_armor` vaut `false` |
| `load_balancer_url` | URL HTTPS via l'équilibreur de charge ; utilise un domaine de développement `nip.io` lorsqu'aucun domaine personnalisé n'est défini ; `null` lorsqu'aucun équilibreur de charge n'existe |

### Base de données {#database}

| Sortie | Description |
|---|---|
| `database_instance_name` | Nom de l'instance Cloud SQL ; `null` lorsque `database_type = "NONE"` |
| `database_name` | Nom de la base de données de l'application au sein de l'instance |
| `database_user` | Nom de l'utilisateur de la base de données de l'application |
| `database_password_secret` | Nom du secret Secret Manager contenant le mot de passe de la base de données |
| `database_host` | IP interne de l'instance Cloud SQL *(sensible)* |
| `database_port` | Port sur lequel écoute la base de données |

### Stockage {#storage}

| Sortie | Description |
|---|---|
| `storage_buckets` | Table de correspondance nom logique du bucket → nom du bucket pour tous les buckets GCS approvisionnés ; table vide lorsque `create_cloud_storage` vaut `false` |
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
| `nfs_instance_tags` | Balises de réseau de la VM GCE NFS séparées par des virgules ; vide pour les instances Filestore |
| `nfs_mount_path` | Chemin du système de fichiers du conteneur où le volume NFS est monté |
| `nfs_share_path` | Chemin d'exportation sur le serveur NFS |

### Container & Registry {#container--registry}

| Sortie | Description |
|---|---|
| `container_image` | URI d'image de conteneur complet utilisé par le service déployé |
| `container_registry` | Nom du dépôt Artifact Registry ; `null` lorsqu'aucun build personnalisé n'est configuré |

### Surveillance {#monitoring}

| Sortie | Description |
|---|---|
| `monitoring_enabled` | Indique si Cloud Monitoring est configuré (`true`/`false`) |
| `monitoring_notification_channels` | Liste des noms de canaux de notification Cloud Monitoring |
| `uptime_check_names` | Liste des noms de configuration des tests de disponibilité ; vide lorsque le test de disponibilité est désactivé ou que le point de terminaison n'est pas accessible publiquement |

### Deployment Metadata {#deployment-metadata}

| Sortie | Description |
|---|---|
| `deployment_id` | Identifiant de déploiement unique (suffixe hexadécimal aléatoire généré automatiquement) |
| `tenant_id` | Identifiant de tenant dérivé de `tenant_id` |
| `resource_prefix` | Préfixe de nommage appliqué aux ressources GCP dans ce déploiement |
| `project_id` | ID du projet GCP |
| `project_number` | Numéro du projet GCP |

### Jobs {#jobs}

| Sortie | Description |
|---|---|
| `initialization_jobs` | Table de correspondance clé de job → nom du job Cloud Run pour tous les jobs d'initialisation approvisionnés |
| `nfs_setup_job` | Nom du job Cloud Run pour le job de configuration NFS ; `null` lorsqu'il n'est pas créé |

### CI/CD {#cicd}

| Sortie | Description |
|---|---|
| `cicd_enabled` | Indique si le pipeline CI/CD est activé |
| `github_repository_url` | URL du dépôt GitHub connecté à Cloud Build |
| `github_repository_owner` | Propriétaire / organisation du dépôt GitHub |
| `github_repository_name` | Nom du dépôt GitHub |
| `artifact_registry_repository` | Objet contenant `name`, `location` et `url` du dépôt Artifact Registry ; `null` ni un build personnalisé ni la CI/CD ne sont activés |
| `cloudbuild_trigger_name` | Nom du déclencheur Cloud Build ; `null` lorsque `enable_cicd_trigger` vaut `false` |
| `cloudbuild_trigger_id` | ID du déclencheur Cloud Build ; `null` lorsque `enable_cicd_trigger` vaut `false` |
| `cicd_configuration` | Objet avec les détails complets de la CI/CD (nom/ID du déclencheur, infos du dépôt, motif de branche, URL du registre, e-mail du compte de service) ; `null` lorsqu'aucun déclencheur n'existe |

### VPC Service Controls {#vpc-service-controls}

| Sortie | Description |
|---|---|
| `vpc_sc_enabled` | Indique si le périmètre VPC-SC a été créé avec succès |
| `vpc_sc_perimeter_name` | Nom de la ressource de périmètre de service VPC-SC ; `null` lorsqu'il n'est pas activé |
| `vpc_sc_dry_run_mode` | Indique si VPC-SC est en mode simulation (dry-run) (`true`) ou en application active (`false`) |
| `audit_logging_enabled` | Indique si les journaux d'audit Cloud au niveau du projet sont activés (reflète `enable_audit_logging`) |
| `artifact_registry_cmek_enabled` | Indique si le chiffrement CMEK d'Artifact Registry est configuré (reflète `enable_artifact_registry_cmek`) |
## Supprimer les ressources {#destroying-resources}

### Problème de suppression connu : libération de l'adresse IPv4 serverless {#known-deletion-issue-serverless-ipv4-address-release}

Lors de la suppression d'un déploiement Cloud Run, GCP peut conserver des adresses IPv4 sans serveur sur le sous-réseau VPC pendant 20 à 30 minutes, parfois environ deux heures, après la suppression du service Cloud Run. Si cela se produit lors du nettoyage, patientez (20 à 30 minutes, parfois environ deux heures) et réessayez la suppression. La deuxième tentative réussira une fois que GCP aura libéré les adresses réservées.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : App CloudRun](../labs/App_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
- [Guide de configuration du module App GKE](App_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Guide de configuration d'App Common](App_Common.md) — la configuration partagée par les deux cibles de déploiement.
