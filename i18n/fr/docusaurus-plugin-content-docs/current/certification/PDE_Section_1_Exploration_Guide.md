---
title: "Préparation section 1 PDE : Socle et gouvernance d'organisation"
description: "Préparez la section 1 de l'examen PDE — infrastructure socle et gouvernance d'organisation — avec des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PDE_Section_1_Exploration_Guide.md @ ab01ef0f sha256:794dd71868cc -->

# Guide de préparation à la certification PDE : Section 1 — Établissement et amorçage d'une infrastructure socle et de la gouvernance d'organisation (~18 % de l'examen) {#pde-certification-preparation-guide-section-1--establishing-and-bootstrapping-foundational-infrastructure-and-organizational-governance-18-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pde_section1.png" alt="PDE Certification Preparation Guide: Section 1 — Establishing and bootstrapping foundational infrastructure and organizational governance (~18% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud DevOps Engineer](https://cloud.google.com/learn/certification/cloud-devops-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide aborde la section 1 de l'examen en utilisant la plateforme RAD comme lab. Les modules socles utilisés ici sont `App_CloudRun` et `App_GKE` (les moteurs de déploiement), `Services_GCP` (la couche plateforme exécutée une fois par projet) et les briques de base `App_Common` qu'ils partagent. Déployez le profil **Pipeline engineer** à partir de la [carte des labs](PDE_Certification_Guide.md) avant de commencer.

---

## 1.1 Conception de la hiérarchie globale des ressources pour une organisation Google Cloud {#11-designing-the-overall-resource-hierarchy-for-a-google-cloud-organization}

> ⏱ ~30 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : déploiement par défaut

**Pourquoi l'examen aborde ce sujet** — Les ingénieurs DevOps héritent de la hiérarchie organisation → dossier → projet → ressource et doivent savoir où attacher quoi : stratégies d'organisation (organization policies) et IAM au niveau des dossiers pour des garde-fous à l'échelle de l'environnement, comptes de facturation en dehors de la hiérarchie, et projets comme limites d'isolation et de quotas. Les scénarios d'examen testent si vous placez une contrainte au bon niveau (par exemple, une stratégie au niveau d'un dossier plutôt que de la répéter par projet) et si vous isolez les environnements par projet plutôt que par convention de nommage.

**Comment RAD l'implémente** — De manière limitée : les quatre modules socles fonctionnent au sein d'un seul projet existant ; aucun dossier, aucune stratégie d'organisation ni ressource de type project-factory n'est créée. La capacité connexe la plus proche est le tagging de gouvernance — `resource_labels` (par défaut `{}`) dans les deux moteurs d'application est fusionné dans un ensemble de libellés communs (qui ajoute toujours les clés `application`, `deployment`, `tenant` et `managed-by`) et appliqué à chaque ressource, ce qui constitue la base de l'attribution des coûts par libellé et du filtrage des logs.

Deux autres aspects du point 1.1 ont une empreinte observable dans le lab. *Mise en réseau partagée (Shared networking)* : `Services_GCP` crée un VPC par projet et accède aux services à IP privée gérés par Google tels que Cloud SQL via l'accès aux services privés (private services access), qui est un peering de réseaux VPC (`google_service_networking_connection`) ; les moteurs d'application découvrent ce VPC par libellé au lieu d'en créer un. *Comptes de service* : les builds s'exécutent avec un compte de service Cloud Build dédié par déploiement (`cloudbuild-sa-*`, voir 1.3), et non avec une identité par défaut aux privilèges étendus. Le VPC partagé (Shared VPC), les points de terminaison Private Service Connect, la surveillance multi-projet et les contrôles de résidence des données ne sont pas configurés par les modules.

**Essayez par vous-même**
1. Dans le portail, définissez `resource_labels = { team = "payments", env = "lab" }` sur un module d'application déployé et appliquez les modifications.
2. Dans **Console > Cloud Run > (service) > Details** (Détails), vérifiez les libellés ; puis dans **Billing > Reports** (Facturation > Rapports), regroupez par clé de libellé `team` pour voir l'attribution des coûts par libellé.
3. Vérifiez depuis la CLI :

```bash
gcloud run services describe <service-name> --region=us-central1 \
  --format="value(metadata.labels)"
gcloud projects get-ancestors $GOOGLE_PROJECT_ID
```

4. Vous saurez que cela a fonctionné lorsque les libellés `team` et `env` apparaîtront aux côtés des libellés `managed-by` et `tenant` injectés par le module, et que `get-ancestors` indiquera où se trouve votre projet de lab dans la hiérarchie.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Votre entreprise souhaite que chaque projet hors production soit restreint à us-central1, tandis que les projets de production restent multi-régionaux. Où mettez-vous cela en œuvre avec le minimum d'efforts continus ?</summary>

A : Attachez une stratégie d'organisation `constraints/gcp.resourceLocations` à un dossier `non-production` et placez tous les projets hors production sous celui-ci. Les stratégies se propagent par héritage dans la hiérarchie, de sorte que les nouveaux projets obtiennent la restriction automatiquement — aucune configuration par projet ni modification de Terraform n'est nécessaire.
</details>

<details>
<summary>Q2 : Pourquoi les modules RAD apposent-ils un libellé `tenant` et `deployment` sur chaque ressource au lieu de s'en remettre aux noms de ressources ?</summary>

A : Les libellés sont interrogés dans les exports de facturation, les filtres de logs et l'inventaire des actifs, tandis que les noms sont des chaînes de caractères libres. Les libellés vous offrent une restitution des coûts (showback) et un regroupement opérationnel à travers des types de ressources hétérogènes — le même mécanisme attendu par l'examen pour la refacturation (chargeback) dans une organisation multi-équipe.
</details>

**Au-delà des modules** — Connaissez les deux manières d'organiser les ressources que l'examen oppose : par environnement ou par équipe (dossiers et projets), et centrée sur l'application, où App Hub regroupe les services et les charges de travail d'une application même lorsqu'ils s'étendent sur plusieurs projets. Étudiez directement la hiérarchie des ressources et la documentation des stratégies d'organisation : pratiquez `gcloud resource-manager folders list --organization=<ORG_ID>`, `gcloud org-policies list --project=<PROJECT>`, et examinez les blueprints de zone d'atterrissage (landing zone) Cloud Foundation Fabric/FAST pour voir comment les entreprises amorcent les dossiers, la facturation et l'IAM avec Terraform. Sachez également qu'un compte de facturation est lié aux projets mais se trouve en dehors de la hiérarchie. Pour le reste de la liste 1.1 : VPC Partagé (projets hôtes et de services) vs VPC Network Peering vs Network Connectivity Center (un hub qui connecte de nombreux VPCs et liens hybrides sans un maillage complet de peerings) vs Private Service Connect ; la surveillance multi-projet via une portée de métriques Cloud Monitoring et des collecteurs (sinks) ou buckets de logs agrégés ; l'hygiène des comptes de service (des comptes de service dédiés par charge de travail, sans clés gérées par l'utilisateur, `iam.disableServiceAccountKeyCreation`) ; et la résidence des données via la contrainte `gcp.resourceLocations` et les buckets de logs régionaux.

