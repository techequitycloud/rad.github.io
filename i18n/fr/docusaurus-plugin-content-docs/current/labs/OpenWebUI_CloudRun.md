---
title: "OpenWebUI sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez OpenWebUI sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenWebUI_CloudRun.md @ ce7fdd13 sha256:cff7e25bd41c -->

# OpenWebUI sur Cloud Run — Guide de lab {#openwebui-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenWebUI_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Open WebUI est une interface d'IA open-source et auto-hébergée qui fournit une
front-end soignée de type ChatGPT pour Ollama, les API compatibles OpenAI et des
dizaines d'autres fournisseurs de LLM. Ce lab vous guide à travers tout le cycle de
vie opérationnel du module **Open WebUI sur Cloud Run** sur Google Cloud : déploiement,
accès et vérification, exploitation au quotidien, observation, diagnostic des
problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Open WebUI. Pour la liste complète des services
provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez
le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenWebUI_CloudRun) —
ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes
  de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Open WebUI (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les
   paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenWebUI_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL
   (PostgreSQL 15) avec ses secrets Secret Manager, un volume NFS facultatif, un bucket
   de données GCS, construit l'image de conteneur et exécute un job unique d'initialisation
   de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes**
   (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques
   vis-à-vis des noms (afin que les commandes continuent de fonctionner quel que soit le suffixe
   du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~openwebui" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données :

   ```bash
   curl -s "$SERVICE_URL/health"   # expect {"status":"ok"}
   ```

2. Lisez le mot de passe administrateur. Lors de son premier démarrage, avant que le
   site ne soit public, Open WebUI crée l'administrateur `admin@example.com` avec un mot
   de passe généré. Les **Sorties** (Outputs) du déploiement affichent
   `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Accédez à `$SERVICE_URL` dans un navigateur et connectez-vous avec ce mot de passe.
   Vous pourrez ensuite le modifier dans Open WebUI. L'inscription publique est fermée ;
   vous pouvez l'ouvrir dans le panneau d'administration. Secret Manager contient également
   la clé `WEBUI_SECRET_KEY` générée automatiquement (clé de signature de session).
   Vous pouvez l'inspecter avec :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~openwebui AND name~secret-key" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

   La documentation d'Open WebUI couvre l'interface de chat, les connexions aux modèles
   et la configuration du pipeline RAG.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration
   et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~openwebui"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + scheduled backup jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. openwebuidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^openwebui" --limit=1)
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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le
   nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement
   de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module provisionne
   également un **test de disponibilité** ciblant `/health` (lorsqu'il est activé) ;
   confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer.
Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Open WebUI.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
  journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement
  et les secrets ont été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`,
  que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec de la construction de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges
spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**).
La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé
à des fins d'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus
le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform),
utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le
déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier
le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, les secrets Secret Manager, le bucket de données GCS et les
images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données
Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, le bucket GCS et exécute l'init de la BDD |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connectez-vous en tant que `admin@example.com` avec le mot de passe généré |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sau sauvegardes, accès à la BDD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de base de données, de job d'init, de build et d'IAM |
| 6 — Supprimer | Automated | Supprimer (Corbeille) supprime toutes les ressources du module |
