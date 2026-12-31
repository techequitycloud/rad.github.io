---
title: "Outline sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Outline sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Outline_CloudRun.md @ ce7fdd13 sha256:b7df4e784893 -->

# Outline sur Cloud Run — Guide de lab {#outline-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Outline_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Outline est une base de connaissances et un wiki d'équipe collaboratif et rapide, de style Notion, doté d'une édition en temps réel et d'une recherche puissante. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Outline sur Cloud Run** sur Google Cloud : déploiement, configuration du fournisseur d'authentification requis, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Outline. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Outline_CloudRun) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vérifier le service en cours d'exécution et configurer le fournisseur d'authentification OIDC **requis**.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisies (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Outline (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Outline_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (mot de passe de la base de données ainsi que `SECRET_KEY` et `UTILS_SECRET` d'Outline), un partage NFS Filestore pour les fichiers importés, un bucket GCS `storage` dédié, compile l'image conteneur personnalisée via Cloud Build et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agagnostiques (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~outline" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Le chemin de santé d'Outline est `/`, qui répond une fois que le point d'entrée s'est connecté à PostgreSQL, a exécuté les migrations Sequelize et s'est connecté à Redis (prévoyez plus de 60 secondes lors d'un déploiement récent / démarrage à froid) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. **Attendez-vous à une page de connexion vide** — c'est le fait le plus important du premier lancement du module, et non un échec : les variables `OIDC_*` sont laissées intentionnellement vides, et sans fournisseur d'identité configuré, Outline enregistre **zéro** fournisseur d'authentification. Le service est sain ; la connexion nécessite l'étape suivante.

3. **Configurez le fournisseur OIDC requis.** Créez un client OAuth chez votre fournisseur d'identité (par exemple, Google : APIs & Services → Credentials) avec `$SERVICE_URL/auth/oidc.callback` comme URI de redirection autorisée — le rappel doit se trouver sur le **même hôte** que `URL` injecté. Connectez ensuite les points de terminaison :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars="OIDC_AUTH_URI=https://accounts.google.com/o/oauth2/v2/auth,OIDC_TOKEN_URI=https://oauth2.googleapis.com/token,OIDC_USERINFO_URI=https://openidconnect.googleapis.com/v1/userinfo,OIDC_USERNAME_CLAIM=email"
   ```

   Liez les identifiants du client en tant que secrets. **Piège :** `OIDC_CLIENT_ID` et `OIDC_CLIENT_SECRET` existent en tant que *variables d'environnement vides et simples*, gcloud refuse donc une conversion directe en secret (« already set with a different type ») — supprimez-les d'abord, puis liez-les :

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --remove-env-vars=OIDC_CLIENT_ID,OIDC_CLIENT_SECRET
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-secrets="OIDC_CLIENT_ID=<client-id-secret>:latest,OIDC_CLIENT_SECRET=<client-secret-secret>:latest"
   ```

   Rechargez la page de connexion — votre bouton de fournisseur apparaît ; le premier utilisateur à se connecter crée l'espace de travail. Le secret du mot de passe de la base de données peut être récupéré si nécessaire :

   ```bash
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~outline" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instance min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module possède la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). La valeur par défaut est la mise à l'échelle à zéro (`min = 0`, `max = 1`) ; définissez `min = 1` si les démarrages à froid gênent vos rédacteurs.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page de détails du déploiement ; Cloud Buildrecompile l'image personnalisée et une nouvelle révision est déployée — le point d'entrée exécute toutes les migrations Sequelize en attente au démarrage.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~outline"   # DB password, SECRET_KEY, UTILS_SECRET
   gcloud run jobs list --project="$PROJECT" --region="$REGION"       # db-init + backup jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~outline"
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. outlinedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^outline" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.
   Au démarrage, recherchez `Assembled DATABASE_URL`, `Database is ready.` et la sortie de la migration Sequelize.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Un **test de disponibilité** (uptime check) peut être activé via `uptime_check_config` (désactivé par défaut) ; lorsqu'il est activé, vérifiez qu'il est vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Outline.

- **Révision non saine / le service ne répond pas :** la sonde de vivacité (liveness probe) autorise 60 secondes plus six essais pour que le point d'entrée attende PostgreSQL et exécute les migrations. Inspectez la dernière révision et ses journaux avant de conclure que le service a échoué :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Page de connexion vide (spécifique à l'application) :** ce n'est *pas* un échec de déploiement — les espaces réservés `OIDC_*` sont vides tant que vous ne configurez pas un fournisseur d'identité (tâche 2). Si un fournisseur est configuré mais que la connexion tourne en boucle ou génère des erreurs, vérifiez que l'URI de redirection est `<URL>/auth/oidc.callback` sur l'hôte exact dans `URL` injecté :
  ```bash
  gcloud run services describe "$SERVICE" --region="$REGION" \
    --format="json(spec.template.spec.containers[0].env)" | grep -A1 '"URL"'
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL (PostgreSQL 15) est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé avec succès. La connexion utilise le socket Auth Proxy — `enable_cloudsql_volume` doit rester `true`.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Erreurs Redis / boucle de reconnexion dans les journaux :** Outline nécessite Redis. Vérifiez `enable_redis = true` et que l'hôte NFS partagé (qui héberge également Redis) est en cours d'exécution, ou que `redis_host` pointe vers un point de terminaison accessible.
- **Échec du montage NFS / les fichiers importés ne persistent pas :** vérifiez `enable_nfs = true`, que l'environnement d'exécution est `gen2` et que `nfs_mount_path` est `/var/lib/outline/data`.
- **Échec de la compilation de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build défaillant. Il s'agit d'un module de compilation personnalisée — l'image en amont ne possède pas le point d'entrée qui assemble `DATABASE_URL`/`REDIS_URL`/`URL` et exécute les migrations.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé à des fins d'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager (mot de passe de la base de données, `SECRET_KEY`, `UTILS_SECRET`), les buckets GCS (y compris le bucket `storage`), le partage NFS Filestore et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), NFS, le bucket GCS, les secrets, compile l'image et exécute l'initialisation de la base de données |
| 2 — Accès & vérification | Manuel | La vérification de santé réussit ; configurez le fournisseur OIDC requis et effectuez la première connexion |
| 3 — Exploitation | Manuel | Inspectez les révisions, mettez à l'échelle, mettez à jour la version, gérez les secrets/sau sauvegardes/stockage, accès à la base de données |
| 4 — Observation | Manuel | Interrogez Cloud Logging ; examinez les métriques Cloud Monitoring et le test de disponibilité optionnel |
| 5 — Dépannage | Manuel | Diagnostiquez les problèmes de révision, d'OIDC, de base de données, de job d'initialisation, de Redis, de NFS, de build et d'IAM |
| 6 — Suppression | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
