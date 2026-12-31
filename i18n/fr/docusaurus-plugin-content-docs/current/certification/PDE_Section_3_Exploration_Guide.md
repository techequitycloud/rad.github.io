---
title: "Préparation à la section 3 du PDE : SRE (Site Reliability Engineering)"
description: "Préparez-vous à la section 3 de l'examen PDE (application des pratiques SRE) avec des labs de déploiement RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PDE_Section_3_Exploration_Guide.md @ 2ea88681 sha256:f62f0a2bea95 -->

# Guide de préparation à la certification PDE : Section 3 — Application des pratiques de SRE (Site Reliability Engineering) (~18 % de l'examen) {#pde-certification-preparation-guide-section-3--applying-site-reliability-engineering-practices-18-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pde_section3.png" alt="Guide de préparation à la certification PDE : Section 3 — Application des pratiques de SRE (Site Reliability Engineering) (~18 % de l'examen)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud DevOps Engineer](https://cloud.google.com/learn/certification/cloud-devops-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 3 de l'examen à l'aide des modules socles RAD. La *théorie* des SLO et du budget d'erreur se résume ici à des concepts (les modules émettent les métriques à partir desquelles les SLI sont construits, mais ne créent aucun objet SLO), tandis que la gestion du cycle de vie des services et la gestion des incidents sont abordées de manière entièrement pratique via les contrôles de mise à l'échelle `App_CloudRun`, la pile `App_GKE` HPA/VPA/PDB et le retour arrière instantané basé sur le trafic. Déployez le profil **GKE release engineer** ainsi qu'un service Cloud Run (n'importe quel profil) à partir de la [carte des labs](PDE_Certification_Guide.md).

---

## 3.1 Équilibrer vélocité des changements et fiabilité du service {#31-balancing-change-velocity-and-reliability-of-the-service}

