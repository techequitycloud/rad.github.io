---
title: "App Common — Guide de configuration"
description: "Référence de configuration partagée pour le module App — paramètres de la couche application consommés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/App_Common.md @ 2ea88681 sha256:10d5d98d0788 -->

# App Common — Guide de configuration {#app-common--configuration-guide}

## Vue d'ensemble {#overview}

App Common est la bibliothèque de fonctionnalités partagées qui sous-tend chaque déploiement d'application sur cette plateforme. Elle n'est **pas déployée directement par les utilisateurs**. Elle est plutôt consommée en interne par les deux moteurs de déploiement de socle — [App CloudRun](App_CloudRun.md) et [App GKE](App_GKE.md) — qui l'appellent automatiquement lorsque vous déployez un module d'application (tel que Django CloudRun ou Odoo GKE).

Considérez App Common comme la « boîte à outils d'infrastructure standard » de la plateforme. Chaque fois qu'une application est déployée, App Common se charge de découvrir l'environnement GCP déjà en place, d'y connecter l'application et de provisionner les services de support dont l'application a besoin (bases de données, buckets de stockage, secrets, surveillance, contrôles de sécurité et pipelines CI/CD).

Puisque App Common s'exécute dans le cadre de chaque déploiement, les améliorations et correctifs qui lui sont apportés bénéficient automatiquement à toutes les applications, sans aucune modification des modules d'application individuels.

Ce guide est organisé par **fonctionnalité** plutôt que par groupe de configuration : App Common est une bibliothèque partagée et n'expose aucune variable déployable via l'interface ni de sortie de premier niveau propre. Pour connaître les variables d'entrée destinées aux utilisateurs et les sorties de déploiement d'un déploiement réel, consultez le [Guide de configuration App GKE](App_GKE.md) et le [Guide de configuration App CloudRun](App_CloudRun.md).

## Services GCP déployés {#deployed-gcp-services}

App Common ne se déploie pas de manière indépendante. Pour le compte de chaque déploiement d'application, il provisionne et configure les services GCP suivants. Chaque fonctionnalité correspond à un ou plusieurs services Google Cloud, décrits en détail dans les sections ci-dessous.

| Fonctionnalité | Service Google Cloud | Remarques |
|---|---|---|
| Networking | Compute Engine (VPC, Subnets, Firewall) | Découvre le VPC partagé et les balises de pare-feu |
| Database | Cloud SQL | Provisionne les bases de données de l'application et les utilisateurs sur l'instance partagée |
| Storage | Cloud Storage (GCS) | Buckets de données d'application et buckets de sauvegarde |
| File Storage | Cloud Filestore / Compute Engine NFS VM | Découvre le stockage NFS partagé pour le partage de fichiers multi-instance |
| Container Images | Artifact Registry, Cloud Build | Découverte du registre d'images et builds d'images Kaniko |
| IAM | IAM (liaisons de rôles de compte de service) | Liaisons de moindre privilège pour la charge de travail et Cloud Build |
| Secrets | Secret Manager, Pub/Sub | Génération de mots de passe, validation et notifications de rotation |
| Monitoring | Cloud Monitoring | Politiques d'alerte, canaux de notification, tests de disponibilité et tableaux de bord |
| CI/CD *(optionnel)* | Cloud Build (v2 GitHub), Cloud Deploy | Connexions GitHub et pipelines de livraison multi-étape |
| Security *(optionnel)* | Binary Authorization, Container Analysis, VPC Service Controls | Attestation d'images et périmètres d'API |
| Encryption *(optionnel)* | Cloud KMS | Trousseau CMEK et CryptoKeys pour GCS et Artifact Registry |
| Password Rotation *(optionnel)* | Cloud Run Jobs, Eventarc | Job `pw-rotator` et dispatcheur `rot-dispatch` |

---

## Réseau {#networking}

### VPC Network Discovery {#vpc-network-discovery}

App Common découvre automatiquement le réseau VPC et les sous-réseaux provisionnés par Services GCP. Il identifie les sous-réseaux présents dans chaque région, associe les régions à leurs sous-réseaux et collecte les balises de pare-feu du réseau utilisées pour acheminer correctement le trafic. Cela signifie que les charges de travail des applications sont connectées au bon réseau privé sans configuration manuelle — les services Cloud Run dotés d'une sortie VPC directe (direct VPC egress) et les pods GKE reçoivent tous deux automatiquement l'emplacement réseau et les attributions de balises de pare-feu corrects.

