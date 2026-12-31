---
title: "OpenSourcePOS sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Open Source POS sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenSourcePOS_CloudRun.md @ ce7fdd13 sha256:15765fb88b16 -->

# OpenSourcePOS sur Cloud Run — Guide de lab {#opensourcepos-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenSourcePOS_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

Open Source Point of Sale (OSPOS) est une solution de point de vente (POS) pour le commerce de détail, gratuite, open source et basée sur le Web — gestion des ventes, des articles, des clients, des fournisseurs, des reçus et des rapports. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **OpenSourcePOS on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit OpenSourcePOS. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenSourcePOS_CloudRun) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, et confirmer que le schéma est chargé dans Cloud SQL.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets, les téléversements (uploads) et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **OpenSourcePOS (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenSourcePOS_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) avec son mot de passe dans Secret Manager, un bucket Cloud Storage `storage` (monté sur `/app/public/uploads` pour les images d'articles et le logo de l'entreprise) et
   un bucket générique `data`, construit l'image de conteneur personnalisée (enrobant
   `jekkos/opensourcepos:3.4.1`) et exécute la chaîne d'initialisation :
   `db-init` (crée la base de données, l'utilisateur et les privilèges), suivie de `schema-load`
   (charge le schéma inclus dans l'image OpenSourcePOS). Le
   job de configuration `secure-admin` remplace ensuite le mot de passe administrateur connu publiquement avant que le site ne soit créé. La création de Cloud SQL et le build de l'image dominent un premier déploiement.

3. Une fois l'opération terminée, découvrez les ressources avec des filtres agnostiques quant au nom (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ospos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder & vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service répond à la racine du document, ce que vérifient les deux sondes de santé :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

2. Confirmez que le conteneur a démarré sur Cloud SQL plutôt que sur une solution de repli. Le wrapper journalise sa cible de connexion à chaque démarrage :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --limit=200 | grep "\[startup\]"
   ```

   Attendez-vous à `OpenSourcePOS pointed at <private-ip>:3306/<db-name> as <db-user>`.

3. Confirmez que le schéma est chargé. Le journal du job `schema-load` se termine par
   `Schema loaded: N tables in <db-name>` lors du premier déploiement, ou par
   `Schema already present ... -- nothing to do` lors des apply ultérieurs :

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~schema-load"
   ```

4. Lisez le mot de passe administrateur. Le schéma fourni crée l'utilisateur `admin`
   avec un mot de passe connu publiquement ; `secure-admin` le remplace par un mot de passe généré. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe.

5. Téléversez un logo d'entreprise ou une image d'article, puis confirmez qu'elle a bien atterri dans le bucket `storage` (et qu'elle survit donc à un redémarrage) :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --format="value(name)" --filter="name~storage" --limit=1)
   gcloud storage ls -r "gs://$BUCKET/"
   ```

---

## Tâche 3 — Exploiter & maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Pour une caisse enregistreuse en service quotidien, définissez
   `min_instance_count = 1` afin qu'aucune vente ne subisse de démarrage à froid (cold start). Exécuter plus d'une instance est sans danger : les sessions sont stockées dans MySQL.

3. **Mettre à jour la version de l'application** en modifiant `application_version` pour
   un autre tag de version exact de `jekkos/opensourcepos` et en l'appliquant via
   **Update** ; une nouvelle image est construite et une nouvelle révision est déployée. N'utilisez jamais `latest`. Notez que `schema-load` charge uniquement le schéma dans une base de données vide — il ne migre pas une base de données existante d'une version à une autre.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init + scheduled backup jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # User and database are tenant-prefixed — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ospos" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le test de disponibilité (uptime check) est **désactivé** par défaut ; activez-le avec `uptime_check_config` si vous le souhaitez, puis vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

---

## Tâche 5 — Dépanner & déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'OpenSourcePOS.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. Les deux sondes `GET /` ; la sonde de démarrage (startup probe) autorise 20 échecs sur une période de 15 secondes.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Le conteneur se ferme avec `FATAL: DB_... is empty or unset` :** le wrapper refuse de démarrer lorsqu'une variable de base de données est vide, car OpenSourcePOS utiliserait autrement silencieusement les identifiants `localhost` intégrés à l'image. Vérifiez que `db_host_env_var_name` est toujours `DB_IP` et que le secret du mot de passe de la base de données existe.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que `db-init` s'est terminé avant `schema-load`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-schema-load" \
    --project="$PROJECT" --region="$REGION"
  ```
  `schema-load` échoue explicitement si le chargement indique un succès mais que la base de données ne contient toujours aucune table.
- **Les images téléversées disparaissent après un redémarrage :** `enable_gcs_storage_volume` a été désactivé, de sorte que les téléversements ont été envoyés sur le disque éphémère du conteneur.
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build ayant échoué, et vérifiez que `application_version` nomme un tag qui existe sur `jekkos/opensourcepos`.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS (y compris les images téléversées) et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), les buckets `storage` et `data`, et exécute la chaîne d'init `db-init` → `schema-load` → `secure-admin` |
| 2 — Accéder & vérifier | Manual | La ligne de journal `[startup]` nomme Cloud SQL ; schéma chargé ; connexion en tant que `admin` avec le mot de passe généré ; le téléversement atterrit dans le bucket `storage` |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle (min 1 pour une caisse), mettre à jour la version, gérer les secrets/sau sauvegardes, accès à la BD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring ; activer éventuellement le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer la révision, le refus de variable vide, la base de données, le job d'init, les problèmes de téléversement et de build |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
