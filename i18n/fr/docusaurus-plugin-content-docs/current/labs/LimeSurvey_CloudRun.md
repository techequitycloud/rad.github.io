---
title: "LimeSurvey sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer LimeSurvey sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/LimeSurvey_CloudRun.md @ 2ea88681 sha256:b7716eea5e2c -->

# LimeSurvey sur Cloud Run — Guide de lab {#limesurvey-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

LimeSurvey est une plateforme open-source (GPL) gratuite de sondages et de questionnaires en ligne écrite en PHP, prenant en charge un nombre illimité de sondages, les branchements conditionnels, les quotas et les questionnaires multilingues. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **LimeSurvey on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités de création de sondages de LimeSurvey. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, y compris la première connexion administrateur.
- Effectuer les opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les fichiers téléversés.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Filestore/NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], d'exécuter les commandes affichées en tant que propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'accorder le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **LimeSurvey (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît, puis cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0)
   avec ses secrets Secret Manager (`ADMIN_PASSWORD` et le mot de passe de la base de données), un dossier réseau partagé (NFS) pour le répertoire des fichiers téléversés, un bucket
   Cloud Storage dédié `limesurvey-uploads`, compile l'image conteneur et exécute
   le job `db-init` (base de données et utilisateur vides) ainsi que le job `limesurvey-setup`
   (clé de chiffrement et tables). Les premiers
   déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et de Filestore
   représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants du nom (afin que les
   commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~limesurvey" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. La sonde de vivacité de LimeSurvey est une requête
   `GET /` non authentifiée sur la page d'accueil — la première requête après une pause peut prendre plus de temps :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Récupérez le mot de passe super-admin généré automatiquement depuis Secret Manager :

   ```bash
   gcloud secrets versions access latest \
     --secret="$(gcloud secrets list --project="$PROJECT" \
       --filter='name~admin-password' --format='value(name)' | head -1)" \
     --project="$PROJECT"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous au panneau d'administration (`/admin`) en tant que
   `admin` / `admin@example.com` à l'aide du mot de passe récupéré ci-dessus. Créez un
   sondage de test pour confirmer que la base de données et les chemins de téléversement fonctionnent de bout en bout.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement —
   le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une
   modification manuelle `gcloud` (une modification manuelle serait écrasée lors du prochain apply). Conservez
   `max_instance_count = 1` sauf si le partage NFS + la gestion des sessions pour plusieurs
   instances a été confirmé — LimeSurvey conserve l'état des sessions PHP.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD
   et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est compilée et une nouvelle révision est déployée.
   `latest` pointe vers la version exacte `6.17.18-261222-apache`, il n'y a donc pas de
   mise à niveau de schéma imprévue.

4. **Gérer les secrets, les fichiers téléversés et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~limesurvey"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"        # db-init job
   gcloud storage ls "gs://$(gcloud storage buckets list --project="$PROJECT" \
     --filter='name~limesurvey-uploads' --format='value(name)' | head -1)"
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. limesurveydemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^limesurvey" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Logging et Monitoring [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de logs (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et
   l'utilisation du processeur / de la mémoire. Vérifiez également la capacité de l'instance Filestore et
   les métriques de débit, car les fichiers des sondages s'y accumulent. Le module provisionne également
   un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks) et examinez Alertes → Politiques (Alerting → Policies).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas avec les versions de LimeSurvey.

- **Chaque page renvoie une erreur 500 avec le message "table settings_global not found" :** des tables sont
  manquantes. Le job `limesurvey-setup` interrompt normalement le déploiement dans ce cas. Vérifiez son
  log et le log du conteneur.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200
  ```
- **Le service s'arrête immédiatement au démarrage :** `ADMIN_PASSWORD` est requis — le
  conteneur s'arrête avec le code 1 en son absence. Confirmez que le secret existe et qu'il a été résolu dans la
  révision.
- **Le job `db-init` a échoué :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les ressources téléversées disparaissent après un redémarrage :** confirmez `enable_nfs = true` et que
  l'instance Filestore est accessible — sans NFS, `/var/www/html/upload` est
  éphémère.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`
  et, puisque ce module se connecte par défaut via TCP en IP privée
  (`enable_cloudsql_volume = false`), que le service dispose d'une sortie VPC (VPC egress) pour l'atteindre.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour lire le log du build en échec.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les subtilités
spécifiques (notamment la règle critique de ne jamais rétrograder le moteur forcé `InnoDB`
et de ne jamais renommer `db_name`/`db_user` après le premier déploiement).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (Trash) (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue de **Suppression** [Delete]) — cela retire le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, le dossier réseau partagé, les secrets Secret Manager, les buckets GCS
et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données
Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), Filestore (NFS), le bucket de stockage, les secrets et exécute db-init |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; récupération du mot de passe admin ; connexion et création d'un sondage de test |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/téléversements, accès à la BD |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic de l'installation du schéma, du démarrage, du job d'init, de NFS et des problèmes de base de données |
| 6 — Supprimer | Automated | La suppression (Corbeille) retire toutes les ressources du module |