### Explorer dans GCP {#exploring-in-gcp}

Console : **VPC network** (Réseau VPC) → **VPC networks** (Réseaux VPC) → sélectionnez le réseau → onglet **Subnets** (Sous-réseaux) pour voir les sous-réseaux par région ; onglet **Firewall** (Pare-feu) pour voir les règles et leurs balises cible.

```bash
# List VPC networks in the project
gcloud compute networks list --project=PROJECT_ID

# List subnets with their regions and CIDRs
gcloud compute networks subnets list \
  --network=NETWORK_NAME \
  --project=PROJECT_ID \
  --format="table(name,region,ipCidrRange)"

# Show firewall rules and their target tags
gcloud compute firewall-rules list \
  --filter="network:NETWORK_NAME" \
  --format="table(name,targetTags.list(),allowed[].map().firewall_rule().list())" \
  --project=PROJECT_ID
```

---

## Base de données {#database}

### Cloud SQL Integration {#cloud-sql-integration}

App Common découvre l'instance Cloud SQL que Services GCP a provisionnée pour le projet. Il lit le nom de connexion de l'instance, son adresse IP interne et la version du moteur de base de données, puis génère un mot de passe de base de données aléatoire et sécurisé qu'il stocke dans Secret Manager. Il provisionne également la base de données spécifique de l'application et l'utilisateur de base de données sur l'instance partagée, de sorte que chaque application dispose de ses propres identifiants isolés tout en partageant l'infrastructure Cloud SQL sous-jacente.

Le secret du mot de passe de base de données suit la convention de nommage `secret-INSTANCE_NAME-SERVICE_NAME`, où `SERVICE_NAME` est l'identifiant propre à l'application `{application_name}{tenant_id}{hash}` — chaque application d'un locataire dispose ainsi de son propre secret distinct. Les charges de travail des applications récupèrent ce secret à l'exécution (runtime) via Secret Manager plutôt que de le recevoir en tant que simple variable d'environnement.

### Explorer dans GCP {#exploring-in-gcp-1}

Console : **SQL** → sélectionnez l'instance → onglet **Databases** (Bases de données) pour voir les bases de données provisionnées ; onglet **Users** (Utilisateurs) pour voir les utilisateurs provisionnés.

```bash
# List Cloud SQL instances
gcloud sql instances list --project=PROJECT_ID

# Describe a specific instance (connection name, IP addresses, version)
gcloud sql instances describe INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="yaml(connectionName,ipAddresses,databaseVersion,region)"

# List databases on an instance
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID

# List users on an instance
gcloud sql users list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID
```

---

## Stockage {#storage}

### Cloud Storage Buckets {#cloud-storage-buckets}

App Common provisionne un ou plusieurs buckets GCS destinés à l'application. Les buckets sont créés avec le versionnage, l'accès uniformisé au niveau du bucket (uniform bucket-level access) et la prévention de l'accès public activés par défaut. Des règles de cycle de vie sont appliquées pour transférer ou supprimer automatiquement les objets en fonction de leur âge et des conditions de version, ce qui permet de maintenir des coûts de stockage prévisibles. Un bucket de sauvegarde dédié est également créé pour chaque application avec une période de rétention configurable.

Lorsque le chiffrement CMEK est activé (voir la section CMEK ci-dessous), tous les buckets sont chiffrés à l'aide d'une clé KMS gérée par le client.

### Explorer dans GCP {#exploring-in-gcp-2}

Console : **Cloud Storage** → **Buckets** — filtrez par le préfixe de ressource de l'application pour trouver ses buckets.

```bash
# List buckets belonging to an application (replace PREFIX with the app's resource prefix)
gcloud storage buckets list \
  --filter="name:PREFIX*" \
  --project=PROJECT_ID

# Show bucket details including versioning, lifecycle, and encryption
gcloud storage buckets describe gs://BUCKET_NAME

# List lifecycle rules on a bucket
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="json(lifecycle)"
```

---

## File Storage {#file-storage}

### Cloud Filestore and NFS Discovery {#cloud-filestore-and-nfs-discovery}

