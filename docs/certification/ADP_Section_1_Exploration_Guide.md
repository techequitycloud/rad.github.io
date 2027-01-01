---
title: "ADP Section 1 Prep: Data Preparation and Ingestion"
description: "Prepare for the Associate Data Practitioner (ADP) exam Section 1, data preparation and ingestion, with hands-on RAD labs on Google Cloud."
---

# ADP Certification Preparation Guide: Section 1 — Data Preparation and Ingestion (~30% of the exam)

> 📚 **Official exam guide:** [Associate Data Practitioner certification](https://cloud.google.com/learn/certification/data-practitioner) — always confirm section weightings against the current Google Cloud exam guide.

This guide covers Section 1 of the Associate Data Practitioner (ADP) exam, the heaviest section. Deploy the **Data pipeline** profile from the [Lab Map](ADP_Certification_Guide.md) first. Commands use the variables and the `q` helper that you set in Task 1 of the [Data Pipeline lab](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 1.1 Prepare and process data

> ⏱ ~45 min · 💰 very low · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — You must choose where a transformation happens, judge whether data is fit for use, and pick the simplest tool that cleans it. The usual decision: **ELT** when the data lands in BigQuery and SQL can do the work; **ETL** when data must be changed or masked before it is stored; **ETLT** when a light change is needed first and the heavier modelling happens in the warehouse.

**How RAD implements it** — The scheduled query is an ELT pipeline in one SQL script:

| Step | What it does | Why |
|---|---|---|
| Load | `LOAD DATA` copies files into `cymbal_raw_<id>` with every column of customers and orders as text | One bad value cannot stop the load |
| Check | Counts the rows that break each rule and adds the result to `data_quality` | You can see quality change from run to run |
| Clean | `SAFE_CAST` converts types, `QUALIFY ROW_NUMBER()` keeps one row per key, and `WHERE` removes unusable rows | The result is `cymbal_curated_<id>` |

Each rule in `data_quality` has a dimension, such as completeness, uniqueness or validity. The sample files contain about 2% bad rows on purpose.

**Try it**

1. Read the latest quality results:

```bash
q "SELECT table_name, rule, dimension, failed_rows, total_rows
   FROM $CURATED.data_quality ORDER BY run_ts DESC, rule LIMIT 5"
```

2. In **BigQuery > Scheduled queries**, open the query and find the rule that failed most. Write a query on the raw table that lists those rows.
3. Compare raw and cleaned row counts and explain the difference from the quality results.
4. You know it worked when you can account for every missing row: 25 duplicates and 20 unusable quantities.

**Check yourself**
<details>
<summary>Q1: A company must remove card numbers from a file before it is stored in BigQuery. ETL or ELT?</summary>

A: ETL. With ELT the raw card numbers would be stored first and removed later, which breaks the requirement. Transform in flight, for example with Dataflow and Sensitive Data Protection, and load only the masked result.
</details>

<details>
<summary>Q2: An analyst finds that 3% of orders point to customers who do not exist. Which quality dimension is this, and should the pipeline delete the rows?</summary>

A: Consistency between tables, also called referential integrity. Do not delete them without asking: the orders may be real and the customer file late. Measure the problem, report it, and let the business decide.
</details>

**Beyond the modules** — Study how to choose a transfer tool. **Storage Transfer Service** moves data online from other clouds, on-premises storage or between buckets, once or on a schedule. **Transfer Appliance** is a device Google ships to you, for volumes that would take too long over your network. `gcloud storage` is enough for small copies. Also study **Cloud Data Fusion** (visual pipelines with connectors, little code) and Dataflow as cleaning tools.

**⚠️ Exam trap** — Work out the transfer time before choosing. 100 TB over a 1 Gbps link takes about ten days at full speed, and more in practice. If the scenario gives you a weekend, the online options are wrong.

---

## 1.2 Extract and load data into appropriate Google Cloud storage systems

> ⏱ ~60 min · 💰 very low; a few minutes of one Dataflow worker if you run the job · ⚙️ Requires: Data pipeline profile, with `enable_dataflow = true` for step 3

**Why the exam cares** — Questions describe a source, a format and an access pattern, and ask for the matching storage system and loading tool. Know the formats: CSV has no types; JSON can be nested; **Avro** stores rows with a schema and suits loading; **Parquet** stores columns and suits analytics.

**How RAD implements it**

| Choice | In the module |
|---|---|
| Structured files | Customers and orders as CSV |
| Semi-structured files | Products as newline-delimited JSON, with nested and repeated fields |
| Object storage | One bucket, `landing/` for source files and `temp/` for working files |
| Warehouse | Three BigQuery datasets |
| Location | `data_location` sets one location for the bucket and datasets, because BigQuery loads need compatible locations |
| Extraction with Dataflow | A Google-provided template reads a text file, applies a small JavaScript function and writes a table |

**Try it**

1. Look at the nested product data, then flatten it:

```bash
bq show --schema --format=prettyjson "$PROJECT:$RAW.products"
```

2. Load a small CSV file of your own with `bq load`, as in Task 3 of the lab.
3. Run the batch Dataflow job in Task 4 of the lab. Follow the job graph until it ends.
4. You know it worked when `store_visits` exists in the raw dataset with 400 rows.

**Check yourself**
<details>
<summary>Q1: Match the store: (a) 10 years of sales for SQL analysis, (b) product photos, (c) an order system with transactions in one region, (d) millions of sensor readings per second read by key, (e) a global ledger that needs strong consistency.</summary>

A: (a) BigQuery, (b) Cloud Storage, (c) Cloud SQL, (d) Bigtable, (e) Spanner. Firestore fits documents for mobile and web applications.
</details>

<details>
<summary>Q2: Marketing wants Google Ads data in BigQuery every morning with no code. Which tool?</summary>

A: BigQuery Data Transfer Service, which has managed connectors for Google Ads and other sources. Dataflow would work but means building and running a pipeline that a managed connector already provides.
</details>

**Beyond the modules** — Study **Database Migration Service** for moving MySQL, PostgreSQL and other databases with little downtime, BigQuery Data Transfer Service connectors, and the client libraries. Learn the location types: **regional** is cheapest and closest to compute, **dual-regional** keeps copies in two regions you choose, **multi-regional** spreads data over a large area, and **zonal** buckets serve workloads that need very low latency.

**⚠️ Exam trap** — BigQuery and a bucket in different locations. A load can fail because the dataset is in one region and the bucket in another. A dataset's location cannot be changed after it is created.
