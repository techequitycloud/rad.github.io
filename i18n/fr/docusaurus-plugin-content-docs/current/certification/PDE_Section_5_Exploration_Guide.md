---
title: "Préparation à l'examen PDE - Section 5 : Optimisation des performances et des coûts"
description: "Préparez la section 5 de l'examen Professional Cloud DevOps Engineer (PDE) — optimisation des performances et des coûts — grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PDE_Section_5_Exploration_Guide.md @ ab01ef0f sha256:20f7fbc285cf -->

# Guide de préparation à la certification PDE : Section 5 — Optimisation des performances et des coûts (~12 % de l'examen) {#pde-certification-preparation-guide-section-5--optimizing-performance-and-cost-12-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pde_section5.png" alt="PDE Certification Preparation Guide: Section 5 — Optimizing performance and cost (~12% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud DevOps Engineer](https://cloud.google.com/learn/certification/cloud-devops-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 5 de l'examen à l'aide des modules socles RAD. Les leviers de performance se trouvent dans `App_CloudRun` (environnement d'exécution, allocation de vCPU, sondes, ressources) et `App_GKE` (requêtes de ressources, VPA, quotas) ; les leviers de coûts couvrent les deux moteurs ainsi que le nettoyage d'Artifact Registry et la configuration d'imputation des coûts du cluster GKE. Déployez le profil **Cost-lean serverless** depuis la [carte des labs](PDE_Certification_Guide.md) ; les exercices GKE réutilisent le profil **GKE release engineer**.

---

## 5.1 Collecte d'informations de performance et d'utilisation dans Google Cloud {#51-collecting-performance-and-utilization-information-in-google-cloud}

> ⏱ ~60 min · 💰 faible · ⚙️ Nécessite : le profil Cost-lean serverless ; le profil GKE release engineer pour les métriques Kubernetes

**Pourquoi l'examen aborde ce sujet** — Les questions de performance testent l'isolation des causes : la latence provient-elle des démarrages à froid (cold starts), de la limitation (throttling) du CPU, de la limite des ressources du conteneur ou d'une dépendance en aval ? Vous devez savoir quel paramètre de la plateforme produit quelle signature de performance et quelle métrique le prouve.

**Comment RAD l'implémente**

| Levier | Paramètre du module | Effet sur les performances |
|---|---|---|
| Environnement d'exécution | `execution_environment` (par défaut `gen2`) | gen2 offre une compatibilité Linux complète (requise par les montages NFS et GCS Fuse du module — validée au moment du plan) et des caractéristiques de démarrage/CPU différentes par rapport à gen1 |
| Boost CPU au démarrage | Le boost CPU au démarrage (startup CPU boost) est toujours activé pour le service Cloud Run | Un vCPU supplémentaire pendant le démarrage de l'instance réduit la latence du démarrage à froid |
| Allocation de vCPU | `cpu_always_allocated` (par défaut `false`) contrôle si le CPU reste alloué en cas d'inactivité | Le CPU toujours alloué (always-on) maintient l'exécution des tâches en arrière-plan entre les requêtes ; le CPU alloué uniquement lors des requêtes limite à presque zéro en cas d'inactivité |
| Seuil minimal d'instances chaudes (warm floor) | `min_instance_count` (par défaut `0`) | ≥ 1 élimine les démarrages à froid pour un coût constant |
| Plafond des ressources | `container_resources` (`cpu_limit` `1000m`, `memory_limit` `512Mi`) | Des limites sous-dimensionnées se traduisent par du throttling ou des arrêts OOM (OOM kills) |
| Réglage des sondes | `startup_probe_config` / `health_check_config` | Une sonde `/healthz` lente ou un seuil `failure_threshold` strict se fait passer pour une instabilité de déploiement |
| Source des métriques GKE | Prometheus managé + surveillance `SYSTEM_COMPONENTS` sur chaque cluster Services_GCP | Données de performance de la charge de travail interrogeables via PromQL |

