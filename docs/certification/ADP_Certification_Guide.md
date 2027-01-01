---
title: "Associate Data Practitioner (ADP) Certification Lab Map"
description: "Map every Associate Data Practitioner (ADP) exam domain to hands-on RAD labs on Google Cloud: BigQuery, Pub/Sub, Dataflow, BigQuery ML and Cloud SQL."
---

# Associate Data Practitioner (ADP) Certification Lab Map

> 📚 **Official exam guide:** [Associate Data Practitioner certification](https://cloud.google.com/learn/certification/data-practitioner) — always confirm section weightings against the current Google Cloud exam guide.

The Associate Data Practitioner certification validates that you can secure and manage data on Google Cloud: ingest and transform it, run pipelines, analyse and visualise it, and use machine learning. One small module carries most of this guide. `Data_Pipeline` builds a working pipeline for the fictional retailer Cymbal Coffee, from files and live events to cleaned BigQuery tables and a trained model. `Services_GCP` adds a small Cloud SQL database for the backup, recovery and encryption topics.

## How to use this guide

- Deploy the **Data pipeline** profile first. It is enough for Sections 1 to 3 and half of Section 4. Add the **Database protection** profile only when you reach 4.3 and 4.4.
- **`Data_Pipeline` needs a project you bring.** Its deploy form has no option for a project that RAD creates. Use a small project of your own with billing enabled.
- **Both profiles fit a small lab project.** `Data_Pipeline` runs no servers. `Services_GCP` runs one small database, which is billed by the hour, so delete it when you finish.
- The [Data Pipeline lab](https://docs.radmodules.dev/docs/labs/Data_Pipeline) has the full set of commands. The section guides below say which task practises which objective, and why the exam cares.
- Use the coverage legend honestly. Looker and LookML, AutoML, Cloud Data Fusion, Cloud Composer, Dataform, Dataproc, Analytics Hub and the transfer services are 📘: study them with the pointers in each section.

**Coverage legend**

| Symbol | Meaning |
|---|---|
| ✅ | Fully demonstrated — deploy it, see it, modify it in the RAD platform |
| 🟡 | Partially demonstrated — the modules touch the concept; supplement with docs |
| 📘 | Concept-only — not implemented by the modules; study pointers provided |

## Deployment profiles

### Profile: Data pipeline
*Purpose:* a complete batch and streaming pipeline with data-quality checks, a scheduled query and a BigQuery ML model, for Sections 1 to 3 and objectives 4.1 and 4.2.
*Modules:* Data_Pipeline.
| Variable | Value |
|---|---|
| `data_location` | `us-central1` (default) |
| `pipeline_schedule` | `every 24 hours` (default) |
| `train_model` | `true` (default) |
| `nearline_after_days` | `30` (default) |
| `enable_dataflow` | `true` for the Dataflow exercise, otherwise `false` (default) |

*Estimated incremental cost:* very low — storage, queries and model training on a few thousand rows. The optional Dataflow job is billed only while it runs, usually a few minutes.

### Profile: Database protection
*Purpose:* one small Cloud SQL database with automated backups, point-in-time recovery and a customer-managed encryption key, for objectives 4.3 and 4.4.
*Modules:* Services_GCP.
| Variable | Value |
|---|---|
| `create_postgres` | `true` |
| `postgres_tier` | `db-g1-small` (default) |
| `postgres_database_availability_type` | `ZONAL` (default); `REGIONAL` for the failover exercise only |
| `create_network_filesystem` | `false` |
| `enable_cmek` | `true`, at the first deployment only |

*Estimated incremental cost:* low — one shared-core Cloud SQL instance billed by the hour. `REGIONAL` roughly doubles it, so set it back to `ZONAL` after the exercise.

---

## Section 1: Data Preparation and Ingestion (~30% of the exam)

The heaviest section, and the one the pipeline covers best for cleaning and loading. The transfer services for large or external sources are study-only.

| Exam topic | Coverage | Where in RAD | Guide |
|---|---|---|---|
| 1.1 ETL, ELT and ETLT; data quality; data cleaning | ✅ | the scheduled query's load, check and clean steps; the `data_quality` table; the Dataflow exercise as the ETL contrast | [Section 1 guide](ADP_Section_1_Exploration_Guide.md#11-prepare-and-process-data) |
| 1.1 Data transfer tools (Storage Transfer Service, Transfer Appliance) | 📘 | not implemented | [Section 1 guide](ADP_Section_1_Exploration_Guide.md#11-prepare-and-process-data) |
| 1.2 Data formats, and loading with gcloud and bq | ✅ | CSV and JSON files in `landing/`, `LOAD DATA`, `bq load` | [Section 1 guide](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |
| 1.2 Extraction tools | 🟡 | Dataflow template job (`enable_dataflow`); source connectors of BigQuery Data Transfer Service, Database Migration Service and Cloud Data Fusion 📘 | [Section 1 guide](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |
| 1.2 Storage solutions and location types | 🟡 | Cloud Storage and BigQuery with `data_location`; Cloud SQL in `Services_GCP`; Bigtable and Spanner 📘 | [Section 1 guide](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |

## Section 2: Data Analysis and Presentation (~27% of the exam)

SQL analysis and BigQuery ML are hands-on. Looker is the largest gap in this guide: the exam covers it and no module deploys it.

| Exam topic | Coverage | Where in RAD | Guide |
|---|---|---|---|
| 2.1 SQL queries, reports and business questions | ✅ | `daily_sales` view, `customer_features` table, partitioned and clustered `orders` | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#21-identify-data-trends-patterns-and-insights-by-using-bigquery-and-jupyter-notebooks) |
| 2.1 Jupyter notebooks | 🟡 | a notebook you create over the module's views | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#21-identify-data-trends-patterns-and-insights-by-using-bigquery-and-jupyter-notebooks) |
| 2.2 Creating and sharing dashboards | 🟡 | a Looker Studio report you build on `daily_sales` | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#22-visualize-data-and-create-dashboards-in-looker-given-business-requirements) |
| 2.2 Looker dashboards and LookML | 📘 | not implemented | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#22-visualize-data-and-create-dashboards-in-looker-given-business-requirements) |
| 2.3 Planning, training, evaluating and using models with BigQuery ML | ✅ | `train_model`, `repeat_customer_model`, `repeat_customer_predictions` | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#23-define-train-evaluate-and-use-ml-models) |
| 2.3 AutoML, LLMs through a remote connection, Model Registry | 📘 | not implemented | [Section 2 guide](ADP_Section_2_Exploration_Guide.md#23-define-train-evaluate-and-use-ml-models) |

## Section 3: Data Pipeline Orchestration (~18% of the exam)

The module is itself a small orchestrated pipeline. Larger orchestrators are study-only.

| Exam topic | Coverage | Where in RAD | Guide |
|---|---|---|---|
| 3.1 ELT and ETL use cases; a basic transformation pipeline | ✅ | the raw, curated and analytics datasets built by one scheduled query | [Section 3 guide](ADP_Section_3_Exploration_Guide.md#31-design-and-implement-simple-data-pipelines) |
| 3.1 Selecting a transformation tool | 🟡 | BigQuery SQL and Dataflow side by side; Dataproc, Cloud Data Fusion, Cloud Composer and Dataform 📘 | [Section 3 guide](ADP_Section_3_Exploration_Guide.md#31-design-and-implement-simple-data-pipelines) |
| 3.2 Scheduled queries, run history and logs | ✅ | `pipeline_schedule`, the scheduled query's run history, Cloud Logging | [Section 3 guide](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |
| 3.2 Dataflow job UI; event-driven ingestion from Pub/Sub to BigQuery | ✅ | the Dataflow exercise (`enable_dataflow`); the Pub/Sub BigQuery subscription and dead-letter topic | [Section 3 guide](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |
| 3.2 Selecting an orchestrator; Eventarc triggers | 📘 | not implemented | [Section 3 guide](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |

## Section 4: Data Management (~25% of the exam)

Access control and lifecycle come from `Data_Pipeline`. Backup, recovery and encryption keys come from `Services_GCP`.

| Exam topic | Coverage | Where in RAD | Guide |
|---|---|---|---|
| 4.1 Least privilege with IAM; Cloud Storage access control | ✅ | dataset-level access, one service account for the pipeline, `analyst_emails`, uniform bucket-level access | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#41-configure-access-control-and-governance) |
| 4.1 Sharing data with Analytics Hub | 📘 | authorised views are the nearest feature | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#41-configure-access-control-and-governance) |
| 4.2 Storage classes, deletion rules and archiving | ✅ | `nearline_after_days`, `event_retention_days`, the `temp/` deletion rule | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#42-configure-lifecycle-management) |
| 4.3 Cloud SQL backup, recovery and replication | ✅ | automated backups and point-in-time recovery, `postgres_database_availability_type`, `create_postgres_read_replica` | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#43-identify-high-availability-and-disaster-recovery-strategies-for-data-in-cloud-storage-and-cloud-sql) |
| 4.3 Cloud Storage redundancy by location type | 🟡 | `data_location` chooses a region or a multi-region; dual-regions 📘 | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#43-identify-high-availability-and-disaster-recovery-strategies-for-data-in-cloud-storage-and-cloud-sql) |
| 4.4 Encryption keys, Cloud KMS, encryption in transit and at rest | ✅ | `enable_cmek`, TLS-only database connections; customer-supplied keys 📘 | [Section 4 guide](ADP_Section_4_Exploration_Guide.md#44-apply-security-measures-and-ensure-compliance-with-data-privacy-regulations) |
