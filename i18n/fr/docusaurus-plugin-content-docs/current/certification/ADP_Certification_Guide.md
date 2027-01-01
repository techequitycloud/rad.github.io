---
title: "Associer la certification Associate Data Practitioner (ADP) à la carte des labs"
description: "Associez chaque domaine d'examen Associate Data Practitioner (ADP) aux labs RAD pratiques sur Google Cloud : BigQuery, Pub/Sub, Dataflow, BigQuery ML et Cloud SQL."
---

<!-- translated-from: docs/certification/ADP_Certification_Guide.md @ ab01ef0f sha256:859d812d6592 -->

# Carte des labs de la certification Associate Data Practitioner (ADP) {#associate-data-practitioner-adp-certification-lab-map}

> 📚 **Guide d'examen officiel :** [Certification Associate Data Practitioner](https://cloud.google.com/learn/certification/data-practitioner) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

La certification Associate Data Practitioner valide votre capacité à sécuriser et gérer des données sur Google Cloud : les ingérer et les transformer, exécuter des pipelines, les analyser et les visualiser, et utiliser le machine learning. Un petit module couvre l'essentiel de ce guide. `Data_Pipeline` déploie un pipeline fonctionnel pour le distributeur fictif Cymbal Coffee, depuis des fichiers et des événements en temps réel jusqu'à des tables BigQuery nettoyées et un modèle entraîné. `Services_GCP` ajoute une petite base de données Cloud SQL pour aborder les sujets de sauvegarde, de restauration et de chiffrement.

## Comment utiliser ce guide {#how-to-use-this-guide}

- Déployez d'abord le profil **Data pipeline**. Il suffit pour les sections 1 à 3 et la moitié de la section 4. N'ajoutez le profil **Database protection** que lorsque vous atteignez les points 4.3 et 4.4.
- **`Data_Pipeline` nécessite un projet que vous fournissez.** Son formulaire de déploiement ne propose pas d'option pour un projet créé par RAD. Utilisez un petit projet personnel sur lequel la facturation est activée.
- **Les deux profils conviennent à un petit projet de lab.** `Data_Pipeline` n'exécute aucun serveur. `Services_GCP` exécute une petite base de données facturée à l'heure ; pensez donc à la supprimer lorsque vous avez terminé.
- Le [lab Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline) contient l'ensemble des commandes. Les guides de section ci-dessous indiquent quelle tâche permet de s'exercer sur quel objectif, et pourquoi l'examen y attache de l'importance.
- Utilisez la légende de couverture en toute honnêteté. Looker et LookML, AutoML, Cloud Data Fusion, Cloud Composer, Dataform, Dataproc, Analytics Hub et les services de transfert sont marqués 📘 : étudiez-les à l'aide des pistes indiquées dans chaque section.

**Légende de couverture**

| Symbole | Signification |
|---|---|
| ✅ | Entièrement démontré — déployez-le, observez-le, modifiez-le dans la plateforme RAD |
| 🟡 | Partiellement démontré — les modules abordent le concept ; complétez avec la documentation |
| 📘 | Concept uniquement — non mis en œuvre par les modules ; pistes d'étude fournies |

## Profils de déploiement {#deployment-profiles}

### Profil : Data pipeline {#profile-data-pipeline}
*Objectif :* un pipeline complet par batch et en streaming avec des contrôles de qualité des données, une requête planifiée et un modèle BigQuery ML, pour les sections 1 à 3 ainsi que les objectifs 4.1 et 4.2.
*Modules :* Data_Pipeline.
| Variable | Valeur |
|---|---|
| `data_location` | `us-central1` (par défaut) |
| `pipeline_schedule` | `every 24 hours` (par défaut) |
| `train_model` | `true` (par défaut) |
| `nearline_after_days` | `30` (par défaut) |
| `enable_dataflow` | `true` pour l'exercice Dataflow, sinon `false` (par défaut) |

*Coût incrémental estimé :* très faible — stockage, requêtes et entraînement de modèle sur quelques milliers de lignes. Le job Dataflow optionnel n'est facturé que pendant son exécution, généralement quelques minutes.

