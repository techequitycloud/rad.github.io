---
title: "Data Pipeline on BigQuery — Lab Guide"
description: "Hands-on lab: load, check and clean data in BigQuery, stream events from Pub/Sub, run a Dataflow job, train a BigQuery ML model and secure the results."
---

# Data Pipeline on BigQuery — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Data_Pipeline)**

## Overview

**Estimated time:** 90–120 minutes

You will run a small data pipeline for **Cymbal Coffee**, a fictional retailer. Files and live order events come in, BigQuery cleans them, analysts query the result, and a model predicts who will buy again. The tasks follow the work of an associate data practitioner: load, check, clean, analyse, visualise, model, automate and secure.

## Objectives

By the end of this lab you will be able to:

- Load CSV and JSON files into BigQuery, and choose between ETL and ELT.
- Measure data quality and find the rows that fail.
- Stream events from Pub/Sub to BigQuery and deal with rejected ones.
- Write SQL that answers business questions, and chart the result in Looker Studio.
- Evaluate and use a BigQuery ML model.
- Schedule, monitor and troubleshoot a pipeline.
- Give analysts access to results without access to raw data.

## Prerequisites

- A Google Cloud project with **billing enabled**, and **Project Owner** or equivalent on it.
- **gcloud CLI** with the `bq` tool; `gcloud auth login` completed. Cloud Shell has both.
- **Your own project only.** This module hides the **GCP Project on RAD** option, so it deploys into a project you bring. Before the first deployment RAD asks you to run one set-up script in Cloud Shell.
- **No organisation policy that blocks the services.** The project must allow BigQuery, BigQuery Data Transfer, BigQuery Storage, Pub/Sub and Cloud Storage, plus Dataflow and Compute Engine for the optional exercise, and the location in `data_location`.
- **RAD platform access** with permission to deploy modules into the project.

---

## Task 1 — Deploy the module [Automated]

1. In RAD, open **Solutions → Solution Catalog → RAD modules**, open **Data Pipeline**, set `project_id`, and click **Deploy Module**. To do the optional Dataflow exercise in Task 4, also set `enable_dataflow` to `true`.
2. Copy the values from **Outputs** and set them once:

   ```bash
   export PROJECT="<project_id>"
   export LOCATION="us-central1"     # data_location
   export REGION="us-central1"
   export ID="<deployment_id>"
   export BUCKET="<data_bucket>"
   export RAW="cymbal_raw_$ID" CURATED="cymbal_curated_$ID" ANALYTICS="cymbal_analytics_$ID"
   q() { bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false "$1"; }
   ```

---

## Task 2 — Access & verify [Manual]

1. The first run starts when the deployment finishes. In **BigQuery → Scheduled queries**, open `data-pipeline-<id>` and wait until the latest run has succeeded.
2. Check that each layer has data:

   ```bash
   q "SELECT 'raw' AS layer, COUNT(*) AS order_rows FROM $RAW.orders
      UNION ALL SELECT 'curated', COUNT(*) FROM $CURATED.orders"
   ```

   You should see **2,042** raw rows and **1,997** curated rows. The next task explains the difference.

---

## Task 3 — Load, check and clean batch data [Manual]

1. Look at the source files. Customers and orders are structured (CSV); products are semi-structured (JSON with nested and repeated fields).

   ```bash
   gcloud storage ls -r "gs://$BUCKET/landing/"
   gcloud storage cat "gs://$BUCKET/landing/products/products.json" | head -2
   ```

2. Read the quality results, then find the rows behind one of them:

   ```bash
   q "SELECT table_name, rule, dimension, failed_rows, total_rows
      FROM $CURATED.data_quality ORDER BY run_ts DESC, rule LIMIT 5"
   q "SELECT order_id, quantity FROM $RAW.orders
      WHERE COALESCE(SAFE_CAST(quantity AS INT64), 0) <= 0 LIMIT 10"
   ```

   The cleaned table leaves out 25 duplicates and 20 rows with an unusable quantity. Six orders belong to a customer who does not exist. They are counted but kept: whether to drop them is a business decision.

