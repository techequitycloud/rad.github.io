---
title: "Pcd Section 3 Prep: Deploying Applications"
description: "Preparez-vous pour l'examen Professional Cloud Developer (PCD), section 3 — deploiment d'applications — grace aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PCD_Section_3_Exploration_Guide.md @ ab01ef0f sha256:9072b5e3a509 -->

# Guide de preparation a la certification PCD : Section 3 — Configuration des applications natives Cloud pour le deploiment (~24 % de l'examen) {#pcd-certification-preparation-guide-section-3--configuring-cloud-native-applications-for-deployment-24-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcd_section3.png" alt="Guide de preparation a la certification PCD : Section 3 — Configuration des applications natives Cloud pour le deploiment (~24 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Developer](https://cloud.google.com/learn/certification/cloud-developer) — verifiez toujours les ponderations des sections par rapport au guide d'examen Google Cloud actuel.

Cette section est celle ou les modules socles RAD brillent : `App_CloudRun` deploie un service Cloud Run v2 entierement configure (mise à l'echelle, sondes, volumes, gestion du trafic, jobs, pipeline Cloud Deploy optionnel) et `App_GKE` deploie la charge de travail Kubernetes equivalente sur GKE Autopilot (Deployment/StatefulSet, HPA, sondes, quotas, Gateway API). Deployez les profils **Serverless baseline** et **Delivery pipeline** pour la section 3.1, et le profil **Kubernetes lab** pour la section 3.2 (consultez la [carte des labs](PCD_Certification_Guide.md)).

---

## 3.1 Deploiement d'applications sur Cloud Run {#31-deploying-applications-to-cloud-run}

> ⏱ ~90 min · 💰 faible — les services par etage se reduisent a zero ; Cloud Deploy est gratuit en soi (vous payez le Cloud Build qu'il execute) · ⚙️ Necessite : Serverless baseline ; profil Delivery pipeline pour les etapes Cloud Deploy

**Pourquoi l'examen s'y interesse** — Le guide actuel liste quatre competences pour la section 3.1 : deploiement d'applications a partir du code source, invocation de services Cloud Run avec des declencheurs (Eventarc, Pub/Sub), configuration de recepteurs d'evenements, et versionnage, exposition et securisation d'API (par ex. Apigee). Sous-jacent a toutes ces competences se trouve le modele de ressources des services : chaque deploisement cree une *revision* immuable ; le trafic est dirige entre les revisions par pourcentage et par etiquette (tag) ; la mise a l'echelle, l'allocation de CPU, l'environnement d'execution et les sondes sont des proprietes des revisions. (Les strategies de repartition du trafic sont desormais examinees sous 1.1, et Cloud Deploy n'est plus un objectif nomme ; le contenu Cloud Deploy ci-dessous est conserve en tant que mecanisme de publication du pipeline RAD.) Vous devez etre capable de prevoir l'impact d'une configuration donnee sur les demarrages a froid (cold starts), les couts et le temps de retour arriere (rollback).

**Comment RAD l'implemente** — App_CloudRun construit le service Cloud Run v2 a partir des variables du portail :

| Contexte | Variables (valeurs par defaut) |
|---|---|
| Cycle de vie | `deploy_application` (`true`) — `false` provisionne l'infrastructure uniquement |
| Image | `container_image_source` (`"custom"` = Cloud Build ; `"prebuilt"` = utiliser `container_image` tel quel), `enable_image_mirroring` (`true`) |
| Mise a l'echelle | `min_instance_count` (`0`), `max_instance_count` (`1`) ; verification au moment du plan min ≤ max |
| Runtime | `container_port` (`8080`), `container_resources` (`1000m`/`512Mi`), `timeout_seconds` (`300`), `execution_environment` (`"gen2"`), `cpu_always_allocated` (`false`), `startup_cpu_boost` code en dur active |
| Sondes | `startup_probe_config` (activee, HTTP `/healthz`, delai 10s, periode 10s, seuil d'echec 10) et `health_check_config` → sonde de vivacité (activee, HTTP `/healthz`, delai 15s, periode 30s, seuil d'echec 3) ; les deux prennent en charge TCP |
| Volumes | Socket Cloud SQL (`enable_cloudsql_volume` `true`, montage `cloudsql_volume_mount_path` `/cloudsql`), NFS (`enable_nfs` `true`, `nfs_mount_path` `/mnt/nfs`), GCS Fuse (`gcs_volumes`) — NFS et Fuse necessitent gen2 (valide) |
| Trafic | `traffic_split` (defaut tout vers le dernier), revision `tag` pour les URL de previsualisation, `max_revisions_to_retain` (`7`) |
| Reseau | `ingress_settings` (`"all"`), sortie VPC directe avec `vpc_egress_setting` (`"PRIVATE_RANGES_ONLY"`) — aucun connecteur Serverless VPC Access n'est utilise |
| Jobs | `initialization_jobs` (jobs Cloud Run v2 avec ordre `depends_on_jobs`, `execute_on_apply`, montages NFS/GCS) ; `cron_jobs` |

A partir du code source : avec `container_image_source = "custom"`, la plateforme compile votre code source (un Dockerfile ou un `container_build_config.dockerfile_content` integre) dans Cloud Build et deploie le resultat, et `enable_cicd_trigger` fait de meme a chaque push vers `github_repository_url` (section 2.2) — l'equivalent en conteneur explicite de `gcloud run deploy --source .`, qui utilise les Buildpacks et ne correspond pas a ce que les modules executent.

Exposition et securisation : `ingress_settings` controle qui peut acceder au service (`all`, `internal`, `internal-and-cloud-load-balancing`), `enable_iap` place une authentification en amont, les services publics obtiennent une liaison `allUsers` → `roles/run.invoker` tandis que les services IAP n'en ont pas, et `enable_cloud_armor` ajoute le WAF et une limite de debit par IP. Les URL de revision `tag` fournissent une adresse stable par version. Les *produits* API — proxys d'API versionnes, cles d'API, quotas, portails de developpeurs — relevent d'Apigee et ne sont pas provisionnes.

Livraison progressive : `enable_cloud_deploy` (par defaut `false`) cree un pipeline de livraison Cloud Deploy — **le definir sans `enable_cicd_trigger = true` est rejete au moment du plan** par une pre-condition dans App_CloudRun (le pipeline ne recevrait jamais de version sans declencheur CI). `cloud_deploy_stages` definit par defaut `dev` → `staging` → `prod` avec `require_approval = true` sur la prod et `auto_promote = false` partout (l'option `auto_promote` par etage cree une automatisation Cloud Deploy). Chaque etage obtient son propre service Cloud Run nomme `<service>-<stage>` ; seul l'etage de prod herite de votre `ingress_settings` (les etages de non-prod restent `"all"` pour que leurs URL `*.run.app` fonctionnent). Les configurations Skaffold resident dans un bucket GCS nomme `{project}-{8-char-md5}-cd-configs` ; les hooks post-deploiement skaffold accordent l'invocateur `allUsers` sur les etages publics et executent les jobs d'initialisation avec `gcloud run jobs execute --wait`. Avec `cicd_enable_cloud_deploy = true`, le declencheur Cloud Build se termine par `gcloud deploy releases create` au lieu de `gcloud run services update`.

**Essayer**

1. Deployez la ligne de base (baseline), puis listez les revisions et confirmez le cablage des sondes :

   ```bash
   gcloud run services describe <service-name> --region=us-central1 \
     --format="yaml(spec.template.spec.containers[0].startupProbe, spec.template.spec.containers[0].livenessProbe)"
   ```

2. Avec le profil Delivery pipeline, envoyez un commit et suivez la publication :

   ```bash
   gcloud deploy releases list --delivery-pipeline=<service-name> --region=us-central1
   gcloud deploy rollouts list --delivery-pipeline=<service-name> \
     --release=<release-name> --region=us-central1
   ```

3. Promouvez vers la staging, puis approuvez la prod (elle est protegee par defaut) :

   ```bash
   gcloud deploy releases promote --release=<release-name> \
     --delivery-pipeline=<service-name> --region=us-central1
   gcloud deploy rollouts approve <rollout-name> --release=<release-name> \
     --delivery-pipeline=<service-name> --region=us-central1
   ```

   Observez le graphe des etages dans **Console > Cloud Deploy > Delivery pipelines** s'afficher a chaque fin de deploiement.
4. Inspectez les services par etage : `gcloud run services list --region=us-central1` affiche `<service>-dev`, `<service>-staging`, `<service>-prod`.
5. Vous savez que cela a fonctionne lorsque le deploiement de prod reste en "En attente d'approbation" jusqu'a ce que vous l'approuviez, et que le service de prod dessert la nouvelle image par la suite.

**Verifiez vos connaissances**
<details>
<summary>Q1 : Une version a passe la dev et la staging mais le deploiement en prod est bloque. Aucune erreur nulle part. Quelle est la cause la plus probable dans le pipeline RAD par defaut ?</summary>

A : L'etage de prod possede `require_approval = true` par defaut — le deploiement attend dans `PENDING_APPROVAL` pour `gcloud deploy rollouts approve` (ou une approbation dans la console). C'est le verrou manuel voulu, pas une defaillance ; l'examen formule cela ainsi : "le deploisement necessite la validation du manager avant la production".
</details>

<details>
<summary>Q2 : Vous definissez `enable_cloud_deploy = true` sans `enable_cicd_trigger = true` et le plan echoue avec une erreur de pre-condition. Pourquoi le module insiste-t-il sur le declencheur ?</summary>

A : Les versions Cloud Deploy sont uniquement creees par le pipeline CI/CD ; un pipeline de livraison sans rien pour creer de versions n'a aucun sens, le module rejette donc la combinaison au moment du plan au lieu de provisionner un pipeline mort. Lecon generale pour l'examen : la livraison progressive se situe en *aval* de la CI — Cloud Deploy consomme des artefacts, il ne les construit pas.
</details>

<details>
<summary>Q3 : Comment fournir a l'equipe QA une URL pour une revision non publiee sans lui envoyer de trafic de production ?</summary>

A : Ajoutez une entree `traffic_split` pour la revision avec `percent = 0` et un `tag` (par ex. `"qa"`). Cloud Run expose une URL etiquetee stable (`https://qa---<service>-<hash>.run.app`) qui route directement vers cette revision tandis que l'URL principale continue de servir la repartition stable.
</details>

**Au-dela des modules** — L'examen attend des invocations *evenementielles* Cloud Run et des recepteurs d'evenements — les modules n'utilisent Eventarc en interne que pour la rotation des secrets, pratiquez donc dans un projet de test (scratch) : un declencheur Eventarc livrant des CloudEvents (par ex. un evenement d'objet Cloud Storage finalise) a un service, un abonnement push Pub/Sub s'authentifiant avec un jeton OIDC pour un compte de service detenant `roles/run.invoker`, et cote recepteur — analyser le CloudEvent ou decoder en base64 le message Pub/Sub `message.data`, retourner 2xx pour acquitter, et rendre le gestionnaire idempotent puisque la livraison est au moins unique (at-least-once). Etudiez egalement les deploiements a partir du code source (`gcloud run deploy --source .`), les strategies de versionnage d'API (chemin d'URL vs en-tete, etiquettes de revision) et la publication d'une API versionnee protegee par cle ou JWT via **Apigee** ou **API Gateway**. Etudiez aussi les strategies de deploiement canary / retour arriere automatise dans Cloud Deploy (strategie de deploisement canary avec pourcentages de trafic par phase) — le pipeline RAD utilise la strategie standard avec promotion manuelle. Essayez `gcloud deploy rollouts retry` et `gcloud run services update-traffic --to-latest` dans un projet de test.

**⚠️ Piege d'examen** — La sonde de demarrage (startup probe) et la sonde de vivacite (liveness probe) echouent differemment : une sonde de *demarrage* qui echoue signifie que l'instance ne recoit jamais de trafic et que Cloud Run continue de reessayer/remplacer les instances (les deploiements semblent se bloquer) ; une sonde de *vivacite* qui echoue redemarre un conteneur precedemment sain. "Nouvelle revision bloquee a 0 % de trafic" est presque toujours lie a la sonde de demarrage (mauvais `path` ou port), jamais a la vivacite.

---

## 3.2 Deploiement de conteneurs sur GKE {#32-deploying-containers-to-gke}

> ⏱ ~90 min · 💰 modere — Autopilot facture les *demandes* de ressources de pods additionnees plus des frais de cluster ; les exercices de quota/PDB/sonde n'ajoutent rien · ⚙️ Necessite : profil de lab Kubernetes (`create_google_kubernetes_engine = true` dans Services_GCP, puis App_GKE)

**Pourquoi l'examen s'y interesse** — Le guide actuel liste trois competences pour la section 3.2 : deploiement d'applications conteneurisees, mise en œuvre de verifications de sante Kubernetes pour augmenter la disponibilite, et integration des attributs du Horizontal Pod Autoscaler (mise a l'echelle, metriques). Les questions sur GKE testent le modele de ressources Kubernetes a travers le prisme de Google : demandes (requests) vs limites (limits) (et la facon dont Autopilot les facture), choix entre Deployment et StatefulSet, HPA vs VPA, semantique des sondes, budgets de perturbation (disruption budgets), et exposition moderne via la Gateway API. Les specificites d'Autopilot comptent : vous dimensionnez des pods, pas des nœuds.

**Comment RAD l'implemente** — `Services_GCP` provisionne le cluster : `gke_cluster_mode` par defaut `"AUTOPILOT"`, Dataplane V2, plages secondaires de pods/services natives VPC (alias-IP), Workload Identity (`{project}.svc.id.goog`), le canal Gateway API standard, le canal de publication `REGULAR` et le module complementaire Secret Manager. `App_GKE` deploie ensuite dedans (en decouvrant le cluster via `gke_cluster_selection_mode`, ou en provisionnant un cluster Autopilot integre lorsque le module de plateforme est absent) :

- **Type de charge de travail.** `workload_type` (par defaut `null`) se resout automatiquement : `stateful_pvc_enabled = true` → StatefulSet (avec les elements requis `stateful_pvc_size` et `stateful_pvc_mount_path`, `stateful_pod_management_policy` par defaut `OrderedReady`, `stateful_update_strategy` par defaut `RollingUpdate`) ; sinon Deployment. Definir explicitement `workload_type = "Deployment"` en meme temps que `stateful_pvc_enabled = true` echoue au moment du plan.
- **Mise a l'echelle automatique.** Le HPA est cree uniquement lorsque `max_instance_count > 1` (par defaut `3`) **et** `enable_vertical_pod_autoscaling = false` (sa valeur par defaut) ; il cible une utilisation du CPU a 70 % et de la memoire a 80 %. Activer le VPA remplace par consequent la mise a l'echelle horizontale par un redimensionnement des demandes — ils s'excluent mutuellement ici car tous deux agiraient sur les memes signaux CPU/memoire.
- **Sondes.** `startup_probe_config` (activée, HTTP `/healthz`, délai 10s, période 10s, seuil d'échec 3) et `health_check_config` → **à la fois** la sonde de vivacité (liveness) et la sonde de disponibilité (readiness) (délai 15s, période 30s, seuil d'échec 3). Les deux sondes partagent un même réglage mais ne font pas le même travail, et l'examen porte sur cette différence : une sonde de vivacité qui échoue redémarre le conteneur, alors qu'une sonde de disponibilité qui échoue retire seulement le pod du Service jusqu'à son rétablissement, ce qu'il faut à un pod temporairement surchargé.
- **Sidecar.** Lorsqu'une base de donnees existe et `enable_cloudsql_volume = true`, un sidecar `cloud-sql-proxy` (image mise en miroir dans Artifact Registry) s'execute avec `--private-ip` et un hook preStop appelant `/quitquitquit` pour un arret gracieux.
- **Gouvernance de l'espace de noms (namespace).** `enable_resource_quota` (par defaut `false`) cree un ResourceQuota — `quota_cpu_requests`/`quota_cpu_limits` par defaut `"4"`, `quota_memory_requests` par defaut `"4Gi"`, `quota_memory_limits` par defaut `"8Gi"` (le suffixe d'unite binaire est *valide* : un simple `"4"` serait lu comme 4 octets par Kubernetes et bloquerait toute planification), `quota_max_pods` `"20"`. `enable_pod_disruption_budget` (par defaut `true`) cree un PDB avec `pdb_min_available` par defaut `"1"`, ignore lorsque `max_instance_count = 1` et valide pour etre < `max_instance_count`. `enable_network_segmentation` (par defaut `false`) ajoute des NetworkPolicies (necessite Dataplane V2). `enable_topology_spread` repartit les pods entre les zones/hotes.
- **Exposition.** Le Service est `service_type` par defaut `"LoadBalancer"`, `service_port` `80` → `container_port` `8080`, `session_affinity` par defaut `"ClientIP"`. `enable_custom_domain` (par defaut `false`) bascule vers la Gateway API : un `Gateway` avec `gatewayClassName: gke-l7-global-external-managed`, un `HTTPRoute` (plus un `ReferenceGrant` pour les backends multi-espaces de noms), des certificats geres par Google Certificate Manager pour `application_domains`, et une IP statique globale reservee (`reserve_static_ip` par defaut `true`). Cloud Armor et CDN se connectent via `GCPBackendPolicy`.

