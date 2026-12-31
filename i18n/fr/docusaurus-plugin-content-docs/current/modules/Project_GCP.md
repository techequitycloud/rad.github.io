---
title: "Project GCP — Garde-fous du bac à sable de niveau 0"
description: "Référence de configuration pour le module RAD Project GCP — le module de niveau 0 qui définit la liste blanche des API, les plafonds de quotas et la création optionnelle de projets de bac à sable, appliqué avant Services GCP."
---

<!-- translated-from: docs/modules/Project_GCP.md @ 2ea88681 sha256:7c6a0b4a1c36 -->

# Project GCP — Garde-fous du bac à sable de niveau 0 {#project-gcp--tier-0-sandbox-guardrails}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Project_GCP.png" alt="Project GCP — Tier-0 Sandbox Guardrails" style={{maxWidth: "100%", borderRadius: "8px"}} />

`Project GCP` est le module de **niveau 0** (Tier-0) de la plateforme — le seul module de ce catalogue appliqué *avant* `Services GCP`. Il ne déploie pas d'application ni d'infrastructure d'application partagée ; il durcit **le projet lui-même** : quelles API Google Cloud ont le droit d'être activées, un ensemble de plafonds de quotas auto-imposés et — en option — la création du projet de bac à sable et d'une identité de déploiement au moindre privilège pour y opérer une fois créé.

**Ordre de déploiement :**

```
Project GCP  →  Services GCP  →  App CloudRun / App GKE  →  Application Modules
```

Contrairement à tous les autres modules de ce catalogue, `Project GCP` n'est pas censé être exécuté par la même identité, le même pipeline ou la même action orientée participant qui déploie des applications — voir « Deux identités, délibérément séparées » ci-dessous.

---

## Ce qu'il gère {#what-it-manages}

| Fichier | Ressource | Régit |
|---|---|---|
| `apis.tf` | `google_project_service` | Les API Google Cloud activées sur le projet cible |
| `quotas.tf` | `google_cloud_quotas_quota_preference` | Les plafonds de quotas auto-imposés (CPU régional Cloud Run, CPU régional Compute Engine, GPU à l'échelle du projet, mémoire régionale Redis, trois paliers Filestore, un plafond de scan quotidien BigQuery sur le développement/production, et 81 quotas d'accélérateurs Vertex AI) |
| `project.tf` | `google_project`, `google_project_iam_member`, `google_iam_deny_policy`, `google_resource_manager_lien` | La création optionnelle de projet, l'IAM au moindre privilège pour une identité de déploiement distincte, une règle de refus (deny policy) empêchant cette identité d'augmenter ses propres plafonds de quotas, et une liaison de suppression (deletion lien) |
| `validation.tf` | blocs `check` | Les gardes-fous de régression au moment du plan (plan-time) (le plancher des API ne peut jamais diminuer ; `create_project` requiert ses variables d'identité associées) |
| `budget.tf` | `google_billing_budget` | Un budget de facturation ciblant le projet créé, afin qu'une alerte de dépenses nomme le bac à sable d'un utilisateur |

**Les garde-fous de politiques d'organisation au niveau du dossier (refus d'IP externe, restrictions sur les clés de compte de service, liste blanche `gcp.restrictServiceUsage`, etc.) ne sont *pas* gérés par ce module** — voir « Politiques d'organisation au niveau du dossier » ci-dessous.

---

## Pourquoi un module séparé, appliqué par une identité séparée {#why-a-separate-module-applied-by-a-separate-identity}

Tous les autres modules de ce catalogue supposent une identité de déploiement limitée au projet. `Project GCP` a besoin d'un IAM au niveau de l'*organisation ou du dossier* (`orgpolicy.policyAdmin`/`iam.denyAdmin` au niveau de l'organisation, permissions de classe `serviceusage.serviceUsageAdmin` pour écrire les listes blanches d'API et les préférences de quotas) — un niveau de confiance matériellement différent de tout ce qui se trouve en aval. Il est conçu pour être appliqué par un administrateur de plateforme empruntant l'identité (impersonation) d'un compte de service dédié exclusivement à cet usage (`rad-guardrails-admin` dans le cadre du propre déploiement de cette plateforme), jamais connecté à un déclencheur Cloud Build, une Cloud Function ou un chemin Pub/Sub qu'une action de participant pourrait atteindre. Une identité qui peut à la fois exécuter du Terraform arbitraire sur demande *et* réécrire les garde-fous de l'organisation elle-même anéantirait la raison d'être de ces garde-fous.

---

## Deux identités, délibérément séparées {#two-identities-deliberately-separate}

