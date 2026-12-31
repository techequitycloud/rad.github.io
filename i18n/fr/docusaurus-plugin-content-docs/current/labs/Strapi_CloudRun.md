---
title: "Strapi sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Strapi sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Strapi_CloudRun.md @ ce7fdd13 sha256:1e67acbeff5d -->

# Strapi sur Cloud Run — Guide de lab {#strapi-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Strapi_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Strapi est un CMS headless open-source qui expose n'importe quel modèle de contenu via des API REST et GraphQL ainsi qu'un panneau d'administration sans code. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Strapi sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Strapi. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Strapi_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Strapi (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Strapi_CloudRun) documente chaque paramètre par groupe, avec les valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager, un partage NFS Filestore pour les chargements de médias, compile l'image conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus de temps).

3. Une fois l'opération terminée, découvrez les ressources avec des filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~strapi" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données :

   ```bash
   curl -s "${SERVICE_URL}/_health"   # expect HTTP 200
   ```

   L'point de terminaison `/_health` renvoie 200 uniquement lorsque Strapi et sa connexion à la base de données sont tous deux prêts.

2. Strapi crée le super administrateur `admin@example.com` avant d'accepter des visiteurs. La sortie `admin_password_secret` indique le nom du secret contenant son mot de passe :

   ```bash
   gcloud secrets versions access latest --secret="<admin_password_secret>" --project="$PROJECT"
   ```

   Ouvrez `${SERVICE_URL}/admin`, connectez-vous, puis définissez votre propre adresse e-mail et votre mot de passe dans votre profil.

   Les secrets cryptographiques que le module génère automatiquement (JWT_SECRET, ADMIN_JWT_SECRET, API_TOKEN_SALT, TRANSFER_TOKEN_SALT, ENCRYPTION_KEY, APP_KEYS) sont des clés de signature internes ; pour les lister :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~strapi"
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instance min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration et non une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page de détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée.

4. **Gérez les secrets, les sauvegardes et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~strapi"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. strapidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^strapi" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Logging & Monitoring [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de logs (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (lorsqu'il est activé — `uptime_check_config` a pour valeur par défaut `enabled = false`) ; si activé, confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Strapi.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de vivacité cible `/_health` et autorise jusqu'à environ 300 secondes pour l'initialisation au premier démarrage ; une connexion Cloud SQL lente est la cause la plus fréquente d'un démarrage lent.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour le log du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris l'immuabilité des six secrets cryptographiques après le premier déploiement).

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, le partage NFS Filestore, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL, NFS, les secrets et exécute l'initialisation de la base de données |
| 2 — Accès et vérification | Manuel | Le test de santé réussit ; connexion en tant que premier administrateur |
| 3 — Exploitation | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de version, gestion des secrets/sauvegardes, accès à la base de données |
| 4 — Observation | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manuel | Diagnostic des problèmes de révision, de base de données, de job d'initialisation, de build et d'IAM |
| 6 — Suppression | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