**⚠️ Piège d'examen** — Les stratégies d'organisation ne sont *pas* des règles IAM : refuser une permission dans IAM et contraindre la configuration d'une ressource (par exemple, `disableServiceAccountKeyCreation`) relève de plans de contrôle différents, et l'examen apprécie les réponses qui combinent les deux.

---

## 1.2 Gestion de l'infrastructure {#12-managing-infrastructure}

> ⏱ ~60 min · 💰 aucun coût supplémentaire · ⚙️ Nécessite : n'importe quel module déployé

**Why the exam cares** — L'examen teste les critères de décision liés à l'IaC : outils déclaratifs basés sur l'état (Terraform/OpenTofu, Infrastructure Manager) vs. scripts impératifs, la manière dont l'état distant (remote state) permet la collaboration et le verrouillage, la détection et la correction de la dérive (drift), et le moment opportun pour laisser délibérément un autre système gérer une partie d'une ressource. Attendez-vous à des scénarios sur ce que `terraform plan` affiche après des modifications manuelles dans la console.

**Comment RAD l'implémente** — Les modules de déploiement *sont* l'artefact :

| Pratique | Où vous la voyez |
|---|---|
| Modules full-stack déclaratifs | `App_CloudRun` déclare un service Cloud Run v2 ; `App_GKE` déclare un déploiement Kubernetes |
| Paramétrisation, absence de valeurs en dur | chaque moteur expose 130 à 160 variables avec des validations, par ex. les entrées `traffic_split` doivent totaliser 100 |
| Garde-fous au moment du plan | `App_GKE` intègre des dizaines de vérifications de préconditions, par ex. min ≤ max instances, quotas mémoire en suffixe binaire |
| Propriété partagée délibérée | le service Cloud Run ciblé par Cloud Deploy ignore les modifications apportées à l'image du conteneur, de sorte que Cloud Deploy gère les déploiements d'images tandis que Terraform gère tout le reste |
| CI pour l'IaC elle-même | un pipeline Cloud Build au niveau du dépôt exécute des contrôles de conventions, `tofu fmt -check` + `tofu validate` sur chaque module, `tflint` et `tofu test` par rapport aux tests de validation App_CloudRun |
| Découverte plutôt que duplication | la couche réseau découvre les VPC gérés par Services_GCP par libellé au lieu de les redéclarer |