| Identité | Variable | Rôle |
|---|---|---|
| **Créateur de ressource** | `resource_creator_identity` | Emprunté pour *exécuter* ce module. Applique la liste blanche d'API et les préférences de quotas ; lorsque `create_project = true`, crée le projet lui-même (GCP lui accorde automatiquement `roles/owner` sur le projet qu'il crée — il n'existe aucun moyen documenté de supprimer ce comportement). |
| **Identité de déploiement** | `deploying_identity_email` | L'identité qui exécute réellement `Services GCP` / les déploiements de modules d'application *à l'intérieur* du nouveau projet une fois qu'il existe. Reçoit l'ensemble de rôles `deploying_identity_bundle` décrit ci-dessous — **jamais** Propriétaire (Owner). |
| **Déployé par (humain)** | `deployed_by_email` | L'humain qui a demandé le déploiement. Reçoit un ensemble de rôles **dépendant du palier** : lecture seule dans `sandbox` et `lab` ; lecture seule plus rôles d'opérateur dans `production` ; lecture seule plus rôles de build et de déploiement dans `development`. |

Cette séparation est l'élément clé : l'identité qui définit les garde-fous n'est jamais la même — ni accessible via le même chemin déclenché par l'utilisateur — que celle qui opère à l'intérieur.

---

## La liste blanche d'API à plancher additif {#the-additive-floor-api-allowlist}

`apis.tf` active un plancher codé en dur d'API (`local.baseline_required_apis` dans `main.tf`) fusionné avec `var.additional_apis` — la variable ne peut qu'**ajouter** au plancher ; rien dans ce module ne peut le réduire. Le contrôle `api_floor_never_shrinks` de `validation.tf` existe purement en tant que garde-fou de régression contre une modification future introduisant accidentellement un filtre ou une soustraction.