3. Load a file yourself. Add a new one and load it into a table of your own:

   ```bash
   printf 'store,city,opened\nS1,Seattle,2024-03-01\nS2,Leeds,2025-06-15\n' > stores.csv
   gcloud storage cp stores.csv "gs://$BUCKET/landing/stores/stores.csv"
   bq load --project_id="$PROJECT" --location="$LOCATION" --source_format=CSV \
     --skip_leading_rows=1 "$RAW.stores" "gs://$BUCKET/landing/stores/stores.csv" \
     store:STRING,city:STRING,opened:DATE
   ```

4. Open the scheduled query's SQL and find the `LOAD DATA`, `SAFE_CAST` and `QUALIFY` statements. This is **ELT**: load first, transform inside BigQuery.

---

## Task 4 — Stream events, and run a Dataflow job [Manual]

1. Publish a good event, the same event again, and a bad one:

   ```bash
   TOPIC="data-pipeline-$ID-order-events"
   GOOD='{"event_id":"e100","event_type":"order_placed","event_ts":"2026-12-20T09:30:00Z","customer_id":"C0001","product_id":"P01","quantity":2,"amount":"29.00"}'
   BAD='{"event_id":"e101","event_type":"order_placed","event_ts":"yesterday","customer_id":"C0002","product_id":"P02","quantity":1,"amount":"15.00"}'
   for M in "$GOOD" "$GOOD" "$BAD"; do
     gcloud pubsub topics publish "$TOPIC" --project="$PROJECT" --message="$M"
   done
   ```

   Events are kept for 90 days from `event_ts`. If that date is too old when you do the lab, use a recent one, or BigQuery drops the row with its partition.

2. Compare the table with the view:

   ```bash
   q "SELECT COUNT(*) AS n FROM $RAW.order_events WHERE event_id = 'e100'"
   q "SELECT COUNT(*) AS n FROM $ANALYTICS.live_order_events WHERE event_id = 'e100'"
   ```

   The table has two rows and the view has one.

3. After a few minutes, read the rejected event and the reason:

   ```bash
   gcloud pubsub subscriptions pull "data-pipeline-$ID-dead-letter-pull" \
     --project="$PROJECT" --limit=5 --format=json
   ```

4. **Optional: a batch Dataflow job.** This needs `enable_dataflow = true`. The job reads a pipe-separated text file, turns each line into a row with a small JavaScript function, and writes a BigQuery table. This is **ETL**: transform first, then load. Workers are billed while the job runs, usually for a few minutes.

   ```bash
   T="gs://$BUCKET/dataflow"
   gcloud dataflow flex-template run "store-visits-$ID" \
     --project="$PROJECT" --region="$REGION" \
     --template-file-gcs-location="gs://dataflow-templates/latest/flex/GCS_Text_to_BigQuery_Flex" \
     --service-account-email="<dataflow_worker_service_account>" \
     --subnetwork="<dataflow_subnetwork>" --disable-public-ips --max-workers=1 \
     --staging-location="gs://$BUCKET/temp/staging" --temp-location="gs://$BUCKET/temp/job" \
     --parameters="inputFilePattern=$T/store_visits.txt,JSONPath=$T/store_visits_schema.json,javascriptTextTransformGcsPath=$T/store_visits_udf.js,javascriptTextTransformFunctionName=transform,outputTable=$PROJECT:$RAW.store_visits,bigQueryLoadingTemporaryDirectory=gs://$BUCKET/temp/bq"
   ```

   Open **Dataflow → Jobs** and watch the job graph, the worker count and the logs. When the job has succeeded, `raw.store_visits` has 400 rows.

---

## Task 5 — Analyse, visualise and predict [Manual]

1. Answer two business questions:

   ```bash
   q "SELECT DATE_TRUNC(order_date, MONTH) AS month, channel, ROUND(SUM(revenue), 2) AS revenue
      FROM $ANALYTICS.daily_sales GROUP BY month, channel ORDER BY month, revenue DESC"
   q "SELECT loyalty_tier, COUNT(*) AS customers, ROUND(AVG(past_revenue), 2) AS avg_revenue
      FROM $ANALYTICS.customer_features GROUP BY loyalty_tier ORDER BY avg_revenue DESC"
   ```

2. Compare the bytes each query would read. The table is partitioned by date, so the second reads less:

   ```bash
   bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false --dry_run \
     "SELECT order_date, amount FROM $CURATED.orders"
   bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false --dry_run \
     "SELECT order_date, amount FROM $CURATED.orders WHERE order_date >= '2026-12-01'"
   ```