La variable de contrôle de déploiement est `deploy_application` (par défaut `true`) — la définir sur `false` provisionne l'infrastructure de support sans la charge de travail, un modèle de déploiement progressif qu'il est utile de connaître.

**Essayez par vous-même**
1. Comprenez la barrière de validation : avant tout déploiement, la CI de la plateforme exécute une boucle d'analyse statique sans identifiants sur l'IaC — `tofu init -backend=false`, puis `tofu validate` (contrôles de types et de références) et un contrôle de formatage (`tofu fmt -check`) — de sorte que les erreurs de syntaxe, de type et de préconditions sont détectées sans toucher à un projet en direct. C'est la barrière de revue de code ; vous en expérimentez le résultat sous la forme d'un déploiement rejeté avant même d'atteindre `plan`/`apply`.
2. Simulez une dérive : dans **Console > Cloud Run > (service) > Edit & deploy new revision** (Modifier et déployer une nouvelle révision), modifiez manuellement la limite de mémoire à `1Gi`. La prochaine fois que la plateforme réappliquera votre déploiement, `terraform plan` proposera de rétablir la mémoire à la limite de mémoire déclarée `container_resources` (par défaut `512Mi`) — car la modification effectuée dans la console constitue une dérive par rapport à l'état déclaré.
3. Comparez avec une dérive autorisée : déployez une nouvelle image via le pipeline Cloud Deploy (profil Pipeline engineer). Lors du apply suivant, le plan ne montre aucune différence pour l'image, car l'image du conteneur est délibérément ignorée par Terraform.
4. Vous saurez que cela a fonctionné lorsque le plan de l'étape 2 proposera une mise à jour sur place (in-place) rétablissant votre modification manuelle, tandis que l'étape 3 affichera "No changes" pour l'attribut de l'image.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Après qu'un correctif d'urgence (hotfix) a été déployé avec `gcloud run services update --image=...`, le `terraform apply` suivant l'a annulé et a cassé à nouveau la production. Quelle conception prévient ce type d'incident ?</summary>

A : Soit acheminer toutes les modifications d'images par le pipeline auquel Terraform délégue (Cloud Deploy) et faire en sorte que Terraform ignore l'attribut de l'image, comme le fait cette plateforme, soit faire en sorte que le chemin d'urgence mette d'abord à jour la source IaC. La cause racine est la présence de deux auteurs gérant un même attribut ; la solution consiste à attribuer explicitement la propriété.
</details>

<details>
<summary>Q2 : Pourquoi le dépôt exécute-t-il `tofu validate` et `tofu test` dans la CI plutôt que de se contenter de `tofu plan` sur l'infrastructure en direct ?</summary>

A : La validation et les tests unitaires s'exécutent sans identifiants ni projet en direct (`-backend=false`), ce qui permet de détecter à moindre coût les violations de syntaxe, de type et de préconditions à chaque commit. Les plans exécutés par rapport à l'état en direct sont plus lents, nécessitent des secrets et relèvent du pipeline de déploiement, et non de la barrière de revue de code.
</details>

**Au-delà des modules** — L'examen nomme davantage d'outils d'IaC que ce lab n'en utilise : Infrastructure Manager (le lanceur Terraform géré de Google), Application Design Center (des modèles d'application approuvés, publiés dans un catalogue, que les équipes déploient ; vérifiez son stade de lancement, car il était en version préliminaire lors de la dernière révision de ce guide), les modules et blueprints Terraform, Config Connector (les ressources Google Cloud en tant qu'objets Kubernetes), Helm, et les contrôleurs GitOps. Le modèle GitOps est partiellement visible ici : dans un projet que vous apportez vous-même, `configure_config_management = true` de `Services_GCP` enregistre le cluster dans une flotte (fleet) et active Config Sync, mais il synchronise le dépôt public de démarrage rapide de Google et non un dépôt que vous contrôlez, et l'option est masquée pour les projets que RAD crée pour vous. Exercez-vous également à scripter sur Google Cloud avec les bibliothèques clientes Python ou Go, car l'"automatisation par script" constitue un point à part entière.

