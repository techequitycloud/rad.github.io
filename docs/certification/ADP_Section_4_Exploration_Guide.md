---
title: "ADP Section 4 Prep: Data Management"
description: "Prepare for the Associate Data Practitioner (ADP) exam Section 4, access, lifecycle, recovery and encryption, with hands-on RAD labs on Google Cloud."
---

# ADP Certification Preparation Guide: Section 4 — Data Management (~25% of the exam)

> 📚 **Official exam guide:** [Associate Data Practitioner certification](https://cloud.google.com/learn/certification/data-practitioner) — always confirm section weightings against the current Google Cloud exam guide.

This guide covers Section 4 of the Associate Data Practitioner (ADP) exam. Objectives 4.1 and 4.2 use the **Data pipeline** profile from the [Lab Map](ADP_Certification_Guide.md), and 4.3 and 4.4 use the **Database protection** profile. Commands for 4.1 and 4.2 use the variables from Task 1 of the [Data Pipeline lab](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 4.1 Configure access control and governance

> ⏱ ~40 min · 💰 none · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — The right answer is nearly always the smallest predefined role, on the smallest resource, for a group or a service account. You must also separate two BigQuery permissions that people confuse: running a query, and reading the data.

| Role | Gives |
|---|---|
| `roles/bigquery.jobUser` | Run queries in a project. No access to data |
| `roles/bigquery.dataViewer` | Read data and metadata. On a dataset, only that dataset |
| `roles/bigquery.dataEditor` | Read and change data |
| `roles/storage.objectViewer` | Read objects |
| `roles/storage.objectUser` | Read, create and delete objects |

**How RAD implements it**

- The pipeline has its own service account. It can read the bucket and write the three datasets, and has no wider data access.
- The Pub/Sub service agent can write the `raw` dataset only.
- People in `analyst_emails` can read `analytics` only. Its views are **authorised** on the other datasets, so analysts see results without access to raw customer data.
- The bucket uses **uniform bucket-level access** and blocks public access, so IAM alone decides who can read it.

**Try it**

1. List the access entries of the raw and analytics datasets and compare them:

```bash
bq show --format=prettyjson "$PROJECT:$RAW"
bq show --format=prettyjson "$PROJECT:$ANALYTICS"
```

2. Check the bucket settings:

```bash
gcloud storage buckets describe "gs://$BUCKET" \
  --format="yaml(uniform_bucket_level_access, public_access_prevention)"
```

3. Add a colleague to `analyst_emails` with **Update**, and give them BigQuery Job User. Ask them to query `daily_sales`, then `orders` in the curated dataset.
4. You know it worked when the first query succeeds and the second is refused.

**Check yourself**
<details>
<summary>Q1: An analyst has Data Viewer on a dataset but gets "permission denied" when running a query. What is missing?</summary>

A: Permission to run jobs: `roles/bigquery.jobUser` on the project that pays for the query. Reading data and running a query are separate permissions.
</details>

<details>
<summary>Q2: Why are basic roles such as Editor a poor answer for a data team?</summary>

A: They cover almost every service in the project, far more than the team needs. Predefined roles for BigQuery and Cloud Storage give only the needed access and can be set on one dataset or bucket.
</details>

**Beyond the modules** — Study **Analytics Hub**, now part of BigQuery sharing. A publisher lists a dataset and subscribers query it in place, with no copies. It is the answer for sharing with many teams or other companies. Also read about signed URLs, for giving someone temporary access to one object, and column-level and row-level security in BigQuery.

**⚠️ Exam trap** — Copying data to share it. Copies go out of date and need their own access control. Prefer an authorised view inside a company, and Analytics Hub between companies.

---

## 4.2 Configure lifecycle management

> ⏱ ~25 min · 💰 none · ⚙️ Requires: Data pipeline profile

**Why the exam cares** — Questions give an access pattern and a retention period and ask for the cheapest class that fits.

| Class | Access pattern | Minimum storage period |
|---|---|---|
| Standard | Often | None |
| Nearline | About once a month | 30 days |
| Coldline | About once a quarter | 90 days |
| Archive | Less than once a year | 365 days |

**How RAD implements it** — Files in `landing/` move to Nearline after `nearline_after_days` (default `30`), and files in `temp/` are deleted after 7 days. In BigQuery, daily partitions of `order_events` are deleted after `event_retention_days` (default `90`).

**Try it**

1. Read the rules on the bucket:

```bash
gcloud storage buckets describe "gs://$BUCKET" --format="yaml(lifecycle_config)"
```

2. Change `nearline_after_days` to `60` with **Update** and read the rules again.
3. Work out why the default schedule, which reads `landing/` every day, would make Nearline a poor choice for a large bucket. Nearline charges for each read.
4. You know it worked when the rule shows the new age, and you can name the class you would use instead.

**Check yourself**
<details>
<summary>Q1: Audit files must be kept for 7 years and are almost never read. Which class, and which extra control stops early deletion?</summary>

A: Archive, with a **retention policy** on the bucket, locked if the rule must not be shortened. A lifecycle rule can then delete files after 7 years.
</details>

<details>
<summary>Q2: A BigQuery table has not changed for four months. What happens to its storage price?</summary>

A: It falls by about half. After 90 days without changes, a table or partition moves to long-term storage automatically, with no loss of speed. There is no need to export it to save money.
</details>

**Beyond the modules** — Study **Autoclass** (Cloud Storage chooses the class for each object from its use), object versioning, soft delete, and table and partition expiration in BigQuery.

**⚠️ Exam trap** — Minimum storage periods. Deleting a Coldline object after 30 days is still charged as 90 days. For files you delete soon, Standard is cheaper.

---

## 4.3 Identify high availability and disaster recovery strategies for data in Cloud Storage and Cloud SQL

> ⏱ ~60 min · 💰 low; higher while `REGIONAL` is on · ⚙️ Requires: Database protection profile

**Why the exam cares** — Each mechanism answers a different failure. **High availability** keeps the service running when a zone fails. **Backups** and **point-in-time recovery** undo mistakes and corruption. A **cross-region replica** covers the loss of a region. Questions describe the failure, how much data may be lost (RPO) and how long recovery may take (RTO).

**How RAD implements it**

| Need | In `Services_GCP` |
|---|---|
| Automated daily backups | On, seven kept; the window starts at `postgres_backup_start_time` |
| Point-in-time recovery | On, with seven days of logs |
| High availability | `postgres_database_availability_type = REGIONAL` adds a standby in a second zone |
| Read scaling | `create_postgres_read_replica = true` adds a replica |

For Cloud Storage, `data_location` in `Data_Pipeline` chooses a single region (default `us-central1`) or a multi-region such as `US`.

**Try it**

1. List the backups and take one by hand:

```bash
gcloud sql backups list --instance=INSTANCE_NAME
gcloud sql backups create --instance=INSTANCE_NAME
```

2. Read the protection settings:

```bash
gcloud sql instances describe INSTANCE_NAME \
  --format="yaml(settings.availabilityType, settings.backupConfiguration)"
```

3. Optional: set `postgres_database_availability_type` to `REGIONAL`, start a failover with `gcloud sql instances failover INSTANCE_NAME`, and note which zone serves before and after. Then set it back to `ZONAL`.
4. You know it worked when your backup shows `SUCCESSFUL` and you can say which setting protects against a deleted table.

**Check yourself**
<details>
<summary>Q1: Someone ran DELETE without WHERE ten minutes ago on a highly available instance. What saves the data?</summary>

A: Point-in-time recovery: clone the instance to a moment before the command. High availability does not help, because the standby received the same delete.
</details>

<details>
<summary>Q2: Objects must survive the loss of a region and be read from two named regions. Which location type?</summary>

A: Dual-region. You choose the two regions, and **turbo replication** can be added for a 15-minute replication target. A multi-region also survives a regional failure, but you do not choose the exact regions.
</details>

**Beyond the modules** — Study cross-region read replicas and how to promote one, exporting to Cloud Storage for long-term copies, and the Backup and DR Service.

**⚠️ Exam trap** — A read replica is not a backup, and not the high-availability standby. It copies mistakes within seconds, and it does not take over automatically.

---

## 4.4 Apply security measures and ensure compliance with data privacy regulations

> ⏱ ~30 min · 💰 a few cents for the key · ⚙️ Requires: Database protection profile with `enable_cmek = true`

**Why the exam cares** — You choose who controls the encryption key:

| Key type | Who manages it | Choose it when |
|---|---|---|
| Google-managed (GMEK) | Google, automatically | No special requirement. This is the default |
| Customer-managed (CMEK) | You, in Cloud KMS | You must control rotation, or be able to disable the key |
| Customer-supplied (CSEK) | You, outside Google Cloud, sent with each request | You must hold the key yourself; Google does not store it |

**Encryption at rest** protects stored data and is always on. **Encryption in transit** protects data that moves over a network, with TLS.

**How RAD implements it** — `enable_cmek` creates a key in Cloud KMS and encrypts the Cloud SQL database and the image repository with it. Set it at the first deployment: Google fixes the key when a database is created, so the module refuses a later change. The database accepts only encrypted connections, which covers data in transit. `Data_Pipeline` uses Google-managed keys, so you can compare the two.

**Try it**

1. Find the key that protects the database:

```bash
gcloud sql instances describe INSTANCE_NAME \
  --format="yaml(diskEncryptionConfiguration, settings.ipConfiguration.sslMode)"
```

2. In **Security > Key Management**, open the key and find its rotation period and versions. Do not disable it while the database is in use.
3. You know it worked when you can name the key, its next rotation date, and what would happen to the database if the key were destroyed.

**Check yourself**
<details>
<summary>Q1: A regulator requires that a company can make its data unreadable at once, without deleting it. Which key type?</summary>

A: CMEK. Disabling the key in Cloud KMS makes data encrypted with it unavailable, and enabling the key brings it back. With Google-managed keys the company has no such control.
</details>

<details>
<summary>Q2: Does turning on CMEK encrypt data that was not encrypted before?</summary>

A: No. Google Cloud always encrypts stored data. CMEK changes who controls the key, not whether the data is encrypted.
</details>

**Beyond the modules** — Study Cloud KMS structure (key rings, keys, versions, rotation), Cloud HSM, **Sensitive Data Protection** for finding and masking personal data, and how the choice of region supports data-residency rules.

**⚠️ Exam trap** — Choosing CSEK because it sounds safest. Only Cloud Storage and Compute Engine support it, and a lost key means lost data. Unless the question says that Google must not store the key, CMEK is the answer.