3. In **Looker Studio**, create a report with the BigQuery connector on `daily_sales`. Add a line chart of revenue by date, a bar chart by category, and a filter for channel, then share it.
4. In BigQuery Studio, open a **Python notebook**, load `daily_sales` into a DataFrame and plot revenue by month.
5. Evaluate the model and look at the predictions:

   ```bash
   q "SELECT ROUND(precision, 2) AS precision, ROUND(recall, 2) AS recall, ROUND(roc_auc, 2) AS roc_auc
      FROM ML.EVALUATE(MODEL $ANALYTICS.repeat_customer_model)"
   q "SELECT customer_id, ROUND(probability, 2) AS probability
      FROM $ANALYTICS.repeat_customer_predictions ORDER BY probability DESC LIMIT 10"
   ```

   An ROC AUC of 0.5 is a guess and 1.0 is perfect. Expect a modest score: the sample data holds only a weak pattern, as real data often does.

---

## Task 6 — Operate and secure [Manual]

1. **Start a run by hand.** In **Scheduled queries**, open the query, choose **Schedule backfill**, then **Run one-time scheduled query**.
2. **Read the logs.** In **Logging → Logs Explorer**, use:

   ```
   resource.type="bigquery_dts_config"
   ```

3. **Check access.** List who can read each dataset, and confirm that only `analytics` is meant for analysts:

   ```bash
   bq show --format=prettyjson "$PROJECT:$RAW" | grep -A4 '"role"'
   ```

4. **Read the lifecycle rules** on the bucket, and say why landing files move to Nearline but temporary files are deleted:

   ```bash
   gcloud storage buckets describe "gs://$BUCKET" --format="yaml(lifecycle_config)"
   ```

5. **Recover from a mistake.** Delete rows, then bring them back with time travel:

   ```bash
   q "CREATE OR REPLACE TABLE $CURATED.orders_practice AS SELECT * FROM $CURATED.orders"
   sleep 5; BEFORE=$(date -u +'%Y-%m-%d %H:%M:%S+00'); sleep 5
   q "DELETE FROM $CURATED.orders_practice WHERE channel = 'web'"
   q "SELECT COUNT(*) AS n FROM $CURATED.orders_practice
      FOR SYSTEM_TIME AS OF TIMESTAMP '$BEFORE'"
   ```

   The last query counts the rows as they were just before the delete. Time travel reaches back seven days by default.

---

## Task 7 — Troubleshoot & debug [Manual]

- **The datasets are empty:** the first run is still going or has failed. Open the run in **Scheduled queries** and read its message.
- **The first run failed with a permission error:** new access can take a few minutes to work everywhere. Start a run by hand.
- **The deployment says a location or service "violates constraint" or is "disallowed by organization's constraints":** a policy on the project blocks it. Choose an allowed region in `data_location`, or use a project without that policy.
- **Events do not arrive:** look in the dead-letter subscription first. The attribute `CloudPubSubDeadLetterSourceDeliveryErrorMessage` gives the reason. Then check **Pub/Sub → Subscriptions → `data-pipeline-<id>-to-bigquery`** for its state.
- **The Dataflow job cannot start workers:** confirm that `enable_dataflow` is `true` and that you passed the subnetwork and `--disable-public-ips`.
- **A query says the dataset was not found in a location:** pass the `data_location` you deployed with.

---

## Task 8 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). This deletes the bucket, the three datasets with every table in them, including the ones you made, the topics and the service accounts. Delete your Looker Studio report and any notebook by hand. Enabled APIs stay on and cost nothing.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Bucket, datasets, scheduled query, topics and identities |
| 2 — Verify | Manual | First run succeeded and each layer has data |
| 3 — Batch data | Manual | Quality results explained; your own file loaded |
| 4 — Streaming and Dataflow | Manual | Duplicate and rejected events handled; optional ETL job run |
| 5 — Analyse and predict | Manual | Questions answered, a dashboard shared, a model evaluated |
| 6 — Operate and secure | Manual | Run started by hand, logs and access reviewed, data recovered |
| 7 — Troubleshoot | Manual | Common failures recognised |
| 8 — Tear down | Automated | Everything the module created is deleted |