L'examen de novembre 2026 ajoute également le **débit provisionné pour la fiabilité des agents** (Provisioned Throughput for agent reliability). Un agent qui appelle un modèle Gemini en mode à l'usage (pay-as-you-go) partage sa capacité avec d'autres clients et peut se voir refuser des requêtes avec un code `429` aux heures de pointe. Le débit provisionné est un abonnement à coût fixe et durée fixe (d'une semaine à un an) qui réserve du débit de modèle, mesuré en unités d'échelle d'IA générative (GSUs). Par défaut, le trafic excédant la réservation bascule vers le mode à l'usage ; l'en-tête de requête `X-Vertex-AI-LLM-Request-Type: dedicated` renvoie un refus avec un code `429` à la place. Traitez cela comme de la planification de capacité : réservez pour la charge stable d'un agent de production, et laissez les pics et le développement sur le mode à l'usage. Aucun module RAD ne le commande.

**⚠️ Piège d'examen** — `terraform plan` ne détecte la dérive que pour les *attributs gérés par Terraform*. Les ressources créées entièrement en dehors de Terraform lui sont invisibles ; pour les trouver, il faut utiliser Cloud Asset Inventory ou l'analyse de configuration (config scanning), et non un plan.

---

## 1.3 Conception d'une pile d'architecture CI/CD dans des environnements Google Cloud, hybrides et multicloud {#13-designing-a-cicd-architecture-stack-in-google-cloud-hybrid-and-multicloud-environments}

> ⏱ ~45 min · 💰 faible (minutes Cloud Build) · ⚙️ Nécessite : profil Pipeline engineer

**Why the exam cares** — Les questions d'architecture testent la sélection des outils : Cloud Build pour la CI, Artifact Registry pour les artefacts, Cloud Deploy pour la livraison progressive (progressive delivery), Binary Authorization pour l'application de la sécurité de la chaîne d'approvisionnement au moment du déploiement — et l'emplacement des frontières de confiance (quel compte de service fait quoi, où les attestations sont créées et vérifiées).

**Comment RAD l'implémente** — La pile complète est câblée dans `App_CloudRun` (le moteur GKE en fait de même) :

- **CI** : `enable_cicd_trigger` (par défaut `false`) crée un déclencheur (trigger) Cloud Build avec une définition de build *intégrée (inline)* — aucun fichier de configuration de build séparé n'est nécessaire dans le dépôt d'application. L'étape 1 effectue le build avec Kaniko (`gcr.io/kaniko-project/executor:v1.23.2`, cache de couches activé avec un TTL de cache de 24h).
- **Gestion des artefacts** : les images sont poussées avec trois tags — la version configurée, `latest` et `$COMMIT_SHA` — vers le dépôt Artifact Registry partagé (`shared-repo-*`), découvert ou créé en tant que solution de repli.
- **Sécurité de la chaîne d'approvisionnement** : lorsque `enable_binary_authorization = true`, l'étape 2 résout le *condensé (digest)* de l'image et exécute `gcloud beta container binauthz attestations sign-and-create` par rapport à l'attestateur `pipeline-attestor`, en signant avec la clé KMS `binauthz-signer` dans le trousseau `{project}-binauthz-keyring`. Le service Cloud Run utilise la stratégie Binary Authorization par défaut du projet ; le cluster GKE applique la stratégie singleton du projet. La rigueur de l'application des stratégies provient de `binauthz_evaluation_mode` (par défaut `ALWAYS_ALLOW` ; définissez `REQUIRE_ATTESTATION` pour l'appliquer).
- **CD** : `enable_cloud_deploy` (par défaut `false`) provisionne un pipeline de livraison Cloud Deploy ainsi qu'une cible par étape. Notez qu'une configuration sans `enable_cicd_trigger = true` est rejetée par une précondition au moment du plan — un pipeline de livraison sans déclencheur CI ne recevrait jamais de versions. Les configurations Skaffold résident dans un bucket GCS nommé `{project}-{8-char-hash}-cd-configs`.
- **Les builds s'exécutent en tant que compte de service dédié** (`cloudbuild-sa-*`), doté des rôles `roles/clouddeploy.releaser` et d'un accès en lecture au bucket Skaffold — et non d'une identité par défaut aux privilèges étendus.

**Essayez par vous-même**
1. Déployez le profil Pipeline engineer, puis poussez un commit vers la branche `main` du dépôt connecté (la branche de déclenchement `cicd_trigger_config.branch_pattern` par défaut est `^main$`).
2. Observez le build : **Console > Cloud Build > History** (Historique) — identifiez l'étape Kaniko, l'étape d'attestation et l'étape de déploiement.

