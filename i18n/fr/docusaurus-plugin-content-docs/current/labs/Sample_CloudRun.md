---
title: "Sample on Cloud Run — Guide de lab"
description: "Lab pratique : déployez Sample sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---
<!-- translated-from: docs/labs/Sample_CloudRun.md @ 2ea88681 sha256:e98564f2c5e6 -->

# Sample on Cloud Run — Guide de lab {#sample-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Sample_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Le module Sample est l'implémentation de référence pour cette plateforme — une application Flask minimale (Python 3.11, PostgreSQL 15, Redis facultatif, NFS facultatif) qui met en œuvre l'ensemble des fonctionnalités du socle App_CloudRun. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Sample on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur l'application Sample elle-même. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Sample_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** [Get verification code], exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** [Verify]) et d'attribuer le rôle de **propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — est modifié ensuite à l'aide de **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Sample (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules) pour lancer la configuration, choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment ?* ; le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres.
   Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Sample_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un partage NFS et un bucket GCS facultatifs, construit l'image de conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~sample" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données :

   ```bash
   curl -s "$SERVICE_URL/healthz"   # expect {"status":"healthy"}
   ```

2. Vérifiez la connectivité de bout en bout avec la base de données via l'endpoint de diagnostic :

   ```bash
   curl -s "$SERVICE_URL/db"   # expect the PostgreSQL version string
   ```

3. Confirmez que la route racine est accessible (elle incrémente un compteur de visiteurs dans PostgreSQL) :

   ```bash
   curl -s "$SERVICE_URL/"
   ```

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses réplicas** (chaque déploiement crée un réplica immuable ; le trafic bascule vers le réplica sain le plus récent) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres de nombre d'instances min/max et en cliquant sur **Mettre à jour** (**Update**) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (**Update**) sur la page des détails du déploiement ; une nouvelle image est construite et un nouveau réplica est déployé.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~sample"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init + scheduled backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. cloudrunappdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^cloudrunapp" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alertes → Politiques (Alerting → Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Sample.

- **Réplica non sain / le service ne répond pas :** inspectez le dernier réplica et ses journaux à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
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
- **Échec de la sonde de santé (`/healthz` inaccessible) :** vérifiez `container_port = 8080` et `execution_environment = gen2` (requis lorsque NFS est activé).
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités propres à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Trash** / **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**, depuis la même boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets et exécute l'initialisation de la BDD |
| 2 — Accéder et vérifier | Manuel | La vérification de santé réussit ; la base de données et les endpoints racine répondent |
| 3 — Exploiter | Manuel | Inspection des réplicas, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, accès à la BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de réplica, de base de données, de job d'initialisation, de sonde, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Corbeille) supprime toutes les ressources du module |
