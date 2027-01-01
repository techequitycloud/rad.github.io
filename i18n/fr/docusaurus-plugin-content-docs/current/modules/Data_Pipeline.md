---
title: "Pipeline de données sur BigQuery"
description: "Référence de configuration pour le module RAD Data Pipeline sur Google Cloud : jeux de données BigQuery, requête planifiée, streaming Pub/Sub, BigQuery ML, variables et sorties."
---

<!-- translated-from: docs/modules/Data_Pipeline.md @ ab01ef0f sha256:88e6a019bde0 -->

# Pipeline de données sur BigQuery {#data-pipeline-on-bigquery}

Ce module déploie un petit pipeline de données complet pour le revendeur fictif **Cymbal Coffee** : des fichiers et des événements en direct arrivent, BigQuery les nettoie et les modélise, et un modèle de machine learning prédit quels clients achèteront à nouveau. Il est conçu pour l'apprentissage de l'ingénierie des données sur Google Cloud et pour la préparation à l'examen Associate Data Practitioner.

Il s'agit d'un **module autonome** (standalone module). Il crée son propre bucket, ses propres jeux de données, topics et identités, et ne dépend d'aucune infrastructure partagée. Il n'exécute aucun serveur, ce qui le rend idéal pour un petit projet de lab.

Ce guide détaille ce que le module crée, ainsi que la manière de l'explorer et de l'exploiter. Pour des exercices étape par étape, consultez le [Lab Guide](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

Les noms de ressources comportent le suffixe de déploiement `<id>`, par exemple le jeu de données `cymbal_raw_<id>` et le topic `data-pipeline-<id>-order-events`.

---

## 1. Vue d'ensemble {#1-overview}

| Capacité | Service Google Cloud | Notes |
|---|---|---|
| Fichiers d'arrivée | Cloud Storage | `landing/` stocke les fichiers CSV et JSON d'exemple ; ils sont déplacés vers Nearline après 30 jours |
| Entrepôt de données | BigQuery | Trois jeux de données : `raw` (tels qu'ils sont arrivés), `curated` (typés et nettoyés), `analytics` (vues, caractéristiques (features), modèle, prédictions) |
| Pipeline par lots | Requête planifiée BigQuery | Un script SQL : chargement, vérification, nettoyage, modélisation, entraînement. S'exécute une fois lors du déploiement, puis toutes les 24 heures |
| Qualité des données | BigQuery | Chaque exécution ajoute le nombre de lignes en échec pour chaque règle à `curated.data_quality` |
| Streaming | Abonnement BigQuery de Pub/Sub | Les événements vont du topic à la table partitionnée `raw.order_events` sans aucun serveur |
| Événements rejetés | Topic de lettres mortes Pub/Sub | Conserve pendant 7 jours les événements qui ne correspondent pas à la table |
| Machine learning | BigQuery ML | Modèle de régression logistique `repeat_customer_model` |
| Contrôle d'accès | IAM et accès aux jeux de données BigQuery | Un compte de service pour le pipeline ; les analystes peuvent uniquement lire `analytics` |
| Dataflow par lots (optionnel) | Dataflow | `enable_dataflow = true` ajoute l'API, un réseau privé et une identité de worker pour un exercice |

**À savoir au préalable :**

- **Les données d'exemple comportent des erreurs volontaires.** Des doublons, des e-mails vides, des quantités impossibles et des clients inconnus sont présents pour que les vérifications les détectent.
- **Laissez quelques minutes à la première exécution.** Le déploiement se termine avant la première exécution de la requête planifiée. Jusque-là, les jeux de données ne contiennent qu'une table vide `order_events`.
- **Le pipeline reconstruit ses tables à chaque exécution.** Les modifications que vous apportez manuellement aux tables dans `curated` ou `analytics` seront écrasées. Enregistrez votre propre travail sous un autre nom.
- **Les règles d'organisation peuvent le bloquer.** Le projet doit autoriser les API BigQuery, BigQuery Data Transfer, BigQuery Storage, Pub/Sub et Cloud Storage, ainsi que l'emplacement choisi. L'activation d'une API peut réussir même si une règle bloque son utilisation.
- **Rien ici ne fonctionne en continu.** Vous payez pour le stockage, les requêtes et l'entraînement du modèle, qui restent minimes pour ce volume de données. Un job Dataflow ne coûte de l'argent que pendant son exécution.

---

## 2. Services Google Cloud et comment les explorer {#2-google-cloud-services--how-to-explore-them}

```bash
export PROJECT="<project_id>"
export LOCATION="us-central1"        # data_location
export ID="<deployment_id>"
export BUCKET="<data_bucket>"
```

### A. Cloud Storage — fichiers d'arrivée {#a-cloud-storage--landing-files}

- **Console :** Cloud Storage → Buckets → la sortie `data_bucket`.
- **CLI :**
  ```bash
  gcloud storage ls -r "gs://$BUCKET/landing/"
  gcloud storage buckets describe "gs://$BUCKET" --format="yaml(location, lifecycle_config)"
  ```

Tout fichier CSV que vous ajoutez à `landing/orders/` ou `landing/customers/` est pris en compte lors de la prochaine exécution.

### B. BigQuery — les trois jeux de données {#b-bigquery--the-three-datasets}

- **Console :** BigQuery → Studio → développez le projet.
- **CLI :**
  ```bash
  bq ls --project_id="$PROJECT"
  bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false \
    "SELECT table_name, rule, failed_rows, total_rows
     FROM cymbal_curated_$ID.data_quality ORDER BY run_ts DESC LIMIT 5"
  ```

| Jeu de données | Objets principaux |
|---|---|
| `cymbal_raw_<id>` | `customers`, `orders`, `products`, `order_events` |
| `cymbal_curated_<id>` | `customers`, `orders` (partitionnée par `order_date`, clusterisée par `channel` et `product_id`), `data_quality` |
| `cymbal_analytics_<id>` | `daily_sales` et `live_order_events` (vues), `customer_features`, `repeat_customer_model`, `repeat_customer_predictions` |

### C. Requête planifiée {#c-scheduled-query}

- **Console :** BigQuery → Scheduled queries → `data-pipeline-<id>`. Ouvrez **Run history** pour consulter chaque exécution et ses messages.
- **CLI :**
  ```bash
  bq ls --transfer_config --transfer_location="$LOCATION" --project_id="$PROJECT"
  ```

### D. Pub/Sub {#d-pubsub}

- **Console :** Pub/Sub → Topics (thèmes) → `data-pipeline-<id>-order-events`.
- **CLI :**
  ```bash
  gcloud pubsub topics publish "data-pipeline-$ID-order-events" --project="$PROJECT" \
    --message='{"event_id":"e1","event_type":"order_placed","event_ts":"2026-12-20T09:30:00Z","customer_id":"C0001","product_id":"P01","quantity":2,"amount":"29.00"}'
  ```

### E. BigQuery ML {#e-bigquery-ml}

```bash
bq query --project_id="$PROJECT" --location="$LOCATION" --use_legacy_sql=false \
  "SELECT * FROM ML.EVALUATE(MODEL cymbal_analytics_$ID.repeat_customer_model)"
```

---

## 3. Comportement {#3-behaviour}

**Ordre d'exécution.** La requête planifiée est un script unique, chaque étape ne commence donc que lorsque la précédente est terminée : chargement des fichiers, enregistrement des résultats de qualité, construction des tables consolidées (curated), construction des vues et des features, entraînement du modèle, écriture des prédictions. Si une étape échoue, les étapes suivantes ne s'exécutent pas et les tables de la dernière exécution réussie restent en place.

**Pourquoi les colonnes brutes sont du texte.** Un fichier contenant une seule valeur erronée arrêterait sinon l'ensemble du chargement. Les valeurs sont converties avec `SAFE_CAST` lors de l'étape de nettoyage, ce qui renvoie `NULL` au lieu d'une erreur.

**Distribution des événements.** Pub/Sub peut livrer un événement plus d'une fois. La vue `live_order_events` conserve une seule ligne pour chaque `event_id`. Interrogez la vue, pas la table brute.

**Qui peut lire quoi.** Le compte de service du pipeline peut lire le bucket et écrire dans les trois datasets. L'agent de service BigQuery Data Transfer exécute la requête planifiée avec ce compte. L'agent de service Pub/Sub ne peut écrire que dans `raw`. Les utilisateurs de `analyst_emails` ne peuvent lire que `analytics` ; ses vues sont autorisées à lire les deux autres datasets en leur nom. Les analystes ont également besoin du rôle **Utilisateur de job BigQuery** (BigQuery Job User) pour exécuter des requêtes, que le module n'attribue pas.

**Absence de fuite dans le modèle.** Les features utilisent les commandes allant jusqu'au 30 septembre 2026, et le label indique si le client a racheté après cette date. Les données d'exemple sont fixes, de sorte que les résultats sont similaires à chaque exécution.

**Destruction.** La suppression du déploiement supprime le bucket, les trois datasets avec l'ensemble de leur contenu (y compris les tables que vous avez ajoutées) et les topics. Les API activées le restent.

---

## 4. Variables de configuration {#4-configuration-variables}

### Groupe 1 — Principal {#group-1--main}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `project_id` | _(requis)_ | Projet dans lequel déployer le pipeline |
| `region` | `us-central1` | Région pour le réseau Dataflow optionnel |
| `data_location` | `us-central1` | Emplacement du bucket et des datasets : une région, `US` ou `EU`. Les stratégies d'organisation refusent souvent `US` et `EU`. **Toute modification entraîne la suppression et la recréation des données** |

### Groupe 2 — Pipeline par lots {#group-2--batch-pipeline}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `pipeline_schedule` | `every 24 hours` | Syntaxe de planification BigQuery, en UTC. L'intervalle minimal est de 5 minutes |
| `train_model` | `true` | Entraîner le modèle et actualiser les prédictions à chaque exécution |
| `nearline_after_days` | `30` | Nombre de jours avant le déplacement des fichiers d'arrivée (landing) vers Nearline |
| `analyst_emails` | `[]` | Utilisateurs autorisés à lire le dataset `analytics` |

### Groupe 3 — Streaming et Dataflow {#group-3--streaming-and-dataflow}

| Variable | Valeur par défaut | Description |
|---|---|---|
| `enable_dataflow` | `false` | Préparer le projet pour l'exercice Dataflow par lots (batch). Ne lance aucun job |
| `event_retention_days` | `90` | Nombre de jours de conservation des événements en streaming. **Réduire cette valeur supprime les événements plus anciens** |
| `subnet_cidr_range` | `10.90.0.0/24` | Plage IP pour les workers Dataflow |

---

## 5. Sorties {#5-outputs}

| Sortie | Description |
|---|---|
| `deployment_id`, `project_id` | Suffixe de déploiement et projet |
| `data_bucket` | Bucket contenant les fichiers d'arrivée et les fichiers du lab Dataflow |
| `raw_dataset`, `curated_dataset`, `analytics_dataset` | Les trois datasets BigQuery |
| `order_events_topic` | Topic vers lequel publier les événements de commande |
| `dead_letter_subscription` | Emplacement où lire les événements rejetés |
| `scheduled_query_name` | Nom de ressource de la requête planifiée |
| `dataflow_worker_service_account`, `dataflow_subnetwork` | Valeurs pour l'exercice Dataflow, ou `not created` |
| `bigquery_console_url` | Page BigQuery pour le projet |

---

## 6. Pièges de configuration {#6-configuration-pitfalls}

| Paramètre | Recommandé | Risque | Ce qui pose problème |
|---|---|---|---|
| `data_location` | défini une fois | Élevé | Le bucket et les datasets sont supprimés et recréés dans le nouvel emplacement |
| `event_retention_days` | `90` | Moyen | Une valeur plus faible supprime les événements plus anciens |
| `pipeline_schedule` | `every 24 hours` | Moyen | Un intervalle très court entraîne de nombreux entraînements du modèle par jour, et l'entraînement est facturé à un tarif supérieur à celui des requêtes. Définissez d'abord `train_model = false` |
| `enable_dataflow` | `false` sauf si nécessaire | Faible | Le réseau et l'identité ne coûtent rien, mais tout job que vous lancez est facturé jusqu'à sa fin |
