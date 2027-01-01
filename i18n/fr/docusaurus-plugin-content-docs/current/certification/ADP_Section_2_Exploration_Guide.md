---
title: "Préparation à la section 2 de l'ADP : analyse et présentation des données"
description: "Préparez la section 2 de l'examen Associate Data Practitioner (ADP), consacrée à l'analyse, aux tableaux de bord et à BigQuery ML, grâce aux labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/ADP_Section_2_Exploration_Guide.md @ ab01ef0f sha256:c073c7c539fa -->

# Guide de préparation à la certification ADP : Section 2 — Analyse et présentation des données (~27 % de l'examen) {#adp-certification-preparation-guide-section-2--data-analysis-and-presentation-27-of-the-exam}

> 📚 **Guide d'examen officiel :** [Certification Associate Data Practitioner](https://cloud.google.com/learn/certification/data-practitioner) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 2 de l'examen Associate Data Practitioner (ADP). L'analyse SQL et BigQuery ML se pratiquent à l'aide du profil **Data pipeline** de la [carte des labs](ADP_Certification_Guide.md). Looker n'étant déployé par aucun module, prévoyez du temps d'étude supplémentaire pour cet outil. Les commandes utilisent les variables et l'utilitaire `q` de la tâche 1 du [lab Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 2.1 Identifier les tendances, les modèles et les insights des données à l'aide de BigQuery et de notebooks Jupyter {#21-identify-data-trends-patterns-and-insights-by-using-bigquery-and-jupyter-notebooks}

> ⏱ ~45 min · 💰 très faible · ⚙️ Nécessite : le profil Data pipeline

**Pourquoi l'examen aborde ce sujet** — Vous devez traduire une question métier en requête SQL, interpréter correctement le résultat et maîtriser le coût d'une requête. Vous devez également savoir déterminer quand un notebook est préférable à une requête : lors d'une exploration étape par étape, pour combiner code et notes, ou pour tracer des graphiques au fil de l'eau.

**Comment RAD l'implémente** — Trois objets dans `cymbal_analytics_<id>` sont prêts pour l'analyse : la vue `daily_sales` (chiffre d'affaires par jour, canal et catégorie), la table `customer_features` (une ligne par client) et la vue `live_order_events`. La table `orders` sous-jacente est **partitionnée** par `order_date` et **clustered** par `channel` et `product_id`, de sorte qu'un filtre par date lit moins de données.

**Essayez par vous-même**

1. Trouvez le meilleur mois pour chaque canal :

```bash
q "SELECT channel, DATE_TRUNC(order_date, MONTH) AS month, ROUND(SUM(revenue), 2) AS total
   FROM $ANALYTICS.daily_sales GROUP BY channel, month
   QUALIFY RANK() OVER (PARTITION BY channel ORDER BY total DESC) = 1"
```

2. Exécutez les deux requêtes `--dry_run` de la tâche 5 du lab et comparez les octets.
3. Dans BigQuery Studio, créez un **notebook Python**, lisez `daily_sales` dans un DataFrame et tracez le chiffre d'affaires par mois.
4. Vous savez que cela a fonctionné lorsque le deuxième mode simulation (dry-run) indique moins d'octets que le premier et que le graphique correspond à votre SQL.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Un rapport quotidien analyse une table entière de 5 To pour lire les lignes d'hier. Quel est le premier changement à apporter ?</summary>

A : Partitionnez la table par date et filtrez sur la colonne de partition, de sorte que la requête ne lise qu'une seule journée. `LIMIT` n'aide pas : sur une table qui n'est pas mise en cluster (clustered), BigQuery lit toujours les colonnes en entier.
</details>

<details>
<summary>Q2 : Quelle fonction attribue à chaque commande son rang au sein de son client, sans réduire le nombre de lignes ?</summary>

A : Une fonction de fenêtre (window function) : `RANK() OVER (PARTITION BY customer_id ORDER BY amount DESC)`. `GROUP BY` renverrait une seule ligne pour chaque client.
</details>

**Au-delà des modules** — Étudiez **Colab Enterprise** (notebooks gérés avec IAM et runtimes partagés), BigQuery DataFrames, les vues matérialisées et les fonctions approximatives telles que `APPROX_COUNT_DISTINCT`.

**⚠️ Piège d'examen** — `SELECT *` avec `LIMIT 10` comme aperçu peu coûteux. Il est facturé pour chaque colonne qu'il lit. Utilisez l'onglet **Preview** (Aperçu), qui est gratuit.

---

## 2.2 Visualiser des données et créer des tableaux de bord dans Looker selon les besoins métiers {#22-visualize-data-and-create-dashboards-in-looker-given-business-requirements}

> ⏱ ~45 min (moitié étude) · 💰 aucun pour Looker Studio · ⚙️ Requiert : Profil de pipeline de données

**Pourquoi l'examen aborde ce sujet** — Vous choisissez entre **Looker** et **Looker Studio**, créez un tableau de bord qui répond à la question et apportez de petites modifications à un modèle LookML.

| | Looker | Looker Studio |
|---|---|---|
| Idéal pour | Reporting à l'échelle de l'entreprise avec une seule définition convenue pour chaque métrique | Rapports rapides en libre-service |
| Modèle de données | Central, en LookML, sous contrôle de version | Défini dans chaque rapport ou source de données |
| Gouvernance | Forte : accès et définitions gérés de manière centralisée | Plus légère : partagé comme un document |
| Coût | Sous licence | Version gratuite disponible |

**Comment RAD l'implémente** — Aucun module ne déploie Looker. La vue `daily_sales` constitue une source propre pour un rapport Looker Studio, ce qui permet de s'exercer aux compétences des tableaux de bord : choisir un graphique, ajouter des filtres et partager.

**Essayez par vous-même**

1. Dans Looker Studio, créez un rapport avec le connecteur BigQuery et sélectionnez `daily_sales`.
2. Ajoutez un graphique linéaire du chiffre d'affaires par date, un histogramme par catégorie et un filtre déroulant pour le canal.
3. Partagez le rapport avec un accès en lecture seule. Décidez si les spectateurs utilisent vos propres identifiants ou les leurs, et ce que chaque choix implique en matière d'accès aux données.
4. Vous savez que cela a fonctionné lorsque la modification du filtre met à jour les deux graphiques et qu'un collègue peut ouvrir le rapport.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Finance et Ventes rapportent des chiffres de chiffre d'affaires différents parce que chaque équipe a écrit sa propre formule. Quel produit résout la cause ?</summary>

A : Looker. Le chiffre d'affaires est défini une seule fois en tant que mesure dans LookML, et chaque tableau de bord l'utilise. Davantage de rapports Looker Studio ne feraient qu'ajouter des copies supplémentaires de la formule.
</details>

<details>
<summary>Q2 : Dans LookML, quelle est la différence entre une dimension et une mesure ?</summary>

A : Une dimension est un champ par lequel vous effectuez un regroupement ou un filtrage, tel que la région. Une mesure est un agrégat, tel qu'une somme de chiffre d'affaires. En termes SQL, les dimensions vont dans `GROUP BY` et les mesures sont les colonnes agrégées.
</details>

**Au-delà des modules** — Prévoyez du temps réel pour Looker. Apprenez les blocs de construction LookML (projet, modèle, explore, vue, dimension, mesure, jointure) et les paramètres simples tels que `label`, `type`, `sql`, `hidden` et `value_format_name`. Entraînez-vous dans un environnement d'apprentissage Looker de Google Skills : créez un tableau de bord à partir d'un Explore, ajoutez un filtre, planifiez une livraison.

**⚠️ Piège d'examen** — Les noms. Looker Studio n'est pas une édition allégée de Looker et n'utilise pas LookML. Si une question mentionne des métriques gouvernées, un modèle sémantique ou un contrôle de version, la réponse est Looker.

---

## 2.3 Définir, entraîner, évaluer et utiliser des modèles de ML {#23-define-train-evaluate-and-use-ml-models}

> ⏱ ~45 min · 💰 très faible pour ce volume de données · ⚙️ Requiert : Profil de pipeline de données avec `train_model = true`

**Pourquoi l'examen aborde ce sujet** — Vous devez maîtriser l'ordre d'un projet de ML standard (collecte, préparation, entraînement, évaluation, prédiction), le SQL associé dans BigQuery ML, ainsi que le discernement nécessaire pour choisir un type de modèle et lire ses métriques.

**Comment RAD l'implémente** — Les dernières étapes de la requête planifiée constituent un petit projet de ML :

| Étape | Dans le pipeline |
|---|---|
| Question | Ce client va-t-il racheter ? |
| Caractéristiques (Features) | `customer_features` utilise uniquement les commandes jusqu'au 30 septembre 2026 |
| Label (Étiquette) | Si le client a acheté après cette date |
| Entraîner | `CREATE OR REPLACE MODEL` avec `LOGISTIC_REG`, car la réponse est oui ou non |
| Prédire | `ML.PREDICT` écrit `repeat_customer_predictions` |

**Essayez par vous-même**

1. Évaluez le modèle :

```bash
q "SELECT * FROM ML.EVALUATE(MODEL $ANALYTICS.repeat_customer_model)"
```

2. Découvrez ce que le modèle a appris :

```bash
q "SELECT * FROM ML.WEIGHTS(MODEL $ANALYTICS.repeat_customer_model)"
```

3. Entraînez un deuxième modèle sous un autre nom avec `BOOSTED_TREE_CLASSIFIER` et comparez `roc_auc`.
4. Vous savez que cela a fonctionné lorsque vous pouvez indiquer quel modèle vous utiliseriez et pourquoi. Attendez-vous à des scores modestes : les données d'exemple ne présentent qu'une faible récurrence.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Choisissez le type de modèle : (a) les ventes du mois prochain par magasin, (b) spam ou non, (c) prix d'un bien immobilier, (d) groupes de clients similaires sans étiquettes.</summary>

A : (a) prévision de séries temporelles (time-series forecasting), telle que `ARIMA_PLUS` ; (b) classification, telle que la régression logistique ; (c) régression, telle que la régression linéaire ; (d) clustering, `KMEANS`.
</details>

<details>
<summary>Q2 : Un modèle de fraude est précis à 99 % et 1 % des transactions sont des fraudes. Est-il bon ?</summary>

R : Impossible de le savoir. Un modèle qui prédit toujours « pas de fraude » est également exact à 99 %. Regardez la précision (precision), le rappel (recall) et le ROC AUC. Lorsqu'un raté sur une fraude coûte cher, c'est le rappel qui prime.
</details>

<details>
<summary>Q3 : Pourquoi les features s'arrêtent-elles au 30 septembre alors que la variable cible (label) examine des dates ultérieures ?</summary>

R : Pour éviter la fuite de données (leakage). Si les features incluaient des commandes postérieures à la date limite, le modèle verrait la réponse pendant l'entraînement, obtiendrait d'excellents scores, mais échouerait sur les nouveaux clients.
</details>

**Au-delà des modules** — Étudiez **AutoML** (Google choisit et ajuste le modèle lorsque vous disposez de données étiquetées et de peu d'expérience en ML), l'appel d'un **LLM depuis BigQuery** (une connexion distante, un modèle distant, puis une fonction de génération de texte en SQL), ainsi que **Model Registry** pour les versions et le déploiement. Vous pouvez ajouter un modèle BigQuery ML au registre avec l'option `model_registry` de `CREATE MODEL`.

**⚠️ Piège d'examen** — Entraîner un modèle qui existe déjà. Pour la traduction, l'analyse de sentiment ou la lecture de texte sur des images, utilisez une API pré-entraînée ou un LLM avant AutoML, et AutoML avant un entraînement personnalisé.
