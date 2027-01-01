---
title: "Pipeline de données sur BigQuery — Guide de lab"
description: "Lab pratique : charger, vérifier et nettoyer des données dans BigQuery, diffuser des événements depuis Pub/Sub, exécuter un job Dataflow, entraîner un modèle BigQuery ML et sécuriser les résultats."
---

<!-- translated-from: docs/labs/Data_Pipeline.md @ ab01ef0f sha256:f462da1ca37a -->

# Pipeline de données sur BigQuery — Guide de lab {#data-pipeline-on-bigquery--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Data_Pipeline)**

## Vue d'ensemble {#overview}

**Temps estimé :** 90 à 120 minutes

Vous allez exécuter un petit pipeline de données pour **Cymbal Coffee**, un distributeur fictif. Des fichiers et des événements de commande en direct arrivent, BigQuery les nettoie, les analystes interrogent le résultat et un modèle prédit qui achètera à nouveau. Les tâches suivent le travail d'un praticien de données associé : charger, vérifier, nettoyer, analyser, visualiser, modéliser, automatiser et sécuriser.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Charger des fichiers CSV et JSON dans BigQuery, et choisir entre ETL et ELT.
- Mesurer la qualité des données et trouver les lignes en échec.
- Diffuser des événements en continu depuis Pub/Sub vers BigQuery et traiter ceux qui sont rejetés.
- Écrire du code SQL qui répond aux questions métier et représenter graphiquement le résultat dans Looker Studio.
- Évaluer et utiliser un modèle BigQuery ML.
- Planifier, surveiller et dépanner un pipeline.
- Donner aux analystes accès aux résultats sans accès aux données brutes.

## Prérequis {#prerequisites}

- Un projet Google Cloud avec la **facturation activée** et le rôle **Propriétaire du projet** (Project Owner) ou équivalent sur celui-ci.
- **gcloud CLI** avec l'outil `bq` ; `gcloud auth login` complété. Cloud Shell dispose des deux.
- **Votre propre projet uniquement.** Ce module masque l'option **GCP Project on RAD**, de sorte qu'il se déploie dans un projet que vous fournissez. Avant le premier déploiement, RAD vous demande d'exécuter un script de configuration dans Cloud Shell.
- **Aucune règle d'organisation ne bloquant les services.** Le projet doit autoriser BigQuery, BigQuery Data Transfer, BigQuery Storage, Pub/Sub et Cloud Storage, ainsi que Dataflow et Compute Engine pour l'exercice optionnel, et l'emplacement indiqué dans `data_location`.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, ouvrez **Data Pipeline**, définissez `project_id`, et cliquez sur **Deploy Module**. Pour réaliser l'exercice Dataflow optionnel de la tâche 4, définissez également `enable_dataflow` sur `true`.
2. Copiez les valeurs de la section **Sorties** et définissez-les une seule fois :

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

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. La première exécution démarre à la fin du déploiement. Dans **BigQuery → Scheduled queries**, ouvrez `data-pipeline-<id>` et attendez que la dernière exécution ait réussi.
2. Vérifiez que chaque couche contient des données :

   ```bash
   q "SELECT 'raw' AS layer, COUNT(*) AS order_rows FROM $RAW.orders
      UNION ALL SELECT 'curated', COUNT(*) FROM $CURATED.orders"
   ```

   Vous devriez voir **2 042** lignes brutes et **1 997** lignes nettoyées. La tâche suivante explique la différence.

---

## Tâche 3 — Charger, vérifier et nettoyer les données par lots [Manuel] {#task-3--load-check-and-clean-batch-data-manual}

1. Examinez les fichiers sources. Les clients et les commandes sont structurés (CSV) ; les produits sont semi-structurés (JSON avec des champs imbriqués et répétés).

   ```bash
   gcloud storage ls -r "gs://$BUCKET/landing/"
   gcloud storage cat "gs://$BUCKET/landing/products/products.json" | head -2
   ```

2. Lisez les résultats de qualité, puis trouvez les lignes à l'origine de l'un d'eux :

   ```bash
   q "SELECT table_name, rule, dimension, failed_rows, total_rows
      FROM $CURATED.data_quality ORDER BY run_ts DESC, rule LIMIT 5"
   q "SELECT order_id, quantity FROM $RAW.orders
      WHERE COALESCE(SAFE_CAST(quantity AS INT64), 0) <= 0 LIMIT 10"
   ```

   La table nettoyée omet 25 doublons et 20 lignes avec une quantité inutilisable. Six commandes appartiennent à un client qui n'existe pas. Elles sont comptabilisées mais conservées : décider de les supprimer ou non relève d'une décision métier.

