---
title: "Préparation à la section 1 de l'ADP : préparation et ingestion des données"
description: "Préparez la section 1 de l'examen Associate Data Practitioner (ADP), préparation et ingestion des données, avec des labs RAD pratiques sur Google Cloud."
---

<!-- translated-from: docs/certification/ADP_Section_1_Exploration_Guide.md @ ab01ef0f sha256:fbcef9e558f2 -->

# Guide de préparation à la certification ADP : Section 1 — Préparation et ingestion des données (~30 % de l'examen) {#adp-certification-preparation-guide-section-1--data-preparation-and-ingestion-30-of-the-exam}

> 📚 **Guide d'examen officiel :** [Certification Associate Data Practitioner](https://cloud.google.com/learn/certification/data-practitioner) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 1 de l'examen Associate Data Practitioner (ADP), la plus importante. Déployez d'abord le profil **Data pipeline** depuis la [carte des labs](ADP_Certification_Guide.md). Les commandes utilisent les variables et l'utilitaire `q` que vous avez configurés lors de la tâche 1 du [lab Data Pipeline](https://docs.radmodules.dev/docs/labs/Data_Pipeline).

---

## 1.1 Préparer et traiter les données {#11-prepare-and-process-data}

> ⏱ ~45 min · 💰 très faible · ⚙️ Nécessite : le profil Data pipeline

**Pourquoi l'examen aborde ce sujet** — Vous devez choisir où s'effectue une transformation, juger si les données sont exploitables et sélectionner l'outil le plus simple pour les nettoyer. La décision habituelle : **ELT** lorsque les données arrivent dans BigQuery et que SQL peut faire le travail ; **ETL** lorsque les données doivent être modifiées ou masquées avant d'être stockées ; **ETLT** lorsqu'une modification légère est nécessaire d'abord et que la modélisation plus lourde se fait dans l'entrepôt de données.

**Comment RAD l'implémente** — La requête planifiée est un pipeline ELT dans un seul script SQL :

| Étape | Ce qu'elle fait | Pourquoi |
|---|---|---|
| Charger | `LOAD DATA` copie les fichiers dans `cymbal_raw_<id>` avec toutes les colonnes des clients et des commandes au format texte | Une seule valeur erronée ne peut pas bloquer le chargement |
| Vérifier | Compte les lignes qui enfreignent chaque règle et ajoute le résultat à `data_quality` | Vous pouvez voir l'évolution de la qualité d'une exécution à l'autre |
| Nettoyer | `SAFE_CAST` convertit les types, `QUALIFY ROW_NUMBER()` conserve une seule ligne par clé et `WHERE` supprime les lignes inutilisables | Le résultat est `cymbal_curated_<id>` |

Chaque règle de `data_quality` possède une dimension, telle que l'exhaustivité, l'unicité ou la validité. Les fichiers d'exemple contiennent volontairement environ 2 % de lignes erronées.

**Essayez par vous-même**

1. Lisez les derniers résultats de qualité :

```bash
q "SELECT table_name, rule, dimension, failed_rows, total_rows
   FROM $CURATED.data_quality ORDER BY run_ts DESC, rule LIMIT 5"
```

2. Dans **BigQuery > Scheduled queries**, ouvrez la requête et trouvez la règle qui a échoué le plus souvent. Rédigez une requête sur la table brute qui liste ces lignes.
3. Comparez les nombres de lignes brutes et nettoyées et expliquez la différence par rapport aux résultats de qualité.
4. Vous savez que cela a fonctionné lorsque vous pouvez justifier chaque ligne manquante : 25 doublons et 20 quantités inutilisables.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une entreprise doit supprimer les numéros de carte d'un fichier avant qu'il ne soit stocké dans BigQuery. ETL ou ELT ?</summary>

Réponse : ETL. Avec l'ELT, les numéros de carte bruts seraient d'abord stockés puis supprimés ultérieurement, ce qui enfreint l'exigence. Transformez à la volée, par exemple avec Dataflow et Sensitive Data Protection, et ne chargez que le résultat masqué.
</details>

<details>
<summary>Q2 : Un analyste constate que 3 % des commandes font référence à des clients qui n'existent pas. De quelle dimension de qualité s'agit-il, et le pipeline doit-il supprimer ces lignes ?</summary>

Réponse : La cohérence entre les tables, également appelée intégrité référentielle. Ne les supprimez pas sans poser de questions : les commandes peuvent être réelles et le fichier client en retard. Mesurez le problème, signalez-le et laissez l'entreprise décider.
</details>

**Au-delà des modules** — Étudiez la manière de choisir un outil de transfert. **Storage Transfer Service** déplace des données en ligne depuis d'autres clouds, un stockage sur site ou entre des buckets, de manière ponctuelle ou planifiée. **Transfer Appliance** est un appareil que Google vous envoie pour des volumes qui prendraient trop de temps sur votre réseau. `gcloud storage` suffit pour les petites copies. Étudiez également **Cloud Data Fusion** (pipelines visuels avec connecteurs, nécessitant peu de code) et Dataflow comme outils de nettoyage.

**⚠️ Piège d'examen** — Calculez le temps de transfert avant de faire votre choix. 100 To sur une liaison à 1 Gbit/s prennent environ dix jours à pleine vitesse, et davantage en pratique. Si le scénario vous accorde un week-end, les options en ligne sont incorrectes.

---

## 1.2 Extraire et charger des données dans les systèmes de stockage Google Cloud appropriés {#12-extract-and-load-data-into-appropriate-google-cloud-storage-systems}

> ⏱ ~60 min · 💰 très faible ; quelques minutes d'un worker Dataflow si vous exécutez le job · ⚙️ Nécessite : le profil Data pipeline, avec `enable_dataflow = true` pour l'étape 3

**Pourquoi l'examen aborde ce sujet** — Les questions décrivent une source, un format et un modèle d'accès, et demandent le système de stockage et l'outil de chargement correspondants. Connaissez les formats : CSV n'a pas de types ; JSON peut être imbriqué ; **Avro** stocke les lignes avec un schéma et convient au chargement ; **Parquet** stocke les colonnes et convient à l'analytique.

**Comment RAD l'implémente**

| Choix | Dans le module |
|---|---|
| Fichiers structurés | Clients et commandes au format CSV |
| Fichiers semi-structurés | Produits au format JSON délimité par des retours à la ligne (newline-delimited), avec des champs imbriqués et répétés |
| Stockage d'objets | Un bucket, `landing/` pour les fichiers source et `temp/` pour les fichiers de travail |
| Entrepôt de données | Trois datasets BigQuery |
| Emplacement | `data_location` définit un emplacement unique pour le bucket et les datasets, car les chargements BigQuery nécessitent des emplacements compatibles |
| Extraction avec Dataflow | Un modèle fourni par Google lit un fichier texte, applique une petite fonction JavaScript et écrit une table |

**Essayez par vous-même**

1. Examinez les données de produits imbriquées, puis aplatissez-les :

```bash
bq show --schema --format=prettyjson "$PROJECT:$RAW.products"
```

2. Chargez votre propre petit fichier CSV avec `bq load`, comme dans la tâche 3 du lab.
3. Exécutez le job Dataflow par lots (batch) de la tâche 4 du lab. Suivez le graphe du job jusqu'à sa fin.
4. Vous savez que cela a fonctionné lorsque `store_visits` existe dans le dataset brut avec 400 lignes.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Associez chaque stockage à son cas d'usage : (a) 10 ans de ventes pour une analyse SQL, (b) des photos de produits, (c) un système de commandes avec des transactions dans une seule région, (d) des millions de lectures de capteurs par seconde indexées par clé, (e) un grand livre (ledger) mondial nécessitant une forte cohérence.</summary>

R : (a) BigQuery, (b) Cloud Storage, (c) Cloud SQL, (d) Bigtable, (e) Spanner. Firestore convient aux documents pour les applications mobiles et web.
</details>

<details>
<summary>Q2 : Le service marketing souhaite récupérer les données Google Ads dans BigQuery chaque matin sans coder. Quel outil utiliser ?</summary>

R : BigQuery Data Transfer Service, qui propose des connecteurs gérés pour Google Ads et d'autres sources. Dataflow fonctionnerait, mais impliquerait de concevoir et d'exécuter un pipeline qu'un connecteur géré fournit déjà.
</details>

**Au-delà des modules** — Étudiez **Database Migration Service** pour migrer MySQL, PostgreSQL et d'autres bases de données avec un minimum d'interruption, les connecteurs BigQuery Data Transfer Service, ainsi que les bibliothèques clientes. Apprenez les types d'emplacement : **regional** est le plus économique et le plus proche du calcul, **dual-regional** conserve des copies dans deux régions de votre choix, **multi-regional** répartit les données sur une large zone, et **zonal** sert des charges de travail nécessitant une très faible latence.

**⚠️ Piège d'examen** — BigQuery et un bucket situés dans des régions différentes. Un chargement peut échouer car le dataset se trouve dans une région et le bucket dans une autre. L'emplacement d'un dataset ne peut plus être modifié après sa création.