Les preuves de performance se trouvent dans Metrics Explorer : `run.googleapis.com/request_latencies`, `run.googleapis.com/container/startup_latencies`, `run.googleapis.com/container/cpu/utilizations` et `kubernetes.io/container/cpu/limit_utilization` — les mêmes métriques sur lesquelles sont basés les tableaux de bord et les alertes du module (consultez le [guide de la Section 4](PDE_Section_4_Exploration_Guide.md#43-managing-metrics-dashboards-and-alerts)).

**Essayez par vous-même**
1. Mesurez les démarrages à froid : avec `min_instance_count = 0`, laissez le service inactif pendant environ 15 minutes, puis :

```bash
for i in 1 2 3; do curl -s -o /dev/null -w "request $i: %{time_total}s\n" <service-url>; done
```

   La première requête subit le démarrage à froid ; comparez avec **Metrics Explorer >** `run.googleapis.com/container/startup_latencies`.
2. Définissez `min_instance_count = 1` dans le portail, appliquez, puis répétez la mesure après une autre période d'inactivité — la pénalité liée au démarrage à froid disparaît.
3. Basculez `cpu_always_allocated = false`, appliquez, et vérifiez dans **Console > Cloud Run > (service) > Revisions > (latest)** que la mention « CPU is only allocated during request processing » (Le CPU est uniquement alloué pendant le traitement des requêtes) apparaît ; avec des charges de travail à threads en arrière-plan, vous observeriez désormais un bridage en période d'inactivité.
4. Sur GKE, comparez les valeurs demandées et réelles : `kubectl top pods -n <namespace>` par rapport aux valeurs `container_resources` dans la spécification du pod (`kubectl get pod <pod> -n <ns> -o jsonpath='{.spec.containers[0].resources}'`).
5. Vous savez que cela a fonctionné lorsque vous pouvez imputer l'écart de latence de la première requête au démarrage (et non au traitement de la requête) à l'aide de la métrique de latence de démarrage, et que vous pouvez indiquer le ratio utilisation/requête de chaque pod.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un service Cloud Run présente un p50 rapide mais une terrible latence p99, concentrée juste après les périodes d'inactivité. Quels sont les deux paramètres qui corrigent cela et quel est leur coût ?</summary>

A : `min_instance_count = 1` (instance chaude — élimine les démarrages à froid, coût de base constant) et le boost CPU au démarrage (déjà activé pour ce service — démarrages plus rapides lorsqu'ils se produisent, facturés uniquement pendant le démarrage). La signature du p99 après une période d'inactivité est la signature classique du démarrage à froid.
</details>

<details>
<summary>Q2 : Après avoir défini `cpu_always_allocated = false`, les webhooks de réponse d'un service cessent de s'exécuter alors même que les requêtes réussissent. Pourquoi ?</summary>

A : Avec un CPU alloué uniquement pendant les requêtes, les threads en arrière-plan (le travail se poursuivant après l'envoi de la réponse) sont limités à presque zéro entre les requêtes. Tout ce qui est asynchrone doit soit se terminer avant la réponse, soit être déplacé vers un job ou une file d'attente Cloud Run, soit le service doit disposer d'un CPU toujours alloué.
</details>

**Au-delà des modules** — Cloud Trace (où se situe la latence dans le chemin de la requête), Cloud Profiler (quelle fonction consomme du CPU — ajoutez l'agent linguistique et lisez les graphiques de flammes) et la méthodologie de test de charge ne sont pas provisionnés. Dans un projet de départ, instrumentez un service Cloud Run avec OpenTelemetry et inspectez une cascade de traces — les questions d'examen nomment ces outils explicitement (consultez le [guide de la section 4](PDE_Section_4_Exploration_Guide.md#capturing-and-analyzing-distributed-traces)). Étudiez également Active Assist : le Recommendation Hub et les insights et recommandations qu'il fait remonter pour les ressources inactives, les VM surdimensionnées, les charges de travail GKE et les services Cloud Run. Le point 5.1 couvre désormais la performance des *agents* également : pour un agent, surveillez la latence du modèle (temps d'obtention du premier token et total), la latence et les échecs des appels d'outils, le nombre d'appels au modèle par tâche (un nombre croissant suggère une boucle de raisonnement) et le nombre de tokens par requête.

**⚠️ Piège d'examen** — « CPU toujours alloué » et `min_instance_count` sont des axes indépendants : un service avec un nombre min. d'instances de 1 et un CPU alloué uniquement aux requêtes est tout de même bridé entre les requêtes, et un service à mise à l'échelle à zéro (scale-to-zero) avec un CPU toujours alloué ne coûte toujours rien lorsqu'aucune instance n'existe. Ne confondez pas instances chaudes et CPU actif.

---

## 5.2 Implication des pratiques FinOps pour optimiser l'utilisation des ressources et les coûts {#52-implementing-finops-practices-for-optimizing-resource-utilization-and-costs}

> ⏱ ~60 min · 💰 réduit les coûts · ⚙️ Nécessite : le profil Cost-lean serverless ; le profil GKE release engineer

**Pourquoi l'examen aborde ce sujet** — Les questions FinOps testent l'adéquation entre le mécanisme d'économie et le type de gaspillage : capacité inactive → mise à l'échelle à zéro (scale-to-zero) ou dimensionnement adéquat (rightsizing) ; ressources surdemandées → VPA/Recommender ; artefacts obsolètes → politiques de cycle de vie/nettoyage ; charge stable prévisible → remises sur engagement d'utilisation (CUD) ; lacunes d'imputation → libellés et export de facturation.

**Comment RAD l'implémente**

- **Inactivité non payée** : `min_instance_count = 0` (par défaut pour Cloud Run) plus `cpu_always_allocated = false` offre une véritable mise à l'échelle à zéro avec une facturation à la granularité de la requête.
- **Plafonds de dépenses** : `max_instance_count` (par défaut `1` pour Cloud Run, `3` pour GKE) plafonne le pire des cas de facture.
- **Dimensionnement adéquat (rightsizing)** : GKE Autopilot facture en fonction des *requêtes* de pods, de sorte que `container_resources` constitue directement un élément de facturation ; `enable_vertical_pod_autoscaling` (par défaut `false`) permet au VPA d'adapter en continu les requêtes à l'utilisation observée (`updateMode: Auto`, plancher de `10m` CPU / `32Mi`).
- **Règles de protection de la consommation** : `enable_resource_quota` (par défaut `false`) plafonne un espace de noms à `quota_cpu_requests`/`quota_cpu_limits` (par défaut `"4"`), `quota_memory_requests` (par défaut `"4Gi"`) / `quota_memory_limits` (par défaut `"8Gi"`) — les suffixes d'unités binaires sont obligatoires et validés (un simple `"4"` serait lu par Kubernetes comme 4 *octets* et bloquerait toute planification) — ainsi que `quota_max_pods` (`"20"`), `quota_max_services` (`"10"`), `quota_max_pvcs` (`"5"`).
- **Hygiène du stockage des artefacts** : le trio de nettoyage d'Artifact Registry — `max_images_to_retain` (par défaut `7`, KEEP), `delete_untagged_images` (par défaut `true`), `image_retention_days` (par défaut `30`) — et la suppression des révisions Cloud Run via `max_revisions_to_retain` (par défaut `7`).
- **Coûts d'observabilité** : le principal facteur optionnel dans ce lab est `enable_audit_logging`, qui active les journaux d'accès aux données (Data Access logs) pour tous les services et facture selon le volume ingéré ; la collecte Prometheus managée sur le cluster GKE est facturée par échantillon ingéré.
- **Alertes de budget** : l'élément `create_billing_budget` de `Services_GCP` (par défaut `false`) crée un budget Cloud Billing pour le projet, alertant par e-mail à `budget_alert_thresholds` de `budget_amount` (consultez le [guide de la Section 4](PDE_Section_4_Exploration_Guide.md#43-managing-metrics-dashboards-and-alerts)).
- **Crochets de visibilité des coûts** : chaque ressource comporte des libellés d'imputation des coûts (`tenant`, `application`, `deployment`) ; le cluster GKE active l'imputation des coûts, de sorte que les coûts par espace de noms / charge de travail apparaissent dans les rapports de facturation. Notez que l'ancien export d'utilisation des ressources BigQuery n'est *pas* pris en charge sur Autopilot et a été supprimé — l'export de facturation combiné à l'imputation des coûts est la méthode prise en charge.

**Essayez par vous-même**
1. Quantifiez la mise à l'échelle à zéro : avec le profil Cost-lean, observez le nombre d'instances tomber à zéro après l'arrêt du trafic — **Metrics Explorer >** `run.googleapis.com/container/instance_count` — puis comparez avec un jour comprenant `min_instance_count = 1` dans **Billing > Reports**, en filtrant par groupe de SKU Cloud Run et en regroupant par libellé de service.
2. Dimensionnez correctement avec des preuves sur GKE : lancez une charge, lisez `kubectl top pods -n <ns>`, et si l'utilisation reste bien inférieure aux requêtes, réduisez `container_resources` ou définissez `enable_vertical_pod_autoscaling = true` et appliquez ; vérifiez la cible du VPA avec :

```bash
kubectl get vpa <service>-vpa -n <namespace> \
  -o jsonpath='{.status.recommendation.containerRecommendations[0].target}'
```

3. Appliquez un budget d'espace de noms : définissez `enable_resource_quota = true` (valeurs par défaut ci-dessus) et vérifiez son application :

```bash
kubectl describe resourcequota -n <namespace>
```

   Essayez ensuite d'augmenter `max_instance_count` au-delà de ce que le quota autorise et observez les pods rester à l'état Pending (en attente) avec un événement de quota.
4. Auditez les dépenses en artefacts : `gcloud artifacts repositories describe <repo> --location=us-central1 --format="yaml(cleanupPolicies)"` et l'évolution de la taille **Artifact Registry > (repo)** au fil du temps.
5. Vous savez que cela a fonctionné lorsque le nombre d'instances tombe à zéro entre les pics, que la cible du VPA est inférieure à votre requête initiale et que le ResourceQuota affiche les limites utilisées par rapport aux limites strictes.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : La facture GKE Autopilot semble élevée bien que `kubectl top` indique que les pods n'utilisent qu'environ 20 % de leurs requêtes CPU. Quelle est la correction structurelle la moins coûteuse ?</summary>

A : Réduire les requêtes — Autopilot facture les ressources demandées, pas celles utilisées. Définissez `container_resources` en fonction de l'utilisation observée ou activez le VPA pour le faire en continu. Ajouter des CUD avant d'effectuer le dimensionnement adéquat (rightsizing) ne ferait que verrouiller le gaspillage.
</details>

<details>
<summary>Q2 : Pourquoi le module valide-t-il que `quota_memory_requests` comporte un suffixe binaire tel que `"4Gi"` ?</summary>

A : Kubernetes analyse un simple `"4"` comme 4 octets. Un quota de mémoire d'espace de noms de 4 octets fait en sorte que la requête de chaque pod dépasse le quota, empêchant toute planification — une panne causée par une faute de frappe dans l'unité. La validation au moment du plan transforme un mystère d'exécution (runtime) en un échec immédiat et explicable.
</details>

<details>
<summary>Q3 : La direction financière souhaite des rapports de coûts par équipe pour des charges de travail partageant un même cluster GKE Autopilot. Quelles sont les deux fonctionnalités de la plateforme qui rendent cela possible ici ?</summary>

A : L'imputation des coûts GKE (activée sur les clusters Services_GCP), qui associe les coûts du cluster aux espaces de noms / libellés dans les données de facturation, combinée aux libellés de ressources cohérents des modules (`tenant`, `application`). Exportez la facturation vers BigQuery et regroupez par ces libellés pour le rapport.
</details>

**Au-delà des modules** — L'export de facturation vers BigQuery (la base de toute pratique FinOps — à configurer sous **Billing > Billing export**), les alertes de budget programmatiques via Pub/Sub (le budget du module envoie uniquement des e-mails), les Recommenders Google Cloud dans leurs différentes catégories (coût, sécurité, performance, gérabilité, fiabilité) incluant les recommandations de dimensionnement (rightsizing) et de ressources inactives, les remises sur engagement d'utilisation (CUD, les CUD GKE Autopilot s'engagent sur des montants de vCPU/Go et non sur des types de machines) et les remises pour utilisation soutenue (automatiques, pour l'utilisation éligible de Compute Engine), le niveau de réseau Standard par rapport au niveau Premium, les instances Spot (Spot VMs) et les pods Spot pour les travaux par lots tolérants aux pannes, ainsi que les exclusions de journaux et la rétention en tant que contrôles des coûts d'observabilité. Aucun de ces éléments n'est provisionné par les modules ; tous constituent des exercices de console peu coûteux à réaliser sur le projet de lab.

L'examen de novembre 2026 ajoute deux sujets de coûts pour les charges de travail d'IA, tous deux abordés ici 📘 :

- **Débit provisionné (Provisioned Throughput) pour maîtriser les coûts** : un prix fixe pour le débit de modèle réservé rend la facture prévisible et n'est rentable que tant que la réservation est bien utilisée. Dimensionnez-la pour la charge stable et laissez les pics s'étendre vers le modèle à l'usage (pay-as-you-go) (voir la [section 1.2](PDE_Section_1_Exploration_Guide.md#12-managing-infrastructure)).
- **Optimisation de la consommation de tokens** : choisissez le plus petit modèle qui réussit votre évaluation, réduisez le prompt et l'historique de conversation, plafonnez la longueur de sortie et placez le contenu répété au début du prompt afin que la mise en cache du contexte offre une réduction. La mise en cache implicite est automatique ; la mise en cache explicite facture également le stockage. Mesurez les tokens par requête avant et après chaque modification. Dans le catalogue RAD plus large, `LiteLLM_CloudRun` place une passerelle devant les fournisseurs de modèles qui enregistre les dépenses et applique un budget par clé, ce qui constitue un moyen pratique de visualiser le coût des tokens par équipe.

**⚠️ Piège d'examen** — La suppression d'anciennes *images* de conteneur et d'anciennes *révisions* Cloud Run sont deux problèmes distincts : une révision épingle son image par condensât (digest), de sorte qu'un nettoyage agressif du registre peut empêcher un retour arrière (rollback) vers une révision conservée dont l'image aurait été supprimée. La valeur par défaut de la politique KEEP du module (`max_images_to_retain = 7`) correspond à `max_revisions_to_retain` (7) — gardez cette correspondance à l'esprit lors du réglage de l'un ou l'autre.
