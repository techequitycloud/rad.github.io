---
title: "Chatwoot sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Chatwoot sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Chatwoot_CloudRun.md @ ce7fdd13 sha256:53d62376740a -->

# Chatwoot sur Cloud Run — Guide de lab {#chatwoot-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Chatwoot est une plateforme open source multicanal de support client et d'engagement (boîtes de réception pour e-mail, chat en direct, réseaux sociaux et messagerie, suivi des SLA et rapports) — une alternative conforme au RGPD à Zendesk ou Intercom. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Chatwoot on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Chatwoot. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_CloudRun) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les jobs.
- Observer le service (ainsi que son worker Sidekiq co-localisé) avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, NFS/Redis, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifié : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — est modifié ultérieurement via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Chatwoot (Cloud Run)** dans la liste **Modules de la plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme construit une image de conteneur Chatwoot personnalisée (`chatwoot/chatwoot` enveloppée avec un point d'entrée Cloud), provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15, avec `pgvector`) avec ses secrets Secret Manager (`SECRET_KEY_BASE`, le mot de passe du premier administrateur et le mot de passe de la base de données), des buckets Cloud Storage, un montage NFS pour les pièces jointes et Redis. Elle exécute ensuite deux jobs d'initialisation **enchaînés** — `db-init` (crée la base de données, le rôle, les privilèges et les extensions PostgreSQL), suivi de `chatwoot-prepare` (`rails db:chatwoot_prepare`, en utilisant l'image d'application construite, pour créer le schéma ; elle crée ensuite le premier administrateur). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et la construction de l'image personnalisée dominent).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~chatwoot" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. La page de santé de Chatwoot répond avec un code HTTP 200 et ne nécessite aucune authentification (`/` répond par une redirection vers la page de connexion) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   ```

2. Confirmez que les deux jobs d'initialisation enchaînés se sont terminés avec succès avant de supposer que le schéma est prêt :

   ```bash
   gcloud run jobs executions list --job="${SERVICE}-db-init" \
     --project="$PROJECT" --region="$REGION"
   gcloud run jobs executions list --job="${SERVICE}-chatwoot-prepare" \
     --project="$PROJECT" --region="$REGION"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur et **connectez-vous en tant qu'administrateur**. Le job `chatwoot-prepare` a créé le premier super-administrateur et a fermé la page de configuration publique de Chatwoot : l'e-mail correspond au paramètre `admin_email` (`admin@example.com` sauf si vous l'avez modifié) et le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~chatwoot-admin-password" --format="value(name)" | head -1)"
   ```

   Modifiez l'e-mail et le mot de passe dans votre profil. Un site qui possédait déjà un super-administrateur conserve ses propres utilisateurs et mots de passe. `ENABLE_ACCOUNT_SIGNUP` a pour valeur par défaut `"false"`, de sorte que seuls les utilisateurs invités peuvent s'inscrire ; définissez-le sur `"true"` dans `environment_variables` si vous avez besoin d'une inscription publique en libre-service.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre minimal/maximal d'instances et en cliquant sur **Mettre à jour** (Update) sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Le worker Sidekiq de Chatwoot (distribution des tâches en arrière-plan, notifications, rapports) et ActionCable (mises à jour de l'interface utilisateur en temps réel) s'exécutent de manière co-localisée dans le même conteneur et ne fonctionnent que lorsqu'une requête est traitée ou pendant la fenêtre de maintien à chaud post-requête (`cpu_always_allocated
   = false` par défaut). Pour la production, définissez `min_instance_count >= 1` et `cpu_always_allocated = true` pour maintenir la distribution en arrière-plan continue.

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` (le tag d'image `chatwoot/chatwoot`) dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérez les secrets et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~chatwoot"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + chatwoot-prepare
   ```

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. chatwootdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^chatwoot" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Vérifiez la persistance des pièces jointes** — les fichiers importés résident sur le partage NFS à `storage`-suffixed (`/opt/chatwoot/storage`), et non sur le bucket GCS provisionné automatiquement :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~chatwoot"
   gcloud compute instances list --project="$PROJECT" --filter="name~nfs"   # the shared file server
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer). Le processus web Rails et le worker Sidekiq co-localisé écrivent tous deux dans la même sortie standard (stdout/stderr) du conteneur :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Si un test de disponibilité est activé (`uptime_check_config`), confirmez qu'il est au vert sous Monitoring → Tests de disponibilité (Uptime checks), et examinez Alerting → Stratégies (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Chatwoot.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont été résolus. La sonde de vivacité cible `GET /` et autorise un délai initial de 60 secondes plus jusqu'à 30 nouvelles tentatives à une période de 15 secondes (~8 minutes) — dimensionné pour absorber la fin de `chatwoot-prepare` avant le conteneur de l'application.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Échec du job d'initialisation :** `chatwoot-prepare` dépend de la fin préalable de `db-init` ; si la préparation du schéma échoue avec une erreur de permission sur `CREATE
  EXTENSION`, `db-init` n'a pas pu créer l'extension : recherchez ses lignes `WARNING: could
  not create`. Listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-chatwoot-prepare" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le secret du mot de passe de la base de données existe. N'oubliez pas que Cloud Run accède à Postgres via un socket Unix (`/cloudsql/<instance>`), et non via une boucle de rétroaction TCP `127.0.0.1` — cette forme de boucle ne s'applique qu'à la variante GKE.
- **Les tâches/notifications en arrière-plan ne sont pas distribuées mais l'interface se charge correctement :** Sidekiq ne s'exécute que lorsque le conteneur est actif. Vérifiez `min_instance_count` et `cpu_always_allocated` — à `min=0`/`cpu_always_allocated=false`, Sidekiq fait des pauses entre les requêtes et la fenêtre de maintien à chaud. Le worker s'exécute à l'intérieur du conteneur : lorsqu'il se termine, il est redémarré et le journal indique `the background worker ended`.
- **Échec de la construction de l'image :** consultez l'historique de Cloud Build pour le journal du build ayant échoué. Un tag `application_version` inexistant (par exemple, une valeur par défaut héritée d'une autre application) provoque l'échec du téléchargement avec `MANIFEST_UNKNOWN` — confirmez que le tag existe sur Docker Hub pour `chatwoot/chatwoot`.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `SECRET_KEY_BASE` après le premier démarrage, et de ne jamais désactiver `enable_redis`).

---

## Tâche 6 — Supprimer (Teardown) [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (Trash) (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, les pièces jointes hébergées sur NFS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le Cloud SQL partagé, NFS/Redis, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module construit l'image Chatwoot personnalisée, provisionne Cloud Run, Cloud SQL (PostgreSQL 15 + pgvector), les secrets, le stockage, NFS, Redis, et exécute les jobs enchaînés `db-init` → `chatwoot-prepare` |
| 2 — Accéder et vérifier | Manuel | Le test de santé (`GET /health`) réussit ; les jobs d'initialisation sont confirmés comme réussis ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/jobs, accès à la base de données, vérification de la persistance des pièces jointes |
| 4 — Observer | Manuel | Interrogation de Cloud Logging (web + Sidekiq) ; examen des métriques Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de job d'initialisation, de base de données, de distribution en arrière-plan, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Corbeille) retire toutes les ressources du module |
