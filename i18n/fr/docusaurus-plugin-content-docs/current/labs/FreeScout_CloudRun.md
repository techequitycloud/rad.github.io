---
title: "FreeScout sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer FreeScout sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/FreeScout_CloudRun.md @ ce7fdd13 sha256:5486f6ba6825 -->

# FreeScout sur Cloud Run — Guide de lab {#freescout-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

FreeScout est une plateforme de support technique (help desk) et de boîte aux lettres partagée gratuite et auto-hébergée, conçue sur Laravel (PHP). Elle transforme les boîtes mail partagées en une file d'attente de tickets collaborative comprenant des conversations, des libellés (tags), des réponses enregistrées et une API REST. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **FreeScout on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit FreeScout. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_CloudRun). Ce lab omet délibérément ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, y compris le compte administrateur initial généré automatiquement.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration (y compris les paramètres de mise à l'échelle et de version des tâches de jour 2) se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **FreeScout (Cloud Run)** dans la liste **Platform Modules**. Sélectionnez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, puis examinez les paramètres. Configurez uniquement ce dont vous avez besoin : le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît, puis cliquez sur **Submit** (Soumettre). Si la boîte de dialogue ajoute ensuite une étape de confirmation (comme la vérification d'un projet que vous apportez), terminez-la et cliquez sur **Confirm** (Confirmer). Cela ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL pour **MySQL 8.0** avec ses secrets Secret Manager (le `APP_KEY` Laravel, le `ADMIN_PASS` initial généré et le mot de passe de la base de données), un montage NFS partagé pour les pièces jointes (activé par défaut), un bucket Cloud Storage pour les transferts, compile l'image de conteneur personnalisée légère (`FROM nfrastack/freescout`) et exécute un job unique d'initialisation de la base de données. Elle crée également un job planifié, `<service>-freescout-mail`, qui récupère les nouveaux e-mails et envoie les e-mails en attente toutes les 5 minutes. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~freescout" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service répond. FreeScout ne possède pas de point de terminaison JSON dédié pour la santé : un service sain renvoie la page de connexion (HTTP 200) ou une redirection vers celle-ci sur `GET /` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200 (or 302 to login)
   ```

2. FreeScout génère automatiquement un administrateur initial — il n'y a pas d'étape d'inscription manuelle. Le mot de passe se trouve dans le secret `secret-<tenant><hash>-freescout-admin-password`. Récupérez-le et connectez-vous en tant que `admin@example.com` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~freescout AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec cet e-mail et ce mot de passe. **Modifiez immédiatement le mot de passe dans l'interface** — la valeur générée n'existe que dans Secret Manager et cette modification au niveau de l'application vous attribue un identifiant dont vous êtes propriétaire.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Par défaut, FreeScout utilise `min_instance_count = 0` (mise à l'échelle à zéro ; les démarrages à froid ajoutent plusieurs secondes) et `max_instance_count = 1` — conservez un maximum de 1 à moins que la gestion du stockage partagé et des sessions entre plusieurs instances n'ait été confirmée comme sûre. Lorsque le site est mis à l'échelle à zéro, le job planifié `<service>-freescout-mail` récupère et envoie les e-mails avec un retard maximal d'environ 5 minutes (`scheduler_schedule` ; environ 10 $ par mois à l'intervalle par défaut). Pour recevoir et envoyer les e-mails sans ce délai, configurez `min_instance_count = 1`, `cpu_always_allocated = true` et `scheduler_schedule = ""`.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** (Mettre à jour). Une nouvelle image est construite et le point d'entrée `nfrastack/freescout` exécute `php artisan migrate --force` au prochain démarrage du conteneur, de sorte que les modifications de schéma s'appliquent automatiquement au démarrage.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~freescout"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, the mail job + any scheduled backup jobs
   ```

   **Ne faites jamais pivoter le secret `APP_KEY` après le premier démarrage** — il chiffre les données de session ainsi que les colonnes de base de données chiffrées (informations d'identification de boîtes aux lettres stockées, jetons OAuth). Le faire invaliderait définitivement toutes les données précédemment chiffrées.

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~MYSQL" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. freescoutdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^freescout" --limit=1)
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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé). Vérifiez qu'il est au vert sous Monitoring → Tests de disponibilité, et examinez Alerting → Stratégies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de FreeScout.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage. La sonde de démarrage (startup probe) est de type TCP sur le port du conteneur (délai de 30 s, 20 échecs) et la sonde de vivacité (liveness probe) est de type HTTP `GET /` (délai initial de 300 s). Prévoyez plusieurs minutes lors du premier démarrage pendant l'exécution des migrations.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Échecs de migration au démarrage :** `php artisan migrate --force` s'exécute à chaque démarrage du conteneur (il n'y a pas de job de migration séparé). Une migration échouée apparaît sous la forme d'une boucle de plantage (crash loop) sur la révision la plus récente — consultez les journaux du conteneur ci-dessus pour identifier l'erreur Laravel/PDO.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et accessible. Cloud Run se connecte via l'**adresse IP privée de l'instance sur le port TCP 3306** (`enable_cloudsql_volume = false` par défaut), et non via un socket Unix.
- **Échec du job db-init :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les nouveaux e-mails n'arrivent pas ou les réponses ne sont pas envoyées :** vérifiez que `scheduler_schedule` n'est pas vide, puis examinez les exécutions du job de messagerie :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-freescout-mail" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Disparition des pièces jointes et des transferts :** confirmez que `enable_nfs = true` est utilisé (par défaut). Sans NFS, les fichiers importés ne survivent pas au recyclage du conteneur ou à la mise à l'échelle à zéro.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour lire le journal du build ayant échoué.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités de certains paramètres (notamment la règle critique interdisant de faire pivoter `APP_KEY` après le premier démarrage, et la raison pour laquelle `database_type` doit rester `MYSQL_8_0`).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** / Supprimer). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de suppression). Cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » simplement le déploiement). Cette action supprime tout ce que le module a créé : le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), le stockage NFS partagé, les secrets, le bucket de stockage, le job de messagerie planifié, et exécute l'init de la BD |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; connexion avec le compte administrateur initial et modification du mot de passe |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de version, gestion des secrets/sauvegardes (ne jamais faire pivoter `APP_KEY`), accès à la BD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de migration, de base de données, de job d'init, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (icône de corbeille) retire toutes les ressources du module |
