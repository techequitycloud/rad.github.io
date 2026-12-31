---
title: "Flowise on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Flowise sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Flowise_CloudRun.md @ ce7fdd13 sha256:f5c6db272cbe -->

# Flowise on Cloud Run — Guide de lab {#flowise-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Flowise_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Flowise est un constructeur de flux de travail IA visuel open source qui permet aux utilisateurs d'assembler des pipelines IA LangChain et LlamaIndex via une interface de type glisser-déposer. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Flowise on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au jour le jour, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Flowise. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Flowise_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Flowise (Cloud Run)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Flowise_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un bucket de téléchargements GCS, compile l'image conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~flowise" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données :

   ```bash
   curl -s "$SERVICE_URL/api/v1/ping"   # expect {"pong":true}
   ```

2. Récupérez le mot de passe administrateur dans Secret Manager et connectez-vous sur `${SERVICE_URL}` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~flowise AND name~password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Connectez-vous avec l'e-mail `admin@example.com` (le paramètre `admin_email`) et ce mot de passe. Le module a créé ce compte avant que le site ne soit public.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page de détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~flowise"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. flowisedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^flowise" --limit=1)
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

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Flowise.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Trash** / **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le bucket de téléchargements GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL, le bucket GCS, les secrets et exécute l'initialisation de la BDD |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; récupération du mot de passe administrateur et connexion |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès BDD |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de révision, de base de données, de job d'init, de build et d'IAM |
| 6 — Supprimer | Automated | La suppression (Trash) retire toutes les ressources du module |
