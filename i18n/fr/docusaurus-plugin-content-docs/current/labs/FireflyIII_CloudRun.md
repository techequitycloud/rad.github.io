---
title: "Firefly III sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Firefly III sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/FireflyIII_CloudRun.md @ ce7fdd13 sha256:a4b3d33b78cb -->

# Firefly III sur Cloud Run — Guide de lab {#firefly-iii-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Firefly III est un gestionnaire de finances personnelles gratuit, open-source et auto-hébergé permettant de suivre ses comptes, transactions, budgets, factures et opérations récurrentes. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Firefly III on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de Firefly III. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter en tant que propriétaire créé par le déploiement.
- Effectuer les opérations de niveau 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour, gérer les secrets et les sauvegardes, et relier le point de terminaison cron.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de niveau 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue des solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Firefly III (Cloud Run)** dans la liste **Modules de la plateforme** (Platform Modules). Choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît, puis cliquez sur **Soumettre** (Submit). Si la boîte de dialogue ajoute ensuite une étape de confirmation (comme la vérification d'un projet que vous apportez), terminez-la et cliquez sur **Confirmer** (Confirm), ce qui ouvre la page d'état du déploiement avec des logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (la variable Laravel `APP_KEY`, `STATIC_CRON_TOKEN`, le mot de passe du propriétaire et le mot de passe de la base de données), un bucket de téléversement Cloud Storage, un volume NFS/Filestore pour les pièces jointes, et exécute deux jobs uniques : `db-init` (création du rôle et de la base de données), puis `firefly-prepare` qui, sur un nouveau site, crée le schéma et le compte propriétaire avant que le site ne soit public. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres indépendants du nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~fireflyiii" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Firefly III expose un point de terminaison `/status` non authentifié qui renvoie 200 une fois l'application démarrée et connectée à PostgreSQL :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/status"   # expect 200
   ```

2. **Connectez-vous en tant que propriétaire.** Le déploiement a créé le compte avec l'adresse e-mail indiquée dans `admin_email` (`admin@example.com` par défaut), et l'inscription publique est fermée. Lisez son mot de passe, puis ouvrez `$SERVICE_URL/login` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~fireflyiii-admin-password" --format="value(name)" | head -1)"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (niveau 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** (Scale) en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (Update) sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait écrasée lors du apply suivant). Définissez `min_instance_count = 1` si vous souhaitez éviter les démarrages à froid (cold starts).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle révision est déployée et l'image migre automatiquement son schéma au démarrage.

4. **Reliez le point de terminaison cron** afin que les transactions récurrentes, les rappels de factures et les budgets automatiques s'exécutent. Lisez le jeton et déclenchez-le manuellement pour vérifier, puis créez un job Cloud Scheduler quotidien (ou utilisez le paramètre `cron_jobs`) :

   ```bash
   CRON_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cron-token" --format="value(name)" --limit=1)
   TOKEN=$(gcloud secrets versions access latest --secret="$CRON_SECRET" --project="$PROJECT")
   curl -s "$SERVICE_URL/api/v1/cron/$TOKEN"
   ```

5. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~fireflyiii"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init + scheduled backup jobs
   ```

6. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. fireflyiiidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^fireflyiii" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Si vous avez activé `uptime_check_config`, confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez les règles d'alerte sous Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Firefly III.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. La sonde de vivacité (liveness probe) est de type TCP sur le port 8080 et offre une généreuse fenêtre de premier démarrage pendant l'exécution des migrations.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé. Sur Cloud Run, la connexion s'établit via TCP en IP privée avec `PGSQL_SSL_MODE = require` — un mode en texte clair / `disable` échouera.
- **`Firefly III was not started: the site has no users yet` :** le job `firefly-prepare` n'a pas créé le propriétaire, et le site refuse de fonctionner sans. Lisez les journaux de ce job, puis redéployez avec **Mettre à jour** (Update).
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les transactions récurrentes ne s'exécutent pas :** vérifiez qu'un job Cloud Scheduler quotidien appelle `/api/v1/cron/<STATIC_CRON_TOKEN>` — Firefly n'effectue aucune planification par lui-même.
- **Les pièces jointes téléversées disparaissent :** vérifiez que `enable_nfs = true` et le volume NFS sont montés sur `/var/lib/fireflyiii` ; sans cela, les fichiers aboutissent sur le disque éphémère.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres (notamment la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Supprimer** / Delete). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge, depuis la même boîte de dialogue **Supprimer**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie simplement le déploiement). Cette action supprime tout ce que le module a créé : le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, le volume NFS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, le bucket de téléversement, le NFS et exécute les jobs `db-init` et `firefly-prepare` |
| 2 — Accéder et vérifier | Manual | `/status` renvoie 200 ; connexion en tant que propriétaire |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de la version, liaison du cron, gestion des secrets/sauvegardes, accès à la BD |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic de la révision, de la base de données, du job d'initialisation, du cron, du NFS et des problèmes IAM |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module |
