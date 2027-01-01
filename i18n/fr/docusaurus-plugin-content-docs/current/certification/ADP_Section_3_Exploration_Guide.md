---
title: "Préparation à la section 3 de l'ADP : orchestration de pipelines de données"
description: "Préparez la section 3 de l'examen Associate Data Practitioner (ADP), planification et surveillance des pipelines de données, avec des labs RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/ADP_Section_3_Exploration_Guide.md @ ab01ef0f sha256:986f98f8ff29 -->

# Guide de préparation à la certification ADP : Section 3 — Orchestration de pipelines de données (~18 % de l'examen) {#adp-certification-preparation-guide-section-3--data-pipeline-orchestration-18-of-the-exam}

> 📚 **Guide d'examen officiel :** [Certification Associate Data Practitioner](https://cloud.google.com/learn/certification/data-practitioner) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 3 de l'examen Associate Data Practitioner (ADP). Le profil **Data pipeline** de la [carte des labs](ADP_Certification_Guide.md) vous propose un pipeline par lots planifié et un pipeline événementiel à exploiter. Les commandes utilisent les variables et l'assistant `q` de la tâche 1 du [lab Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 3.1 Concevoir et mettre en œuvre des pipelines de données simples {#31-design-and-implement-simple-data-pipelines}

> ⏱ ~40 min · 💰 très faible · ⚙️ Prérequis : profil Data pipeline

**Pourquoi l'examen aborde ce sujet** — Les questions décrivent des besoins métiers (compétences de l'équipe, code existant, traitement par lots ou en continu, budget) et demandent l'outil de transformation :

| Exigence de la question | Outil |
|---|---|
| Les données sont dans BigQuery et l'équipe connaît le SQL | Requête planifiée BigQuery (BigQuery scheduled query) |
| De nombreuses étapes SQL avec des dépendances, des tests et du contrôle de version | Dataform |
| Transformations personnalisées en streaming ou à grande échelle, sans serveurs à gérer | Dataflow |
| Jobs Spark ou Hadoop existants à migrer avec peu de modifications | Dataproc |
| Conception visuelle avec des connecteurs prêts à l'emploi | Cloud Data Fusion |
| De nombreuses étapes sur plusieurs services, avec des nouvelles tentatives et des dépendances | Cloud Composer, qui orchestre les autres |

**Comment RAD l'implémente** — Le pipeline batch utilise trois couches : `raw` conserve les données telles qu'elles sont arrivées, `curated` contient les tables nettoyées, et `analytics` contient ce que les utilisateurs exploitent. Une requête planifiée les construit dans l'ordre. Si une étape échoue, les étapes suivantes ne s'exécutent pas et les dernières tables valides restent en place. L'exercice Dataflow vous propose la version ETL d'un chargement à des fins de comparaison.

**Essayez par vous-même**

1. Ouvrez le SQL de la requête planifiée et indiquez où commence chaque couche.
2. Ajoutez un fichier CSV contenant une nouvelle commande dans `landing/orders/`, lancez une exécution manuellement et suivez la ligne de `raw` à `daily_sales`.
3. Vous savez que cela a fonctionné lorsque la nouvelle commande apparaît dans le chiffre d'affaires du jour et qu'un nouveau jeu de lignes apparaît dans `data_quality`.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une entreprise possède 200 jobs Spark sur son propre cluster Hadoop et souhaite migrer rapidement vers Google Cloud. Quel service utiliser ?</summary>

A : Dataproc. Il exécute Spark avec peu de modifications de code, et les clusters peuvent être créés pour un job puis supprimés ensuite. Réécrire 200 jobs pour Dataflow ou BigQuery pourrait s'avérer rentable plus tard, mais ce n'est pas rapide.
</details>

<details>
<summary>Q2 : Pourquoi conserver une couche brute (raw) alors que les tables curatées contiennent tout ce dont les analystes ont besoin ?</summary>

A : Pour pouvoir reconstruire les données. Si une règle de nettoyage est erronée, vous la corrigez et relancez le traitement à partir des données brutes, sans avoir à redemander les fichiers à la source. Cela montre également ce qui est réellement arrivé.
</details>

**Au-delà des modules** — Réalisez un court exercice avec **Dataform** dans BigQuery Studio (un petit workflow avec deux tables dépendantes) et lisez les présentations (overviews) de Cloud Data Fusion, Dataproc et Cloud Composer.