```bash
gcloud builds list --region=us-central1 --limit=3
gcloud artifacts docker images list \
  us-central1-docker.pkg.dev/$GOOGLE_PROJECT_ID/<repo-name>/<app-name> \
  --include-tags --limit=5
gcloud container binauthz attestations list \
  --attestor=pipeline-attestor --attestor-project=$GOOGLE_PROJECT_ID --limit=3
```

3. Dans **Console > Cloud Deploy > Delivery pipelines**, ouvrez le pipeline et confirmez qu'une version (release) nommée `release-<short-sha>` a atterri dans la première étape.
4. Vous saurez que cela a fonctionné lorsque l'image apparaîtra dans Artifact Registry avec le tag du SHA de commit, qu'une attestation existera pour son condensé (digest) et que l'étape de dev affichera un déploiement réussi.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Pourquoi l'étape d'attestation signe-t-elle le condensé (digest) de l'image plutôt que le tag `:latest` ou le SHA de commit ?</summary>

A : Les tags sont des pointeurs mutables ; un condensé est l'identité adressable par le contenu de l'image. Binary Authorization vérifie les attestations par rapport au condensé en cours de déploiement, de sorte que signer un tag permettrait à une image repoussée d'hériter d'une signature qu'elle n'a jamais méritée.
</details>

<details>
<summary>Q2 : Un coéquipier définit `enable_cloud_deploy = true` mais laisse `enable_cicd_trigger = false`, et le plan échoue avec une erreur de précondition. S'agit-il d'un bug ou d'une conception voulue ?</summary>

A : C'est voulu — une précondition au moment du plan rejette `enable_cloud_deploy = true` sans `enable_cicd_trigger = true`, car un pipeline de livraison sans déclencheur CI pour l'alimenter en versions resterait vide. Le parallèle avec l'examen : la CD est en aval de la CI ; concevez la pile comme un flux unique.
</details>

<details>
<summary>Q3 : Pourquoi utiliser Kaniko au lieu d'une étape de build avec un démon Docker ?</summary>

A : Kaniko construit des images OCI entièrement dans l'espace utilisateur (userspace) à l'intérieur du conteneur de build — pas de socket de démon Docker privilégié — ce qui réduit la surface d'attaque de l'environnement de build et constitue le modèle recommandé dans Cloud Build.
</details>

**Au-delà des modules** — Le lab se déroule entièrement sur Google Cloud. Pour la moitié hybride et multicloud du titre, étudiez comment Cloud Deploy atteint les clusters rattachés GKE et les cibles personnalisées, et où s'intègrent les outils tiers nommés dans le guide de l'examen : Git comme source de vérité, Argo CD et Flux en tant que contrôleurs GitOps basés sur le tirage (pull-based) qui s'exécutent dans le cluster et le réconcilient avec un dépôt, ainsi que kpt pour la configuration Kubernetes basée sur les paquets. Les configurations Skaffold générées par les modules déployant des manifestes bruts (`rawYaml`) ; Kustomize, que Cloud Deploy restitue également via Skaffold, n'est pas utilisé. Pour la sécurité des outils CI/CD, maîtrisez les pools privés pour Cloud Build, les comptes de service de build au principe du moindre privilège, et la fédération d'identité des charges de travail (Workload Identity Federation) pour l'intégration continue externe en remplacement des clés de compte de service.

**⚠️ Piège d'examen** — `binauthz_evaluation_mode = "ALWAYS_ALLOW"` (la valeur par défaut ici) signifie que Binary Authorization est *configuré mais n'applique pas les restrictions*. La création d'attestations dans le pipeline n'a aucun effet tant que la stratégie n'indique pas `REQUIRE_ATTESTATION`.

---

## 1.4 Gestion de plusieurs environnements d'exécution {#14-managing-multiple-runtime-environments}

> ⏱ ~45 min · 💰 faible à modéré (un service Cloud Run ou un espace de noms GKE par étape) · ⚙️ Nécessite : profil Pipeline engineer avec `enable_cloud_deploy = true`

**Why the exam cares** — Vous devez maintenir les environnements de dev/staging/prod structurellement identiques tout en faisant varier les paramètres, décider où placer les barrières de validation (approval gates) et savoir quelle limite d'isolation chaque environnement nécessite (espace de noms vs. service vs. projet). Les scénarios d'examen sondent les mécanismes de promotion : quel artefact se déplace entre les étapes et ce qui ne doit *pas* être recompilé.

**Comment RAD l'implémente** — `cloud_deploy_stages` définit le chemin de promotion. Le chemin par défaut est :