3. Chargez un fichier vous-même. Ajoutez-en un nouveau et chargez-le dans votre propre table :

   ```bash
   printf 'store,city,opened\nS1,Seattle,2024-03-01\nS2,Leeds,2025-06-15\n' > stores.csv
   gcloud storage cp stores.csv "gs://$BUCKET/landing/stores/stores.csv"
   bq load --project_id="$PROJECT" --location="$LOCATION" --source_format=CSV \
     --skip_leading_rows=1 "$RAW.stores" "gs://$BUCKET/landing/stores/stores.csv" \
     store:STRING,city:STRING,opened:DATE
   ```

4. Ouvrez le SQL de la requête planifiée et recherchez les instructions `LOAD DATA`, `SAFE_CAST` et `QUALIFY`. Il s'agit d'**ELT** : charger d'abord, transformer à l'intérieur de BigQuery.

---

## Tâche 4 — Diffuser des événements et exécuter un job Dataflow [Manuel] {#task-4--stream-events-and-run-a-dataflow-job-manual}

1. Publiez un événement valide, le même événement à nouveau, et un événement erroné :

   ```bash
   TOPIC="data-pipeline-$ID-order-events"
   GOOD='{"event_id":"e100","event_type":"order_placed","event_ts":"2026-12-20T09:30:00Z","customer_id":"C0001","product_id":"P01","quantity":2,"amount":"29.00"}'
   BAD='{"event_id":"e101","event_type":"order_placed","event_ts":"yesterday","customer_id":"C0002","product_id":"P02","quantity":1,"amount":"15.00"}'
   for M in "$GOOD" "$GOOD" "$BAD"; do
     gcloud pubsub topics publish "$TOPIC" --project="$PROJECT" --message="$M"
   done
   ```

   Les événements sont conservés pendant 90 jours à compter de `event_ts`. Si cette date est trop ancienne lorsque vous effectuez le lab, utilisez une date récente, sous peine de voir BigQuery supprimer la ligne avec sa partition.

2. Comparez la table et la vue :

   ```bash
   q "SELECT COUNT(*) AS n FROM $RAW.order_events WHERE event_id = 'e100'"
   q "SELECT COUNT(*) AS n FROM $ANALYTICS.live_order_events WHERE event_id = 'e100'"
   ```

   La table comporte deux lignes et la vue en comporte une.

3. Après quelques minutes, lisez l'événement rejeté et la raison :

   ```bash
   gcloud pubsub subscriptions pull "data-pipeline-$ID-dead-letter-pull" \
     --project="$PROJECT" --limit=5 --format=json
   ```

4. **Optionnel : un job Dataflow par lots (batch).** Cela nécessite `enable_dataflow = true`. Le job lit un fichier texte séparé par des barres verticales, transforme chaque ligne de texte en ligne de table à l'aide d'une petite fonction JavaScript et écrit une table BigQuery. Il s'agit d'**ETL** : transformer d'abord, puis charger. Les workers sont facturés pendant l'exécution du job, généralement pendant quelques minutes.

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

   Ouvrez **Dataflow → Jobs** et observez le graphique du job, le nombre de workers et les logs. Lorsque le job a réussi, `raw.store_visits` contient 400 lignes.

---

## Tâche 5 — Analyser, visualiser et prédire [Manuel] {#task-5--analyse-visualise-and-predict-manual}

1. Répondez à deux questions métier :

   ```bash
   q "SELECT DATE_TRUNC(order_date, MONTH) AS month, channel, ROUND(SUM(revenue), 2) AS revenue
      FROM $ANALYTICS.daily_sales GROUP BY month, channel ORDER BY month, revenue DESC"
   q "SELECT loyalty_tier, COUNT(*) AS customers, ROUND(AVG(past_revenue), 2) AS avg_revenue
      FROM $ANALYTICS.customer_features GROUP BY loyalty_tier ORDER BY avg_revenue DESC"
   ```

2. Comparez le volume de données (en octets) que chaque requête lirait. La table est partitionnée par date, de sorte que la seconde en lit moins :

   ```bash
   bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false --dry_run \
     "SELECT order_date, amount FROM $CURATED.orders"
   bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false --dry_run \
     "SELECT order_date, amount FROM $CURATED.orders WHERE order_date >= '2026-12-01'"
   ```

3. Dans **Looker Studio**, créez un rapport avec le connecteur BigQuery sur `daily_sales`. Ajoutez un graphique en courbes du chiffre d'affaires par date, un diagramme en barres par catégorie, ainsi qu'un filtre par canal, puis partagez-le.
4. Dans BigQuery Studio, ouvrez un **Python notebook**, chargez `daily_sales` dans un DataFrame et tracez le chiffre d'affaires par mois.
5. Évaluez le modèle et examinez les prédictions :

   ```bash
   q "SELECT ROUND(precision, 2) AS precision, ROUND(recall, 2) AS recall, ROUND(roc_auc, 2) AS roc_auc
      FROM ML.EVALUATE(MODEL $ANALYTICS.repeat_customer_model)"
   q "SELECT customer_id, ROUND(probability, 2) AS probability
      FROM $ANALYTICS.repeat_customer_predictions ORDER BY probability DESC LIMIT 10"
   ```

   Un score ROC AUC de 0,5 correspond à une simple estimation aléatoire et 1,0 à la perfection. Attendez-vous à un score modeste : les données d'exemple ne contiennent qu'une faible structure, comme c'est souvent le cas avec des données réelles.

