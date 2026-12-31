---
title: "Préparation PCDE - Section 3 : Migration de solutions de données"
description: "Préparez-vous à la section 3 de l'examen Professional Cloud Database Engineer (PCDE) — migration de solutions de données — avec les labs pratiques RAD sur Google Cloud."
---

<!-- translated-from: docs/certification/PCDE_Section_3_Exploration_Guide.md @ 2ea88681 sha256:35f07707d32d -->

# Guide de préparation à la certification PCDE : Section 3 — Migration de solutions de données (~23 % de l'examen) {#pcde-certification-preparation-guide-section-3--migrate-data-solutions-23-of-the-exam}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-training/certification/pcde_section3.png" alt="PCDE Certification Preparation Guide: Section 3 — Migrate data solutions (~23% of the exam)" style={{maxWidth: "100%", borderRadius: "8px"}} />

> 📚 **Guide d'examen officiel :** [Certification Professional Cloud Database Engineer](https://cloud.google.com/learn/certification/cloud-database-engineer) — vérifiez toujours la pondération des sections par rapport au guide d'examen Google Cloud actuel.

Ce guide couvre la section 3 de l'examen Professional Cloud Database Engineer (PCDE). Soyez prévenu d'emblée : c'est la section où les modules socles (Foundation) de RAD couvrent le *moins* de terrain. Les modules implémentent le parcours de migration par exportation/importation (avec interruption prolongée) de bout en bout — jobs de sauvegarde/importation `App_CloudRun`/`App_GKE` alimentés par GCS ou Google Drive, pilotés par les scripts `App_Common` — et la réplication en lecture au sein de Google Cloud via `Services_GCP`. Database Migration Service, Datastream, les basculements sans interruption et la réplication inverse relèvent uniquement de la théorie et font l'objet d'importantes listes d'étude « Au-delà des modules ». Déployez les profils **relational-baseline** et **app-dataops** depuis la [carte des labs PCDE](PCDE_Certification_Guide.md) avant de commencer.

---

## 3.1 Concevoir et implémenter la migration et la réplication de données {#31-design-and-implement-data-migration-and-replication}

> ⏱ ~90 min (moitié pratique, moitié lecture) · 💰 faible — un job d'import + staging GCS · ⚙️ Prérequis : profil app-dataops avec `enable_backup_import = true`

**Pourquoi l'examen s'y intéresse** — Les questions de migration sont des questions de budget d'interruption. L'arbre de décision testé à l'examen : **interruption prolongée acceptable** → exportation/importation unique (fichier dump via GCS) ; **interruption quasi nulle** → réplication continue (Database Migration Service pour les transferts homogènes vers Cloud SQL/AlloyDB, Datastream/CDC pour l'hétérogène) avec un court basculement ; **repli requis** → réplication inverse de la nouvelle instance principale vers la source pour pouvoir revenir en arrière en cas d'échec du basculement. Les transferts hétérogènes ajoutent une conversion DDL/DML (traduction de schéma/type/dialecte) en plus. Vous devez choisir l'outil *et* ordonner le basculement : arrêter les écritures → purger le décalage de réplication → changer les chaînes de connexion → vérifier → (éventuellement) répliquer en sens inverse.

**Comment RAD l'implémente** — le parcours avec interruption prolongée est réel et exécutable :

| Étape d'un lift-and-shift | Implémentation dans le module |
|---|---|
| Exportation depuis la source | le script d'export (App_Common) — `pg_dump`/`mysqldump` à versions correspondantes produisant `backup-<timestamp>.tar.gz` ; pour une source externe, vous exécutez vous-même le dump équivalent |
| Mise en staging de l'artefact | Le bucket de sauvegarde GCS provisionné par le module (géré par le cycle de vie via `backup_retention_days`, valeur par défaut `7`) ou Google Drive |
| Importation dans Cloud SQL | `enable_backup_import = true` (valeur par défaut `false`) exécute un job `<service>-backup-import` ponctuel sélectionné par `backup_source` (`gcs`/`gdrive`, valeur par défaut `gcs`), restaurant `backup_file` (valeur par défaut `backup.sql`) avec `backup_format` (`sql,tar,gz,tgz,tar.gz,zip,auto`) via le volume du connecteur Cloud SQL |
| Correctifs post-importation (ajustements DDL/DML) | `enable_custom_sql_scripts` + `custom_sql_scripts_bucket`/`custom_sql_scripts_path` (+ `custom_sql_scripts_use_root` pour le DDL privilégié) exécute les fichiers `.sql` dans l'ordre lexicographique — l'endroit idéal pour appliquer les objets de schéma convertis, recréer les séquences ou corriger les interclassements (collations) |
| Réplication (au sein de GCP) | `create_postgres_read_replica` / `create_mysql_read_replica` dans `Services_GCP` — réplication asynchrone native Cloud SQL, le même mécanisme qu'une migration DMS utilise pour la synchronisation de sa destination, observable de bout en bout |

Ce que les modules ne font **délibérément pas** : se connecter à une source *externe*, exécuter de la capture de données modificatives (CDC) ou orchestrer un basculement. Il n'y a pas de configuration DMS, Datastream ou de réplication de serveur externe nulle part dans les quatre modules.

**Essayez par vous-même**
1. Simulez une base de données source : connectez-vous à l'instance de lab (Auth Proxy + psql comme dans la section 1.3), créez une table avec des lignes et faites-en un dump — ou laissez simplement l'export planifié de la section 2.5 en produire un. Mettez votre propre fichier en staging explicitement :

   ```bash
   pg_dump -h 127.0.0.1 -U postgres -d postgres -f /tmp/source-dump.sql
   gcloud storage cp /tmp/source-dump.sql gs://<backup-bucket>/source-dump.sql
   ```