### Profil : Database protection {#profile-database-protection}
*Objectif :* une petite base de données Cloud SQL avec sauvegardes automatisées, récupération à un instant précis (point-in-time recovery) et clé de chiffrement gérée par le client, pour les objectifs 4.3 et 4.4.
*Modules :* Services_GCP.
| Variable | Valeur |
|---|---|
| `create_postgres` | `true` |
| `postgres_tier` | `db-g1-small` (par défaut) |
| `postgres_database_availability_type` | `ZONAL` (par défaut) ; `REGIONAL` uniquement pour l'exercice de basculement |
| `create_network_filesystem` | `false` |
| `enable_cmek` | `true`, uniquement lors du premier déploiement |

*Coût incrémental estimé :* faible — une instance Cloud SQL à cœur partagé facturée à l'heure. `REGIONAL` double approximativement ce coût, alors remettez ce paramètre à `ZONAL` après l'exercice.

---

## Section 1 : Préparation et ingestion des données (~30 % de l'examen) {#section-1-data-preparation-and-ingestion-30-of-the-exam}

La section la plus dense, et celle que le pipeline couvre le mieux pour le nettoyage et le chargement. Les services de transfert pour les sources volumineuses ou externes sont à étudier de manière théorique.

| Sujet de l'examen | Couverture | Où dans RAD | Guide |
|---|---|---|---|
| 1.1 ETL, ELT et ETLT ; qualité des données ; nettoyage des données | ✅ | les étapes de chargement, de vérification et de nettoyage de la requête planifiée ; la table `data_quality` ; l'exercice Dataflow pour illustrer le contraste avec l'ETL | [Guide de la section 1](ADP_Section_1_Exploration_Guide.md#11-prepare-and-process-data) |
| 1.1 Outils de transfert de données (Storage Transfer Service, Transfer Appliance) | 📘 | non implémenté | [Guide de la section 1](ADP_Section_1_Exploration_Guide.md#11-prepare-and-process-data) |
| 1.2 Formats de données et chargement avec gcloud et bq | ✅ | fichiers CSV et JSON dans `landing/`, `LOAD DATA`, `bq load` | [Guide de la section 1](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |
| 1.2 Outils d'extraction | 🟡 | job de modèle Dataflow (`enable_dataflow`) ; connecteurs source de BigQuery Data Transfer Service, Database Migration Service et Cloud Data Fusion 📘 | [Guide de la section 1](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |
| 1.2 Solutions de stockage et types d'emplacement | 🟡 | Cloud Storage et BigQuery avec `data_location` ; Cloud SQL dans `Services_GCP` ; Bigtable et Spanner 📘 | [Guide de la section 1](ADP_Section_1_Exploration_Guide.md#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems) |

## Section 2 : Analyse et présentation des données (~27 % de l'examen) {#section-2-data-analysis-and-presentation-27-of-the-exam}

L'analyse SQL et BigQuery ML font l'objet d'une mise en pratique. Looker représente la lacune la plus importante de ce guide : l'examen l'aborde mais aucun module ne le déploie.

| Sujet de l'examen | Couverture | Où dans RAD | Guide |
|---|---|---|---|
| 2.1 Requêtes SQL, rapports et questions métier | ✅ | vue `daily_sales`, table `customer_features`, `orders` partitionnée et segmentée (clustered) | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#21-identify-data-trends-patterns-and-insights-by-using-bigquery-and-jupyter-notebooks) |
| 2.1 Notebooks Jupyter | 🟡 | un notebook que vous créez sur les vues du module | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#21-identify-data-trends-patterns-and-insights-by-using-bigquery-and-jupyter-notebooks) |
| 2.2 Création et partage de tableaux de bord | 🟡 | un rapport Looker Studio que vous construisez sur `daily_sales` | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#22-visualize-data-and-create-dashboards-in-looker-given-business-requirements) |
| 2.2 Tableaux de bord Looker et LookML | 📘 | non implémenté | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#22-visualize-data-and-create-dashboards-in-looker-given-business-requirements) |
| 2.3 Planification, entraînement, évaluation et utilisation de modèles avec BigQuery ML | ✅ | `train_model`, `repeat_customer_model`, `repeat_customer_predictions` | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#23-define-train-evaluate-and-use-ml-models) |
| 2.3 AutoML, LLMs via une connexion distante, Model Registry | 📘 | non implémenté | [Guide de la section 2](ADP_Section_2_Exploration_Guide.md#23-define-train-evaluate-and-use-ml-models) |

## Section 3 : Orchestration de pipelines de données (~18 % de l'examen) {#section-3-data-pipeline-orchestration-18-of-the-exam}

Le module est lui-même un petit pipeline orchestré. Les orchestrateurs plus grands relèvent uniquement de la théorie.

| Sujet de l'examen | Couverture | Où dans RAD | Guide |
|---|---|---|---|
| 3.1 Cas d'usage ELT et ETL ; pipeline de transformation basique | ✅ | les jeux de données bruts, nettoyés (curated) et analytiques construits par une requête planifiée | [Guide de la section 3](ADP_Section_3_Exploration_Guide.md#31-design-and-implement-simple-data-pipelines) |
| 3.1 Sélection d'un outil de transformation | 🟡 | BigQuery SQL et Dataflow côte à côte ; Dataproc, Cloud Data Fusion, Cloud Composer et Dataform 📘 | [Guide de la section 3](ADP_Section_3_Exploration_Guide.md#31-design-and-implement-simple-data-pipelines) |
| 3.2 Requêtes planifiées, historique des exécutions et logs | ✅ | `pipeline_schedule`, l'historique des exécutions de la requête planifiée, Cloud Logging | [Guide de la section 3](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |
| 3.2 Interface des jobs Dataflow ; ingestion événementielle de Pub/Sub vers BigQuery | ✅ | l'exercice Dataflow (`enable_dataflow`) ; l'abonnement Pub/Sub BigQuery et le topic de lettres mortes (dead-letter) | [Guide de la section 3](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |
| 3.2 Sélection d'un orchestrateur ; déclencheurs Eventarc | 📘 | non implémenté | [Guide de la section 3](ADP_Section_3_Exploration_Guide.md#32-schedule-automate-and-monitor-basic-data-processing-tasks) |

## Section 4 : Gestion des données (~25 % de l'examen) {#section-4-data-management-25-of-the-exam}

Le contrôle d'accès et le cycle de vie proviennent de `Data_Pipeline`. La sauvegarde, la restauration et les clés de chiffrement proviennent de `Services_GCP`.

| Sujet de l'examen | Couverture | Où dans RAD | Guide |
|---|---|---|---|
| 4.1 Moindre privilège avec IAM ; contrôle d'accès à Cloud Storage | ✅ | accès au niveau du jeu de données, un compte de service pour le pipeline, `analyst_emails`, accès uniforme au niveau du bucket | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#41-configure-access-control-and-governance) |
| 4.1 Partage de données avec Analytics Hub | 📘 | les vues autorisées constituent la fonctionnalité la plus proche | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#41-configure-access-control-and-governance) |
| 4.2 Classes de stockage, règles de suppression et archivage | ✅ | `nearline_after_days`, `event_retention_days`, la règle de suppression `temp/` | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#42-configure-lifecycle-management) |
| 4.3 Sauvegarde, restauration et réplication Cloud SQL | ✅ | sauvegardes automatisées et restauration à un moment dans le passé (point-in-time recovery), `postgres_database_availability_type`, `create_postgres_read_replica` | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#43-identify-high-availability-and-disaster-recovery-strategies-for-data-in-cloud-storage-and-cloud-sql) |
| 4.3 Redondance de Cloud Storage par type d'emplacement | 🟡 | `data_location` choisit une région ou une multirégion ; régions duales (dual-regions) 📘 | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#43-identify-high-availability-and-disaster-recovery-strategies-for-data-in-cloud-storage-and-cloud-sql) |
| 4.4 Clés de chiffrement, Cloud KMS, chiffrement en transit et au repos | ✅ | `enable_cmek`, connexions de base de données en TLS uniquement ; clés fournies par le client 📘 | [Guide de la section 4](ADP_Section_4_Exploration_Guide.md#44-apply-security-measures-and-ensure-compliance-with-data-privacy-regulations) |
