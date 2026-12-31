---
title: "InvoiceNinja sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer InvoiceNinja sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/InvoiceNinja_CloudRun.md @ ce7fdd13 sha256:dc5d5e798d50 -->

# InvoiceNinja sur Cloud Run — Guide de lab {#invoiceninja-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Invoice Ninja est une plateforme de facturation et de gestion open-source pour gérer les clients,
créer des factures, suivre les dépenses et accepter les paiements. Ce lab vous guide
à travers tout le cycle de vie opérationnel du module **Invoice Ninja sur Cloud Run**
sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer,
diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Invoice Ninja. Pour obtenir la liste complète des services provisionnés
et l'ensemble des paramètres de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_CloudRun) —
ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service
  partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 (day-2) — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Invoice Ninja (Cloud Run)** dans la liste des **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0)
   avec ses secrets Secret Manager, un bucket GCS pour le stockage des documents (monté via
   GCS Fuse), un job Cloud Scheduler pour les factures récurrentes et les rappels, compile l'image
   de conteneur et exécute trois jobs d'initialisation uniques dans l'ordre : `db-init`,
   `artisan-migrate` (le schéma) et `admin-create` (l'administrateur). Les premiers déploiements prennent environ
   **20 à 35 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les
   commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~invoiceninja" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est opérationnel et répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL"
   # expect 200 or 302 (redirect to the login page)
   ```

2. **Connectez-vous.** Ouvrez `$SERVICE_URL` dans un navigateur. Il n'y a pas d'assistant de configuration ni d'inscription ouverte :
   le job `admin-create` crée l'administrateur pendant le déploiement. L'e-mail est le
   paramètre `invoiceninja_admin_email` (par défaut `admin@example.com`) ; le mot de passe se trouve dans le secret
   `secret-<tenant><hash>-invoiceninja-admin-password` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~invoiceninja-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   > Remarque : Le module crée également la clé de chiffrement de l'application (`APP_KEY`), un secret
   > se terminant par `-update-secret`, et un secret se terminant par `-webcron-secret`, la clé que Cloud
   > Scheduler utilise pour exécuter les tâches planifiées (Tâche 3). Vous pouvez inspecter le `APP_KEY` si nécessaire :
   >
   > ```bash
   > APP_KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
   >   --filter="name~invoiceninja-app-key" --format="value(name)" --limit=1)
   > gcloud secrets versions access latest --secret="$APP_KEY_SECRET" --project="$PROJECT"
   > ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses réplicas** (chaque déploiement crée un réplica
   immuable ; le trafic bascule vers le réplica sain le plus récent) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une
   édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et un nouveau réplica est déployé.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~invoiceninja"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, artisan-migrate, admin-create
   ```

5. **Vérifiez les tâches planifiées.** Cloud Scheduler appelle l'adresse `/webcron` d'Invoice Ninja chaque
   minute. L'appel réveille le site et exécute les factures récurrentes, les rappels, les paiements automatiques
   et les avis de retard échus, même lorsque personne n'utilise le site :

   ```bash
   gcloud scheduler jobs describe "${SERVICE}-webcron" --project="$PROJECT" \
     --location="$REGION" --format="value(schedule,state,lastAttemptTime)"
   ```

   Modifiez la fréquence avec `scheduler_schedule` ; une valeur vide supprime le job. Conservez chaque minute :
   Invoice Ninja ne lance que ce qui est échu dans la minute courante.

6. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. invoiceninjademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^invoiceninja" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^invoiceninja" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de logs (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du processeur et de la mémoire. Un **test de disponibilité** (uptime check) n'existe que si vous l'activez
   (`uptime_check_config`, désactivé par défaut) ; vérifiez ensuite qu'il est au vert sous Monitoring →
   Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit
de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Invoice Ninja.

- **Réplica non sain / le service ne répond pas :** inspectez le dernier réplica et ses
  logs pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité est une vérification de port TCP sur le port 80 ; si nginx n'a pas démarré, le réplica
  reste non sain.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret
  du mot de passe de la base de données existe et que les trois jobs d'initialisation se sont terminés
  avec succès.
- **Échec d'un job d'initialisation :** listez les exécutions et lisez les logs du job en échec :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-artisan-migrate" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-admin-create" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les factures récurrentes ou les rappels ne partent pas :** confirmez que le job `${SERVICE}-webcron`
  existe et est `ENABLED`, et que `ingress_settings` est `all`, afin que Cloud
  Scheduler puisse atteindre le site. Vérifiez ensuite les paramètres d'e-mail (SMTP).
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour le log du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques
liés aux paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, les secrets Secret Manager, le bucket de documents GCS et les images Artifact Registry.
Les ressources appartenant à **Services_GCP** (le VPC, la base Cloud SQL partagée, le registre)
sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), les secrets, le bucket GCS, et exécute l'init de la DB, la migration et la création de l'administrateur |
| 2 — Accéder et vérifier | Manual | Le service répond ; connexion en tant qu'administrateur généré |
| 3 — Exploiter | Manual | Inspection des réplicas, mise à l'échelle, mise à jour de version, gestion des secrets/jobs, accès à la DB |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de réplica, de base de données, de job d'init, de build et d'IAM |
| 6 — Supprimer | Automated | Delete (corbeille) supprime toutes les ressources du module |