Pour les applications qui nécessitent un stockage de fichiers partagé (par exemple, un CMS avec des médias téléchargés par les utilisateurs partagés entre plusieurs instances), App Common découvre l'infrastructure NFS mise à disposition par Services GCP. Il prend en charge deux types : les instances Cloud Filestore gérées et les serveurs NFS basés sur GCE. Lorsque les deux sont présents, l'instance Filestore a la priorité. Le point de terminaison (endpoint) NFS découvert est mis à la disposition de la charge de travail de l'application afin qu'elle puisse monter le système de fichiers partagé au démarrage.

### Explorer dans GCP {#exploring-in-gcp-3}

Console : **Filestore** → **Instances** pour voir les instances NFS gérées et leurs adresses IP.

```bash
# List Filestore instances in the project
gcloud filestore instances list --project=PROJECT_ID

# Describe a specific Filestore instance (IP address, capacity, tier)
gcloud filestore instances describe INSTANCE_NAME \
  --zone=ZONE \
  --project=PROJECT_ID \
  --format="yaml(networks,fileShares,tier)"
```

---

## Container Images {#container-images}

### Artifact Registry {#artifact-registry}

App Common découvre le référentiel Artifact Registry partagé provisionné par Services GCP. Ce référentiel stocke toutes les images de conteneurs d'applications ainsi que les images d'utilitaires de base de données. L'emplacement et l'ID du référentiel découvert sont utilisés à la fois par le processus de construction des conteneurs et par les déclencheurs (triggers) du pipeline CI/CD pour garantir que les images sont envoyées (pushed) vers le bon registre et récupérées (pulled) depuis celui-ci.

### Explorer dans GCP {#exploring-in-gcp-4}

Console : **Artifact Registry** → **Repositories** (Référentiels) → sélectionnez le référentiel → parcourez les images et les tags.

```bash
# List Artifact Registry repositories in the project
gcloud artifacts repositories list --project=PROJECT_ID

# List images in a repository
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME \
  --include-tags

# Show details of a specific image including its digest
gcloud artifacts docker images describe \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME/IMAGE_NAME:TAG
```

### Container Image Building {#container-image-building}

Lorsqu'un module d'application inclut une construction de conteneur personnalisée, App Common utilise **Cloud Build** avec Kaniko pour construire l'image à partir du code source et l'envoyer vers Artifact Registry. Le build est déclenché automatiquement lors du déploiement et relancé dès que le Dockerfile, le contexte de build ou les arguments de build changent. Les journaux de build sont disponibles dans l'historique de Cloud Build.

### Explorer dans GCP {#exploring-in-gcp-5}

Console : **Cloud Build** → **History** (Historique) — filtrez par déclencheur (trigger) ou par nom d'image pour trouver les exécutions de build d'une application spécifique.

```bash
# List recent Cloud Build builds (most recent first)
gcloud builds list \
  --project=PROJECT_ID \
  --limit=20

# Stream logs for a specific build
gcloud builds log BUILD_ID --project=PROJECT_ID

# List builds filtered by a specific image tag
gcloud builds list \
  --filter="images:IMAGE_NAME" \
  --project=PROJECT_ID
```

---

## IAM {#iam}

### Workload Identity and Role Bindings {#workload-identity-and-role-bindings}

App Common configure les liaisons IAM nécessaires pour que le compte de service de chaque application fonctionne avec un accès de moindre privilège. Plus précisément, il accorde au compte de service de la charge de travail :

- **Secret Manager** — `roles/secretmanager.secretAccessor` sur le secret du mot de passe de la base de données et sur tout secret supplémentaire déclaré par l'application. Les secrets dans lesquels la charge de travail écrit elle-même (par exemple, un hook post-installation qui stocke une valeur générée) reçoivent en plus `roles/secretmanager.secretVersionManager`. Ces attributions par secret constituent le seul accès de la charge de travail à Secret Manager : aucun compte d'exécution ou de build ne détient de rôle Secret Manager au niveau du projet. Le mot de passe root de Cloud SQL fait exception à la propriété par application — le secret et son attribution aux comptes d'exécution du locataire appartiennent à `Services GCP`, car chaque application de l'instance partage cette unique liaison et une liaison appartenant à une application a été révoquée pour l'ensemble d'entre elles dès qu'une application a été détruite. L'attribution `root_password` s'applique ici uniquement à une instance que l'application a créée en mode intégré (inline).
- **Cloud Storage** — `roles/storage.objectAdmin` et `roles/storage.legacyBucketReader` sur chacun des buckets GCS de l'application.

