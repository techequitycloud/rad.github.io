---
title: "Vikunja sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Vikunja sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Vikunja_CloudRun.md @ ce7fdd13 sha256:119a42dfce91 -->

# Vikunja sur Cloud Run — Guide de lab {#vikunja-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Vikunja_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Vikunja est une application open-source d'auto-hébergement de gestion de projets et de tâches (to-do) avec listes, tableaux kanban, diagrammes de Gantt, rappels et partage en équipe via une API REST et une interface web. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Vikunja on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Vikunja. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Vikunja_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Vikunja (Cloud Run)** dans la liste des **Modules de plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*, le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), configurez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Vikunja_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec des logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`VIKUNJA_SERVICE_JWTSECRET` et le mot de passe de la base de données), builde l'image de conteneur personnalisée (en greffant un busybox statique sur l'image amont `scratch`) et exécute un job d'initialisation de base de données unique. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~vikunja" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Vikunja expose un point de terminaison de santé public qui renvoie 200 une fois que le serveur a lié son port et s'est connecté à PostgreSQL :

   ```bash
   curl -s "$SERVICE_URL/health"   # expect a JSON object such as {"database":true,...}
   ```

2. **Connectez-vous** en tant que `siteadmin` avec le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~vikunja.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes extérieures ne peuvent pas créer de compte. Pour ajouter des personnes, configurez `registration = "open"` jusqu'à ce qu'elles se soient inscrites, puis `closed`.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle / ajustez la facturation du processeur** en modifiant les paramètres du nombre d'instances ou de `cpu_always_allocated` et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement — le module possède la spécification du service, il s'agit donc d'une modification de configuration et non d'une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Notez que Vikunja utilise par défaut une seule instance avec un processeur toujours alloué, car il exécute un planificateur de rappels en processus.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est buildée et une nouvelle révision est déployée. Vikunja exécute toutes les nouvelles migrations de schéma au démarrage.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~vikunja"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init + scheduled backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. vikunjademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^vikunja" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) ; confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alertes → Politiques (Alerting → Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Vikunja.

- **Révision non saine / le service ne dessert pas le trafic :** inspectez la dernière révision et ses logs pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité cible `/health` ; le point d'entrée consigne dans les logs l'hôte de base de données résolu, le nom, l'utilisateur et l'URL publique au démarrage.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données (`invalid port after host`, `pg_hba` / SSL) :** Vikunja se connecte via l'**IP privée** de Cloud SQL avec `sslmode=require`, et non par le socket. Confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé. Une erreur "SSL is not enabled" signifie que le point d'entrée a résolu la boucle locale (loopback) au lieu de l'IP privée.
- **Échec du job d'initialisation :** lisez la liste des exécutions et consultez les logs de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image / le conteneur ne peut pas s'exécuter (exec) :** examinez l'historique de Cloud Build. Si le conteneur s'arrête immédiatement, confirmez que le build personnalisé (greffe busybox) s'est bien exécuté — `prebuilt` déploie l'image sans shell `scratch` et ne peut pas exécuter le point d'entrée.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités de certains paramètres (notamment la règle de ne jamais faire pivoter `VIKUNJA_SERVICE_JWTSECRET` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (Trash) (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** [Delete]) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, builde l'image et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; connexion |
| 3 — Exploiter | Manuel | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sau sauvegardes, accès à la base de données |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes de révision, de base de données, de job d'initialisation, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Corbeille) retire toutes les ressources du module |
