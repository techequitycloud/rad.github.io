---
title: "PCA Section 6 Prep: Solution & Operations Excellence"
description: "Préparez la section 6 de l'examen Professional Cloud Architect (PCA) — garantir l'excellence des solutions et des opérations — avec des labs RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/PCA_Section_6_Exploration_Guide.md @ ab01ef0f sha256:24d6d2d8aa3f -->

# Guide de préparation à la certification PCA : Section 6 — Garantir l'excellence des solutions et des opérations (~12,5 % de l'examen) {#pca-certification-preparation-guide-section-6--ensuring-solution-and-operations-excellence-125-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pca_section6.png" alt="PCA Certification Preparation Guide: Section 6 — Ensuring solution and operations excellence (~12.5% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Architect](https://cloud.google.com/learn/certification/cloud-architect) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Opérations de jour 2 (Day-2) : observation des systèmes, déploiements sécurisés, contrôle qualité et maintien de la fiabilité en production. Chaque déploiement RAD intègre un tableau de bord et des alertes connectés à votre email, et les déploiements accessibles publiquement ajoutent un test de disponibilité (uptime check) synthétique (voir 6.2). Par conséquent, la majeure partie de cette section peut s'observer avec le profil **Lean baseline** de la [carte des labs](PCA_Certification_Guide.md) ; ajoutez le profil **Security and delivery** pour la gestion des versions (6.3) et le profil **GKE architecture** pour les mécanismes de fiabilité de la section 6.6. Modules utilisés : les quatre, avec un accent particulier sur les couches de surveillance des éléments `Services_GCP` et `App_CloudRun`, ainsi que sur les couches partagées de surveillance et de tableau de bord de la plateforme.

---

## 6.1 Pilier de l'excellence opérationnelle (Well-Architected Framework) {#61-operational-excellence-pillar-well-architected-framework}

> ⏱ ~30 min de lecture + révision de la console · 💰 aucun coût supplémentaire · ⚙️ Prérequis : déploiement par défaut