Le plancher a été vérifié par grep par rapport à `Services_GCP`, `App_CloudRun` et `App_GKE` — l'ensemble réel de chaînes `*.googleapis.com` qu'une ressource de ces trois modules lit — et non la liste plus large que le propre `default_apis` de `Services_GCP` active (laquelle active également plusieurs API qu'aucune ressource de ces trois modules ne consomme, par ex. Gmail, Calendar, Docs, Drive, Vertex AI) :

```
billingbudgets · compute · servicenetworking · sqladmin · run · cloudbuild
artifactregistry · secretmanager · iam · iamcredentials · file · redis
cloudresourcemanager · logging · monitoring · storage · cloudscheduler
certificatemanager · iap · binaryauthorization · eventarc · container
cloudkms · containeranalysis · ondemandscanning · pubsub · accesscontextmanager
clouddeploy · securitycenter · gkebackup · firestore · dns · servicedirectory
gkehub · gkeconnect · anthosconfigmanagement · anthospolicycontroller · mesh
```

Cela représente 38 API (chaque entrée ci-dessus correspond à `<name>.googleapis.com`), vérifié le 13-08-2026 en comptant `local.baseline_required_apis` dans `main.tf`. Ajoutez tout ce dont une intégration spécifique à une application a besoin au-delà de ce plancher — par ex. `aiplatform.googleapis.com` pour une application alimentée par Vertex AI — via `additional_apis` ; l'élément est automatiquement intégré à la fois dans l'activation et dans la sortie de la liste blanche.

Deux entrées ont un historique qu'il est bon de connaître. **`alloydb` a été supprimée** le 11-08-2026 lorsqu'AlloyDB a été retiré des listes blanches des dossiers de bac à sable/développement et ajouté à la liste des refus de production sur une décision explicite de coût — la laisser dans le plancher ferait échouer `google_project_service` sur tout nouveau projet. **`billingbudgets` a été ajoutée** parce que l'appel `google_billing_budget` de `budget.tf` est imputé en matière de quotas à *ce* projet ; sans elle, l'apply échoue avec un message brut `Error 403: The caller does not have permission`, qui ressemble à un problème IAM alors qu'il n'en est rien (confirmé en direct le 11-08-2026 sur les déploiements 605ab251 et d5f4b359). Une supprimée, une ajoutée — ce qui explique pourquoi le total est toujours de 38.

**`dns` et `servicedirectory` figurent sur le plancher parce que la création de clusters GKE Autopilot les appelle inconditionnellement**, et non parce qu'un module les configure. Autopilot provisionne une zone gérée Cloud DNS sous périmètre VPC pour le DNS du cluster et appelle Service Directory (`ManagedResourceService.AddServiceBundle`) lors de l'initialisation du cluster. Aucune des deux n'est optionnelle et aucune ne peut être désactivée. Omettre `dns` bloque purement et simplement la création de `google_container_cluster` avec `Error 403: Request is disallowed by organization's constraints/gcp.restrictServiceUsage constraint ... attempting to use service 'dns.googleapis.com'` ; omettre `servicedirectory` laisse le cluster bloqué dans `ERROR` avec le message équivalent pour `servicedirectory.googleapis.com`. Les deux ont été confirmés en direct lors du déploiement d'un module GKE dans un projet géré par RAD.

**Cela active l'API sur le projet.** Cela ne décide pas en soi si l'API est *autorisée* — voir la section suivante.

---

## Politiques d'organisation au niveau du dossier (non gérées ici) {#folder-level-org-policies-not-managed-here}

Les garde-fous de politiques d'organisation au niveau du dossier — refus `compute.vmExternalIpAccess`, création/téléchargement de clés de compte de service désactivés, restriction d'IP publique Cloud SQL, et (la restriction complémentaire à la propre liste blanche d'API de ce module) `gcp.restrictServiceUsage`, qui contrôle quelles API sont *autorisées à être activées n'importe où dans le dossier* — ont initialement été mis en œuvre dans ce module avant d'être supprimés.

**Pourquoi cette suppression :** GCP n'autorise qu'un seul objet de politique par paire `(folder, constraint)`. Chaque projet de bac à sable partageant un dossier disposait de son propre état Terraform estimant qu'il possédait exactement la même ressource au niveau du dossier — ce qui a été confirmé en direct comme provoquant une réelle dérive (l'apply d'un projet écrasant silencieusement la politique de dossier d'un autre) et, pire encore, signifiait que la suppression de l'état d'un *quelconque* projet de bac à sable détruisait la politique partagée pour tous les autres projets de ce dossier.

Les garde-fous au niveau du dossier résident désormais dans `rad-automation/scripts/02-setup-ui.sh` (étape 10, « Activer la configuration et les déploiements au niveau de l'organisation »), appliqués **une fois par dossier** au moment de l'installation via des appels bruts `gcloud org-policies set-policy` — découplés du cycle de vie Terraform de tout projet de bac à sable individuel. Chaque nouveau projet de bac à sable créé sous ce dossier hérite automatiquement des politiques via la hiérarchie des politiques de GCP ; vous n'avez pas besoin de les réappliquer par projet (et ne le pouvez pas depuis ce module).

Une API activée par ce module (`apis.tf`) mais *absente* de la liste blanche `gcp.restrictServiceUsage` du dossier ne parviendrait pas elle-même à s'activer — maintenez manuellement la liste blanche codée en dur de `02-setup-ui.sh` en synchronisation avec `baseline_required_apis` si la référence de base venait à changer ; il n'y a plus de lien calculé automatique entre les deux.

`compute.requireOsLogin` est délibérément absent des valeurs par défaut du dossier jusqu'à ce que la machine virtuelle NFS/Redis de `Services_GCP` soit mise à jour pour prendre en charge OS Login (elle utilise actuellement IAP-SSH + métadonnées de clés au lieu d'OS Login).

---

## Remplacements de quotas (Quota Overrides) {#quota-overrides}

`quotas.tf` utilise l'API **Cloud Quotas** moderne (`google_cloud_quotas_quota_preference`) — la ressource older Service Usage consumer-quota-override n'existe plus dans le fournisseur `hashicorp/google` actuel (`tofu validate` la rejette purement et simplement). Un quota est identifié par un libellé `quota_id` lisible par l'homme par service (par ex. `"CpuAllocPerProjectRegion"`), et non par un triptyque métrique/unité/limite.

Chaque palier reçoit un ensemble de plafonds auto-imposés, chacun dimensionné à partir du plafond ayant fait ses preuves dans ce catalogue plutôt que sur une estimation. `sandbox` et `lab` utilisent la table de base (`local.default_quota_overrides`) ; `development` et `production` partagent une table majorée (`local.production_quota_overrides = local.development_quota_overrides`).

| Clé | Service | `quota_id` | bac à sable / lab | développement / production | Portée |
|---|---|---|---|---|---|
| `cloud_run_cpu_allocation` | `run.googleapis.com` | `CpuAllocPerProjectRegion` | `16000` milli-vCPU (16 vCPU) | `32000` | toutes les régions |
| `compute_cpus_per_region` + `compute_cpus_<region>` | `compute.googleapis.com` | `CPUS-per-project-region` | `24` vCPU | `48` | chacune des huit régions autorisées |
| `compute_gpus_all_regions` | `compute.googleapis.com` | `GPUS-ALL-REGIONS-per-project` | `0` | `0` | à l'échelle du projet |
| `redis_total_memory_per_region` | `redis.googleapis.com` | `TotalCapacityPerProjectPerRegion` | `16` Go | `32` | toutes les régions |
| `filestore_standard_per_region` | `file.googleapis.com` | `StandardStorageGbPerRegion` | `1024` Go | `1024` | toutes les régions |
| `filestore_premium_per_region` | `file.googleapis.com` | `PremiumStorageGbPerRegion` | `2560` Go | `2560` | toutes les régions |
| `filestore_high_scale_ssd_per_region` | `file.googleapis.com` | `HighScaleSSDStorageGibPerRegion` | `0` | `0` | toutes les régions |
| `bigquery_query_bytes_per_day` | `bigquery.googleapis.com` | `QueryUsagePerDay` | `32768` Mio (32 Gio/jour) | `1048576` (1 Tio/jour) | global |
| `compute_disks_total_per_region` / `compute_disks_total_<region>` | `compute.googleapis.com` | `DISKS-TOTAL-GB-per-project-region` | `4096` Go, toutes les régions | `8192` Go, par région autorisée | voir colonne |
| `compute_hyperdisk_balanced_<region>` | `compute.googleapis.com` | `HDB-TOTAL-GB-per-project-region` | `4096` Go | `8192` | par région autorisée |
| `compute_ssd_total_<region>` | `compute.googleapis.com` | `SSD-TOTAL-GB-per-project-region` | `1024` Go | `2048` | par région autorisée |
| Hyperdisk Extreme / ML / Confidential / Throughput, Local SSD | `compute.googleapis.com` | `HDX-…`, `HDML-…`, `HDB-CONFIDENTIAL-…`, `HDT-…`, `LOCAL-SSD-TOTAL-GB-per-project-region` | `0` | `0` | toutes les régions |

En plus de cette table, chaque palier épingle trois familles d'accélérateurs et de jetons à `0`, car aucune d'elles n'est atteinte par le plafond GPU Compute Engine : **81 quotas d'accélérateurs Vertex AI** (`local.vertex_accelerator_overrides`), les quotas de **jetons génératifs BigQuery ML** (`GenAiInputTokensPerDay`, `GenAiOutputTokensPerDay`) et les **GPU Cloud Run** (quatre identifiants de quotas `Nvidia…GpuAlloc…`).

Points à connaître avant de modifier l'un de ces éléments :

- **L'unité de `cloud_run_cpu_allocation` est le milli-vCPU, et non le vCPU.** Un littéral `16` correspond à 0,016 vCPU et fait échouer tout déploiement Cloud Run réel avec l'erreur `Quota violated: CpuAllocPerProjectRegion requested: 3000 allowed: 16`. `compute.googleapis.com/cpus` est exprimé en vCPU entiers.
- **Certains quotas ne peuvent pas être définis sans région.** L'API Cloud Quotas rejette une table `dimensions` vide sur `CPUS-per-project-region`, `SSD-TOTAL-GB-per-project-region` et `HDB-TOTAL-GB-per-project-region` (ainsi que sur `DISKS-TOTAL-GB` à la valeur de développement), ces plafonds sont donc écrits une fois par région autorisée — les huit régions que la politique `gcp.resourceLocations` des dossiers de palier autorise. Les autres utilisent `dimensions = {}`, qui les applique dans toutes les régions.
- **Hyperdisk Balanced est maintenu à égalité avec le plafond de disque persistant**, et non mis à zéro, car GKE Autopilot peut sauvegarder un PVC `standard-rwo` ordinaire avec l'une ou l'autre famille.
- **`dimensions` est sous `lifecycle { ignore_changes }`.** L'emplacement d'une préférence de quota est figé lors de sa création et l'API Cloud Quotas ne peut pas le déplacer ; un projet créé selon une ancienne forme planifierait donc un écart (diff) qui ne pourra jamais s'appliquer.

Remplacez la *valeur* d'une valeur par défaut existante avec `quota_value_overrides` (identifiée par le même nom court, par ex. `{ cloud_run_cpu_allocation = 32000 }` — notez **milli**-vCPU, conformément à l'avertissement sur les unités ci-dessus ; `32` ici représenterait 0,032 vCPU), ou ajoutez un tout nouveau plafond de quota avec `additional_quota_overrides`. Avant d'ajouter une nouvelle entrée :

1. Recherchez le nom réel de `quota_id` pour le service/projet cible — la source de données `google_cloud_quotas_quota_infos`, ou `gcloud beta quotas info list --service=<api> --project=<id>`. N'en tapez pas un de mémoire et ne reprenez pas le nom d'une ancienne métrique Service Usage.
2. Confirmez si la valeur cible nécessite de définir `ignore_safety_checks` (un plafond inférieur à la valeur par défaut/utilisation actuelle peut l'exiger — consultez la documentation de la ressource pour connaître les valeurs d'énumération valides).
3. Dimensionnez délibérément la valeur *en dessous* du plafond partagé de l'organisation — de nombreux projets de bac à sable simultanés partagent probablement un pool de quotas unique au niveau de l'organisation, de sorte qu'un plafond auto-imposé échoue rapidement et à moindre coût dans un seul bac à sable au lieu d'affamer les autres.

---

## Création optionnelle de projet {#optional-project-creation}

Soumis à la condition `create_project`, dont la valeur par défaut est **`true`** — le module crée le projet par défaut. Définissez-la sur `false` pour apporter un projet préexistant à la place. Lorsqu'il est activé :

- **`google_project.tier_project`** crée le projet sous `folder_id`, lié à `billing_account_id`.

(L'ancienne adresse `google_project.sandbox` ne subsiste qu'en tant que composant `from =` du bloc `moved` dans `modules/Project_GCP/moved.tf:21` ; aucune ressource de ce nom n'existe.) `deletion_policy = "DELETE"` afin qu'un `tofu destroy` réellement intentionnel puisse aller à son terme — le fournisseur utilise sinon `PREVENT` par défaut et bloque purement et simplement la suppression (destroy) même après que la liaison (ci-dessous) a déjà été supprimée.
- **`deploying_identity_bundle`** accorde à `deploying_identity_email` un ensemble de rôles au moindre privilège — `roles/editor`, `roles/resourcemanager.projectIamAdmin`, `roles/iam.serviceAccountAdmin`, `roles/servicenetworking.networksAdmin`, `roles/pubsub.admin`, `roles/run.admin`, `roles/secretmanager.admin` — assemblé à partir de cinq lacunes confirmées de manière indépendante dans `roles/editor` seul (`setIamPolicy`/`getIamPolicy` est structurellement exclu du rôle Éditeur sur presque tous les types de ressources qu'il gère par ailleurs pleinement : IAM de projet, appairage Private Service Access, IAM de rubrique Pub/Sub, IAM de service Cloud Run et IAM Secret Manager par secret — ce dernier ayant été confirmé en direct le 18-08-2026 (#2761) et constituant le plus large des cinq, puisque la liaison `App_Common` de `app_iam` se déclenche pour chaque application dotée d'une base de données, qu'il s'agisse de Cloud Run ou de GKE). **Non encore validé par rapport au catalogue complet d'environ 150 modules d'application** — à traiter comme un candidat en attente d'une véritable campagne de type `/deploy-group-test`, et non comme un ensemble garanti suffisant.
- **`end_user_access_bundle`** accorde à `deployed_by_email` un ensemble de rôles **dépendant du palier** (`local.end_user_roles`, `project.tf`). Les trois paliers reçoivent la base en lecture seule (`roles/browser` plus le visualiseur `logging`/`monitoring`/`run`/`container`/`cloudsql`/`compute` et `storage.objectViewer`). **`development`** reçoit en outre un ensemble de build et de déploiement (`run.developer`, `container.developer`, `cloudsql.client`, `storage.objectAdmin`, `secretmanager.secretAccessor`, `secretmanager.secretVersionAdder`, `artifactregistry.writer`, `monitoring.editor`, `errorreporting.user`, `cloudtrace.user`), de sorte qu'un utilisateur final de développement puisse réellement créer et mettre à jour des ressources ; il reçoit également un compte de service `rad-app-runtime` sans privilège conçu à cet effet (`google_service_account.app_runtime`, créé uniquement sur ce palier) sur lequel l'utilisateur détient le rôle `roles/iam.serviceAccountUser`. **`production`** est délibérément *plus strict* que le développement — il ajoute uniquement `monitoring.editor`, `errorreporting.viewer` et `cloudtrace.user` (opérer, et non reconfigurer). Aucun palier ne reçoit jamais `roles/owner`, `roles/cloudquotas.admin`, `roles/orgpolicy.policyAdmin`, ni `roles/iam.serviceAccountUser` au niveau du projet.

- **`google_iam_deny_policy.deny_deploying_identity_quota_write`** empêche `deploying_identity_email` de remonter lui-même ses propres plafonds de quotas. L'écriture des quotas ne pouvant pas être supprimée par le choix d'un rôle prédéterminé plus étroit, une règle de refus (Deny Policy) constitue le mécanisme utilisé ici. Elle refuse à la fois les autorisations d'écriture modernes (`cloudquotas.googleapis.com/quotas.update`) et héritées (`serviceusage.googleapis.com/quotas.update`) pour une défense en profondeur.
- **`google_resource_manager_lien.prevent_deletion`** constitue un véritable blocage structurel sur `resourcemanager.projects.delete`, indépendant des rôles IAM détenus par l'identité de déploiement.

Le contrôle `create_project_requires_billing_and_deploying_identity` de `validation.tf` rejette `create_project = true` au moment du plan (plan-time) à moins que `billing_account_id`, `deploying_identity_email` et `deployed_by_email` ne soient tous définis — de sorte qu'une tentative mal configurée échoue rapidement plutôt que de créer partiellement un projet sans aucune identité de déploiement capable de l'opérer.

> **Cycle de vie du projet de bac à sable : création fraîche uniquement, jamais de recyclage.** Cette plateforme n'est pas exclusivement dédiée à la formation — certains utilisateurs déploient des charges de travail réelles et non reproductibles dans ces projets de bac à sable, de sorte qu'un projet peut détenir de véritables données utilisateur. Ne détruisez pas et ne réutilisez pas un ID de projet pour un nouvel utilisateur. La propre suppression logique (soft-delete) de GCP (fenêtre de 30 jours) est conservée en tant que filet de sécurité, mais ne constitue **pas** un mécanisme de recyclage rapide — un projet restauré est inutilisable pendant une durée allant jusqu'à 36 heures/3 jours, de sorte qu'il ne peut pas alimenter un flux de type « restituer ce projet à un pool pour l'utilisateur suivant ». Une restauration ne constitue pas non plus un plan de reprise : les conditions de Google Cloud ne garantissent pas qu'un projet restauré, ou les ressources qu'il contient, seront utilisables ; par conséquent, quiconque supprime un projet doit au préalable effectuer des sauvegardes appropriées de ses données et de sa configuration — la solution de repli après une restauration échouée consiste à redéployer l'application et à restaurer sa configuration à partir de ces sauvegardes. Un démantèlement réel implique un `projects.delete` délibéré, et non un cycle de routine de type `tofu destroy` et réapprovisionnement.

---

## Budget de facturation par projet {#per-project-billing-budget}

`budget.tf` crée un `google_billing_budget` ciblant le projet créé par ce module, de sorte qu'une alerte de dépenses nomme le bac à sable d'un utilisateur. Il est créé uniquement lorsque **les trois** conditions suivantes sont réunies : `create_project = true`, `enable_project_budget = true` et un `billing_account_id` non vide.

**Il ne s'agit pas d'un plafond de dépenses.** Un budget GCP ne fait que *notifier* — il ne bloque jamais un appel d'API et ne détache jamais la facturation. L'application reste du ressort de `credit_billing_guard` (interrogation toutes les 15 minutes, désactive la facturation en cas d'impayés) et de `credit_project` (mesure horaire par rapport à l'exportation de facturation BigQuery) côté plateforme. Ce que le budget ajoute, c'est la *rapidité* : ces deux mécanismes héritent de la latence de plusieurs heures de l'exportation de facturation, tandis que les seuils budgétaires déclenchent le suivi des dépenses quasi en temps réel de Google, faisant de ceci le signal disponible le plus rapide indiquant qu'un bac à sable spécifique dérive.

Il existe par projet car le budget côté plateforme englobe l'ensemble du **compte de facturation** et ne peut y être restreint — ce module génère un nouvel ID de projet par utilisateur au moment du déploiement, de sorte qu'aucune liste de projets statique n'existe du côté de la plateforme au moment `tofu apply`. À l'intérieur du module qui crée le projet, l'ID est quant à lui connu.

Quatre règles de seuil se déclenchent : à **50 %**, **90 %** et **100 %** des dépenses réelles, plus une fois lorsque Google *prévoit* que le mois se terminera au-delà du budget (généralement des jours avant la règle de dépenses réelles). Les crédits et promotions sont exclus (`EXCLUDE_ALL_CREDITS`) afin que le seuil suive les dépenses réelles facturables. Les notifications sont envoyées aux administrateurs du compte de facturation et aux utilisateurs, **délibérément pas à l'utilisateur final** — ils détiennent un accès IAM en lecture seule sur leur bac à sable et ne peuvent rien faire face à un dépassement, et la dépense est imputée au compte de la plateforme plutôt qu'au leur.

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_project_budget` | `true` | Crée le budget par projet. N'a aucun effet à moins que `create_project = true` et `billing_account_id` ne soient définis. |
| `project_budget_amount` | `150` | Budget mensuel en unités monétaires entières, dimensionné par rapport à une pile mono-utilisateur type. |
| `project_budget_currency` | `"USD"` | Doit correspondre à la devise du compte de facturation, sous peine de rejet du budget. |
| `project_budget_pubsub_topic` | `""` | Rubrique Pub/Sub optionnelle pour les notifications programmatiques, sous la forme `projects/<project>/topics/<topic>`. Vide signifie des alertes par e-mail uniquement pour les administrateurs du compte de facturation. Connecter ceci à un répondeur automatisé constitue le chemin de réaction le plus rapide possible. |

---

## Variables de configuration {#configuration-variables}

Le Groupe 0 (métadonnées du module — `module_description`, `module_dependency`, `credit_cost`, `public_access`, `shared_users`, etc.) reflète le bloc de métadonnées obligatoire de tout autre module et n'est pas reproduit ici ; voir la convention « Les variables de métadonnées du Groupe 0 sont obligatoires » de `CLAUDE.md`. Trois des paramètres de configuration significatifs résident dans le Groupe 0 plutôt que dans un groupe dédié, car ils se rapprochent davantage des paramètres d'administration/surface d'API que de la configuration de projet par déploiement :

| Variable | Valeur par défaut | Description |
|---|---|---|
| `tier` | `sandbox` | **L'entrée la plus déterminante de ce module.** L'une des valeurs `sandbox`, `development`, `production`, `lab` (validée au moment du plan ; `lab` n'est créée que par une session de lab et n'est jamais proposée sur un formulaire de déploiement). Elle sélectionne la table de quotas appliquée par `quotas.tf`, l'ensemble IAM d'utilisateur final accordé à `deployed_by_email` (`local.end_user_roles` dans `project.tf`), et le dossier dans lequel le projet est créé. `development` élève Cloud Run à 32 000 milli-vCPU, Compute à 48 vCPU et Redis à 32 Go, ajoute un plafond de scan BigQuery de 1 Tio/jour et accorde un ensemble de rôles de build et de déploiement ainsi qu'un compte de service `rad-app-runtime` sans privilège. `production` hérite en bloc de la table de quotas du développement mais se montre délibérément *plus strict* sur l'IAM — opérer, et non reconfigurer. Le palier ne modifie pas le coût d'un déploiement : il définit le dossier (et ses politiques d'organisation), l'alerte budgétaire du projet et le plancher d'admission des crédits achetés. |
| `additional_apis` | `[]` | API Google Cloud supplémentaires à activer au-delà de la référence de base intégrée. Également ajoutées automatiquement à la liste blanche des API. |
| `resource_creator_identity` | `""` | Compte de service à emprunter pour tous les appels d'API effectués par ce module. Laisser vide pour utiliser les propres identifiants de l'appelant. L'appelant doit déjà détenir `roles/iam.serviceAccountTokenCreator` sur cette identité. |
| `enable_services` | `true` | Présent pour assurer la cohérence de l'interface utilisateur inter-modules avec le propre basculeur du même nom de `Services_GCP`. **Délibérément non connecté à quoi que ce soit** — la liste blanche d'API de ce module (`apis.tf`) est toujours appliquée indépendamment de cette valeur ; il n'existe aucun moyen pris en charge de l'ignorer. |

