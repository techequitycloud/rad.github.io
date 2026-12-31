---
title: "Azimutt sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Azimutt sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Azimutt_CloudRun.md @ ce7fdd13 sha256:f7eaa2ef27f2 -->

# Azimutt sur Cloud Run — Guide de lab {#azimutt-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Azimutt est un outil open source de nouvelle génération d'exploration de schémas de bases de données et de diagrammes relationnels (ERD) pour les bases de données réelles, développé avec Elixir/Phoenix. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Azimutt on Cloud Run** sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Azimutt. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et créer le premier compte Azimutt.
- Effectuer les opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et la base de données.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Azimutt (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`SECRET_KEY_BASE` et le mot de passe de la base de données), un bucket Cloud Storage, construit l'image de conteneur (un wrapper léger DEPUIS `ghcr.io/azimuttapp/azimutt`) et exécute un job d'initialisation de base de données unique qui crée le rôle d'application et la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~azimutt" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. Azimutt ne possède pas de point de terminaison JSON de santé dédié — les sondes de démarrage et de disponibilité (readiness) ciblent la racine Phoenix `/`, qui ne renvoie `200` qu'une fois que le serveur a démarré, appliqué ses migrations et s'est connecté à Postgres :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Lors de sa première visite, Azimutt affiche sa page d'inscription — aucun identifiant administrateur préconfiguré n'existe dans Secret Manager. Créez votre premier compte avec un e-mail et un mot de passe. L'inscription est **ouverte par défaut**, donc après avoir créé votre compte, restreignez les accès ultérieurs (domaine personnalisé + IAP, ou les propres paramètres d'authentification d'Azimutt via `environment_variables`).

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Contrairement aux applications dotées d'une file d'attente de jobs en mémoire, Azimutt utilise PostgreSQL (Oban) pour les tâches de fond, de sorte que la mise à l'échelle au-delà d'une seule instance ne nécessite pas Redis. Notez que `min_instance_count = 0` (la valeur par défaut) active la mise à l'échelle à zéro (scale-to-zero) ; définissez `1` pour éviter les quelques secondes de latence de démarrage à froid après une période d'inactivité.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et une nouvelle révision est déployée. Les migrations s'exécutent automatiquement à chaque démarrage (`/app/bin/migrate && /app/bin/server`), de sorte qu'une mise à niveau applique ses modifications de schéma au démarrage — prévoyez un délai supplémentaire lors du premier démarrage après une augmentation de version. Azimutt ne publie pas de versions numérotées (`application_version = "latest"` signifie le build testé de son tag `main`, fixé par condensé), de sorte que le site ne change pas de version de lui-même.

4. **Gérez les secrets :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~azimutt"
   ```

   Ne faites jamais pivoter `SECRET_KEY_BASE` en dehors d'une fenêtre de maintenance — sa rotation invalide tous les cookies de session actifs et déconnecte tous les utilisateurs.

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. azimuttdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^azimutt" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^azimutt" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Les projets enregistrés sont conservés dans le bucket de stockage.** Azimutt conserve le contenu de chaque projet "enregistré dans Azimutt" sous forme de fichier dans `./uploads` (`FILE_STORAGE_ADAPTER = local`). Postgres ne contient que la ligne du projet. Le module monte le bucket `gcs-<service>-storage` sur `/app/uploads` par défaut, de sorte que le fichier survit à un redémarrage. Vérifiez le point de montage :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.volumes)"      # volume "storage" -> gcs-<service>-storage
   ```

   Prouvez qu'un fichier survit à un redémarrage : dans Azimutt, créez un projet et enregistrez-le sous "stored in Azimutt". Listez le bucket ; le fichier du projet y est présent :

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/"
   ```

   Redémarrez le service (appliquez n'importe quelle mise à jour **Update** depuis la plateforme RAD, ou laissez-le inactif jusqu'à ce qu'il passe à zéro instance), puis ouvrez à nouveau le projet. Testé sur un site réel le 25 décembre 2026 : le projet était toujours présent, identique, après un redémarrage et après un second apply. Avec le code précédent, un projet enregistré ne pouvait pas être ouvert après un redémarrage.

   Vos propres `gcs_volumes` sont ajoutés à ce montage. Il n'est omis que si quelque chose d'autre se trouve déjà sur `/app/uploads` (votre propre volume avec ce `mount_path`, ou NFS monté à cet endroit) ; les fichiers de projet résident alors sur ce montage à la place. Vérifié dans un plan, pas sur un site en cours d'exécution.

   **Sites existants :** les fichiers de projet enregistrés avant cette mise à jour se trouvent à l'intérieur du conteneur. Ils sont perdus lorsque la mise à jour remplace le conteneur. Rien ne les copie. Téléchargez chaque projet enregistré depuis Azimutt avant d'appliquer la mise à jour.

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer). Les lignes `cloud-entrypoint` affichent le chemin `DATABASE_URL` résolu, `PHX_HOST` et `PORT` :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Azimutt.

- **Révision non saine / le service ne dessert pas le trafic :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de démarrage cible `/` avec un délai initial de 60 secondes — prévoyez environ 1 à 2 minutes au premier démarrage pour que les migrations se terminent avant que le point de terminaison ne s'attache.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`. Azimutt se connecte via l'**IP privée avec SSL** de l'instance (`DATABASE_ENABLE_SSL=true`) — Ecto/postgrex ne peut pas analyser le DSN de socket Cloud SQL, de sorte que le montage de socket (`enable_cloudsql_volume = true`) existe uniquement pour le job `db-init`, et non pour l'application en cours d'exécution.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec — le tag de base provient de l'argument de build `AZIMUTT_VERSION` (`latest` correspond au build testé de `main`, fixé par condensé).
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `SECRET_KEY_BASE` après le premier démarrage, et la raison pour laquelle `db_name`/`db_user` sont immuables après le premier déploiement).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, le bucket de stockage et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | La vérification de santé (`/`) réussit ; création du premier compte Azimutt dans l'interface |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de version, gestion des secrets, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic de la révision, de la base de données, du job d'initialisation, du build et des problèmes IAM |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