**⚠️ Piège d'examen** — Cloud Composer ne transforme pas les données. Il lance et ordonne le travail effectué par d'autres services. De plus, il tourne en permanence, ce qui est surdimensionné pour une seule requête nocturne.

---

## 3.2 Planifier, automatiser et surveiller les tâches de traitement de données de base {#32-schedule-automate-and-monitor-basic-data-processing-tasks}

> ⏱ ~50 min · 💰 très faible ; quelques minutes d'un worker pour Dataflow · ⚙️ Requiert : Profil de pipeline de données, avec `enable_dataflow = true` pour l'étape 4

**Pourquoi l'examen s'y intéresse** — Exécuter un pipeline ne représente que la moitié du travail. Vous le planifiez, détectez les échecs, trouvez la cause dans les logs et choisissez entre un déclenchement planifié ou par événement.

**Comment RAD l'implémente** — `pipeline_schedule` (par défaut `every 24 hours`, en UTC) définit le calendrier de la requête planifiée. Pour les événements, un **abonnement BigQuery** Pub/Sub écrit chaque message dans `order_events` sans serveur, et un **topic de lettres mortes (dead-letter topic)** conserve les messages non conformes. La livraison est au moins unique (at least once), de sorte que la vue `live_order_events` supprime les doublons par `event_id`.

**Essayez par vous-même**

1. Modifiez `pipeline_schedule` en `every 12 hours` avec **Update**, et vérifiez le nouveau calendrier dans **BigQuery > Scheduled queries**.
2. Ouvrez **Run history** et lisez les messages d'une exécution. Trouvez ensuite la même exécution dans **Logs Explorer** :

```text
resource.type="bigquery_dts_config"
```

3. Publiez un événement valide deux fois et un événement invalide une fois (Tâche 4 du lab). Trouvez où chacun d'eux a atterri.
4. Exécutez le job Dataflow issu de la même tâche. Dans l'interface utilisateur du job, recherchez le graphe du job, les éléments ajoutés par chaque étape, le nombre de workers et les logs des workers.
5. Vous savez que cela a fonctionné lorsque l'événement valide apparaît une seule fois dans la vue, et que l'événement invalide se trouve dans l'abonnement de lettres mortes (dead-letter).

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un fichier arrive à un moment imprévisible et doit être chargé en quelques minutes. Une requête planifiée toutes les 5 minutes ou autre chose ?</summary>

A : Un chargement piloté par les événements (event-driven) : un déclencheur Eventarc sur l'événement de création d'objet du bucket lance un service Cloud Run ou une fonction qui charge le fichier. Une planification fréquente s'exécute le plus souvent pour rien tout en ajoutant de la latence.
</details>

<details>
<summary>Q2 : Quand choisiriez-vous Dataflow plutôt qu'un abonnement BigQuery pour des données Pub/Sub ?</summary>

A : Lorsque les événements doivent être modifiés en cours de route : combinés (joint) avec d'autres données, regroupés en fenêtres temporelles ou masqués avant le stockage. Si chaque message correspond directement à une ligne, l'abonnement est plus simple et moins coûteux.
</details>

<details>
<summary>Q3 : Un flux nocturne appelle une API, exécute une requête BigQuery et envoie un message. Il comporte trois étapes et un budget réduit. Quel orchestrateur choisir ?</summary>

A : Workflows, déclenché par Cloud Scheduler. Il est sans serveur (serverless) et facturé à l'étape. Cloud Composer pourrait le faire, mais son environnement tourne en permanence et convient mieux à de nombreux pipelines complexes et interconnectés.
</details>

**Au-delà des modules** — Étudiez **Cloud Composer** (Apache Airflow managé, DAG), **Workflows**, **Dataproc Workflow Templates** et les déclencheurs **Eventarc** avec Cloud Run, les fonctions Cloud Run (Cloud Run functions), Dataform et Dataflow comme cibles. Dans Cloud Monitoring, créez une alerte sur les échecs d'exécutions de requêtes planifiées, ou activez les notifications par e-mail pour la requête.

**⚠️ Piège d'examen** — "Exactement une fois" (Exactly once) par défaut. Pub/Sub livre au moins une fois, sauf si vous activez la livraison exactement une fois, ce qui ne fonctionne que pour les abonnements de type pull. Concevez le pipeline de manière à ce qu'un message répété ne cause aucun dommage.