Lorsque la CI/CD est activée, App Common accorde également au compte de service Cloud Build le rôle de déploiement approprié (`roles/run.developer` ou `roles/container.developer`) ainsi que la capacité d'agir en tant que compte de service de la charge de travail.

### Explorer dans GCP {#exploring-in-gcp-6}

Console : **IAM & Admin** (IAM et administration) → **IAM** — filtrez par l'adresse e-mail du compte de service de l'application pour afficher ses liaisons. Pour les liaisons par ressource (secrets, buckets), consultez l'onglet **Permissions** sur la ressource individuelle.

```bash
# Show IAM bindings for the project (filter by service account)
gcloud projects get-iam-policy PROJECT_ID \
  --flatten="bindings[].members" \
  --filter="bindings.members:serviceAccount:SA_EMAIL" \
  --format="table(bindings.role)"

# Show IAM policy on a specific GCS bucket
gcloud storage buckets get-iam-policy gs://BUCKET_NAME

# Show IAM policy on a specific Secret Manager secret
gcloud secrets get-iam-policy SECRET_NAME --project=PROJECT_ID
```

---

## Secrets {#secrets}

### Secret Manager {#secret-manager}

App Common gère l'ensemble du cycle de vie des secrets d'application dans Secret Manager. Pour chaque déploiement, il :

- Génère un mot de passe de base de données aléatoire et le stocke en tant que secret versionné.
- Valide que tous les secrets supplémentaires déclarés par le module d'application (clés d'API, identifiants tiers, etc.) existent déjà dans Secret Manager avant que le déploiement ne se poursuive.
- Crée un topic Pub/Sub pour recevoir les notifications de rotation des secrets selon un intervalle de rotation configurable.

Les secrets sont référencés par les charges de travail des applications à l'exécution — les services Cloud Run les résolvent en tant que variables d'environnement au démarrage, tandis que les charges de travail GKE les reçoivent sous forme de secrets Kubernetes.

### Explorer dans GCP {#exploring-in-gcp-7}

Console : **Secret Manager** — filtrez par le préfixe de ressource de l'application pour trouver ses secrets. Cliquez sur un secret pour afficher ses versions, son calendrier de rotation et ses journaux d'audit d'accès.

```bash
# List secrets in the project (filter by prefix)
gcloud secrets list \
  --filter="name:PREFIX" \
  --project=PROJECT_ID

# Show details of a secret including rotation schedule
gcloud secrets describe SECRET_NAME --project=PROJECT_ID

# List versions of a secret
gcloud secrets versions list SECRET_NAME --project=PROJECT_ID

# Access a secret's current value (requires secretmanager.versions.access permission)
gcloud secrets versions access latest \
  --secret=SECRET_NAME \
  --project=PROJECT_ID
```

### Automatic Password Rotation {#automatic-password-rotation}

Lorsque la rotation automatique des mots de passe est activée pour une application, App Common déploie une architecture de rotation composée de trois éléments :

1. **Cloud Run Job** (`SERVICE_NAME-pw-rotator`) — exécute la rotation : génère un nouveau mot de passe, met à jour l'utilisateur Cloud SQL, ajoute la nouvelle version du secret, attend la propagation, puis désactive l'ancienne version. Cette approche sans interruption (zero-downtime) garantit que les charges de travail en cours d'exécution ne sont jamais perturbées.
2. **Cloud Run Service** (`SERVICE_NAME-rot-dispatch`) — un dispatcheur léger avec mise à l'échelle à zéro (scale-to-zero) qui fait le lien entre le déclencheur Eventarc et le job de rotation.
3. **Eventarc trigger** (`SERVICE_NAME-pw-rot-trigger`) — déclenche le dispatcheur chaque fois que Secret Manager émet une notification de rotation sur le topic Pub/Sub.

Ces trois ressources sont limitées à l'application (app-scoped) : elles sont préfixées par le `SERVICE_NAME` du déploiement, de sorte que chaque application d'un locataire fait tourner ses propres identifiants de manière indépendante.

### Explorer dans GCP {#exploring-in-gcp-8}

Console : **Cloud Run** — recherchez `SERVICE_NAME-pw-rotator` (Job) et `SERVICE_NAME-rot-dispatch` (Service) dans la région de l'application. **Eventarc** → **Triggers** (Déclencheurs) pour voir le déclencheur de rotation.

