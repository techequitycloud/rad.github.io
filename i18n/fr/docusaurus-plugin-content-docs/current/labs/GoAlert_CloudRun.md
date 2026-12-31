---
title: "GoAlert sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez GoAlert sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/GoAlert_CloudRun.md @ 2ea88681 sha256:2f7c0290a409 -->

# GoAlert sur Cloud Run — Guide de lab {#goalert-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/GoAlert_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 75 minutes

GoAlert est une plateforme open-source de gestion des astreintes (on-call) et d'escalade d'alertes en cas d'incident, initialement conçue par Target. Elle propose des politiques d'escalade, des rotations et plannings d'astreinte, ainsi que l'envoi de notifications sortantes (e-mail, webhook et, en option, SMS/vocal via Twilio). Ce lab vous guide à travers tout le cycle de vie opérationnel du module **GoAlert sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit GoAlert. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoAlert_CloudRun) — ce lab ne reproduit délibérément pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, notamment en récupérant les identifiants administrateur générés à l'initialisation.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris l'ordre critique des jobs d'initialisation.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (Get verification code), exécuter les commandes affichées en tant que propriétaire du projet, puis **Vérifier** (Verify)) et d'accorder le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **GoAlert (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoAlert_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. En cas de déploiement conjoint avec une instance `GoAlert_GKE` dans le même projet, définissez `tenant_id = "cr"` (et `"gke"` sur le déploiement GKE) afin que les deux variantes n'entrent pas en collision sur les noms de ressources partagés. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 17) avec ses secrets Secret Manager (mot de passe administrateur, clé de chiffrement des données et mot de passe de la base de données), compile l'image de conteneur personnalisée (Cloud Build compile le Dockerfile de `GoAlert_Common` autour de l'image officielle `goalert/goalert`) et exécute la chaîne de jobs d'initialisation de la base de données en 3 étapes dans l'ordre (`db-init` → `db-migrate` → `admin-bootstrap`). Les premiers déploiements prennent généralement entre **15 et 25 minutes** — la création de l'instance Cloud SQL domine, et chaque exécution de job Cloud Run dans la chaîne ajoute sa propre latence de planification (observée en pratique à environ 2 minutes par job rien pour que Cloud Run le prenne en charge et l'exécute, en plus du travail propre au job).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~goalert" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. GoAlert expose un point de terminaison `/health` public et sans authentification :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

2. Récupérez les identifiants administrateur générés lors du bootstrap. GoAlert ne dispose d'**aucun assistant de configuration à la première visite** — le seul compte existant est celui créé par le job d'initialisation `admin-bootstrap` au moment du déploiement :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~goalert AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le nom d'utilisateur administrateur est par défaut `admin` (le paramètre `admin_username`) sauf s'il a été modifié.

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec le nom d'utilisateur et le mot de passe récupérés ci-dessus.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module maîtrise la spécification du service, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Maintenez `min_instance_count >= 1` et `cpu_always_allocated = true` : GoAlert exécute en continu un moteur d'escalade en mémoire qui doit continuer à fonctionner pour évaluer les plannings et déclencher de vraies alertes — à zéro instance, ou sous une facturation basée sur les requêtes avec limitation de processeur (CPU-throttled), les escalades peuvent être retardées silencieusement ou manquées.

3. **Mettez à jour le tag de version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et la chaîne de jobs d'init en 3 étapes est réexécutée (les trois jobs sont idempotents et peuvent être réexécutés en toute sécurité — `db-init` utilise des vérifications de type `CREATE ... IF NOT EXISTS`, `db-migrate` applique uniquement les migrations en attente, et `admin-bootstrap` détecte un utilisateur administrateur déjà existant et se termine proprement).

4. **Gérez les secrets :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~goalert"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. goalertdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^goalert" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Définissez l'URL publique pour les liens OIDC/notifications.** Ce module calcule automatiquement une URL `run.app` pour `GOALERT_PUBLIC_URL` lorsque `public_url` est laissé vide, cette étape est donc généralement inutile sur Cloud Run (contrairement à la variante GKE) — mais si vous placez le service derrière un domaine personnalisé ou un équilibreur de charge, définissez `public_url` sur cette adresse afin que les liens de notification sortants et les rappels OIDC se résolvent correctement.

7. **Gérez les plannings d'astreinte et les politiques d'escalade** — opérations de jour 2 spécifiques à GoAlert effectuées dans l'interface Web (Escalation Policies, Schedules, Rotations, Services) plutôt que via Terraform ; il s'agit de données applicatives GoAlert, et non d'infrastructure.

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Recherchez une ligne réelle « listening and serving HTTP » confirmant que le serveur a lié son port avec succès. Filtre de l'explorateur de journaux : `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur/de la mémoire (attendez-vous à une ligne de base de processeur non nulle et stable puisque `cpu_always_allocated = true`). Le module peut provisionner un **test de disponibilité** (quand `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; s'il est activé, vérifiez qu'il est au vert sous Monitoring → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de GoAlert.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs au démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de vivacité (startup probe) est de type TCP sur le port du conteneur avec un délai initial de 30 secondes et jusqu'à 30 nouvelles tentatives (pour s'adapter au temps de migration au premier démarrage).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le secret du mot de passe de la base de données existe. Étant donné que GoAlert n'accepte qu'un seul `GOALERT_DB_URL`, un échec de connexion provient souvent de la branche socket/TCP du point d'entrée qui résout le mauvais hôte — vérifiez les valeurs injectées `DB_HOST`/`DB_IP` de la révision.
- **Échecs de migration — l'étape critique.** Si `admin-bootstrap` échoue avec `relation "auth_basic_users" does not exist`, `db-migrate` ne s'est pas terminé avec succès au préalable. Vérifiez spécifiquement ses journaux d'exécution :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-migrate" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions logs read <execution-name> --project="$PROJECT" --region="$REGION"
  ```
  Ensuite, réexécutez la chaîne dans l'ordre (`db-init` → `db-migrate` → `admin-bootstrap`) — chaque job est idempotent et peut être réexécuté manuellement en toute sécurité via `gcloud run jobs execute <job-name>` si vous devez forcer son exécution en dehors d'un apply Terraform complet.
- **Échec de la compilation de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec. Cause fréquente lors du clonage du modèle de ce module pour une application similaire : le shell de l'image de base amont est BusyBox et non GNU/bash — vérifiez que toutes les modifications de scripts shell utilisent une syntaxe portable (par ex. `sed 's/[?]/.../'` et non `sed 's/\?/.../'`).
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la raison pour laquelle `min_instance_count`/`cpu_always_allocated` doivent conserver leurs valeurs par défaut pour que le moteur d'escalade de GoAlert fonctionne correctement).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 17), les secrets et exécute la chaîne `db-init` → `db-migrate` → `admin-bootstrap` |
| 2 — Accès et vérification | Manual | Le test de santé réussit sur `/health` ; récupération des identifiants administrateur de bootstrap depuis Secret Manager et connexion |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle (en maintenant le CPU toujours actif), mise à jour de la version, gestion des secrets, accès à la base de données, gestion des plannings/politiques d'escalade |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de révision, de base de données, d'ordre de migration et de build |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
