---
title: "Data Pipeline on BigQuery"
description: "Configuration reference for the Data Pipeline RAD module on Google Cloud: BigQuery datasets, a scheduled query, Pub/Sub streaming, BigQuery ML, variables and outputs."
---

# Data Pipeline on BigQuery

This module builds a small, complete data pipeline for the fictional retailer **Cymbal Coffee**: files and live events come in, BigQuery cleans and models them, and a machine learning model predicts which customers will buy again. It is made for learning data engineering on Google Cloud and for preparing for the Associate Data Practitioner exam.

It is a **standalone module**. It creates its own bucket, datasets, topics and identities and depends on no shared infrastructure. It runs no servers, so it suits a small lab project.

This guide covers what the module creates and how to explore and operate it. For step-by-step exercises, use the [Lab Guide](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

Resource names carry the deployment suffix `<id>`, for example the dataset `cymbal_raw_<id>` and the topic `data-pipeline-<id>-order-events`.

---

## 1. Overview

| Capability | Google Cloud service | Notes |
|---|---|---|
| Landing files | Cloud Storage | `landing/` holds the sample CSV and JSON files; they move to Nearline after 30 days |
| Warehouse | BigQuery | Three datasets: `raw` (as it arrived), `curated` (typed and cleaned), `analytics` (views, features, model, predictions) |
| Batch pipeline | BigQuery scheduled query | One SQL script: load, check, clean, model, train. Runs once at deployment, then every 24 hours |
| Data quality | BigQuery | Each run adds the number of failed rows for each rule to `curated.data_quality` |
| Streaming | Pub/Sub BigQuery subscription | Events go from the topic to the partitioned table `raw.order_events` without any servers |
| Rejected events | Pub/Sub dead-letter topic | Keeps events that do not fit the table for 7 days |
| Machine learning | BigQuery ML | Logistic regression model `repeat_customer_model` |
| Access control | IAM and BigQuery dataset access | One service account for the pipeline; analysts can read `analytics` only |
| Batch Dataflow (optional) | Dataflow | `enable_dataflow = true` adds the API, a private network and a worker identity for one exercise |

**Things to know up front:**

- **The sample data has mistakes on purpose.** Duplicates, blank emails, impossible quantities and unknown customers are there for the checks to find.
- **Give the first run a few minutes.** The deployment finishes before the first run of the scheduled query does. Until then the datasets hold only an empty `order_events` table.
- **The pipeline rebuilds its tables on every run.** Changes you make by hand to tables in `curated` or `analytics` are overwritten. Save your own work under another name.
- **Organisation policies can block it.** The project must allow the BigQuery, BigQuery Data Transfer, BigQuery Storage, Pub/Sub and Cloud Storage APIs, and the chosen location. Enabling an API can succeed even when a policy blocks its use.
- **Nothing here is always on.** You pay for storage, queries and model training, which are very small at this data size. A Dataflow job costs money only while it runs.

---

## 2. Google Cloud Services & How to Explore Them

```bash
export PROJECT="<project_id>"
export LOCATION="us-central1"        # data_location
export ID="<deployment_id>"
export BUCKET="<data_bucket>"
```

### A. Cloud Storage — landing files

- **Console:** Cloud Storage → Buckets → the `data_bucket` output.
- **CLI:**
  ```bash
  gcloud storage ls -r "gs://$BUCKET/landing/"
  gcloud storage buckets describe "gs://$BUCKET" --format="yaml(location, lifecycle_config)"
  ```

Any CSV file you add to `landing/orders/` or `landing/customers/` is picked up by the next run.

### B. BigQuery — the three datasets

- **Console:** BigQuery → Studio → expand the project.
- **CLI:**
  ```bash
  bq ls --project_id="$PROJECT"
  bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false \
    "SELECT table_name, rule, failed_rows, total_rows
     FROM cymbal_curated_$ID.data_quality ORDER BY run_ts DESC LIMIT 5"
  ```

| Dataset | Main objects |
|---|---|
| `cymbal_raw_<id>` | `customers`, `orders`, `products`, `order_events` |
| `cymbal_curated_<id>` | `customers`, `orders` (partitioned by `order_date`, clustered by `channel` and `product_id`), `data_quality` |
| `cymbal_analytics_<id>` | `daily_sales` and `live_order_events` (views), `customer_features`, `repeat_customer_model`, `repeat_customer_predictions` |

### C. Scheduled query

- **Console:** BigQuery → Scheduled queries → `data-pipeline-<id>`. Open **Run history** to see each run and its messages.
- **CLI:**
  ```bash
  bq ls --transfer_config --transfer_location="$LOCATION" --project_id="$PROJECT"
  ```

### D. Pub/Sub

- **Console:** Pub/Sub → Topics → `data-pipeline-<id>-order-events`.
- **CLI:**
  ```bash
  gcloud pubsub topics publish "data-pipeline-$ID-order-events" --project="$PROJECT" \
    --message='{"event_id":"e1","event_type":"order_placed","event_ts":"2026-12-20T09:30:00Z","customer_id":"C0001","product_id":"P01","quantity":2,"amount":"29.00"}'
  ```

### E. BigQuery ML

```bash
bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false \
  "SELECT * FROM ML.EVALUATE(MODEL cymbal_analytics_$ID.repeat_customer_model)"
```

---

## 3. Behaviour

**Order of a run.** The scheduled query is one script, so each step starts only when the step before it has finished: load files, record quality results, build curated tables, build views and features, train the model, write predictions. If a step fails, the steps after it do not run and the tables from the last good run stay in place.

**Why raw columns are text.** A file with one bad number would otherwise stop the whole load. Values are converted with `SAFE_CAST` in the cleaning step, which returns `NULL` instead of an error.

**Event delivery.** Pub/Sub can deliver an event more than once. The `live_order_events` view keeps one row for each `event_id`. Query the view, not the raw table.

**Who can read what.** The pipeline service account can read the bucket and write all three datasets. The BigQuery Data Transfer service agent runs the scheduled query as that account. The Pub/Sub service agent can write `raw` only. People in `analyst_emails` can read `analytics` only; its views are authorised to read the other two datasets for them. Analysts also need the **BigQuery Job User** role to run queries, which the module does not grant.

**No leakage in the model.** Features use orders up to 30 September 2026, and the label says whether the customer bought again after that date. The sample data is fixed, so the results are similar on every run.

**Destroy.** Deleting the deployment deletes the bucket, all three datasets with everything in them, including tables you added, and the topics. Enabled APIs stay on.

---

## 4. Configuration Variables

### Group 1 — Main

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Project to build the pipeline in |
| `region` | `us-central1` | Region for the optional Dataflow network |
| `data_location` | `us-central1` | Location of the bucket and datasets: one region, `US` or `EU`. Organisation policies often refuse `US` and `EU`. **Changing it deletes and recreates the data** |

### Group 2 — Batch pipeline

| Variable | Default | Description |
|---|---|---|
| `pipeline_schedule` | `every 24 hours` | BigQuery schedule syntax, in UTC. The shortest interval is 5 minutes |
| `train_model` | `true` | Train the model and refresh predictions on every run |
| `nearline_after_days` | `30` | Days before landing files move to Nearline |
| `analyst_emails` | `[]` | People who may read the `analytics` dataset |

### Group 3 — Streaming and Dataflow

| Variable | Default | Description |
|---|---|---|
| `enable_dataflow` | `false` | Prepare the project for the batch Dataflow exercise. Starts no job |
| `event_retention_days` | `90` | Days to keep streamed events. **Lowering it deletes older events** |
| `subnet_cidr_range` | `10.90.0.0/24` | IP range for Dataflow workers |

---

## 5. Outputs

| Output | Description |
|---|---|
| `deployment_id`, `project_id` | Deployment suffix and project |
| `data_bucket` | Bucket with the landing files and the Dataflow lab files |
| `raw_dataset`, `curated_dataset`, `analytics_dataset` | The three BigQuery datasets |
| `order_events_topic` | Topic to publish order events to |
| `dead_letter_subscription` | Where to read rejected events |
| `scheduled_query_name` | Resource name of the scheduled query |
| `dataflow_worker_service_account`, `dataflow_subnetwork` | Values for the Dataflow exercise, or `not created` |
| `bigquery_console_url` | BigQuery page for the project |

---

## 6. Configuration Pitfalls

| Setting | Recommended | Risk | What goes wrong |
|---|---|---|---|
| `data_location` | set once | High | The bucket and datasets are deleted and recreated in the new location |
| `event_retention_days` | `90` | Medium | A lower value deletes older events |
| `pipeline_schedule` | `every 24 hours` | Medium | A very short interval trains the model many times a day, and training is charged at a higher rate than queries. Set `train_model = false` first |
| `enable_dataflow` | `false` unless needed | Low | The network and identity cost nothing, but any job you start is billed until it ends |