2. Dans le portail, configurez `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "source-dump.sql"`, `backup_format = "sql"` et faites un apply. Observez le job d'import :

   ```bash
   gcloud run jobs executions list --job=<service>-backup-import --region=us-central1
   gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="<service>-backup-import"' \
     --limit=50 --freshness=1h
   ```
3. Vérifiez que les comptes de lignes correspondent à la source (première validation de l'ingénieur en migration) :

   ```bash
   psql -h 127.0.0.1 -U <app-user> -d <db> -c "SELECT count(*) FROM <your_table>;"
   ```
4. Pour la partie réplication, appliquez ha-production (section 1.2) et observez `cloudsql-<prefix>-postgres-replica` amorcer la réplication et rattraper son retard — `gcloud sql instances describe cloudsql-<prefix>-postgres-replica --format="value(state, replicaConfiguration)"`. Il s'agit du même mécanisme de réplica que DMS pilote lors d'une migration continue.
5. Vous savez que cela a fonctionné lorsque l'exécution de l'import réussit et que les comptes de lignes de la destination sont égaux à ceux de la source.

**Vérifiez vos connaissances**
<details>
<summary>Q1 : Une base de données sur site PostgreSQL 14 de 2 To doit être migrée vers Cloud SQL avec moins de 5 minutes d'interruption. Le modèle de job d'importation de la plateforme est-il approprié ? Quel est le bon modèle ?</summary>

R : Non — un dump/restauration de 2 To prend des heures, entièrement pendant une interruption (le modèle n'est correct que lorsqu'une interruption prolongée est acceptable). Utilisez Database Migration Service : instantané initial suivi d'une réplication CDC continue à partir de la source, laissez le décalage se résorber pendant que la source reste active, puis effectuez un basculement de quelques minutes. Les migrations homogènes vers Cloud SQL avec DMS sont gratuites, ce que l'examen aime mentionner.
</details>

<details>
<summary>Q2 : Après le basculement vers Cloud SQL, l'entreprise exige un chemin de repli pendant deux semaines. Quel est le mécanisme, et que doit-il rester vrai au niveau de la source ?</summary>

R : La réplication inverse : répliquer les modifications de la nouvelle instance principale Cloud SQL vers l'ancienne source (DMS permet de configurer l'ancienne source comme réplica de l'instance migrée pour PostgreSQL/MySQL, ou vous gérez vous-même la réplication logique), afin que l'application puisse être reconfigurée sans perte de données. La source doit rester compatible au niveau du schéma et accessible, et aucune écriture ne doit y être effectuée directement pendant la période de repli, sous peine de voir les deux environnements diverger.
</details>

<details>
<summary>Q3 : Une migration d'Oracle vers PostgreSQL bloque en raison de types de données et de procédures PL/SQL incompatibles. De quel type de travail s'agit-il et quels outils permettent de le résoudre ?</summary>

R : Conversion DDL/DML — les migrations hétérogènes nécessitent une traduction de schéma et de code, et pas seulement un déplacement de données. Outils : espaces de travail de conversion Oracle vers PostgreSQL de DMS (basés sur Ora2Pg), réécriture manuelle des procédures stockées, ainsi que les décisions de correspondance de types (NUMBER → numeric, DATE → timestamp). Dans cette plateforme, le DDL converti serait appliqué via le job de scripts SQL personnalisés ; la conversion en elle-même est toujours un travail d'ingénierie que l'examen s'attend à ce que vous planifiez avant la synchronisation des données.
</details>

**Au-delà des modules** — La plus grande partie de la section 3 se trouve ici ; prévoyez un temps d'étude conséquent :
- **Database Migration Service (DMS)** : profils de connexion, jobs de migration, migrations homogènes (MySQL/PostgreSQL → Cloud SQL/AlloyDB, gratuites) par rapport aux hétérogènes (Oracle/SQL Server → PostgreSQL, espaces de travail de conversion). Dans un projet de test, parcourez `gcloud database-migration connection-profiles create postgresql ...` et `gcloud database-migration migration-jobs create ... --type=CONTINUOUS`, ne serait-ce que jusqu'à l'étape de validation — la phase de *vérification* (`gcloud database-migration migration-jobs verify`) est très appréciée à l'examen.
- **Datastream** pour le CDC vers BigQuery/GCS lorsque la cible est l'analytique plutôt qu'une base de données similaire.
- **Réplication de serveur externe Cloud SQL** (documentation « Réplication à partir d'un serveur externe ») : le modèle antérieur à DMS consistant à faire d'une instance Cloud SQL un réplica d'une source principale externe ; la promotion équivaut au basculement (`gcloud sql instances promote-replica`).
- **Orchestration sans interruption** : pièges des doubles écritures, purge du décalage avant le basculement, changement de chaîne de connexion via Secret Manager (les secrets d'hôtes et gérés par secrets `DB_HOST` de cette plateforme montrent exactement où vous basculeriez la configuration).
- **Outils de validation** : l'outil open source Data Validation Tool (DVT) pour la comparaison de lignes et d'agrégats entre la source et la cible.

**⚠️ Piège d'examen** — « Utilisez le job d'importation / `gcloud sql import sql` pour la migration » est la réponse piège chaque fois que le scénario indique un budget d'interruption en minutes. Inversement, « configurez DMS » est le piège lorsque le scénario indique qu'une interruption le week-end ne pose pas de problème et que la base de données est petite — l'exportation/importation unique est plus simple, moins coûteuse et c'est exactement ce que cette plateforme automatise.
