---
title: "ToolJet on Cloud Run — Guide de lab"
description: "Lab pratique : déployez ToolJet sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ToolJet_CloudRun.md @ 2ea88681 sha256:7df5b23755d1 -->

# ToolJet on Cloud Run — Guide de lab {#tooljet-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

ToolJet est une plateforme open source low-code permettant de créer et de déployer des outils internes (tableaux de bord, panneaux d'administration et applications CRUD) grâce à un générateur par glisser-déposer (drag-and-drop) interfaçant vos propres bases de données et API. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **ToolJet on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit ToolJet. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter en tant qu'administrateur.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle (scale), mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** [Get verification code], exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** [Verify]) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle (scaling) et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (mettre à jour) sur la page du déploiement après avoir coché la case **Enable advanced mode** (activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **ToolJet (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux (logs) en temps réel.

2. La plateforme provisionne le service Cloud Run, une instance Cloud SQL (PostgreSQL 15) dotée de **deux bases de données** (la base de métadonnées et la base de données ToolJet) et de leurs secrets Secret Manager (`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET`, le mot de passe de l'administrateur et le mot de passe de la base de données), build l'image de conteneur et exécute deux jobs ponctuels (one-shot jobs) : `db-init` (crée les deux bases de données et le rôle d'application `CREATEROLE`) et `tooljet-prepare` (crée l'administrateur avant que le site ne soit public). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~tooljet" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. ToolJet expose un point de terminaison de santé public qui renvoie 200 une fois que le serveur a terminé ses migrations au démarrage et qu'il écoute :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/api/health"   # expect 200
   ```

2. Lisez le mot de passe de l'administrateur. Le job `tooljet-prepare` a créé l'administrateur et l'espace de travail « My workspace » ; il n'y a pas d'assistant d'installation (setup wizard) et personne ne peut s'inscrire (`DISABLE_SIGNUPS = "true"`). Le mot de passe se trouve dans le secret `secret-<tenant><hash>-tooljet-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~tooljet.*-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et ce mot de passe. Vous arrivez dans le générateur d'applications ToolJet.

3. Depuis le générateur, créez une source de données (par exemple, une connexion PostgreSQL ou REST) pour confirmer que le stockage des identifiants fonctionne — ToolJet les chiffre au repos avec `LOCKBOX_MASTER_KEY`. La base de données intégrée **ToolJet Database** (servie par un conteneur PostgREST aux côtés de ToolJet) est également disponible sous l'onglet *Database*.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle (scale)** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, de sorte que la mise à l'échelle est une modification de configuration et non une modification manuelle via `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `min_instance_count = 1` et `cpu_always_allocated = true` afin que le worker d'arrière-plan intégré de ToolJet ne soit jamais réduit à zéro.

3. **Mettez à jour la version de l'application** en modifiant `application_version` dans la plateforme RAD (la valeur par défaut `latest` correspond à un build testé et n'évolue pas d'elle-même ; effectuez une sauvegarde au préalable) et en l'appliquant via **Update** ; une nouvelle image est build et une nouvelle révision est déployée. Le point d'entrée réexécute `db:migrate:prod`, de sorte que les modifications de schéma pour la nouvelle version sont appliquées avant le basculement du trafic.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~tooljet"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, tooljet-prepare + scheduled backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance (notez la présence des deux bases de données) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # The role and the metadata database are tenant-prefixed (e.g. tooljetdemo426161cf).
   # The second "ToolJet Database" is a literal name (ToolJet_Common's tooljet_db_name),
   # so it is excluded from the metadata-DB lookup below and used verbatim.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet AND name!=tooljet_db" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   echo "The other database: tooljet_db, same user"
   ```

---

## Tâche 4 — Observation : Journaux (Logging) et Surveillance (Monitoring) [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.
   Recherchez les lignes `[cloud-entrypoint]` confirmant la configuration et l'exécution de `db:migrate:prod`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur (CPU) et de la mémoire. Le **test de disponibilité** (uptime check) est désactivé par défaut (`uptime_check_config`) ; si vous l'activez, vérifiez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques pérennes pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de ToolJet.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de démarrage (startup probe) cible `/` par défaut (remplacez `startup_probe.path` par `/api/health` si vous préférez) avec une large marge (30 × 15 s) pour absorber les migrations du premier démarrage.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`relation "user_sessions" does not exist` (ou similaire) :** les migrations ne se sont pas exécutées — vérifiez les journaux pour l'étape `db:migrate:prod` et confirmez qu'elle n'a pas échoué (le point d'entrée interrompt le démarrage en cas d'échec de migration).
- **`the site has no users yet` dans le journal :** ToolJet ne démarre pas sans administrateur. Lisez le journal du job `tooljet-prepare`, puis redéployez.
- **`permission denied to create role` lors de la création d'un espace de travail :** il manque l'attribut `CREATEROLE` au rôle de l'application — réexécutez le job `db-init`.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job d'initialisation s'est terminé avec succès.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour lire le journal du build ayant échoué.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment la règle critique de ne jamais faire pivoter `LOCKBOX_MASTER_KEY` après le premier démarrage).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : le service Cloud Run, les deux bases de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (deux bases de données PostgreSQL 15), les secrets, exécute l'initialisation de la base de données et crée l'administrateur |
| 2 — Accès et vérification | Manuel | La vérification de santé réussit ; connexion en tant qu'administrateur et accès au générateur d'applications |
| 3 — Exploitation | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, accès à la base de données |
| 4 — Observation | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manuel | Diagnostic des problèmes de révision, de migration, de rôle, de base de données, de job d'initialisation et de build |
| 6 — Suppression | Automatisé | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