---

## Tâche 6 — Exploiter et sécuriser [Manuel] {#task-6--operate-and-secure-manual}

1. **Lancer une exécution manuellement.** Dans **Scheduled queries**, ouvrez la requête, choisissez **Schedule backfill**, puis **Run one-time scheduled query**.
2. **Lire les logs.** Dans **Logging → Logs Explorer**, utilisez :

   ```
   resource.type="bigquery_dts_config"
   ```

3. **Vérifier les accès.** Listez les utilisateurs pouvant lire chaque jeu de données et confirmez que seul `analytics` est destiné aux analystes :

   ```bash
   bq show --format=prettyjson "$PROJECT:$RAW" | grep -A4 '"role"'
   ```

4. **Lire les règles de cycle de vie** sur le bucket et expliquez pourquoi les fichiers de la zone d'atterrissage (landing zone) sont déplacés vers Nearline tandis que les fichiers temporaires sont supprimés :

   ```bash
   gcloud storage buckets describe "gs://$BUCKET" --format="yaml(lifecycle_config)"
   ```

5. **Récupérer après une erreur.** Supprimez des lignes, puis restaurez-les grâce au voyage dans le temps (time travel) :

   ```bash
   q "CREATE OR REPLACE TABLE $CURATED.orders_practice AS SELECT * FROM $CURATED.orders"
   sleep 5; BEFORE=$(date -u +'%Y-%m-%d %H:%M:%S+00'); sleep 5
   q "DELETE FROM $CURATED.orders_practice WHERE channel = 'web'"
   q "SELECT COUNT(*) AS n FROM $CURATED.orders_practice
      FOR SYSTEM_TIME AS OF TIMESTAMP '$BEFORE'"
   ```

   La dernière requête compte les lignes telles qu'elles étaient juste avant la suppression. Le voyage dans le temps permet de remonter jusqu'à sept jours par défaut.

---

## Tâche 7 — Dépanner et déboguer [Manuel] {#task-7--troubleshoot--debug-manual}

- **Les jeux de données sont vides :** la première exécution est toujours en cours ou a échoué. Ouvrez l'exécution dans **Scheduled queries** et lisez son message.
- **La première exécution a échoué en raison d'une erreur de permission :** la prise en compte de nouveaux accès peut prendre quelques minutes partout. Lancez une exécution manuellement.
- **Le déploiement indique qu'un emplacement ou un service « enfreint une contrainte » (violates constraint) ou n'est pas autorisé par les contraintes de l'organisation :** une règle sur le projet le bloque. Choisissez une région autorisée dans `data_location` ou utilisez un projet sans cette règle.
- **Les événements n'arrivent pas :** consultez d'abord l'abonnement de lettres mortes (dead-letter). L'attribut `CloudPubSubDeadLetterSourceDeliveryErrorMessage` en donne la raison. Vérifiez ensuite l'état dans **Pub/Sub → Subscriptions (abonnements) → `data-pipeline-<id>-to-bigquery`**.
- **Le job Dataflow ne peut pas démarrer les workers :** confirmez que `enable_dataflow` est bien `true` et que vous avez transmis le sous-réseau et `--disable-public-ips`.
- **Une requête indique que le jeu de données est introuvable dans un emplacement :** transmettez le `data_location` avec lequel vous avez déployé.

---

## Tâche 8 — Supprimer [Automatisé] {#task-8--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). Cela supprime le bucket, les trois jeux de données avec toutes leurs tables (y compris celles que vous avez créées), les topics et les comptes de service. Supprimez manuellement votre rapport Looker Studio et tout notebook. Les API activées le restent et ne coûtent rien.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Bucket, jeux de données, requête planifiée, topics et identités |
| 2 — Vérifier | Manuel | La première exécution a réussi et chaque couche contient des données |
| 3 — Données par lots | Manuel | Résultats de qualité expliqués ; votre propre fichier chargé |
| 4 — Streaming et Dataflow | Manuel | Gestion des événements en double et rejetés ; exécution facultative d'un job ETL |
| 5 — Analyser et prédire | Manuel | Questions résolues, un tableau de bord partagé, un modèle évalué |
| 6 — Exploitation et sécurité | Manuel | Exécution lancée à la main, examen des logs et des accès, récupération des données |
| 7 — Dépanner | Manuel | Pannes courantes reconnues |
| 8 — Suppression | Automatisé | Tout ce qui a été créé par le module est supprimé |