```hcl
[
  { name = "dev",     require_approval = false, auto_promote = false },
  { name = "staging", require_approval = false, auto_promote = false },
  { name = "prod",    require_approval = true,  auto_promote = false },
]
```

Chaque étape devient une cible Cloud Deploy (avec `require_approval` mappé directement) et un runtime suffixé par l'étape : services Cloud Run nommés `<service>-<stage>`, ou espaces de noms (namespaces) GKE par étape passés à Skaffold via le paramètre de déploiement `NAMESPACE`. Les étapes dotées de `auto_promote = true` obtiennent une automatisation Cloud Deploy avec une règle d'avancement automatique du déploiement (advance-rollout rule), de sorte qu'un déploiement réussi progresse automatiquement. Terraform provisionne uniquement le service/l'espace de noms de la *première* étape ; les étapes ultérieures se matérialisent lorsque Cloud Deploy y effectue une promotion — même version restituée, même condensé d'image, aucune recompilation. Des surcharges par étape (`project_id`, `region`, `service_name`) existent sur chaque objet d'étape, de sorte que la promotion inter-projet est exprimable, bien que le lab exécute toutes les étapes dans un seul projet.

Les autres considérations du point 1.4 et la manière dont le lab les aborde :

- **Environnements éphémères** : chaque déploiement est créé et détruit via le portail, de sorte qu'un environnement de test à durée de vie limitée correspond à un déploiement suivi d'une suppression. Les modules n'en expirent aucun automatiquement.
- **Correctifs (patchs) et mises à niveau sécurisés** : le cluster GKE `Services_GCP` est inscrit dans le canal de publication `REGULAR`, de sorte que Google le met à niveau automatiquement ; la maintenance de Cloud SQL est planifiée avec `sql_maintenance_window_day` (par défaut `7`), `sql_maintenance_window_hour` (par défaut `3`) et `sql_maintenance_update_track` (par défaut `stable` ; `canary` reçoit les mises à jour environ une semaine plus tôt, ce qui permet à un projet de préproduction de repérer un problème de maintenance avant la production).
- **Environnements sans serveur (serverless)** : sur Cloud Run, chaque étape est son propre service, de sorte qu'un environnement possède ses propres limites de mise à l'échelle, ses secrets et sa répartition du trafic, et il n'y a pas de cluster à mettre à niveau entre eux.
- **Isolation de l'exécution des agents** : seule la partie identité est concernée ici. L'option `dedicated_service_account_id` (vide par défaut) sur `App_CloudRun` exécute une application sous son propre compte de service au lieu de celui partagé par le locataire (tenant), de sorte qu'un agent piégé pour exécuter une commande ne peut pas lire les secrets d'une autre application. Il ne s'agit pas d'un bac à sable (sandbox) pour le code lui-même ; consultez *Au-delà des modules*.
- **Flottes et stratégies** : dans un projet que vous fournissez vous-même, `Services_GCP` enregistre son cluster dans une flotte GKE lorsque vous définissez `configure_config_management`, `configure_policy_controller` (contraintes OPA Gatekeeper), `configure_cloud_service_mesh` ou `gke_cluster_count` au-dessus de `1`. Ces options sont masquées pour les projets que RAD crée pour vous.

**Essayez par vous-même**
1. Une fois le profil Pipeline engineer déployé, promouvez la version actuelle hors de l'environnement de dev :

```bash
gcloud deploy releases promote \
  --delivery-pipeline=<pipeline-name> \
  --region=us-central1 --project=$GOOGLE_PROJECT_ID
```

2. Promouvez à nouveau vers la production, puis ouvrez **Console > Cloud Deploy > (pipeline)** — le déploiement de production s'arrête en état **Pending approval** (En attente d'approbation). Approuvez-le :

```bash
gcloud deploy rollouts list --delivery-pipeline=<pipeline-name> \
  --release=<release-name> --region=us-central1
gcloud deploy rollouts approve <rollout-name> \
  --delivery-pipeline=<pipeline-name> --release=<release-name> \
  --region=us-central1
```

3. Comparez les environnements : `gcloud run services list` montre maintenant que `<service>-dev`, `<service>-staging`, `<service>-prod` exécutent le condensé d'image identique.
4. Vous saurez que cela a fonctionné lorsque le déploiement de production aura nécessité une approbation explicite et que les trois services signaleront le même condensé d'image dans `gcloud run services describe ... --format="value(spec.template.spec.containers[0].image)"`.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Staging a validé le condensé d'image X, mais la production exécute le condensé Y après la promotion. Dans un pipeline correctement conçu, est-ce possible ?</summary>