```bash
# List Cloud Run Jobs in the project
gcloud run jobs list --project=PROJECT_ID --region=REGION

# Show details of the rotation job
gcloud run jobs describe SERVICE_NAME-pw-rotator \
  --project=PROJECT_ID \
  --region=REGION

# List Eventarc triggers
gcloud eventarc triggers list \
  --project=PROJECT_ID \
  --location=REGION
```

---

## Surveillance {#monitoring}

### Alert Policies and Notification Channels {#alert-policies-and-notification-channels}

App Common crée des politiques d'alerte Cloud Monitoring pour chaque application. Par défaut, il provisionne :

- Une **alerte d'utilisation du processeur** (CPU utilization alert) — se déclenche lorsque l'utilisation du processeur dépasse 90 % pendant 60 secondes.
- Une **alerte d'utilisation de la mémoire** (memory utilization alert) — se déclenche lorsque l'utilisation de la mémoire dépasse 90 % pendant 60 secondes.
- Une **alerte de taux d'erreur 5xx** (`SERVICE_NAME-5xx-error-rate-alert`) — se déclenche lorsqu'un service Cloud Run renvoie plus de 5 erreurs de serveur en 5 minutes. Les alertes d'utilisation ne peuvent pas détecter un service en panne (un conteneur défectueux ne consomme pas de processeur), mais les nombres de requêtes sont émis par requête, de sorte qu'un conteneur répondant par 503 est intercepté. Un service qui ne reçoit aucun trafic ne déclenche rien. Elle surveille les métriques de requêtes Cloud Run ; définissez `error_rate_alert_enabled = false` pour la supprimer là où des réponses 5xx sont attendues.

Ces trois alertes notifient les adresses e-mail désignées comme utilisateurs de support pour le déploiement et envoient une nouvelle notification toutes les 30 minutes tant que la condition persiste. Les applications peuvent également définir des politiques d'alerte personnalisées supplémentaires avec leurs propres filtres, seuils et périodes d'agrégation.

### Uptime Checks {#uptime-checks}

Lorsque le point de terminaison de l'application est accessible publiquement, App Common provisionne également un **test de disponibilité** Cloud Monitoring (`SERVICE_NAME-uptime-check`) qui sonde le chemin configuré via HTTP(S) à partir de plusieurs emplacements mondiaux, ainsi qu'une **alerte d'échec de test correspondante (créée uniquement lorsque `support_users` n'est pas vide)** (`SERVICE_NAME-uptime-check-alert`) qui se déclenche lorsque le point de terminaison est injoignable pendant 5 minutes. Le chemin, le délai d'attente (timeout) et l'intervalle du test sont configurables ; le module de socle détermine si le point de terminaison est publiquement accessible et ignore le test s'il ne l'est pas.

### Explorer dans GCP {#exploring-in-gcp-9}

Console : **Monitoring** → **Alerting** (Alertes) → **Policies** (Politiques) — filtrez par le nom de l'application pour trouver ses alertes. **Alerting** (Alertes) → **Notification channels** (Canaux de notification) pour voir les canaux de messagerie.

```bash
# List alert policies in the project
gcloud alpha monitoring policies list --project=PROJECT_ID

# List notification channels
gcloud alpha monitoring channels list --project=PROJECT_ID
```

### Cloud Monitoring Dashboards {#cloud-monitoring-dashboards}

App Common crée un tableau de bord Cloud Monitoring préconfiguré et adapté à la plateforme de déploiement :

- **Cloud Run** — affiche le nombre de requêtes, la latence des requêtes au 95e centile (p95), le nombre d'instances de conteneurs et l'utilisation du processeur, filtrés par nom de service.
- **GKE** — affiche l'utilisation du processeur, l'utilisation de la mémoire, le nombre de redémarrages de pods et le trafic sortant (egress), filtrés par espace de noms Kubernetes.

### Explorer dans GCP {#exploring-in-gcp-10}

Console : **Monitoring** → **Dashboards** (Tableaux de bord) — recherchez le tableau de bord nommé d'après l'application ou le service.

```bash
# List custom dashboards in the project
gcloud monitoring dashboards list --project=PROJECT_ID
```

---

## CI/CD {#cicd}

### Cloud Build v2 GitHub Integration {#cloud-build-v2-github-integration}

