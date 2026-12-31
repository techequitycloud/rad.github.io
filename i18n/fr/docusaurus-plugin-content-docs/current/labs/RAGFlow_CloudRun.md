---
title: "RAGFlow sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer RAGFlow sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/RAGFlow_CloudRun.md @ ce7fdd13 sha256:355611d3e5f7 -->

# RAGFlow sur Cloud Run — Guide de lab {#ragflow-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

RAGFlow est une plateforme open source d'intelligence documentaire et de génération augmentée par récupération (RAG). Elle ingère des fichiers PDF, des documents Word, des pages HTML et d'autres formats, les découpe en segments et génère leurs vecteurs, stocke ces vecteurs dans Elasticsearch, et expose une API REST ainsi qu'une interface web pour la gestion de bases de données de connaissances et la recherche d'entreprise. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **RAGFlow on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités produit de RAGFlow. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 : inspecter, dimensionner, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- **Elasticsearch_GKE déployé** et sa sortie `elasticsearch_endpoint` disponible — il s'agit d'un prérequis de déploiement impératif ; le plan est rejeté si `elasticsearch_hosts` est vide lorsque `deploy_application = true`.
- Un **stockage d'objets externe compatible S3** doté d'une clé d'accès. RAGFlow y conserve chaque document importé, à raison d'un compartiment par base de données de connaissances. Le module ne dispose d'aucun stockage intégré pour un nouveau site, le plan est donc rejeté sans `minio_host`, `minio_user` et `minio_password_secret` (le nom d'un secret Secret Manager qui contient le mot de passe de la clé). Écrivez l'adresse sous la forme `https://host` pour tout stockage situé en dehors de votre réseau VPC.
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **RAGFlow (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et `elasticsearch_hosts` (la sortie `elasticsearch_endpoint` de votre déploiement `Elasticsearch_GKE` ; si elle affiche toujours un nom se terminant par `.svc.cluster.local`, mettez à jour `Elasticsearch_GKE` une fois pour qu'elle affiche l'adresse IP interne, dont Cloud Run a besoin), `minio_host`, `minio_user` et `minio_password_secret` (votre stockage d'objets), et examinez les paramètres restants. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un compartiment Cloud Storage `documents` (que RAGFlow n'utilise pas), le câblage NFS/Redis, compile l'image conteneur et exécute deux jobs uniques : `db-init` crée la base de données et `ragflow-first-admin` crée l'administrateur. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ragflow" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à ses dépendances :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/system/version"   # expect 200 (the startup probe's path)
   ```

   RAGFlow charge les modèles d'embedding au premier démarrage ; si vous observez une erreur 502 ou un refus de connexion, attendez quelques minutes que la sonde de vivacité se termine.

2. Ouvrez `$SERVICE_URL` dans un navigateur. L'inscription est fermée et il n'y a pas d'assistant de configuration. Connectez-vous en tant qu'administrateur créé par le job `ragflow-first-admin` avant l'ouverture du site : l'adresse est `admin_email` (`admin@example.com` sauf si vous l'avez défini) et le mot de passe se trouve dans le secret `secret-<prefix>-ragflow-admin-password`, que la sortie `admin_password_secret` nomme :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~ragflow-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   Pour permettre aux utilisateurs de s'inscrire eux-mêmes, définissez `registration_open = true` via **Update**.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Dimensionnez** (scale) le service en modifiant les paramètres du nombre minimal et maximal d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification du service, le dimensionnement constitue donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Notez que `min_instance_count` a pour valeur par défaut `0` avec `cpu_always_allocated = false` (optimisation des coûts pour les démarrages à froid) : le service passe à zéro lorsqu'il est inactif et l'exécuteur de tâches de documents en arrière-plan ne s'exécute que lorsqu'une instance est active. L'ingestion et l'analyse des nouveaux documents importés se font donc à la demande plutôt qu'en continu, tandis que les requêtes et les conversations continuent de fonctionner à la demande. Définissez `cpu_always_allocated = true` et `min_instance_count
   >= 1` pour un traitement d'arrière-plan continu (ce qui évite également le démarrage à froid de 2 à 3 minutes dû au chargement des modèles d'embedding).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~ragflow"
   gcloud storage buckets list --project="$PROJECT"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, ragflow-first-admin and any cron jobs
   ```

5. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. ragflowdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ragflow" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module déploie également un **test de disponibilité** (quand il est activé) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks (Tests de disponibilité), et consultez Alerting → Policies (Alertes → Politiques).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de RAGFlow.

- **Révision non saine / le service refuse de répondre :** inspectez la dernière révision et ses journaux à la recherche d'erreurs au démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé. RAGFlow requiert MySQL 8.0 — vérifiez `database_type = MYSQL_8_0`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="name~ragflow"
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Documents non traités (bloqués dans la file d'attente) :** confirmez que Redis est joignable — sans Redis, les workers de documents de RAGFlow ne démarrent jamais. Un `redis_host` vide utilise le serveur Redis situé sur le serveur NFS. Vérifiez également le stockage d'objets (`minio_host`), et qu'une instance reste active (Tâche 3, étape 2).
- **Erreurs Elasticsearch / échec de l'indexation :** vérifiez que `elasticsearch_hosts` pointe vers le bon point de terminaison Elasticsearch et que l'état du cluster est au vert.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec.
- **Erreurs 403 / de permissions :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les subtilités spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône **Trash** (Corbeille) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : le service Cloud Run, la base de données Cloud SQL (MySQL), les secrets Secret Manager, le bucket Cloud Storage et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le service Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici. Le déploiement **Elasticsearch_GKE** doit également être supprimé séparément.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automatisé | Le module provisionne Cloud Run, Cloud SQL (MySQL), Storage, les secrets, et exécute les jobs de base de données et d'administrateur |
| 2 — Access & verify | Manuel | Le test de santé (health check) réussit ; connectez-vous en tant qu'administrateur |
| 3 — Operate | Manuel | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/le stockage/les jobs, accès à la base de données |
| 4 — Observe | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Troubleshoot | Manuel | Diagnostiquer les problèmes de révision, de base de données, de job d'initialisation, de Redis/Elasticsearch, de build et d'IAM |
| 6 — Tear down | Automatisé | La suppression (Trash) retire toutes les ressources du module |