A : Non — Cloud Deploy promeut la *version (release)*, qui fige les condensés d'image au moment de la création de la version. Si la production affiche un condensé différent, un élément extérieur au pipeline l'a déployé (les journaux d'audit indiqueront qui), ou le pipeline effectue une recompilation par étape, ce qui va à l'encontre du principe "compiler une fois / promouvoir partout" attendu par l'examen.
</details>

<details>
<summary>Q2 : Où ajouteriez-vous un saut entièrement automatique de dev vers staging tout en conservant la barrière de production ?</summary>

A : Définissez `auto_promote = true` sur l'étape de dev — le module crée alors une automatisation Cloud Deploy avec une règle d'avancement automatique du déploiement ciblée sur la cible de dev. La production conserve `require_approval = true`, de sorte que l'automatisation ne contourne jamais la barrière humaine.
</details>

**Au-delà des modules** — Le lab maintient toutes les étapes dans un seul projet. Pour être complet en vue de l'examen, étudiez l'isolation par *projet* pour chaque environnement (IAM, quotas, VPCs séparés par environnement), les paramètres de déploiement Cloud Deploy et les cibles personnalisées, ainsi que la vérification post-déploiement (`verify` dans les profils Skaffold), aucun de ces éléments n'étant configuré par les modules. Étudiez également la gestion à l'échelle de l'entreprise des flottes (portées de flotte, espaces de noms d'équipe, Config Sync à partir de votre propre dépôt, bundles Policy Controller au niveau de la flotte), les fenêtres et exclusions de maintenance GKE, ainsi que les mises à niveau avec surcapacité (surge upgrades) pour les pools de nœuds.

Le **GKE Agent Sandbox** est une nouveauté de l'examen de novembre 2026. Il exécute chaque agent, ou chaque morceau de code généré par IA non sécurisé, dans son propre Pod isolé au niveau du noyau (GKE Sandbox avec gVisor, ou des microVMs). Connaissez ses ressources : un `SandboxTemplate` décrit l'environnement, un `SandboxClaim` en demande un, un `Sandbox` correspond à l'instance en cours d'exécution, et un `SandboxWarmPool` maintient les Pods prêts afin qu'un sandbox démarre en moins d'une seconde. Il peut être utilisé sur les clusters Autopilot. Les modules ne l'installent pas.

**⚠️ Piège d'examen** — `require_approval` contrôle le *déploiement vers la cible*, et non la création de la version. Une version peut exister et rester indéfiniment sans être promue ; l'approbation s'effectue par cible, c'est pourquoi seule la cible de production porte ce drapeau.

---

## 1.5 Gestion de plusieurs environnements de développement cloud {#15-managing-multiple-cloud-development-environments}

> ⏱ ~45 min · 💰 faible (un service Cloud Run pendant son exécution) · ⚙️ Nécessite : un déploiement `CodeServer_CloudRun` (facultatif)

**Pourquoi l'examen s'y intéresse** — Les environnements de développement font partie du système de livraison : un ordinateur portable doté d'identifiants à longue durée de vie et d'outils installés manuellement constitue à la fois un risque de sécurité et une source de dérive de type « ça marche sur ma machine ». L'examen teste les alternatives managées (Cloud Workstations, Cloud Shell), la manière dont un environnement est amorcé (bootstrapped) avec les bons outils (images personnalisées, IDE, Google Cloud SDK), où l'assistance par IA s'intègre dans le développement et les opérations (Google Antigravity pour le codage par agent, Gemini Cloud Assist dans la console), et comment les serveurs du protocole de contexte de modèle (Model Context Protocol - MCP) donnent à ces assistants un accès contrôlé aux outils.

**Comment RAD l'implémente** — Uniquement par analogie. Aucun module ne provisionne Cloud Workstations, ne configure Gemini ou Antigravity, ni ne met en place de serveur MCP. La capacité adjacente la plus proche réside dans les wrappers `CodeServer_CloudRun` / `CodeServer_GKE` (et les wrappers `Coder_CloudRun` / `Coder_GKE`, qui déploient la plateforme d'espace de travail Coder), lesquels exécutent VS Code dans un navigateur sur les mêmes moteurs de socle que n'importe quelle autre application :

- **Image personnalisée** : l'image est construite à partir d'un Dockerfile d'une seule ligne (`FROM codercom/code-server`). C'est là qu'une équipe intègres le Cloud SDK et ses propres outils ; le module n'en ajoute aucun.
- **Contrôle d'accès** : `enable_password` (par défaut `true`) génère un mot de passe d'éditeur aléatoire et le stocke dans Secret Manager ; `enable_iap` (par défaut `false`) avec `iap_authorized_users` place Identity-Aware Proxy en amont de l'éditeur, de sorte que l'accès nécessite une identité Google.
- **Persistance** : sur Cloud Run, le répertoire home est sauvegardé par un bucket Cloud Storage déclaré par le module.