Lorsque la CI/CD est activée pour une application, App Common établit une connexion Cloud Build v2 à GitHub à l'aide d'un jeton OAuth et d'une installation de l'application GitHub. Il crée ensuite une ressource de référentiel Cloud Build v2 liée au référentiel GitHub de l'application. Cette connexion permet aux déclencheurs Cloud Build de répondre aux événements de type push et aux activités de pull request dans GitHub.

### Explorer dans GCP {#exploring-in-gcp-11}

Console : **Cloud Build** → **Repositories (2nd gen)** (Référentiels [2e gén.]) — recherchez la connexion et le référentiel lié pour l'application.

```bash
# List Cloud Build v2 connections
gcloud builds connections list \
  --project=PROJECT_ID \
  --region=REGION

# List Cloud Build v2 repositories linked to a connection
gcloud builds repositories list \
  --connection=CONNECTION_NAME \
  --project=PROJECT_ID \
  --region=REGION
```

### Cloud Deploy Delivery Pipelines {#cloud-deploy-delivery-pipelines}

Pour les applications utilisant la livraison multi-étape (multi-stage delivery), App Common provisionne un pipeline de livraison **Cloud Deploy** comportant des étapes de promotion ordonnées (par exemple, `dev → staging → prod`). Chaque étape correspond à une cible nommée (un service Cloud Run ou un cluster GKE) et peut être configurée avec :

- **Des barrières d'approbation manuelle** (manual approval gates) — un opérateur humain doit approuver la promotion vers l'étape suivante.
- **Une promotion automatique** (auto-promotion) — le pipeline avance automatiquement vers l'étape suivante en cas de déploiement réussi.

Un bucket GCS est créé pour stocker la configuration Skaffold et les manifestes de déploiement par étape. L'agent de service de Cloud Deploy reçoit les permissions nécessaires pour déployer sur Cloud Run ou GKE.

### Explorer dans GCP {#exploring-in-gcp-12}

Console : **Cloud Deploy** → **Delivery pipelines** (Pipelines de livraison) — sélectionnez le pipeline pour voir ses étapes, ses versions (releases) et l'historique des déploiements (rollouts).

```bash
# List Cloud Deploy delivery pipelines
gcloud deploy delivery-pipelines list \
  --project=PROJECT_ID \
  --region=REGION

# Describe a pipeline and its stages
gcloud deploy delivery-pipelines describe PIPELINE_NAME \
  --project=PROJECT_ID \
  --region=REGION

# List releases for a pipeline
gcloud deploy releases list \
  --delivery-pipeline=PIPELINE_NAME \
  --project=PROJECT_ID \
  --region=REGION
```

---

## Sécurité {#security}

### Binary Authorization {#binary-authorization}

Lorsque Binary Authorization est activé, App Common signe les images de conteneurs. Cela ne bloque rien en soi : la politique par défaut (`ALWAYS_ALLOW`) laisse s'exécuter chaque image, et les images ne sont refusées que lorsque la politique du projet exige des attestations. Il provisionne :

- Une **clé de signature asymétrique Cloud KMS** utilisée pour signer les empreintes (digests) des images.
- Une **note Container Analysis** et un **attestateur** (`pipeline-attestor`) référencés par la politique Binary Authorization.
- Une **politique Binary Authorization** pour l'ensemble du projet, lors de la première configuration uniquement.

Après chaque construction de conteneur réussie, l'image de l'application est signée à l'aide de la clé KMS et une attestation est enregistrée dans Container Analysis. Le mode de la politique est `ALWAYS_ALLOW` (par défaut), `REQUIRE_ATTESTATION` ou `ALWAYS_DENY` ; il n'est lu que lors de la première configuration du projet.

### Explorer dans GCP {#exploring-in-gcp-13}

Console : **Binary Authorization** → **Policy** (Politique) pour voir le mode d'application et les attestateurs. **Security** (Sécurité) → **Container Analysis** → **Occurrences** pour voir les enregistrements d'attestation.

```bash
# Show the current Binary Authorization policy
gcloud container binauthz policy export --project=PROJECT_ID

# List attestors in the project
gcloud container binauthz attestors list --project=PROJECT_ID

# List attestations for an image digest
gcloud container binauthz attestations list \
  --attestor=pipeline-attestor \
  --attestor-project=PROJECT_ID \
  --artifact-url=IMAGE_URI@sha256:DIGEST
```

### VPC Service Controls {#vpc-service-controls}

