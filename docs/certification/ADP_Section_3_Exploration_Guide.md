---
title: "ADP Section 3 Prep: Data Pipeline Orchestration"
description: "Prepare for the Associate Data Practitioner (ADP) exam Section 3, scheduling and monitoring data pipelines, with hands-on RAD labs on Google Cloud."
---

# ADP Certification Preparation Guide: Section 3 — Data Pipeline Orchestration (~18% of the exam)

> 📚 **Official exam guide:** [Associate Data Practitioner certification](https://cloud.google.com/learn/certification/data-practitioner) — always confirm section weightings against the current Google Cloud exam guide.

This guide covers Section 3 of the Associate Data Practitioner (ADP) exam. The **Data pipeline** profile from the [Lab Map](ADP_Certification_Guide.md) gives you a scheduled batch pipeline and an event-driven one to operate. Commands use the variables and the `q` helper from Task 1 of the [Data Pipeline lab](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 3.1 Design and implement simple data pipelines

> ⏱ ~40 min · 💰 very low · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — Questions give business requirements (skills of the team, existing code, batch or streaming, budget) and ask for the transformation tool:

| Requirement in the question | Tool |
|---|---|
| Data is in BigQuery and the team knows SQL | BigQuery scheduled query |
| Many SQL steps with dependencies, tests and version control | Dataform |
| Streaming or large-scale custom transformations, no servers to manage | Dataflow |
| Existing Spark or Hadoop jobs to move with few changes | Dataproc |
| Visual design with ready-made connectors | Cloud Data Fusion |
| Many steps across several services, with retries and dependencies | Cloud Composer, which orchestrates the others |

**How RAD implements it** — The batch pipeline uses three layers: `raw` keeps the data as it arrived, `curated` holds cleaned tables, and `analytics` holds what people use. One scheduled query builds them in order. If a step fails, later steps do not run and the last good tables stay in place. The Dataflow exercise gives you the ETL version of a load to compare with it.

**Try it**

1. Open the SQL of the scheduled query and mark where each layer begins.
2. Add a CSV file with one new order to `landing/orders/`, start a run by hand, and follow the row from `raw` to `daily_sales`.
3. You know it worked when the new order appears in the day's revenue and a new set of rows appears in `data_quality`.

**Check yourself**
<details>
<summary>Q1: A company has 200 Spark jobs on its own Hadoop cluster and wants to move to Google Cloud quickly. Which service?</summary>

A: Dataproc. It runs Spark with few code changes, and clusters can be created for a job and deleted afterwards. Rewriting 200 jobs for Dataflow or BigQuery might pay off later, but it is not quick.
</details>

<details>
<summary>Q2: Why keep a raw layer when the curated tables hold everything analysts need?</summary>

A: So you can rebuild. If a cleaning rule is wrong, you correct it and run again from raw data, without asking the source for the files again. It also shows what really arrived.
</details>

**Beyond the modules** — Run a short exercise with **Dataform** in BigQuery Studio (a small workflow with two dependent tables) and read the overviews of Cloud Data Fusion, Dataproc and Cloud Composer.

**⚠️ Exam trap** — Cloud Composer does not transform data. It starts and orders the work that other services do. It also runs all the time, so it is too much for one nightly query.

---

## 3.2 Schedule, automate, and monitor basic data processing tasks

> ⏱ ~50 min · 💰 very low; a few minutes of one worker for Dataflow · ⚙️ Requires: Data pipeline profile, with `enable_dataflow = true` for step 4

**Why the exam cares** — Running a pipeline is half the job. You schedule it, notice when it fails, find the reason in the logs, and choose between a schedule and an event as the trigger.

**How RAD implements it** — `pipeline_schedule` (default `every 24 hours`, in UTC) sets the scheduled query's timetable. For events, a Pub/Sub **BigQuery subscription** writes each message to `order_events` with no servers, and a **dead-letter topic** keeps messages that do not fit. Delivery is at least once, so the `live_order_events` view removes duplicates by `event_id`.

**Try it**

1. Change `pipeline_schedule` to `every 12 hours` with **Update**, and check the new timetable in **BigQuery > Scheduled queries**.
2. Open **Run history** and read the messages of one run. Then find the same run in **Logs Explorer**:

```text
resource.type="bigquery_dts_config"
```

3. Publish a good event twice and a bad event once (Task 4 of the lab). Find where each one ended.
4. Run the Dataflow job from the same task. In the job UI, find the job graph, the elements added by each step, the worker count and the worker logs.
5. You know it worked when the good event appears once in the view, and the bad event is in the dead-letter subscription.

**Check yourself**
<details>
<summary>Q1: A file arrives at an unpredictable time and must be loaded within minutes. Scheduled query every 5 minutes, or something else?</summary>

A: An event-driven load: an Eventarc trigger on the bucket's object-created event starts a Cloud Run service or function that loads the file. A frequent schedule mostly runs for nothing and still adds delay.
</details>

<details>
<summary>Q2: When would you choose Dataflow over a BigQuery subscription for Pub/Sub data?</summary>

A: When events must be changed on the way: joined with other data, grouped into time windows, or masked before storage. If each message maps directly to a row, the subscription is simpler and cheaper.
</details>

<details>
<summary>Q3: A nightly flow calls an API, runs a BigQuery query and sends a message. It has three steps and a small budget. Which orchestrator?</summary>

A: Workflows, started by Cloud Scheduler. It is serverless and charged by step. Cloud Composer could do it, but its environment runs all the time and suits many complex, connected pipelines.
</details>

**Beyond the modules** — Study **Cloud Composer** (managed Apache Airflow, DAGs), **Workflows**, **Dataproc Workflow Templates**, and **Eventarc** triggers with Cloud Run, Cloud Run functions, Dataform and Dataflow as targets. In Cloud Monitoring, create an alert on failed scheduled-query runs, or turn on email notifications for the query.

**⚠️ Exam trap** — "Exactly once" by default. Pub/Sub delivers at least once unless you enable exactly-once delivery, which works only for pull subscriptions. Design the pipeline so that a repeated message does no harm.