**Pourquoi l'examen aborde ce sujet** — Le pilier de l'excellence opérationnelle du Well-Architected Framework (tout automatiser, effectuer les modifications en toute sécurité, se préparer aux pannes, s'améliorer en continu) sert de cadre à de nombreuses réponses de scénarios. L'examen valorise la capacité à identifier le travail opérationnel répétitif (toil) pour le remplacer par de l'automatisation.

**Comment RAD l'implémente** — Ce pilier se traduit par un ensemble d'automatisations qui suppriment la charge de travail manuelle : la VM NFS est un groupe d'instances géré doté de sondes de santé TCP, de l'auto-guérison et de snapshots de disque quotidiens (plus besoin d'être bipé pour un serveur de fichiers bloqué) ; la plateforme restaure les versions de clés CMEK désactivées ou programmées pour destruction au moment du *plan* (auto-guérison avant même que la panne ne survienne) ; les jobs Cloud Run orphelins et les anciennes révisions sont nettoyés automatiquement ; la rotation des secrets est événementielle et sans interruption de service ; enfin, toute la plateforme est reproductible de manière déclarative, si bien qu'une reconstruction d'environnement s'effectue via un apply et non via un runbook.

**Essayez par vous-même**

1. Choisissez trois automatisations parmi celles ci-dessus (le groupe d'instances NFS auto-réparateur, la récupération de clé CMEK au moment du plan et le nettoyage des révisions/jobs Cloud Run) et décrivez le runbook manuel que chacune remplace.
2. Observez l'une d'elles en action — affichez la planification des snapshots protégeant le disque de données NFS :

```bash
gcloud compute resource-policies list --format="table(name,snapshotSchedulePolicy.schedule.dailySchedule)"
```

3. Vous saurez que cela fonctionne lorsque vous pourrez nommer, pour chaque automatisation, la classe d'incident qu'elle prévient plutôt que de se contenter d'y réagir.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Le runbook d'une équipe indique : « si le serveur de fichiers ne répond plus, connectez-vous en SSH et redémarrez nfsd ; si le disque est corrompu, restaurez la copie de la veille. » Par quoi cette plateforme remplace-t-elle cette procédure ?</summary>

A : Par un groupe d'instances géré doté de sondes de santé TCP (ports 2049/6379) et de l'auto-guérison — une instance qui ne répond plus est automatiquement recréée avec son disque de données persistant rattaché — ainsi qu'une planification de snapshots quotidiens avec une conservation de 7 jours pour le cas de corruption. Le runbook devient de l'infrastructure ; l'examen appelle cela l'élimination du travail opérationnel répétitif (toil) par l'automatisation.
</details>

**Au-delà des modules** — Lisez en entier le pilier officiel « Google Cloud Well-Architected Framework: Operational excellence » — ses principes (automatiser les déploiements, gérer les incidents, planifier la reprise après sinistre) y sont cités presque mot pour mot dans les propositions de l'examen. Les autres piliers du framework (sécurité, fiabilité, optimisation des performances, optimisation des coûts, durabilité) sont également susceptibles d'être évalués, bien que les piliers de durabilité et de performance n'aient pas d'équivalent direct sous forme de module.

---

## 6.2 Familiarité avec les solutions Google Cloud Observability {#62-familiarity-with-google-cloud-observability-solutions}

> ⏱ ~60 min · 💰 faible — volume de logs/métriques uniquement · ⚙️ Prérequis : déploiement par défaut avec l'élément `support_users` renseigné

**Why the exam cares** — Vous devez maîtriser la répartition des rôles dans la pile d'observabilité — Monitoring (métriques, alertes, tests de disponibilité, tableaux de bord), Logging (explorateur de logs, métriques basées sur les logs, récepteurs/sinks), Trace/Profiler (analyse de la latence et au niveau du code) — et concevoir des alertes qui se déclenchent sur des symptômes avec des seuils exploitables.

**How RAD implements it**

| Fonctionnalité | Implémentation | Variables (valeurs par défaut) |
|---|---|---|
| Canaux de notification | canaux e-mail par adresse | `support_users` (modules d'application), `configure_email_notification` + `notification_alert_emails` (Services_GCP) |
| Alertes d'infrastructure | règles Cloud SQL pour le processeur/la mémoire/le disque et pour le processeur/la mémoire/l'arrêt de la VM NFS configurées par la plateforme | `alert_cpu_threshold` / `alert_memory_threshold` / `alert_disk_threshold` (toutes par défaut à `80`) |
| Alertes applicatives | règles par service filtrées sur le service Cloud Run | liste `alert_policies` — `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period` (par défaut `"60s"`) |
| Surveillance synthétique | `<service>-uptime-check` (requête HTTP GET depuis plusieurs régions de sondes mondiales) plus une règle `<service>-uptime-check-alert` sur `monitoring.googleapis.com/uptime_check/check_passed`, créées par la couche de surveillance de la plateforme lorsque le point de terminaison est accessible publiquement ; `uptime_check_names` renvoie le nom réel du test | `uptime_check_config` (par défaut `{ enabled = false, path = "/" }` ; `check_interval` par défaut `"60s"`, `timeout` par défaut `"10s"`) |
| Tableaux de bord | tableau de bord par déploiement provisionné par la plateforme | App_CloudRun / App_GKE |
| Télémétrie GKE | journalisation du système et des charges de travail, Prometheus géré | valeurs par défaut fixes dans Services_GCP |

**Essayez par vous-même**

1. Dans **Console > Monitoring > Alerting** (Alertes), identifiez les règles de la plateforme (Cloud SQL processeur/mémoire/disque, santé NFS) ainsi que celles de votre service ; ouvrez-en une et suivez le chemin métrique → seuil → canal.
2. Ajoutez une règle personnalisée via le portail, par exemple `{ name = "high-latency", metric_type = "run.googleapis.com/request_latencies", comparison = "COMPARISON_GT", threshold_value = 1000, duration_seconds = 300 }`, puis relancez un apply.
3. Dans **Console > Monitoring > Uptime checks** (Tests de disponibilité), ouvrez l'élément `<service>-uptime-check` créé par le module et observez l'arrivée des résultats des sondes en provenance de plusieurs régions, puis interrogez les erreurs applicatives récentes :

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND severity>=ERROR' \
  --limit=10 --format="table(timestamp,severity,textPayload)"
```

4. Vous saurez que cela fonctionne lorsque votre règle personnalisée apparaîtra dans Alerting connectée au canal e-mail `support_users`, et que le test de disponibilité créé par le module affichera des sondes réussies depuis plusieurs régions.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Des utilisateurs signalent que l'application est inaccessible, mais aucune alerte ne s'est déclenchée — le processeur et la mémoire étaient normaux. Quel manque d'observabilité existe dans le déploiement par défaut, et quel type d'alerte faut-il configurer pour y remédier ?</summary>

A : Un test de disponibilité synthétique sondant le point de terminaison de l'extérieur (les modules en créent un via `uptime_check_config` pour les déploiements accessibles publiquement — les déploiements strictement internes n'en ont pas, ce qui fait apparaître cette lacune dès que les flux entrants sont restreints). Les métriques de ressources sont *fondées sur les causes* et peuvent sembler saines alors que l'expérience utilisateur est compromise (mauvais déploiement, mauvaise configuration d'équilibreur de charge, dépendance défaillante) ; une sonde externe est *fondée sur les symptômes* — elle mesure ce que vivent les utilisateurs, ce que les bonnes pratiques SRE (et l'examen) recommandent pour le déclenchement des astreintes.
</details>

<details>
<summary>Q2 : L'équipe de base de données souhaite recevoir un avertissement avant que la base de données ne se dégrade. Quels sont les trois seuils de la plateforme qui s'appliquent, et quel compromis de réglage devez-vous expliquer ?</summary>

A : `alert_cpu_threshold`, `alert_memory_threshold`, `alert_disk_threshold` (chacun défini par défaut à `80` %) sur l'instance Cloud SQL. Des seuils plus bas permettent d'anticiper les problèmes mais augmentent la charge de faux positifs (fatigue liée aux alertes) ; des seuils plus élevés réduisent le bruit mais diminuent le temps de réaction. Les durées (`duration_seconds`) permettent d'ignorer les pics transitoires — la conception des alertes est un compromis entre précision et rappel (precision/recall), et non un nombre magique unique.
</details>

**Au-delà des modules** — Non configurés : récepteurs/exportations de logs vers BigQuery, métriques basées sur les logs, surveillance des SLO avec alertes de taux de consommation (burn-rate), Cloud Trace et Cloud Profiler. Le guide d'examen associe le profilage au **benchmarking** : enregistrez une référence (baseline) sous une charge de test répétable, modifiez un seul paramètre et comparez les mêmes percentils, afin qu'un profil vous indique *où* va le temps d'exécution et qu'un benchmark vous dise si la modification a été bénéfique. Exercez-vous à créer une métrique basée sur les logs et un SLO sur un service Cloud Run dans la console Monitoring — les questions sur les SLO et les budgets d'erreur sont fréquentes.

**⚠️ Piège d'examen** — Les tests de disponibilité nécessitent un point de terminaison accessible de l'extérieur. Si un scénario restreint les accès entrants (par exemple, un service strictement interne), un test de disponibilité public échouera par conception — la bonne réponse est d'utiliser des tests de disponibilité privés ou des sondes synthétiques internes, et non de conclure que « le service est en panne ». RAD intègre ce principe : les modules socle (foundation) ignorent complètement la création de tests de disponibilité lorsque le déploiement n'est pas accessible publiquement.

---

## 6.3 Déploiement et gestion des versions (Release management) {#63-deployment-and-release-management}

> ⏱ ~60 min · 💰 faible · ⚙️ Prérequis : profil Security and delivery (Cloud Deploy + CI/CD)

**Why the exam cares** — Les questions sur la gestion des versions (release management) évaluent les stratégies de déploiement (progressif, blue-green, canary), la vitesse de retour arrière (rollback) et la rigueur dans la promotion entre environnements — y compris le maintien de la compatibilité de la couche de données (schémas, secrets) au fil d'un déploiement.

**How RAD implements it** — Cloud Run conserve les révisions antérieures et les élague à `max_revisions_to_retain` (par défaut `7`), de sorte qu'un retour arrière consiste à réorienter le trafic, `traffic_split` fournissant les pourcentages pour les déploiements canary et blue-green (avec validation que la somme est égale à 100). Cloud Deploy (`cloud_deploy_stages`, par défaut `dev`/`staging`/`prod` avec approbation sur `prod`) promeut un artéfact à travers les environnements. Sur GKE, les Deployments utilisent des mises à jour progressives (rolling updates), les StatefulSets utilisent `stateful_update_strategy` (par défaut `RollingUpdate`), et les étapes de Cloud Deploy correspondent à des services par étape sélectionnés par `gateway_backend_stage` (par défaut `"dev"`) derrière la passerelle (Gateway). La couche de données est également couverte : la rotation des secrets est à double version (la nouvelle version est ajoutée, l'ancienne n'étant désactivée qu'après `rotation_propagation_delay_sec`, par défaut `90`) afin qu'un déploiement ne se retrouve jamais en décalage avec ses identifiants.

**Essayez par vous-même**

1. Déployez une nouvelle version d'application, puis effectuez un retour arrière sans reconstruire :

```bash
gcloud run services update-traffic <service-name> \
  --region=us-central1 \
  --to-revisions=<previous-revision>=100
```

2. Confirmez dans **Console > Cloud Run > Revisions** que le trafic a basculé et que l'ancienne révision existe toujours (l'élagage en conserve 7).
3. Sur GKE, observez une mise à jour progressive : modifiez l'image/la version dans le portail et exécutez `kubectl rollout status deployment/<name> -n <namespace>`.
4. Vous saurez que cela fonctionne lorsque le retour arrière ne prendra que quelques secondes (bascule du trafic) au lieu de plusieurs minutes (reconstruction + redéploiement).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Pourquoi l'élagage des révisions est-il important pour la gestion des versions — n'est-il pas plus sûr de conserver toutes les révisions ?</summary>

A : Un nombre illimité de révisions génère des coûts (images de conteneurs, encombrement de la configuration) et rend la cible de retour arrière ambiguë. Conserver une fenêtre limitée (7 ici) permet un retour arrière rapide vers n'importe quelle version récente tout en obligeant à reproduire les états plus anciens à partir du contrôle de code source — l'artéfact de référence —, plutôt qu'à partir d'objets d'exécution obsolètes.
</details>

<details>
<summary>Q2 : Lors d'une rotation d'identifiants au milieu d'un déploiement, les anciens pods détiennent encore l'ancien mot de passe. Pourquoi la rotation de cette plateforme ne provoque-t-elle pas de panne ?</summary>

A : La rotation est à double version : le module de rotation ajoute la *nouvelle* version du secret et modifie le mot de passe de la base de données, mais ne désactive l'*ancienne* version qu'après un délai de propagation, de sorte que les deux identifiants restent brièvement valides pendant que les révisions et les pods convergent. La rotation à version unique (écraser puis croiser les doigts) est le type de panne que l'examen cherche à vous faire éviter.
</details>

**⚠️ Piège d'examen** — Les déploiements blue-green et canary diffèrent par leur coût et leur rayon d'impact (blast radius) : le blue-green double la capacité pour une bascule complète instantanée ; le canary expose progressivement un petit pourcentage. `traffic_split` met en œuvre ces deux approches sur Cloud Run — choisissez en fonction de la tolérance du scénario face au risque par rapport aux coûts.

---

## 6.4 Assistance au support des solutions déployées {#64-assisting-with-the-support-of-deployed-solutions}

> ⏱ ~20 min de lecture · 💰 aucun coût supplémentaire · ⚙️ Prérequis : déploiement par défaut

**Why the exam cares** — Les architectes conçoivent le modèle de support : qui est notifié, avec quelles preuves, et à quel moment escalader vers le support client Google Cloud (formules Standard/Enhanced/Premium, intervention d'un TAM pour les incidents P1).

**How RAD implements it** — Dans une large mesure non implémenté ; la capacité connexe la plus proche est la structure de notification : `support_users` alimente les canaux e-mail de Cloud Monitoring (un par adresse, via la couche de surveillance de la plateforme), de sorte que l'équipe d'astreinte fait partie de la définition du déploiement, et chaque alerte de la section 6.2 apporte les preuves sous forme de métriques nécessaires à un ticket de support.

**Essayez par vous-même**

1. Ajoutez une deuxième adresse à `support_users` et relancez un apply ; vérifiez le nouveau canal dans **Console > Monitoring > Alerting > Notification channels** :

```bash
gcloud beta monitoring channels list --format="table(displayName,type,labels.email_address)"
```

2. Vous saurez que cela fonctionne lorsque la liste des canaux correspondra à la variable.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un client exécutant des charges de travail de production critiques demande quel plan de support Google Cloud lui faut pour obtenir un temps de réponse de 15 minutes sur les incidents P1 et un contact technique désigné. Que lui recommandez-vous ?</summary>

A : Le support Premium — il offre l'objectif de délai de réponse (SLO) P1 le plus rapide ainsi que l'accompagnement d'un Technical Account Manager (TAM). Le support Enhanced convient aux charges de travail de production ayant des besoins de réponse moins stricts ; le support Standard est destiné aux charges de travail non critiques. Le choix du plan est une recommandation architecturale, et non une simple réflexion après coup, dans les scénarios d'examen.
</details>

**Au-delà des modules** — Étudiez les niveaux de support client Cloud Customer Care et les définitions de priorité des tickets (P1 à P4), les chemins d'escalade et la manière de regrouper les éléments de diagnostic (journaux, traces, instantanés de surveillance). Parcourez **Console > Support** dans n'importe quel projet pour observer le workflow de traitement des tickets.

---

## 6.5 Évaluation des mesures de contrôle de la qualité {#65-evaluating-quality-control-measures}

> ⏱ ~45 min · 💰 faible · ⚙️ Prérequis : `enable_vulnerability_scanning = true` (Services_GCP) et le profil Security and delivery

**Why the exam cares** — Le contrôle qualité couvre l'ensemble de la chaîne de livraison : vérifications statiques avant l'apply, analyse des images avant le déploiement, application des règles d'admission au déploiement et surveillance de la posture de sécurité par la suite. L'examen demande quel contrôle détecte quelle classe de défaut, et à quel endroit du pipeline il doit intervenir.

**How RAD implements it** — La plateforme superpose quatre barrières de qualité. *Au moment du plan* : `tofu validate` ainsi que les conditions préalables des modules (32 rien que dans App_GKE) rejetant les configurations invalides avant tout appel d'API. *Au moment du build* : `enable_vulnerability_scanning` active l'analyse des vulnérabilités d'Artifact Registry (`enablement_config = INHERITED`), faisant remonter les CVE par condensé (digest) d'image. *Au moment du déploiement* : Binary Authorization (`REQUIRE_ATTESTATION`) n'autorise que les condensés signés par le pipeline. *À l'exécution (run time)* : les clusters GKE activent `security_posture_config` (mode `BASIC`, `VULNERABILITY_BASIC`) pour les rapports de posture de la charge de travail.

**Essayez par vous-même**

1. Envoyez (push) une image de base intentionnellement obsolète dans le pipeline, puis examinez les résultats dans **Console > Artifact Registry > (repo) > (image)** sous l'onglet Vulnerabilities (Vulnérabilités), ou via :

```bash
gcloud artifacts docker images list \
  <region>-docker.pkg.dev/<project>/<repo>/<image> \
  --show-occurrences --occurrence-filter='kind="VULNERABILITY"'
```

2. Associez chaque classe de défaut à sa barrière de contrôle : mauvaise variable → condition préalable du plan ; CVE → analyse AR ; image non signée → Binary Authorization ; configuration de charge de travail risquée → posture de sécurité.
3. Vous saurez que cela fonctionne lorsque l'analyse listera les CVE avec leur niveau de sévérité pour votre image, et que vous serez capable d'indiquer quelle barrière aurait détecté chacune des trois autres classes de défauts.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une analyse a détecté une CVE critique, et pourtant l'image a tout de même été déployée. Pourquoi, et comment combler cette lacune ?</summary>

A : L'analyse est *détective* et non *préventive* — elle signale des anomalies mais ne bloque rien. Pour combler cette lacune, il faut un point d'application (enforcement) : Binary Authorization avec une attestation accordée uniquement après une analyse réussie (par exemple, l'étape CI n'émet une attestation qu'en l'absence de CVE critique). L'examen oppose régulièrement les contrôles de visibilité aux contrôles d'application.
</details>

<details>
<summary>Q2 : Qu'est-ce qui coûte le moins cher à détecter : un quota de mémoire mal formé au moment du plan ou au moment de la planification des pods (pod-scheduling) — et comment cette plateforme tranche-t-elle ?</summary>

A : Au moment du plan. App_GKE valide que les valeurs de mémoire des quotas comportent des suffixes d'unités binaires (`"4Gi"`) précisément parce qu'un nombre brut est interprété par Kubernetes comme des octets, ce qui bloque silencieusement la planification *de tous les pods* — une panne d'exécution déroutante transformée ainsi en erreur de plan immédiate et explicite. Avancer la détection des défauts (shift-left) est le principe de contrôle qualité évalué ici.
</details>

**Au-delà des modules** — Non inclus : les suites de tests automatisés dans la CI (unitaires/intégration), les étapes de scan SAST/dépendances, Web Security Scanner, et la validation de politiques sous forme de code (policy-as-code) sur les plans d'infrastructure (par exemple, OPA/terraform-compliance). Étudiez la documentation sur « Container scanning overview » et « Web Security Scanner », et essayez d'ajouter une étape de test à un fichier YAML Cloud Build dans un dépôt de test.

---

## 6.6 Assurer la fiabilité des solutions en production {#66-ensuring-the-reliability-of-solutions-in-production}

> ⏱ ~75 min · 💰 modéré — nécessite le profil GKE avec ≥ 2 réplicas · ⚙️ Prérequis : profil d'architecture GKE (`max_instance_count ≥ 2`), `enable_topology_spread = true`

**Why the exam cares** — L'ingénierie de la fiabilité (reliability engineering) consiste à sélectionner les bons mécanismes : protéger la capacité lors des interruptions volontaires (PDB), répartir les réplicas sur plusieurs domaines de défaillance, conditionner le trafic à la santé des services (sondes), auto-réparer l'infrastructure et appliquer des niveaux de qualité adaptés à la production. L'examen présente un scénario de panne et demande quel mécanisme faisait défaut.

**How RAD implements it**

| Mode de défaillance | Mécanisme | Variables (valeurs par défaut) |
|---|---|---|
| Une mise à niveau ou un drainage (drain) évince trop de pods | PodDisruptionBudget | `enable_pod_disruption_budget` (par défaut `true`), `pdb_min_available` (par défaut `"1"`), ignoré si `max_instance_count = 1` |
| Tous les réplicas atterrissent dans la même zone | répartition topologique (topology spread) par zone + nom d'hôte | `enable_topology_spread` (par défaut `false`), `topology_spread_strict` |
| Le trafic atteint un conteneur en cours de démarrage | sonde de démarrage (startup probe - délai de 10 s / période de 10 s) et sonde de vivacité (liveness probe - délai de 15 s / période de 30 s), HTTP ou TCP | `startup_probe_config`, `health_check_config` (les deux moteurs) |
| La VM NFS se bloque | auto-guérison du MIG sur les sondes de santé TCP 2049/6379 (délai initial de 300 s), mises à jour PROACTIVE/REPLACE | `create_network_filesystem` (par défaut `true`) |
| Production sur un cache non répliqué | la règle de sécurité au moment du plan bloque `redis_tier = "BASIC"` si `resource_labels.environment = "production"` | Services_GCP |
| La demande dépasse la capacité | HPA 70 % CPU / 80 % mémoire (GKE), mise à l'échelle des instances (Cloud Run) | `min_instance_count` / `max_instance_count` |

**Essayez par vous-même**

1. Avec ≥ 2 réplicas, vérifiez le PDB, puis simulez une interruption volontaire :

```bash
kubectl get pdb -n <namespace>
kubectl get pods -n <namespace> -o wide   # note the nodes
kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data --dry-run=server
```

2. Activez `enable_topology_spread = true`, relancez un apply, et confirmez que les pods atterrissent dans des zones différentes (`kubectl get pods -o wide` — comparez les zones des nœuds).
3. Rompez délibérément le chemin de vivacité (liveness) (pointez `health_check_config.path` vers une route inexistante dans un déploiement de test) et observez le redémarrage des pods dans **Console > Kubernetes Engine > Workloads**.
4. Vous saurez que cela fonctionne lorsque le drainage respectera `minAvailable`, que les réplicas s'étaleront sur plusieurs zones, et que le chemin de santé défectueux provoquera des redémarrages au lieu de black-holing silencieux du trafic.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Lors d'une mise à niveau de nœud GKE, un service à 3 réplicas est brièvement tombé à zéro pod sain. Quels sont les deux mécanismes de cette plateforme qui manquaient ?</summary>

A : Un PodDisruptionBudget (`minAvailable: 1` aurait obligé le drainage à maintenir au moins un pod en service) et la répartition topologique (topology spread) (les réplicas concentrés sur un seul nœud/zone sont tous évincés en même temps). Les valeurs par défaut fournissent automatiquement le PDB dès que `max_instance_count > 1` est activé ; la répartition doit quant à elle être explicitement activée via `enable_topology_spread`.
</details>

<details>
<summary>Q2 : Une application JVM au démarrage lent est bloquée dans une boucle de redémarrages sur GKE. Quel paramètre de sonde est incorrect, et pourquoi existe-t-il deux sondes distinctes ?</summary>

A : La fenêtre de la sonde de démarrage (startup probe) est trop courte — elle doit couvrir le pire scénario de temps de démarrage avant que la sonde de vivacité (liveness) ne prenne le relais. Les sondes de démarrage répondent à la question « l'application a-t-elle fini de démarrer ? » (échec = continuer à attendre, dans la limite des seuils) ; les sondes de vivacité répondent à « est-elle toujours en bonne santé ? » (échec = redémarrer). Ajuster la vivacité pour tolérer des démarrages lents au lieu d'utiliser une sonde de démarrage affaiblit la détection des pannes pendant toute la durée de vie du pod.
</details>

<details>
<summary>Q3 : La direction demande « cinq neuf » (99,999 %) de disponibilité sur l'option NFS autogérée. Quelle réponse honnête cette architecture permet-elle d'apporter ?</summary>

A : Elle ne peut pas l'atteindre : le serveur NFS est une machine virtuelle zonale unique — l'auto-guérison et les snapshots quotidiens réduisent le MTTR (temps moyen de réparation), mais la récupération prend tout de même quelques minutes, et une panne de zone rend le partage indisponible. Pour obtenir une plus haute disponibilité, il faut modifier l'architecture et non les réglages : utiliser Filestore géré (ou, au-delà de cette plateforme, un niveau de fichiers régional ou Enterprise). Savoir reconnaître le moment où un SLO exige un changement d'architecture est un concept fondamental de l'examen PCA.
</details>

**Au-delà des modules** — Non démontré : l'ingénierie du chaos (injection de pannes), les tests d'intrusion (la politique de Google autorise le test de vos propres ressources sans notifier Google, dans le cadre de la politique d'utilisation acceptable - Acceptable Use Policy), les tests de charge à grande échelle, le basculement multi-région avec gestion globale du trafic, et les opérations formelles sur les SLO et budgets d'erreur. Étudiez le chapitre « Implementing SLOs » du guide SRE, et exercez-vous à effectuer un test de charge (par exemple avec `hey` ou l'architecture de référence de test de charge distribué) sur un déploiement de test tout en observant la réaction du HPA.

**⚠️ Piège d'examen** — Un PDB ne protège que contre les interruptions *volontaires* (drainages, mises à niveau, consolidation de l'autoscaler). Les pannes de nœuds et les pannes de zones l'ignorent totalement — celles-ci nécessitent un nombre suffisant de réplicas, une répartition topologique et une conception multi-zone/multi-région. « Nous avions un PDB, pourquoi la panne de zone nous a-t-elle affectés ? » illustre exactement la confusion que l'examen cherche à déceler.