### Configuration du projet {#project-configuration}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | *(requis)* | Lorsque `create_project = true`, l'ID du nouveau projet à créer (6 à 30 caractères, lettres minuscules/chiffres/tirets, commençant par une lettre) ; sinon, l'ID d'un projet existant. |
| `create_project` | `true` | Crée `project_id` en tant que nouveau projet GCP. Lorsque `false`, l'appelant apporte un projet préexistant et accorde lui-même l'accès `deploying_identity_email` — ce module ne touche jamais à ce chemin. |
| `billing_account_id` | `""` | Compte de facturation auquel lier le nouveau projet. Requis lorsque `create_project = true` (appliqué au moment du plan). |
| `deploying_identity_email` | `""` | Compte de service qui déploiera des modules dans le nouveau projet une fois celui-ci créé. Requis lorsque `create_project = true`. Reçoit l'ensemble au moindre privilège décrit ci-dessus, jamais Propriétaire (Owner). |
| `deployed_by_email` | `""` | E-mail de l'humain ayant demandé le déploiement. Requis lorsque `create_project = true`. Doit être une véritable identité Google (compte Workspace/Gmail) — une attribution IAM à un e-mail sans identité Google correspondante est acceptée par l'API mais n'accorde aucun accès réel tant qu'elle n'existe pas. |
| `folder_id` | `""` — **aucune valeur par défaut** | ID numérique du dossier GCP qui contient **les projets de ce palier** — `rad-sandbox`, `rad-development`, `rad-production` ou `rad-lab`, sélectionné par `var.tier` et injecté par la plateforme — utilisé uniquement pour placer un projet créé (`google_project.tier_project`). Il avait auparavant pour valeur par défaut l'ID du propre dossier `rad-sandbox` de RAD ; cette valeur par défaut a été **supprimée** (#2774) parce que cette valeur décide *où* le projet est créé, et qu'une valeur par défaut constitue une mauvaise réponse qui ne demande qu'à être utilisée. Marqué `{{UIMeta group=0}}`, de sorte que la plateforme l'injecte plutôt que l'opérateur ne le tape ; les quatre dossiers de palier comportent délibérément des ensembles de politiques d'organisation différents. |
| `region` | `"us-central1"` | Définit la portée du seul plafond de quota qui ne peut pas être appliqué à l'échelle du projet : `compute_cpus_per_region` (`CPUS-per-project-region`) requiert sa dimension de région, de sorte que `quotas.tf` le définit avec `{ region = var.region }` tandis que tous les autres plafonds utilisent `dimensions = {}` (toutes les régions). Non visible par l'utilisateur (pas de balise UIMeta) — une décision de la plateforme/de l'administration concernant l'emplacement d'exécution du calcul du bac à sable, correspondant à la valeur par défaut `region` de tout autre module. |

