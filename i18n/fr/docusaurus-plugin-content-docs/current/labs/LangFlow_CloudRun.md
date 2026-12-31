---
title: "LangFlow on Cloud Run — Guide de lab"
description: "Lab pratique : déployer LangFlow sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/LangFlow_CloudRun.md @ 2ea88681 sha256:9dd8c15f2de4 -->

# LangFlow on Cloud Run — Guide de lab {#langflow-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LangFlow_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

LangFlow est un constructeur visuel open-source low-code pour les agents et les workflows d'IA, basé sur LangChain. Vous y assemblez des chaînes de modèles de langage, des pipelines RAG et des agents en glissant et connectant des composants sur un canevas, puis vous les exposez sous forme d'API. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **LangFlow on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit LangFlow. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LangFlow_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], exécuter les commandes affichées en tant que propriétaire du projet, puis **Vérifier** [Verify]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, accédez à **Solutions → Solution Catalog → RAD modules**, puis ouvrez **LangFlow (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LangFlow_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`LANGFLOW_SECRET_KEY`, `LANGFLOW_SUPERUSER_PASSWORD` et le mot de passe de la base de données), un seau Cloud Storage `data`, compile l'image conteneur et exécute un job unique d'initialisation de la base de données qui crée le rôle applicatif, la base de données et les privilèges. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps), et le premier démarrage du conteneur exécute également les propres migrations Alembic de LangFlow ainsi que le chargement des composants (2 à 4 minutes) avant que le service ne devienne sain.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~langflow" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. LangFlow expose un point de terminaison de vivacité public qui renvoie `200` une fois le serveur entièrement opérationnel (après le chargement des composants et les migrations Alembic) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

2. Récupérez le mot de passe administrateur généré automatiquement depuis Secret Manager, puis ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant qu'`admin` (ou la valeur que vous avez définie pour `langflow_username`) avec ce mot de passe — l'authentification est activée par défaut dans LangFlow (`LANGFLOW_AUTO_LOGIN = "false"`), il n'y a donc pas d'étape d'inscription libre :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~langflow AND name~superuser" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` : LangFlow conserve l'état de la session et de l'éditeur de flux en mémoire, exécuter plus d'une instance divise donc cet état et produit un comportement incohérent. Définissez `min_instance_count = 1` si vous souhaitez maintenir le canevas actif pour l'édition interactive au lieu de le réduire à zéro.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et une nouvelle révision est déployée. Fixez explicitement `application_version` plutôt que de le laisser à `latest` pour tout usage autre qu'un lab.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~langflow"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init job
   ```

   Ne faites jamais pivoter `LANGFLOW_SECRET_KEY` après le premier démarrage — il chiffre tous les identifiants stockés et intégrés dans un flux, et une rotation les rendrait définitivement indéchiffrables.

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. langflowdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^langflow" --limit=1)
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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Activez le **test de disponibilité** (uptime check) du module pour un usage en production (désactivé par défaut) ; confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de LangFlow.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité cible `/health` et autorise un délai initial de 60 secondes ainsi qu'une fenêtre d'échec de 600 secondes pour couvrir le chargement des composants et les migrations Alembic du premier démarrage.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé avec succès. LangFlow compose `LANGFLOW_DATABASE_URL` à l'exécution à partir des variables injectées `DB_*` sur TCP avec `sslmode=require` — ne définissez pas le DSN manuellement.
- **Le job `db-init` a échoué :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Impossible de se connecter / mot de passe administrateur perdu :** récupérez à nouveau `LANGFLOW_SUPERUSER_PASSWORD` depuis Secret Manager (tâche 2, étape 2) ; il n'est affiché nulle part ailleurs.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les pièges spécifiques (notamment la règle critique de ne jamais faire pivoter `LANGFLOW_SECRET_KEY` après le premier démarrage, et la raison pour laquelle `max_instance_count` doit rester à `1`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les seaux GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), des secrets, un seau de stockage `data` et exécute l'initialisation de la BDD |
| 2 — Accéder et vérifier | Manuel | La vérification de santé réussit ; connexion avec le mot de passe administrateur généré automatiquement depuis Secret Manager |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle (conserver max=1), mise à jour de la version, gestion des secrets/sauvegardes, accès à la BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de base de données, de job d'initialisation, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (corbeille) efface toutes les ressources du module |
