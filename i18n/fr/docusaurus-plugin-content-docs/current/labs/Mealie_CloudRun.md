---
title: "Mealie sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Mealie sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Mealie_CloudRun.md @ 2ea88681 sha256:2b2a37ee23c9 -->

# Mealie sur Cloud Run — Guide de lab {#mealie-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mealie_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 30 à 60 minutes

Mealie est un gestionnaire de recettes et planificateur de repas open source et auto-hébergé, doté d'un scraping automatique de recettes par importation d'URL. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Mealie on Cloud Run** sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Mealie. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mealie_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, puis vous connecter avec le mot de passe administrateur généré.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Mealie (Cloud Run)** dans la liste des **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mealie_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec son secret de mot de passe dans Secret Manager, un bucket GCS `data`, et exécute un job unique d'initialisation de la base de données ainsi que le job de configuration `secure-admin`. Les premiers apply prennent généralement **15 à 25 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~mealie" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et qu'il dessert le trafic :

   ```bash
   curl -s "$SERVICE_URL/" -o /dev/null -w '%{http_code} %{size_download}\n'   # expect 200 and >0 bytes
   ```

2. Mealie crée l'administrateur `changeme@example.com` avec un mot de passe connu publiquement. Le job de configuration `secure-admin` remplace ce mot de passe par un mot de passe généré avant que le site ne soit créé ou mis à jour. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `changeme@example.com` avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe et l'e-mail dans Mealie. Créez ensuite une recette (soit en collant une URL pour l'importer automatiquement, soit en l'ajoutant manuellement) pour confirmer le bon fonctionnement de l'écriture en base de données.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — maintenez `max_instance_count` à 1 : chaque conteneur exécute le planificateur de Mealie, de sorte qu'avec plus d'un réplica, ses jobs planifiés pourraient s'exécuter plusieurs fois.

3. **Mettre à jour le tag de version de l'application** via le flux de mise à jour (**Update**) de la plateforme RAD — Mealie publie un véritable tag `latest`, ou épinglez une version explicite (par exemple `v2.1.0`).

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~mealie"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. mealiedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mealie" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journalisation et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs :**

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence, le nombre d'instances et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check) (désactivé par défaut) ; s'il est activé, confirmez qu'il est au vert sous Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs. La sonde de vivacité cible `/api/app/about`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé. Comme Mealie lit des variables `POSTGRES_*` distinctes, vérifiez dans les logs du conteneur quel hôte/port il a résolu.
- **Échec du job d'initialisation :**
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" --project="$PROJECT" --region="$REGION"
  ```
- **Impossible de se connecter avec le mot de passe généré :** c'est le *premier* mot de passe. Un mot de passe choisi dans Mealie n'est jamais modifié par le déploiement, et le secret ne suit pas cette modification. Réinitialisez-le via l'interface de récupération de mot de passe de Mealie.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page des **déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la corbeille (Trash) (**Delete**). La suppression exécute `terraform destroy` et est irréversible. Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer, utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé : le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), des secrets, un bucket GCS, et exécute l'initialisation de la base de données et `secure-admin` |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connectez-vous avec le mot de passe généré et créez une recette |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sauvegardes, accès à la base de données |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de base de données, de job d'initialisation et d'IAM |
| 6 — Supprimer | Automated | La suppression (Trash) supprime toutes les ressources du module |