(L'affirmation selon laquelle « aucune ressource ne lit cette valeur » est désormais fausse : `google_cloud_quotas_quota_preference.guardrails` la lit par l'intermédiaire de `local.default_quota_overrides.compute_cpus_per_region.dimensions`.)
| `quota_value_overrides` | `{}` | Remplace la valeur numérique d'un remplacement de quota par défaut, identifié par le même nom (par ex. `{ cloud_run_cpu_allocation = 32 }`). |
| `additional_quota_overrides` | `{}` | Ajoute des remplacements de quotas au-delà des sept valeurs par défaut, identifiés par un nom court. Voir la section « Remplacements de quotas » ci-dessus avant d'ajouter une entrée. |

---

## Sorties {#outputs}

| Sortie | Description |
|---|---|
| `enabled_apis` | L'ensemble complet des API activées (et placées sur liste blanche) sur `project_id` par cette invocation. |
| `quota_overrides_applied` | Les remplacements de quotas appliqués à `project_id`, identifiés par les mêmes noms courts que `default_quota_overrides` / `additional_quota_overrides`. |
| `created_project_id` | L'ID de projet créé par cette invocation, ou `null` si `create_project` était `false` (projet supposé préexistant). |
| `deploying_identity_bundle_roles` | Les rôles exacts accordés à `deploying_identity_email` lorsque `create_project = true` — l'ensemble candidat au moindre privilège, en attente de la validation de l'ensemble du catalogue. |