Lorsque VPC Service Controls est activé, App Common configure un périmètre Access Context Manager autour du projet pour restreindre quelles identités et quels réseaux peuvent appeler les API GCP protégées. Le périmètre couvre les services clés utilisés par la plateforme, notamment Cloud Run, GKE, Cloud SQL, Secret Manager, Cloud Storage, Artifact Registry, Cloud Build, KMS et Pub/Sub.

App Common découvre automatiquement l'ID de l'organisation à partir du projet et des plages CIDR des sous-réseaux VPC, puis construit quatre niveaux d'accès :

- **Accès VPC** (VPC access) — trafic provenant des sous-réseaux VPC du projet.
- **Accès administrateur** (Admin access) — plages IP d'administrateur spécifiées.
- **Accès IAP** (IAP access) — l'agent de service Identity-Aware Proxy.
- **Accès CI/CD** (CI/CD access) — le compte de service Cloud Build et l'identité de déploiement.

Un mode simulation (dry-run) est disponible pour auditer les violations de périmètre avant d'appliquer la politique.

### Explorer dans GCP {#exploring-in-gcp-14}

Console : **VPC Service Controls** — affichez la politique d'accès et le périmètre du projet.

```bash
# List Access Context Manager access policies (requires org-level access)
gcloud access-context-manager policies list \
  --organization=ORG_ID

# List service perimeters in a policy
gcloud access-context-manager perimeters list \
  --policy=POLICY_NAME

# Describe a specific perimeter
gcloud access-context-manager perimeters describe PERIMETER_NAME \
  --policy=POLICY_NAME
```

---

## Encryption {#encryption}

### Customer-Managed Encryption Keys (CMEK) {#customer-managed-encryption-keys-cmek}

Lorsque CMEK est activé, App Common provisionne et gère des clés Cloud KMS afin que les buckets Cloud Storage et le référentiel Artifact Registry soient chiffrés avec des clés gérées par le client plutôt que par Google. Il :

- Découvre tout trousseau de clés KMS existant créé par Services GCP (préfixe `PROJECT_ID-cmek-`) et le réutilise ; il crée un nouveau trousseau uniquement s'il n'en existe aucun.
- Provisionne une CryptoKey `storage-key` pour le chiffrement des buckets GCS et accorde au compte de service Cloud Storage la permission `roles/cloudkms.cryptoKeyEncrypterDecrypter` sur celle-ci.
- Provisionne éventuellement une CryptoKey `artifact-registry-key` et accorde à l'agent de service Artifact Registry la même permission.

Au moment de l'évaluation (plan time), App Common vérifie également s'il existe des versions de clés KMS planifiées pour destruction ou désactivées, et les restaure avant de provisionner les ressources chiffrées — évitant ainsi toute perte de données accidentelle due à l'expiration d'une version de clé.

### Explorer dans GCP {#exploring-in-gcp-15}

Console : **Security** (Sécurité) → **Key Management** (Gestion des clés) — recherchez le trousseau nommé `PROJECT_ID-cmek-keyring` et ses clés.

```bash
# List KMS keyrings in a location
gcloud kms keyrings list \
  --location=REGION \
  --project=PROJECT_ID

# List keys in a keyring
gcloud kms keys list \
  --keyring=KEYRING_NAME \
  --location=REGION \
  --project=PROJECT_ID

# Describe a key and show its key versions
gcloud kms keys describe KEY_NAME \
  --keyring=KEYRING_NAME \
  --location=REGION \
  --project=PROJECT_ID

# List key versions and their states
gcloud kms keys versions list \
  --key=KEY_NAME \
  --keyring=KEYRING_NAME \
  --location=REGION \
  --project=PROJECT_ID
```

---

## Deployment Inputs and Outputs {#deployment-inputs-and-outputs}

App Common est une bibliothèque partagée interne. Elle ne possède aucune variable d'entrée déployable via l'interface et n'expose aucune sortie de déploiement de premier niveau propre — ses fonctionnalités sont toujours consommées par l'intermédiaire d'un module de socle. Pour connaître les variables de configuration destinées aux utilisateurs et les sorties renvoyées après un déploiement réussi, consultez le [Guide de configuration App GKE](App_GKE.md) et le [Guide de configuration App CloudRun](App_CloudRun.md).

## Guides associés {#related-guides}

- [Module App CloudRun — Guide de configuration](App_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Module App GKE — Guide de configuration](App_GKE.md) — cette configuration déployée sur GKE.
