---
title: "Mattermost sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Mattermost sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Mattermost_CloudRun.md @ 2ea88681 sha256:0184d848d3a0 -->

# Mattermost sur Cloud Run — Guide de lab {#mattermost-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mattermost_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Mattermost est une plateforme open source d'auto-hébergement pour la messagerie et la collaboration d'équipe.
Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Mattermost sur Cloud
Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour,
observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Mattermost. Pour obtenir la liste complète des services provisionnés et
chaque paramètre de configuration (organisé par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mattermost_CloudRun) —
ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer les opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés
  dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** (Obtenir le code de vérification), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Verify** (Vérifier)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide de **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Mattermost (Cloud Run)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les
   paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mattermost_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm** (Confirmer)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL)
   avec ses secrets Secret Manager, un stockage GCS FUSE et Redis optionnels, compile l'image
   de conteneur et exécute deux jobs ponctuels : `db-init` (la base de données) et
   `create-admin` (le premier administrateur). Les premiers déploiements
   prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les
   commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~mattermost" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données :

   ```bash
   curl -s "$SERVICE_URL/api/v4/system/ping"   # expect {"status":"OK",...}
   ```

2. Lisez le mot de passe administrateur. Le job `create-admin` crée l'utilisateur
   `admin` avec un mot de passe généré avant la création du site, afin qu'aucun visiteur
   ne puisse se l'approprier. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le
   nom du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur, connectez-vous en tant que `admin` avec ce mot de passe, et
   créez la première équipe. Vous pourrez ensuite modifier le mot de passe dans Mattermost. Pour voir
   tous les secrets du déploiement, y compris le mot de passe de la base de données :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~mattermost" \
     --format="value(name)"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses réplicas** (chaque déploiement crée un réplica
   immuable ; le trafic bascule vers le plus récent et le plus sain) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement —
   le module détient la spécification du service, la mise à l'échelle constitue donc une modification de configuration, et non une
   modification manuelle `gcloud` (une modification manuelle serait annulée lors du nouvel apply).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est compilée et un nouveau réplica est déployé.

4. **Gérez les secrets, les sauvegardes et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~mattermost"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init and any scheduled jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. mattermostdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mattermost" --limit=1)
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

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation
   du processeur / de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) (lorsqu'il est
   activé) ; vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Mattermost.

- **Réplica non sain / le service ne répond pas :** inspectez le dernier réplica et ses
  journaux pour détecter les erreurs au démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de
  la base de données existe et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Le mot de passe généré ne permet pas la connexion :** il s'agit du *premier* mot de passe. Le
  déploiement ne modifie jamais un compte existant, et le secret ne reprend pas un
  mot de passe choisi dans Mattermost.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour voir le journal du build ayant échoué.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.
- **Déconnexions WebSocket :** Mattermost maintient des connexions WebSocket persistantes
  pour la messagerie en temps réel ; assurez-vous que `min_instance_count` vaut au moins `1` et envisagez
  d'augmenter `timeout_seconds` à `3600` dans la plateforme RAD.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités
liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (Trash) (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD oublie ainsi le déploiement). Cette action supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry.
Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre)
sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL), les secrets, le stockage GCS et exécute `db-init` et `create-admin` |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; connexion en tant que `admin` avec le mot de passe généré |
| 3 — Exploiter | Manuel | Inspection des réplicas, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes/jobs, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de réplica, de base de données, de job d'initialisation, de build, de WebSocket et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) retire toutes les ressources du module |