**Essayer**

1. Obtenez les identifiants et inspectez ce que le module a deploye (l'espace de noms est genere automatiquement a partir de `application_name` + `tenant_id` sauf si `namespace_name` est defini) :

   ```bash
   gcloud container clusters get-credentials <cluster-name> --region=us-central1
   kubectl get ns
   kubectl -n <namespace> get deploy,hpa,pdb,resourcequota,svc
   ```

2. Confirmez le cablage des sondes et du sidecar, et observez une mise a jour glissante (rolling update) :

   ```bash
   kubectl -n <namespace> get deploy <name> -o yaml | grep -A6 -E "startupProbe|livenessProbe|cloud-sql-proxy"
   kubectl -n <namespace> rollout status deploy/<name>
   kubectl -n <namespace> rollout history deploy/<name>
   ```

3. Declenchez le HPA : lancez un generateur de charge contre l'IP du Service et observez les replicas grimper vers `max_instance_count` :

   ```bash
   kubectl -n <namespace> get hpa -w
   ```

4. Definissez `enable_resource_quota = true` avec `quota_max_pods = "2"` pendant que `max_instance_count = 3`, generez de la charge et observez les pods bloques par le quota dans `kubectl -n <namespace> get events --sort-by=.lastTimestamp`.
5. Vous savez que cela a fonctionne lorsque le HPA affiche des evenements de mise a l'echelle `cpu: <current>%/70%` et que l'evenement de quota indique `exceeded quota` lorsque le plafond est atteint.

**Verifiez vos connaissances**
<details>
<summary>Q1 : Sur Autopilot, une equipe definit des limites de 4 CPU / 8 Go "par securite" alors que l'utilisation reelle est de 200m / 300Mo. Quel est l'effet sur les couts et la correction ?</summary>

A : Autopilot facture les *demandes* de ressources du pod (et definit par defaut les demandes a partir des limites lorsqu'elles ne sont pas definies), donc sur-declarer gonfle les couts d'environ 20 fois independamment de l'utilisation. Correction : definissez des demandes `container_resources` realistes (`cpu_request`/`mem_request`) en dessous des limites, ou activez `enable_vertical_pod_autoscaling = true` et laissez le VPA dimensionner correctement les demandes — en acceptant que le module supprime alors le HPA.
</details>

<details>
<summary>Q2 : Un evenement de maintenance evince des pods et l'application dessert brievement 0 replica. Quel parametre RAD par defaut aurait du empecher cela, et quand ne s'applique-t-il pas silencieusement ?</summary>

A : Le PodDisruptionBudget (`enable_pod_disruption_budget = true`, `pdb_min_available = "1"`) garantit que les evictions volontaires maintiennent au moins un pod en cours d'execution. Il est intentionnellement ignore lorsque `max_instance_count = 1` — un PDB avec minAvailable a 1 sur une charge de travail a un seul replica bloquerait entierement les mises a niveau des nœuds. Les charges de travail a un seul replica n'ont par consequent aucune protection contre les interruptions par conception.
</details>

<details>
<summary>Q3 : Vous avez besoin de volumes stables par pod et d'un demarrage ordonne pour un stockage de donnees en cluster. Que configurez-vous, et que se passe-t-il si vous forcez egalement `workload_type = "Deployment"` ?</summary>

A : Configurez `stateful_pvc_enabled = true` avec `stateful_pvc_size` et `stateful_pvc_mount_path` — la charge de travail se resout automatiquement en un StatefulSet avec une gestion de pods `OrderedReady`. Forcer `workload_type = "Deployment"` en meme temps echoue au moment du plan, car les Deployments partagent des volumes et n'ont pas d'identite stable — la validation encode la regle de decision propre a l'examen.
</details>

**Au-dela des modules** — Etudiez le reglage `maxSurge`/`maxUnavailable` sur les mises a jour glissantes et le deploiement bleu/vert via la commutation d'etiquettes de Services (le module utilise toujours les parametres RollingUpdate par defaut), la gestion des groupes de nœuds GKE Standard (`gcloud container node-pools create`) et le trafic canary granulaire sur GKE (necessite un maillage ou une repartition de trafic Gateway API entre deux Services — l'HTTPRoute du module cible un seul backend, selectionnable par etage Cloud Deploy via `gateway_backend_stage`, par defaut `"dev"`). Connaissez egalement `kubectl rollout undo` pour un retour arriere instantane de Deployment, et les attributs HPA au-dela des cibles fixes CPU/memoire du module : metriques personnalisees et externes (par ex. le backlog Pub/Sub via Cloud Monitoring), et fenetres de stabilisation de monte/descente en charge `behavior` (scale-up/scale-down).

**⚠️ Piege d'examen** — Demandes vs limites sur Autopilot : la planification, la comptabilite des quotas (`quota_*_requests`) et la *facturation* reposent toutes sur les demandes, tandis que les arrets dus au depassement memoire (OOM kills) dependent des limites de memoire. "Reduire la limite" ne reduit pas le cout Autopilot si la demande reste elevee — et une limite de memoire inferieure a l'utilisation reelle transforme un pod fonctionnel en CrashLoopBackOff.
