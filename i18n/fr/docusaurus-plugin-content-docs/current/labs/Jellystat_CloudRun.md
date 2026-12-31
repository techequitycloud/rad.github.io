---
title: "Jellystat sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Jellystat sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Jellystat_CloudRun.md @ ce7fdd13 sha256:7e0337bbd10c -->

# Jellystat sur Cloud Run — Guide de lab {#jellystat-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 75 minutes

Jellystat est un tableau de bord open source de statistiques et d'analytique pour les serveurs multimédias Jellyfin. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Jellystat sur Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Jellystat. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_CloudRun) — ce lab omet délibérément ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- (Facultatif, pour l'étape d'association de la tâche 2) Un serveur **Jellyfin** en cours d'exécution — déployez-en un au préalable avec le module **Jellyfin (Cloud Run)** ou **Jellyfin (GKE)** si vous n'en avez pas déjà un.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Jellystat (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (l'image préconstruite officielle `cyfershepard/jellystat` — aucune étape de build), une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`JWT_SECRET`, le mot de passe de configuration et le mot de passe de la base de données), et exécute un job d'initialisation de base de données à exécution unique. Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~jellystat" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. Jellystat expose un point de terminaison public non authentifié qui ne répond que lorsque le serveur est opérationnel :

   ```bash
   curl -s "$SERVICE_URL/auth/isConfigured"   # expect 200 with a JSON body
   ```

2. Lisez le mot de passe de configuration (le nom du secret correspond également à la sortie de déploiement `setup_password_secret`) :

   ```bash
   SETUP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellystat AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$SETUP_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur. Lorsque le navigateur le demande, saisissez le nom d'utilisateur `setup` et ce mot de passe. Créez ensuite le compte d'administrateur initial.

3. **Associer un serveur Jellyfin (manuel, ne peut pas être automatisé).** Après la connexion :
   - Dans le tableau de bord de votre propre serveur Jellyfin (Dashboard → API Keys), générez une nouvelle clé d'API pour Jellystat.
   - Dans les paramètres de Jellystat, saisissez l'URL de votre serveur Jellyfin et collez cette clé d'API. Le navigateur ne demande plus le mot de passe de configuration après cela.
   - Confirmez que Jellystat commence à afficher les données de bibliothèque/utilisateur récupérées depuis Jellyfin.
   Il n'y a pas de variable d'environnement ou de paramètre Terraform pour cette association — tout est piloté par l'interface utilisateur par conception de l'application amont.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour le tag de version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle révision est déployée en pointant vers l'image `cyfershepard/jellystat:<tag>` mise à jour.

4. **Gérer les secrets :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~jellystat"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init job
   ```

5. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. jellystatdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^jellystat" --limit=1)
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

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsque `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; s'il est activé, vérifiez qu'il est au vert sous Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Jellystat.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité cible `/auth/isConfigured`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé avec succès. Si les logs de Jellystat indiquent qu'il ne peut pas joindre Postgres, vérifiez à nouveau que la révision déployée possède bien `POSTGRES_IP`/`POSTGRES_USER`/`POSTGRES_DATABASE`/`POSTGRES_PASSWORD` définis (et pas seulement les noms génériques `DB_*`) — `gcloud run revisions describe <revision> --format=json` affiche la liste complète des variables d'environnement injectées.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Jellystat n'affiche aucune donnée alors que le service est sain :** cela est presque toujours dû à l'étape d'association Jellyfin (tâche 2, étape 3) qui n'a pas encore été effectuée — elle n'est pas automatisée par ce module.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets et exécute l'init de la BDD |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; saisissez le mot de passe de configuration ; créez le compte admin ; associez un serveur Jellyfin |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets, accès BDD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de base de données, de job d'init et d'IAM |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
