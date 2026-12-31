---
title: "Focalboard on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Focalboard sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Focalboard_CloudRun.md @ 2ea88681 sha256:2acca76786da -->

# Focalboard on Cloud Run — Guide de lab {#focalboard-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Focalboard est un serveur de tableaux Kanban et de projets open source auto-hébergé, issu du
projet Mattermost — un backend en Go servant une interface React intégrée pour gérer des tâches,
des tableaux et des flux de travail. Ce lab vous guide à travers tout le cycle de vie opérationnel du
module **Focalboard on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation
au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non
sur les fonctionnalités du produit Focalboard. Pour obtenir la liste complète des services provisionnés
et l'ensemble des paramètres de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_CloudRun) —
ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets ainsi que
  le bucket de pièces jointes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés
  dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme
  détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Focalboard (Cloud Run)** dans la liste des **Platform Modules**, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? ; le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît, puis cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données
   Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`FOCALBOARD_ADMIN_PASSWORD` et le
   mot de passe de la base de données), un bucket Cloud Storage dédié aux pièces jointes des tableaux,
   met en miroir l'image `mattermost/focalboard` dans Artifact Registry et exécute un
   job d'initialisation de base de données unique qui crée le rôle d'application et la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les
   commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~focalboard" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. Focalboard ne possède pas
   d'API de santé dédiée — les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent toutes la racine
   de l'interface Web, qui ne renvoie 200 qu'une fois que le serveur Go a lié son port et
   terminé ses propres migrations de schéma :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. **Connectez-vous** en tant que `siteadmin` avec le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~focalboard.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les utilisateurs extérieurs ne peuvent pas créer de compte.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la
   page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc
   une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors
   du prochain apply). Contrairement aux applications qui nécessitent Redis pour la coordination multi-instance,
   Focalboard conserve tout l'état des tableaux dans PostgreSQL et n'utilise ni cache ni file d'attente, il est donc
   sûr d'augmenter `max_instance_count` sans autre prérequis.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Update** ; une nouvelle image est construite (l'image de base est
   mise en miroir à partir de `mattermost/focalboard`) et une nouvelle révision est déployée. Focalboard
   applique ses propres migrations de schéma à chaque démarrage en tant qu'utilisateur de la base de données de l'application,
   de sorte que la mise à niveau de la version applique automatiquement les modifications de schéma sans étape de migration séparée.

4. **Gérez les secrets et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~focalboard"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init job
   ```

5. **Inspectez le bucket de pièces jointes** — les fichiers importés (et non les données des tableaux) y résident :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~focalboard"
   gcloud storage ls gs://<attachment-bucket>/
   ```

6. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. focalboarddemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^focalboard" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer). Le point d'entrée affiche l'hôte de base de données
   résolu, le nom, l'utilisateur et `sslmode` au démarrage, ce qui est utile pour confirmer le
   câblage de la connexion :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et
   l'utilisation du processeur / de la mémoire. Le test de disponibilité (uptime check) du module (`uptime_check_config`) est
   **désactive par défaut** — activez-le et vérifiez qu'il passe au vert sous
   Monitoring → Tests de disponibilité (Uptime checks) si vous avez besoin d'une surveillance synthétique de la disponibilité.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas avec les versions de Focalboard.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses
   logs pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de
   démarrage cible `/` et autorise jusqu'à **environ 7 à 8 minutes** au premier démarrage (délai initial de 60 s,
   période de 15 s, 30 nouvelles tentatives).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que
   le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé avec succès.
   Le point d'entrée de Focalboard régénère `/opt/focalboard/config.json` à partir des variables
   `DB_*` injectées par le socle (Foundation) à chaque démarrage (il n'y a pas de substitution par variable d'environnement), et sur
   Cloud Run, il privilégie `DB_IP` par rapport au socket Cloud SQL avec `sslmode=require`.
- **Le job `db-init` a échoué :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les imports de pièces jointes échouent mais l'édition des tableaux fonctionne toujours :** le montage gcsfuse à
   `/data` (`enable_gcs_storage_volume`) est manquant ou mal configuré — le contenu des tableaux
   eux-mêmes réside dans PostgreSQL et n'est pas affecté, seuls les imports de fichiers le sont.
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le log de l'étape de
   mise en miroir / de build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées aux paramètres (notamment pourquoi `application_database_name`/`application_database_user` sont
effectivement immuables après le premier déploiement, et pourquoi `database_type` doit rester
`POSTGRES_15`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS de pièces jointes et les images
Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé,
le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, le bucket de pièces jointes et exécute l'init DB |
| 2 — Accéder et vérifier | Manual | La vérification de santé (`/`) réussit ; connexion |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/jobs, inspecter les pièces jointes, accès à la BD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité (optionnel) |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de base de données, de job d'init, d'import, de build et d'IAM |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
