---
title: "Nextcloud sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Nextcloud sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Nextcloud_CloudRun.md @ ce7fdd13 sha256:9676a6b31eca -->

# Nextcloud sur Cloud Run — Guide de lab {#nextcloud-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Nextcloud est une plateforme open source d'hébergement de fichiers, de synchronisation et de collaboration. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Nextcloud sur Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Nextcloud. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de type Day-2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le partage NFS Filestore, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches Day-2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Nextcloud (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un partage NFS Filestore pour les données de fichiers des utilisateurs, un point de terminaison Redis facultatif, construit l'image de conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine). Notez également que Nextcloud exécute `occ maintenance:install` de manière synchrone dès le tout premier démarrage du conteneur — la sonde de vivacité (liveness probe) laisse jusqu'à 10 minutes pour que cela se termine avant qu'le trafic ne soit acheminé.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~nextcloud" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et que Nextcloud est installé :

   ```bash
   curl -s "$SERVICE_URL/status.php"   # expect {"installed":true,"maintenance":false,...}
   ```

   Si `"installed": false`, Nextcloud effectue toujours sa configuration de premier démarrage — attendez 60 secondes et réessayez.

2. Récupérez le mot de passe administrateur dans Secret Manager et connectez-vous sur `${SERVICE_URL}` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~nextcloud AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le nom d'utilisateur administrateur est par défaut `admin` (configurable via `nextcloud_admin_user` au moment du déploiement). La documentation produit propre à Nextcloud couvre Fichiers, Agenda, Contacts et l'API OCS.

---

## Tâche 3 — Exploiter et maintenir en service (Day-2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Notez que Nextcloud nécessite Redis et NFS lorsque `max_instance_count > 1` afin d'éviter les erreurs de verrouillage de fichiers entre instances simultanées.

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update**. Nextcloud progresse d'une version majeure à la fois et ne peut pas revenir en arrière, et les visiteurs voient une page de maintenance entre-temps. Effectuez d'abord une sauvegarde ; consultez la section *Upgrading Nextcloud* dans le [guide du module](https://docs.radmodules.dev/docs/modules/Nextcloud_CloudRun).

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~nextcloud"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, nextcloud-upgrade, nextcloud-cron + scheduled backup jobs
   # nextcloud-cron runs Nextcloud's background jobs (cron.php) every 15 minutes (scheduler_schedule)
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~nextcloud-cron"
   ```

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. nextclouddemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^nextcloud" --limit=1)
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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Nextcloud.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Délai d'attente au premier démarrage / `occ maintenance:install` toujours en cours :** la sonde de vivacité (liveness probe) permet d'attendre jusqu'à 10 minutes ; consultez les journaux de révision pour suivre la progression. Si l'instance Cloud SQL vient d'être créée, la première installation peut prendre plusieurs minutes sur une instance froide — attendez et réessayez plutôt de l'appliquer immédiatement via **Update**.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et a été injecté, et que le job d'initialisation de la base de données s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Erreurs HTTP 503 "File is locked" :** cela se produit lorsque plusieurs instances partagent des écritures sans backend de verrouillage Redis. Confirmez `enable_redis = true` et que l'hôte Redis est joignable.
- **Erreur "Access through untrusted domain" :** le nom d'hôte utilisé pour accéder à Nextcloud ne figure pas dans `NEXTCLOUD_TRUSTED_DOMAINS`. Ajoutez-le à `application_domains` et appliquez la modification via **Update**.
- **Échec de la construction de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, le partage NFS Filestore, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), NFS Filestore, les secrets, et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manual | Le test de santé sur `/status.php` réussit ; connexion avec les identifiants administrateur de Secret Manager |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de version, gestion des secrets/sau sauvegardes, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des révisions, du premier démarrage, de la base de données, du verrouillage de fichiers, du job d'init, du build et des problèmes IAM |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