> ⏱ ~60 min (principalement de l'étude + un exercice dans la console) · 💰 aucun coût supplémentaire · ⚙️ Prérequis : Profil de base d'observabilité (pour les métriques sur lesquelles reposent les SLO)

**Pourquoi l'examen aborde ce sujet** — C'est le cœur du SRE : les SLI mesurent le comportement, les SLO fixent des objectifs internes, les SLA sont des contrats externes (toujours moins stricts que le SLO) et le budget d'erreur (1 − SLO) est la devise objective qui arbitre entre la livraison de fonctionnalités et le renforcement de la fiabilité. L'examen teste la couche de *décision* : que se passe-t-il lorsque le budget est épuisé, quel taux de consommation (burn rate) doit déclencher une alerte, et qui est responsable de la politique de budget d'erreur.

**Comment RAD l'implémente** — Non implémenté sous forme de SLO : aucun objet SLO ou service Cloud Monitoring n'existe dans les modules. La capacité connexe la plus proche est le matériel SLI brut et l'alerte sur seuil : la couche de surveillance crée des alertes d'utilisation fixe du processeur et de la mémoire à 0,9 (90 %) par plateforme, la variable `alert_policies` vous permet de configurer des alertes sur n'importe quelle métrique (par exemple, `run.googleapis.com/request_count` ou `request_latencies`), et les tableaux de bord générés automatiquement affichent le nombre de requêtes et la latence p95 — les signaux exacts que vous choisiriez comme SLI de disponibilité et de latence.

**Essayez par vous-même**
1. Avec un service Cloud Run déployé et recevant du trafic, créez manuellement un véritable SLO par-dessus le service du module : **Console > Monitoring > Services > Define service** (Définir un service), choisissez le service Cloud Run, puis **Create SLO** (Créer un SLO) → type de SLI **Availability** (Disponibilité) (basé sur les requêtes) → objectif **99,9 %** sur une période glissante de 30 jours.
2. Ajoutez les deux alertes de taux de consommation standard sur ce SLO (consommation rapide : 14,4× sur 1 h ; consommation lente : 6× sur 6 h) à l'onglet **Alerts** (Alertes) du SLO.
3. Inspectez ce que la console a généré via l'API :

```bash
gcloud monitoring services list --project=$GOOGLE_PROJECT_ID
gcloud alpha monitoring policies list \
  --filter="displayName~'burn rate'" --format="value(displayName)"
```

4. Générez du trafic (par exemple, `for i in $(seq 1 200); do curl -s -o /dev/null <service-url>; done`) et observez la jauge du budget d'erreur bouger sur la page du SLO.
5. Vous savez que cela a fonctionné lorsque la page du SLO affiche le pourcentage de conformité, le budget d'erreur restant et les graphiques de taux de consommation pour le service déployé par le module.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Votre SLO est d'une disponibilité de 99,9 % sur 30 jours et un incident vient de consommer 50 % du budget d'erreur restant en 2 heures. Selon la politique SRE standard, que doit faire l'équipe concernant la publication de fonctionnalités prévue demain ?</summary>

A : La suspendre. Une consommation aussi rapide signifie que le taux viable est largement dépassé ; la politique de budget d'erreur troque la vélocité des livraisons contre des travaux de fiabilisation jusqu'à ce que le budget se rétablisse. C'est tout l'intérêt du budget — un seuil objectif convenu à l'avance plutôt qu'une décision subjective au milieu d'un incident.
</details>

<details>
<summary>Q2 : Pourquoi le SLA est-il toujours défini comme moins strict que le SLO (par exemple, SLA de 99,5 % contre SLO de 99,9 %) ?</summary>

A : Le SLO est l'objectif interne assorti de conséquences que vous maîtrisez (gels de déploiement) ; le SLA comporte des pénalités externes (remboursements, contrats). L'écart constitue la marge opérationnelle : vous voulez enfreindre votre objectif interne, réagir et récupérer bien avant toute rupture contractuelle.
</details>

<details>
<summary>Q3 : Pourquoi déclencher des alertes sur le *taux de consommation* (burn rate) du budget d'erreur plutôt que sur le pourcentage d'erreur brut ?</summary>

A : L'alerte sur taux de consommation adapte l'urgence à l'impact sur le budget : une consommation de 14× sur une heure menace le budget mensuel et mérite une alerte par bip (page), tandis qu'une consommation lente de 1,5× relève d'un simple ticket. Les alertes sur seuil brut déclenchent soit des alertes trop souvent (bruit), soit trop tard (budget déjà épuisé) — le modèle multi-fenêtres et multi-taux de consommation du SRE Workbook résout ces deux problèmes.
</details>

**Au-delà des modules** — Étudiez : la surveillance par SLO dans Cloud Monitoring (SLI basés sur les requêtes par rapport aux SLI basés sur des fenêtres), les chapitres du SRE Workbook sur l'alerte sur les SLO et la politique de budget d'erreur, ainsi que la mesure du travail opérationnel répétitif (toil). Dans un projet brouillon, essayez `gcloud monitoring services create` / l'API REST des SLO pour scripter ce sur quoi vous avez cliqué dans la console — l'examen peut faire référence à des définitions de SLO sous forme JSON. Apprenez également comment Cloud Service Mesh s'intègre au sujet du budget d'erreur : les charges de travail du mesh apparaissent automatiquement comme des services dans Cloud Monitoring, avec des SLI de disponibilité et de latence basés sur les requêtes prêts à se voir associer des SLO. `Services_GCP` ne peut activer le mesh (`configure_cloud_service_mesh`, par défaut `false`) que dans un projet que vous apportez vous-même ; l'option est masquée pour les projets que RAD crée pour vous.

**⚠️ Piège d'examen** — 99,9 % par mois ≈ 43 minutes d'indisponibilité, 99,99 % ≈ 4,3 minutes. Les réponses aux examens dépendent souvent du fait qu'une fenêtre de maintenance ou un temps de récupération proposé *entre* ou non dans le budget du SLO indiqué.

---

## 3.2 Gérer le cycle de vie du service {#32-managing-service-lifecycle}

> ⏱ ~75 min · 💰 modéré (réplicas GKE) · ⚙️ Prérequis : Profil GKE release engineer + n'importe quel déploiement Cloud Run

**Why the exam cares** — Capacity management questions test which knob solves which problem: horizontal scaling for load, vertical right-sizing for efficiency, minimum instances for latency, maximums for cost protection. On GKE you must know HPA vs. VPA semantics (and that they conflict on the same resource metric); on Cloud Run, scale-to-zero trade-offs.

**Comment RAD l'implémente**

| Contrôle | Cloud Run (`App_CloudRun`) | GKE (`App_GKE`) |
|---|---|---|
| Plancher (Floor) | `min_instance_count` (par défaut `0` — mise à zéro) | `min_instance_count` (par défaut `1`) → HPA `minReplicas` |
| Plafond (Ceiling) | `max_instance_count` (par défaut `1`) | `max_instance_count` (par défaut `3`) → HPA `maxReplicas` |
| Déclencheur horizontal | charge de requêtes (gérée par Cloud Run) | un Horizontal Pod Autoscaler : cible processeur 70 %, cible mémoire 80 % d'utilisation |
| Vertical | `container_resources` (`cpu_limit` par défaut `1000m`, `memory_limit` par défaut `512Mi`) | `container_resources`, ou `enable_vertical_pod_autoscaling` (par défaut `false`) → VPA avec `updateMode: Auto`, plancher `10m`/`32Mi` |
| Gating de disponibilité | `startup_probe_config` (HTTP `/healthz`, période de 10s, 10 échecs) | `startup_probe_config` (délai de 10s / période de 10s) |
| Vivacité (Liveness) | `health_check_config` (période de 30s, 3 échecs → redémarrage) | `health_check_config` (délai de 15s / période de 30s) |

Deux détails de configuration importants à connaître : le HPA de GKE n'est créé que lorsque `max_instance_count > 1` **et** que le VPA est désactivé — le module ne fait jamais fonctionner le HPA et le VPA ensemble sur la même charge de travail ; de plus, le HPA comporte une précondition au moment de la planification selon laquelle `min_instance_count <= max_instance_count`.

La planification de la capacité comporte également un aspect lié aux quotas. Lorsque RAD crée un projet pour vous, `Project_GCP` définit les préférences de quotas Cloud sur celui-ci : les processeurs Compute Engine sont plafonnés à 24 par région (les nœuds Autopilot puisent dans ce pool), l'allocation de processeur Cloud Run à 16 vCPU par région, et les GPU à zéro. `max_instance_count` au-delà de ce que ces quotas autorisent n'achète pas de capacité, et `gcloud beta quotas preferences list --project=$GOOGLE_PROJECT_ID` montre ce que le projet peut réellement utiliser.

**Essayez par vous-même**
1. Sur GKE, inspectez la pile de mise à l'échelle automatique du module :

```bash
kubectl get hpa -n <namespace>
kubectl describe hpa <service-name> -n <namespace>   # see the 70%/80% targets
```

2. Chargez le service et observez la réaction du HPA (Autopilot provisionne automatiquement la capacité des nœuds) :

```bash
kubectl run loadgen --image=busybox -n <namespace> --restart=Never -- \
  /bin/sh -c "while true; do wget -q -O- http://<service-name>; done"
kubectl get hpa <service-name> -n <namespace> --watch
```

3. Passez au dimensionnement vertical (right-sizing) : définissez `enable_vertical_pod_autoscaling = true` dans le portail et appliquez — remarquez dans le plan que le HPA est détruit et qu'un `VerticalPodAutoscaler` apparaît. Vérifiez ses recommandations après un peu de charge : `kubectl get vpa -n <namespace> -o yaml`.
4. Sur Cloud Run, définissez `min_instance_count = 1` et appliquez, puis comparez la latence à froid avant/après avec `curl -w "%{time_total}\n" -o /dev/null -s <url>` après une période d'inactivité.
5. Vous savez que cela a fonctionné lorsque le HPA met à l'échelle les réplicas vers `max_instance_count` sous la charge, que le VPA émet des requêtes cibles après observation, et que le service Cloud Run réchauffé répond sans latence de première requête de plusieurs secondes.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un service GKE subit des arrêts dus à des dépassements de mémoire (OOM-kills) sous un trafic régulier (et non par pics). Faites-vous appel au HPA ou au VPA, et pourquoi ?</summary>

A : Au VPA (ou en augmentant manuellement la mémoire `container_resources`) : l'allocation par pod est incorrecte, pas le nombre de réplicas. Un HPA basé sur la mémoire ajouterait des réplicas, masquant le problème à grands frais. Le VPA observe l'utilisation réelle et augmente la requête — la bonne correction verticale pour une erreur de dimensionnement. Notez que le module impose d'en choisir un seul : l'activation du VPA supprime le HPA.
</details>

<details>
<summary>Q2 : Pourquoi `max_instance_count` est-il important sur une plateforme de paiement à l'usage comme Cloud Run où l'inactivité ne coûte rien ?</summary>

A : Cela plafonne le rayon d'impact dans les deux sens : coût incontrôlé en cas de pic de trafic ou de tempête de nouvelles tentatives (retries), et protection contre la surcharge pour les dépendances en aval à capacité fixe (Cloud SQL `max_connections` est défini à 200 par défaut dans `Services_GCP`) qu'un dimensionnement illimité de Cloud Run épuiserait.
</details>

**Au-delà des modules** — Le réglage de la concurrence de Cloud Run (requêtes par instance) n'est pas exposé en tant que variable de module ; étudiez comment la concurrence interagit avec l'allocation de processeur et le nombre d'instances (`gcloud run services update --concurrency=...` dans un projet brouillon). Étudiez également les concepts de mise à l'échelle automatique des clusters GKE (provisionnement automatique des nœuds) même si Autopilot les abstrait. La liste de la section 3.2 mentionne également la mise à l'échelle automatique des groupes d'instances gérés (le serveur NFS de `Services_GCP` s'exécute dans un MIG régional, mais de taille fixe sans autoscaler), les réservoirs Compute Engine, Dynamic Workload Scheduler pour l'obtention d'accélérateurs rares, la demande d'augmentations de quota avant un lancement, ainsi que les étapes de planification et de retrait du cycle de vie d'un service, dont aucun n'est configuré par les modules.

**⚠️ Piège d'examen** — Les cibles en pourcentage du HPA sont relatives à la *requête* (request), et non à la limite (limit). Un pod avec une requête processeur faible atteint une « utilisation de 70 % » presque immédiatement ; de mauvaises requêtes font paraître le comportement du HPA défectueux.

---

## 3.3 Atténuer l'impact des incidents sur les utilisateurs {#33-mitigating-incident-impact-on-users}

> ⏱ ~60 min · 💰 faible · ⚙️ Prérequis : Profils Pipeline engineer + GKE release engineer

**Why the exam cares** — During an incident, mitigation beats diagnosis: drain traffic away from the bad version, roll back, shed abusive load, keep capacity alive through infrastructure disruption. The exam also covers the human side — incident command roles, communication, and blameless postmortems — which no Terraform module can deploy.

**Comment RAD l'implémente**

- **Retour arrière de révision instantané (Cloud Run)** : chaque révision conservée (`max_revisions_to_retain`, par défaut `7`) est une cible de retour arrière ; réorientez `traffic_split` (ou utilisez le gestionnaire de trafic de la console) — en quelques secondes, sans build.
- **Retour arrière de pipeline (Cloud Deploy)** : chaque cible conserve l'historique des releases ; `gcloud deploy targets rollback` redéploie les empreintes (digests) épinglées de la release précédente.
- **Retour arrière de charge de travail (GKE)** : `kubectl rollout undo` revient au ReplicaSet précédent ; le chemin CI/CD direct (`kubectl set image`) préserve l'historique des déploiements.
- **Disponibilité en cas de perturbation** : `enable_pod_disruption_budget` (par défaut `true`) crée un PDB avec `pdb_min_available` (par défaut `"1"`) — automatiquement ignoré lorsque `max_instance_count = 1`, cas dans lequel un PDB bloquerait indéfiniment le vidage des nœuds ; créé également par espace de noms d'étape Cloud Deploy. `enable_topology_spread` (par défaut `false`) répartit les réplicas entre les zones.
- **Confinement des pannes en périphérie (edge)** : `enable_cloud_armor` (par défaut `false`) place devant Cloud Run un équilibreur de charge mondial (global load balancer) dont la politique inclut une limitation du taux par IP — 500 requêtes/60s, dépassement → refus avec HTTP 429 et bannissement de 300s — ainsi que des règles WAF préconfigurées OWASP et Adaptive Protection pour la protection contre les attaques DDoS L7. Lorsqu'elle est activée, `ingress_settings` est forcée à `internal-and-cloud-load-balancing` afin que le WAF ne puisse pas être contourné via l'URL directe `*.run.app`.
- **Ajout de capacité** : l'augmentation de `max_instance_count` (et de `min_instance_count`, pour pré-chauffer les instances avant une affluence connue) est le levier de capacité sur les deux moteurs ; sur GKE, le paramètre `maxReplicas` du HPA suit cette valeur. Cela n'aide que tant que les quotas du projet disposent d'une marge (voir la section 3.2).
- **Sondes d'auto-guérison (self-healing)** : les échecs de vivacité redémarrent les conteneurs (3 échecs consécutifs sur la sonde `health_check_config` de Cloud Run) ; les sondes de démarrage (startup probes) maintiennent le trafic à l'écart des instances qui ne sont pas prêtes.

**Essayez par vous-même**
1. Mettez en scène un « mauvais déploiement » sur Cloud Run : poussez un changement qui renvoie des erreurs 500 (ou considérez simplement la dernière révision comme mauvaise), puis exécutez l'atténuation :

```bash
gcloud run services update-traffic <service> --region=us-central1 \
  --to-revisions=<previous-revision>=100
```

   Chronométrez-vous — c'est l'atténuation « en moins d'une minute » attendue à l'examen.
2. Sur GKE, cassez et rétablissez un déploiement :

```bash
kubectl set image deployment/<name> <app>=badregistry.example/nope:1 -n <ns>
kubectl rollout status deployment/<name> -n <ns>   # watch it stall on ImagePullBackOff
kubectl rollout undo deployment/<name> -n <ns>
```

   Notez que la stratégie de mise à jour progressive (rolling update) a permis aux anciens pods de continuer à servir du trafic pendant tout ce temps.
3. Vérifiez que le PDB vous protège pendant la maintenance : `kubectl get pdb -n <ns>` et confirmez que `MIN AVAILABLE` correspond à `pdb_min_available`.
4. Avec Cloud Armor activé, bombardez l'adresse de terminaison (endpoint) au-delà de 500 req/min depuis une seule IP et observez les codes 429 ainsi qu'un bannissement de 5 minutes ; consultez **Console > Network Security > Cloud Armor policies > (policy) > Logs** (Sécurité réseau > Politiques Cloud Armor > [politique] > Journaux).
5. Vous savez que cela a fonctionné lorsque le trafic s'est détourné de la mauvaise révision sans interruption de service, que le déploiement GKE bloqué n'a jamais réduit les réplicas prêts en dessous du plancher du PDB, et que la limitation du taux a renvoyé des codes 429.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un mauvais déploiement GKE est à 50 % lorsque les erreurs augmentent brusquement. Pourquoi est-il sûr d'exécuter `kubectl rollout undo` immédiatement, au milieu du déploiement ?</summary>

A : Une mise à jour progressive conserve le ReplicaSet précédent jusqu'à son achèvement ; `undo` inverse simplement la direction, ramenant l'ancien ReplicaSet (reconnu comme valide) à sa taille initiale sous les mêmes contraintes de maxSurge / maxUnavailable. Aucun re-build, aucun risque pour les données des charges de travail sans état (stateless) — c'est exactement pourquoi l'examen privilégie cette option comme première réponse.
</details>

<details>
<summary>Q2 : Pourquoi le module omet-il délibérément de créer un PDB lorsque `max_instance_count = 1` ?</summary>

A : Un PDB avec un min-available de 1 sur un réplica unique rend le pod non expulsable, bloquant indéfiniment les vidages de nœuds et les mises à niveau — transformant un outil de fiabilité en panne opérationnelle. Avec un seul réplica, la protection contre les perturbations volontaires n'a de toute façon aucun sens ; la vraie correction consiste à exécuter plus d'un réplica.
</details>

<details>
<summary>Q3 : Lors d'une suspicion de DDoS, pourquoi le bannissement basé sur le taux de Cloud Armor est-il préférable à l'augmentation de la capacité `max_instance_count` ?</summary>

A : La limitation du taux élimine la charge abusive en périphérie (edge) avant qu'elle ne consomme des ressources de calcul ou n'atteigne la base de données ; augmenter la capacité *absorbe* l'attaque à vos frais et la reporte sur les systèmes en aval à capacité fixe. Atténuez les problèmes à la couche la plus externe capable de distinguer le trafic malveillant.
</details>

**Au-delà des modules** — Le *processus de gestion des incidents* relève entièrement de l'étude théorique : les rôles du système de commandement des incidents (Incident Command System : responsable d'incident, responsable de la communication, responsable des opérations), la classification de la sévérité, la communication sur le statut, ainsi que la structure des post-morts sans reproche (blameless postmortems : chronologie, facteurs contributifs, plans d'action avec responsables). Lisez les chapitres du livre SRE de Google « Managing Incidents » et « Postmortem Culture » ; entraînez-vous à rédiger un post-mortem pour un incident de lab mis en scène ci-dessus.

**⚠️ Piège d'examen** — Un PodDisruptionBudget ne protège que contre les perturbations *volontaires* (vidages, mises à niveau, consolidation par l'autoscaler). Les pannes de nœuds, les arrêts pour dépassement de mémoire (OOM kills) et les expulsions de pods sous la pression des nœuds l'ignorent — les réponses affirmant qu'un PDB empêche les pannes involontaires sont incorrectes.
