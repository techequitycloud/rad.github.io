---
title: "ADP Section 2 Prep: Data Analysis and Presentation"
description: "Prepare for the Associate Data Practitioner (ADP) exam Section 2, analysis, dashboards and BigQuery ML, with hands-on RAD labs on Google Cloud."
---

# ADP Certification Preparation Guide: Section 2 — Data Analysis and Presentation (~27% of the exam)

> 📚 **Official exam guide:** [Associate Data Practitioner certification](https://cloud.google.com/learn/certification/data-practitioner) — always confirm section weightings against the current Google Cloud exam guide.

This guide covers Section 2 of the Associate Data Practitioner (ADP) exam. SQL analysis and BigQuery ML are hands-on with the **Data pipeline** profile from the [Lab Map](ADP_Certification_Guide.md). Looker is not deployed by any module, so plan extra study time for it. Commands use the variables and the `q` helper from Task 1 of the [Data Pipeline lab](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 2.1 Identify data trends, patterns, and insights by using BigQuery and Jupyter notebooks

> ⏱ ~45 min · 💰 very low · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — You must turn a business question into SQL, read the result correctly, and keep the cost of a query under control. You also need to know when a notebook is better than a query: when you explore step by step, mix code with notes, or plot as you go.

**How RAD implements it** — Three objects in `cymbal_analytics_<id>` are ready for analysis: the `daily_sales` view (revenue by day, channel and category), the `customer_features` table (one row for each customer) and the `live_order_events` view. The `orders` table underneath is **partitioned** by `order_date` and **clustered** by `channel` and `product_id`, so a date filter reads less data.

**Try it**

1. Find the best month for each channel:

```bash
q "SELECT channel, DATE_TRUNC(order_date, MONTH) AS month, ROUND(SUM(revenue), 2) AS revenue
   FROM $ANALYTICS.daily_sales GROUP BY channel, month
   QUALIFY RANK() OVER (PARTITION BY channel ORDER BY SUM(revenue) DESC) = 1"
```

2. Run the two `--dry_run` queries in Task 5 of the lab and compare the bytes.
3. In BigQuery Studio, create a **Python notebook**, read `daily_sales` into a DataFrame and plot revenue by month.
4. You know it worked when the second dry run reports fewer bytes than the first, and the chart agrees with your SQL.

**Check yourself**
<details>
<summary>Q1: A daily report scans a whole 5 TB table to read yesterday's rows. What is the first change to make?</summary>

A: Partition the table by date and filter on the partition column, so the query reads one day. `LIMIT` does not help: on a table that is not clustered, BigQuery still reads the full columns.
</details>

<details>
<summary>Q2: Which function gives each order its rank within its customer, without reducing the number of rows?</summary>

A: A window function: `RANK() OVER (PARTITION BY customer_id ORDER BY amount DESC)`. `GROUP BY` would return one row for each customer.
</details>

**Beyond the modules** — Study **Colab Enterprise** (managed notebooks with IAM and shared runtimes), BigQuery DataFrames, materialized views, and approximate functions such as `APPROX_COUNT_DISTINCT`.

**⚠️ Exam trap** — `SELECT *` with `LIMIT 10` as a cheap preview. It is billed for every column it reads. Use the **Preview** tab, which is free.

---

## 2.2 Visualize data and create dashboards in Looker given business requirements

> ⏱ ~45 min (half study) · 💰 none for Looker Studio · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — You choose between **Looker** and **Looker Studio**, build a dashboard that answers the question, and make small changes to a LookML model.

| | Looker | Looker Studio |
|---|---|---|
| Best for | Company-wide reporting with one agreed definition for each metric | Quick, self-service reports |
| Data model | Central, in LookML, under version control | Defined in each report or data source |
| Governance | Strong: access and definitions managed centrally | Lighter: shared like a document |
| Cost | Licensed | Free version available |

**How RAD implements it** — No module deploys Looker. The `daily_sales` view is a clean source for a Looker Studio report, which practises the dashboard skills: choosing a chart, adding filters and sharing.

**Try it**

1. In Looker Studio, create a report with the BigQuery connector and select `daily_sales`.
2. Add a line chart of revenue by date, a bar chart by category and a drop-down filter for channel.
3. Share the report with view-only access. Decide whether viewers use your credentials or their own, and what each choice means for data access.
4. You know it worked when changing the filter updates both charts and a colleague can open the report.

**Check yourself**
<details>
<summary>Q1: Finance and Sales report different revenue figures because each team wrote its own formula. Which product fixes the cause?</summary>

A: Looker. Revenue is defined once as a measure in LookML, and every dashboard uses it. More Looker Studio reports would add more copies of the formula.
</details>

<details>
<summary>Q2: In LookML, what is the difference between a dimension and a measure?</summary>

A: A dimension is a field you group or filter by, such as region. A measure is an aggregate, such as a sum of revenue. In SQL terms, dimensions go in `GROUP BY` and measures are the aggregated columns.
</details>

**Beyond the modules** — Budget real time for Looker. Learn the LookML building blocks (project, model, explore, view, dimension, measure, join) and simple parameters such as `label`, `type`, `sql`, `hidden` and `value_format_name`. Practise in a Looker learning environment from Google Skills: create a dashboard from an Explore, add a filter, schedule a delivery.

**⚠️ Exam trap** — The names. Looker Studio is not a smaller edition of Looker and does not use LookML. If a question mentions governed metrics, a semantic model or version control, the answer is Looker.

---

## 2.3 Define, train, evaluate, and use ML models

> ⏱ ~45 min · 💰 very low at this data size · ⚙️ Requires: Data pipeline profile with `train_model = true`

**Why the exam cares** — You need the order of a standard ML project (collect, prepare, train, evaluate, predict), the SQL for it in BigQuery ML, and the judgement to pick a model type and read its metrics.

**How RAD implements it** — The last steps of the scheduled query are a small ML project:

| Stage | In the pipeline |
|---|---|
| Question | Will this customer buy again? |
| Features | `customer_features` uses orders up to 30 September 2026 only |
| Label | Whether the customer bought after that date |
| Train | `CREATE OR REPLACE MODEL` with `LOGISTIC_REG`, because the answer is yes or no |
| Predict | `ML.PREDICT` writes `repeat_customer_predictions` |

**Try it**

1. Evaluate the model:

```bash
q "SELECT * FROM ML.EVALUATE(MODEL $ANALYTICS.repeat_customer_model)"
```

2. See what the model learned:

```bash
q "SELECT * FROM ML.WEIGHTS(MODEL $ANALYTICS.repeat_customer_model)"
```

3. Train a second model under another name with `BOOSTED_TREE_CLASSIFIER`, and compare `roc_auc`.
4. You know it worked when you can say which model you would use and why. Expect modest scores: the sample data holds only a weak pattern.

**Check yourself**
<details>
<summary>Q1: Choose the model type: (a) next month's sales by store, (b) spam or not, (c) house price, (d) groups of similar customers with no labels.</summary>

A: (a) time-series forecasting, such as `ARIMA_PLUS`; (b) classification, such as logistic regression; (c) regression, such as linear regression; (d) clustering, `KMEANS`.
</details>

<details>
<summary>Q2: A fraud model is 99% accurate, and 1% of transactions are fraud. Is it good?</summary>

A: You cannot tell. A model that always says "not fraud" is also 99% accurate. Look at precision, recall and ROC AUC. When missing a fraud is expensive, recall matters most.
</details>

<details>
<summary>Q3: Why do the features stop on 30 September while the label looks at later dates?</summary>

A: To prevent leakage. If features included orders from after the cutoff, the model would see the answer during training, score very well, and fail on new customers.
</details>

**Beyond the modules** — Study **AutoML** (Google chooses and tunes the model when you have labelled data and little ML experience), calling a pretrained **LLM from BigQuery** (a remote connection, a remote model, then a text-generation function in SQL), and **Model Registry** for versions and deployment. You can add a BigQuery ML model to the registry with the `model_registry` option of `CREATE MODEL`.

**⚠️ Exam trap** — Training a model that already exists. For translation, sentiment or reading text in images, use a pretrained API or an LLM before AutoML, and AutoML before custom training.