---

## Pièges de configuration et valeurs par défaut judicieuses {#configuration-pitfalls--sensible-defaults}

> Niveaux de risque : **Critique** (perte de données, panne totale, faille de sécurité) — **Élevé** (service indisponible ou dégradation significative) — **Moyen** (fonctionnalité dégradée ou coût accru) — **Faible** (impact mineur).

| Variable | Valeur par défaut judicieuse | Risque | Conséquence d'une valeur incorrecte |
|---|---|---|---|
| `create_project` + `billing_account_id`/`deploying_identity_email`/`deployed_by_email` | Définir les trois ensemble, ou laisser `create_project = false` | **Élevé** 🛡 plan-time | `create_project = true` avec l'une des trois variables associées vide est rejeté au moment du plan (`create_project_requires_billing_and_deploying_identity`) plutôt que de créer partiellement un projet sans aucune identité de déploiement capable de l'opérer. |
| `folder_id` | Le dossier de palier que la plateforme injecte — il n'y a pas de valeur par défaut de repli | **Critique** | Un projet placé dans un dossier sur lequel l'étape 10 de `02-setup-ui.sh` n'a pas été exécutée n'hérite d'**aucun** garde-fou de politique d'organisation au niveau du dossier (refus d'IP externe, restrictions sur les clés de compte de service, liste blanche d'API) — le projet est créé mais s'avère effectivement sans protection au niveau de la politique d'organisation, et ce module ne peut ni détecter ni avertir de cela depuis l'intérieur de l'état d'un projet unique. |
| `additional_apis` | N'ajouter que ce dont une intégration spécifique a besoin | **Moyen** | Chaque API que ce module active bénéficie également implicitement de la confiance d'être déjà présente dans la liste blanche `gcp.restrictServiceUsage` du dossier — une API ajoutée ici mais absente de cette liste blanche échoue purement et simplement à s'activer ; une API ajoutée aux deux devient une composante permanente et figée de la surface d'attaque du projet. |
| `quota_value_overrides` / `additional_quota_overrides` | Maintenir les nouveaux plafonds en dessous du plafond partagé de l'organisation | **Moyen** | Un plafond fixé au niveau ou au-dessus du pool partagé de l'organisation ne fournit aucun garde-fou réel — l'intérêt d'un plafond auto-imposé est d'échouer rapidement et à moindre coût dans *ce* bac à sable avant d'affamer tout autre projet de bac à sable simultané partageant le même pool de quotas au niveau de l'organisation. |
| `deploying_identity_bundle` (ensemble de rôles fixe, non variable en soi) | — | **Faible** | Non encore validé par rapport au catalogue complet d'environ 150 modules d'application — un déploiement nécessitant une permission extérieure aux sept rôles de l'ensemble échoue avec une erreur IAM `PERMISSION_DENIED` claire, et non de manière silencieuse. À traiter comme un candidat en attente d'une véritable campagne `/deploy-group-test`, et non comme un ensemble garanti suffisant. |
| Destruction et réutilisation d'un `project_id` pour un nouvel utilisateur | Jamais — création fraîche uniquement | **Critique** | Cette plateforme n'est pas exclusivement dédiée à la formation ; un projet peut contenir de véritables données utilisateur non reproductibles. La suppression logique de GCP est un filet de sécurité de 30 jours, et non un mécanisme de recyclage rapide (la restauration prend jusqu'à 36 heures/3 jours, et Google ne garantit pas qu'un projet restauré soit utilisable) — elle ne peut pas alimenter un flux de type « restituer ce projet à un pool ». |

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Project GCP](../labs/Project_GCP.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque phase.
