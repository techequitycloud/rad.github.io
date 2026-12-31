---
title: "OpenProject on Cloud Run — Guide de lab"
description: "Lab pratique : déployer OpenProject sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenProject_CloudRun.md @ ce7fdd13 sha256:e0ae84f02948 -->

# OpenProject on Cloud Run — Guide de lab {#openproject-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenProject_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

OpenProject est une suite open-source de gestion de projets et de collaboration — lots
de travaux (work packages), chronologies de type Gantt, tableaux agiles, wikis, suivi
du temps et budgets. Ce lab vous guide à travers l'intégralité du cycle de vie
opérationnel du module **OpenProject on Cloud Run** sur Google Cloud : le déployer,
l'accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les
problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme
Google Cloud**, et non sur les fonctionnalités produit d'OpenProject. Pour obtenir
la liste complète des services provisionnés et chaque paramètre de configuration
(organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenProject_CloudRun) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, y compris le changement de mot de passe lors de la première connexion.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **OpenProject (Cloud Run)** dans la liste des **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez
   les entrées. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenProject_CloudRun)
   documente chaque entrée par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL
   (PostgreSQL 15) avec ses secrets Secret Manager (`SECRET_KEY_BASE` et le mot de passe
   de la base de données), un dossier réseau partagé (NFS) pour le stockage des
   pièces jointes, compile l'image de conteneur et exécute les deux jobs d'initialisation
   — `db-init` (rôle + base de données), puis `db-migrate` (`rake db:migrate db:seed`, qui
   construit le schéma et peuple l'administrateur par défaut). Les premiers déploiements
   prennent environ **25 à 40 minutes** (la création de Cloud SQL et le remplissage
   de la migration dominent).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~openproject" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. OpenProject expose un point de terminaison de santé (health endpoint) qui ne répond que lorsque Rails est entièrement initialisé et que PostgreSQL est joignable (interrogez-le sur l'URL du service afin que l'en-tête `Host` soit accepté par l'autorisation d'hôte de Rails) :

   ```bash
   curl -s "$SERVICE_URL/health_checks/default"   # expect "PASSED" / HTTP 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Connectez-vous en tant que **`admin`** avec le mot de passe généré par le déploiement (`gcloud secrets versions access latest --secret=<admin_password_secret>` ; le nom du secret se trouve dans les sorties du déploiement) — OpenProject vous force immédiatement à définir un nouveau mot de passe administrateur. Définissez-en un robuste et stockez-le dans votre gestionnaire de mots de passe. Ensuite, créez votre premier projet et confirmez que les lots de travaux, le wiki et les pièces jointes fonctionnent (les pièces jointes sont écrites sur le montage NFS).

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply). Notez qu'OpenProject conserve `cpu_always_allocated = true` et `min_instance_count = 1`
   par défaut afin que le worker d'arrière-plan, qui exécute également le planning, continue de s'exécuter entre les requêtes.

3. **Mettre à jour la version de l'application** en modifiant l'entrée de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite, le job `db-migrate` exécute les nouvelles migrations et une nouvelle révision est déployée. OpenProject ne publie aucun tag `latest` ; `latest` signifie ici la version testée `16.6.10`. Pour effectuer une mise à niveau, définissez le tag exact de la version plus récente.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~openproject"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, db-migrate, backup jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. openprojectdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^openproject" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'OpenProject.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs au démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité (liveness probe) est en mode **TCP** (écoute du port Puma) — une sonde HTTP échouerait en raison de l'autorisation d'hôte de Rails, ne la passez donc pas en HTTP.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **"You have N pending migrations" dans les journaux :** le job `db-migrate` ne s'est pas terminé. Listez ses exécutions et lisez les journaux de celle qui a échoué — le job de migration effectue une auto-vérification, de sorte qu'un échec réel fait échouer l'apply de manière visible plutôt que de livrer une base de données vide.
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-migrate" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Erreurs de connexion à la base de données (`connection refused` / `SSL required`) :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et — étant donné que Cloud Run se connecte via **TCP IP privée avec `sslmode=require`** — que `enable_cloudsql_volume` est laissé à sa valeur par défaut `false` (l'activation du socket rompt le DSN de l'URL Rails).
- **Les pièces jointes disparaissent après un redéploiement :** confirmez `enable_nfs = true` et que l'instance Filestore est saine — sans NFS, les pièces jointes atterrissent sur le disque éphémère.
- **Échec de la compilation de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques (y compris la règle critique de ne jamais faire pivoter `SECRET_KEY_BASE` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, l'instance Filestore et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, Filestore et exécute `db-init` + `db-migrate` |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connectez-vous en tant que `admin` avec le mot de passe généré et définissez-en un nouveau |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sauvegardes, accès à la BD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de migration, de base de données, de NFS, de build et d'IAM |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
