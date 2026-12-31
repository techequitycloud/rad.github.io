---
title: "Healthchecks on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Healthchecks sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Healthchecks_CloudRun.md @ ce7fdd13 sha256:b5b252b0ca95 -->

# Healthchecks sur Cloud Run — Guide de lab {#healthchecks-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Healthchecks_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

Healthchecks est un service open-source et auto-hébergé de tâches cron et de surveillance de pulsations (heartbeat) : des tâches planifiées lui envoient un signal (« ping ») en cas de succès, et il vous alerte lorsqu'un signal est en retard ou manquant. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Healthchecks on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Healthchecks. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/Healthchecks_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter avec le compte administrateur initialisé (seeded).
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, la mise en réseau Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec **la facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Healthchecks (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`,
   et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Healthchecks_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, comme la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`SECRET_KEY`, `ADMIN_PASSWORD` et le mot de passe de la base de données), et exécute deux jobs ponctuels : `db-init` (crée la base de données et le rôle) et `admin-bootstrap` (exécute les migrations et initialise le compte superutilisateur). Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants du nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~healthchecks" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est opérationnel et affiche la page de connexion (Healthchecks ne possède pas de point de terminaison de santé dédié — la page racine est le signal public et non authentifié) :

   ```bash
   curl -s -o /dev/null -w '%{http_code} %{size_download}\n' "$SERVICE_URL/"
   # expect 200 (or a redirect in the 300 range) and a non-zero body size
   ```

2. Récupérez les identifiants administrateur initialisés et connectez-vous :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~healthchecks-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur, connectez-vous avec `admin_email` (par défaut `admin@example.com`, ou la valeur que vous avez configurée) et le mot de passe ci-dessus. Vous devriez arriver sur le tableau de bord vide des checks.

   La page de connexion ne propose aucun moyen de créer un compte : l'inscription est fermée par défaut, de sorte que seul cet administrateur peut se connecter. Définissez `registration_open = true` pour permettre aux visiteurs de s'inscrire.

3. Créez un check de test depuis l'interface utilisateur (ou via l'API) et confirmez qu'il apparaît dans le tableau de bord — cela prouve que le chemin d'écriture de la base de données fonctionne de bout en bout, et pas seulement que la page de connexion s'est affichée.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions :**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne pas mettre à l'échelle à zéro par inadvertance.** Ce module utilise par défaut `min_instance_count = 1` et `cpu_always_allocated = true` précisément pour que la boucle d'arrière-plan colocalisée `sendalerts`/`sendreports` continue de détecter les check-ins manqués. Si vous réduisez à `min_instance_count = 0` ou désactivez `cpu_always_allocated = false` pour faire des économies, sachez que les alertes risquent de devenir peu fiables lorsque le service est inactif.

3. **Mettre à jour le tag de version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle révision est déployée en utilisant la même image officielle `healthchecks/healthchecks` avec le nouveau tag.

4. **Gérer les secrets :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~healthchecks"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + admin-bootstrap
   ```

5. **Configurer un véritable service d'e-mails sortants** (requis pour que les alertes soient réellement envoyées — la valeur par défaut `DEFAULT_FROM_EMAIL` est un espace réservé) : définissez `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER` via `environment_variables` et `EMAIL_HOST_PASSWORD` via `secret_environment_variables`, puis appliquez les modifications.

6. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. healthchecksdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^healthchecks" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer). Le même flux de journaux transporte à la fois le serveur web ET les travailleurs d'arrière-plan `sendalerts`/`sendreports` (ils s'exécutent dans le même conteneur) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur et de la mémoire. Étant donné que ce service est configuré par défaut pour fonctionner en continu (`min_instance_count
   = 1`), attendez-vous à une utilisation régulière et faible du processeur par la boucle d'alerte en arrière-plan, même en l'absence de trafic HTTP. Le module peut provisionner un **test de disponibilité** (quand `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; s'il est activé, vérifiez qu'il est au vert sous Monitoring → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Healthchecks.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité cible `/` avec un délai initial de 60 secondes.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est exécuté avec succès.
- **La page de connexion se charge mais l'application semble utiliser SQLite / les données sont réinitialisées au redémarrage :** confirmez que la variable d'environnement `DB` a bien été résolue à `"postgres"` sur la révision en cours d'exécution — c'est le paramètre le plus important à vérifier.
  ```bash
  gcloud run revisions describe <revision-name> --project="$PROJECT" --region="$REGION" \
    --format=json | grep -A2 '"name": "DB"'
  ```
- **Impossible de se connecter avec les identifiants initialisés :** confirmez que le job `admin-bootstrap` s'est bien exécuté (il dépend de la fin de l'exécution de `db-init`) :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-admin-bootstrap" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les alertes n'arrivent jamais :** il s'agit très probablement d'une configuration SMTP manquante ou contenant un espace réservé (`DEFAULT_FROM_EMAIL`/`EMAIL_HOST`), et non d'un bug de la plateforme — vérifiez les journaux du service pour repérer les erreurs de connexion SMTP provenant de `sendalerts`.
- **Échec de la construction de l'image :** ce module déploie l'image préconstruite officielle avec `container_image_source = "prebuilt"` — il ne doit y avoir aucune étape de build. Si vous constatez un échec de Cloud Build, vérifiez si `container_image_source` n'a pas été modifié par inadvertance en `"custom"`.
- **403 / erreurs d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL et les secrets Secret Manager. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), des secrets et exécute `db-init` + `admin-bootstrap` |
| 2 — Accéder et vérifier | Manual | La page de connexion se charge ; connexion avec les identifiants administrateur initialisés ; création d'un check de test |
| 3 — Exploiter | Manual | Inspection des révisions, mise à jour de la version, gestion des secrets, configuration SMTP, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic de la révision, du moteur de base de données, de l'initialisation de l'administrateur et des problèmes SMTP |
| 6 — Supprimer | Automated | La suppression (Delete / corbeille) retire toutes les ressources du module |