**Essayez par vous-même**
1. Déployez `CodeServer_CloudRun`, puis définissez `enable_iap = true` et `iap_authorized_users = ["user:you@example.com"]` avec **Update** (Mettre à jour).
2. Ouvrez l'URL du service dans une fenêtre de navigation privée et confirmez que vous êtes redirigé vers une connexion Google avant que l'éditeur ne se charge.
3. Comparez avec le produit géré dans un projet vierge : **Console > Cloud Workstations**, créez une configuration de station de travail à partir d'une image prédéfinie, et notez ce que Google gère pour vous (correctifs de l'image, arrêt en cas d'inactivité, absence d'adresse IP publique).
4. Vous saurez que cela a fonctionné lorsqu'une requête non authentifiée n'atteindra jamais l'éditeur, et que vous pourrez citer deux éléments gérés par Cloud Workstations que l'éditeur auto-hébergé vous laisse prendre en charge.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des prestataires ont besoin d'un IDE cohérent et préconfiguré avec un accès aux ressources privées d'un VPC, et la sécurité interdit le code source sur les ordinateurs portables personnels. Quel service Google Cloud convient ?</summary>

A : Cloud Workstations. Les configurations de stations de travail définissent une image de conteneur (prédéfinie ou personnalisée, avec vos outils intégrés), s'exécutent au sein de votre VPC et peuvent être restreintes à des points de terminaison privés, de sorte que le code source reste dans Google Cloud. Cloud Shell est un environnement personnel et éphémère doté d'un petit répertoire home persistant, et non un environnement d'équipe régi par des règles.
</details>

<details>
<summary>Q2 : Un ingénieur d'astreinte souhaite obtenir un résumé en langage clair expliquant pourquoi le taux d'erreur d'un service Cloud Run a augmenté, sans avoir à rédiger de requête de logs au préalable. Quel outil d'IA est conçu pour cela ?</summary>

R : Gemini Cloud Assist, qui fonctionne à l'intérieur de la console Google Cloud sur les ressources, les journaux (logs) et les métriques de votre projet. Antigravity est un environnement de développement par agent : il sert à écrire et modifier du code, et non à lire la télémétrie d'un projet dans la console.
</details>

<details>
<summary>Q3 : Un développeur connecte un agent de codage au serveur MCP de Google Cloud pour Cloud Run afin qu'il puisse inspecter les services. L'équipe de sécurité demande ce qui empêche l'agent d'en supprimer un. Quelle est votre réponse ?</summary>

R : L'IAM. Les serveurs MCP distants de Google Cloud authentifient l'appelant et lui appliquent des règles d'autorisation et de refus IAM, de sorte que l'agent ne peut faire que ce que son identité l'autorise à faire. Attribuez-lui une identité dédiée dotée de rôles en lecture seule tels que `roles/run.viewer`, ainsi que le rôle permettant d'appeler les outils MCP (`roles/mcp.toolUser`), plutôt que d'utiliser les larges identifiants du développeur.
</details>

**Au-delà des modules** — Étudiez les configurations de Cloud Workstations (images prédéfinies ou personnalisées, délais d'inactivité et d'exécution, clusters privés, disques persistants), Cloud Shell (5 Go de répertoire personnel persistant, Cloud SDK préinstallé, machine virtuelle éphémère), ainsi que les deux outils d'IA nommés dans le guide de l'examen : Google Antigravity (développement par agent, où un agent planifie et édite du code à l'échelle d'un projet) et Gemini Cloud Assist. Concernant les **serveurs MCP**, maîtrisez la différence entre un serveur local s'exécutant à côté de l'IDE avec les identifiants du développeur et les serveurs distants managés de Google Cloud (par exemple `https://run.googleapis.com/mcp` et `https://container.googleapis.com/mcp`), qui sont des points de terminaison HTTP contrôlés par l'IAM. Aucun n'est provisionné ou configuré par les modules RAD.

**⚠️ Piège d'examen** — Un IDE de navigateur auto-hébergé ne constitue pas un équivalent de Cloud Workstations du simple fait qu'il s'exécute sur Google Cloud. Le service géré est la bonne réponse lorsqu'une question met l'accent sur des images gérées de manière centralisée, un accès privé via VPC ou l'absence de code source sur les terminaux.
