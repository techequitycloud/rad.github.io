---
title: "AnythingLLM on Cloud Run — Guide de lab"
description: "Lab pratique : déployer AnythingLLM sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---
<!-- translated-from: docs/labs/AnythingLLM_CloudRun.md @ 2ea88681 sha256:0d3da8a118aa -->

# AnythingLLM sur Cloud Run — Guide de lab {#anythingllm-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/AnythingLLM_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

AnythingLLM est un espace de travail IA privé et une plateforme de génération augmentée par récupération (RAG) qui permet aux équipes de dialoguer avec des documents, de se connecter à n'importe quel fournisseur de LLM (OpenAI, Anthropic, Ollama, etc.) et de créer des assistants de connaissances alimentés par l'IA, sans envoyer de données à des services tiers. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **AnythingLLM on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit AnythingLLM. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/AnythingLLM_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspection, mise à l'échelle, mise à jour, et gestion des secrets et des sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** [Get verification code], exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** [Verify]) et d'accorder le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **AnythingLLM (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, puis examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/AnythingLLM_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un bucket GCS dédié aux documents, compile l'image conteneur et exécute un job d'initialisation de la base de données unique. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms (pour que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~anythingllm" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et que le runtime d'IA a terminé son initialisation :

   ```bash
   curl -s "$SERVICE_URL/api/ping"   # expect {"online":true}
   ```

2. Connectez-vous. Il n'y a pas de nom d'utilisateur : le site est protégé par un mot de passe généré, la valeur du secret `AUTH_TOKEN` (la sortie `admin_password_secret` le nomme). Lisez-le, puis ouvrez `$SERVICE_URL` dans un navigateur et saisissez-le :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~anythingllm AND name~auth-token" \
     --format="value(name.basename())" --limit=1)"
   ```

   Toute personne disposant de ce mot de passe peut utiliser l'intégralité du site. Si vous le modifiez sur la page d'AnythingLLM, la valeur de Secret Manager est rétablie au prochain redémarrage. La documentation propre à AnythingLLM couvre la configuration des espaces de travail et des fournisseurs de LLM.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à échelle est donc une modification de configuration, pas une édition manuelle de `gcloud` (une édition manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~anythingllm"
   gcloud storage buckets list --project="$PROJECT" --filter="name~anythingllm-docs"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. anythingllmdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^anythingllm" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. `uptime_check_config` est **désactivé par défaut** (`enabled=false`, `path="/"`) ; si vous l'avez activé au moment du déploiement (ou via **Update**), vérifiez qu'il est vert sous Monitoring → Uptime checks et examinez Alerting → Policies. Envisagez de pointer un test de disponibilité personnalisé (uptime check) vers `/api/ping` plutôt que vers le chemin par défaut `/`, car il s'agit du véritable point de terminaison de santé d'AnythingLLM.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'AnythingLLM.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage. AnythingLLM charge les modèles d'incorporation (embedding) au premier démarrage — la sonde de vivacité autorise jusqu'à 5 minutes ; respectez ce délai avant d'établir un diagnostic.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe, que `enable_cloudsql_volume` est `true` et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **OOM / pod planté :** le pipeline d'incorporation d'AnythingLLM nécessite au moins 4 Gio de RAM ; confirmez que `memory_limit` n'est pas inférieur à ce seuil.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS de documents et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), le bucket GCS, les secrets et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | Le test de santé (health check) réussit sur `/api/ping` ; connectez-vous avec le mot de passe généré |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage/jobs, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de base de données, de job d'initialisation, d'OOM, de build et d'IAM |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
