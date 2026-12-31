---
title: "Mixpost on Cloud Run — Guide de lab"
description: "Lab pratique : déployer Mixpost sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Mixpost_CloudRun.md @ 2ea88681 sha256:54f625bb00b3 -->

# Mixpost on Cloud Run — Guide de lab {#mixpost-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Mixpost est une plateforme open source d'auto-hébergement, de planification et de gestion de réseaux sociaux — une alternative à Buffer/Hootsuite pour composer, planifier, publier et analyser des posts sur plusieurs comptes sociaux depuis un seul tableau de bord. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Mixpost on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités produit de Mixpost. Pour la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Comprendre comment les posts planifiés sont publiés lorsque le site est mis à l'échelle à zéro, et comment modifier l'intervalle.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, l'hôte NFS/Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle de **propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**), puis ouvrez **Mixpost (Cloud Run)** dans la liste des **Modules de la plateforme** (**Platform Modules**), choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît, puis cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run (l'image préconstruite `inovector/mixpost` — aucun build personnalisé), une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager (le `APP_KEY` Laravel, le mot de passe du premier compte et le mot de passe de la base de données), un bucket Cloud Storage, met en miroir l'image préconstruite dans Artifact Registry et exécute deux jobs ponctuels : `db-init` crée la base de données de l'application et l'utilisateur, et `first-account` crée le premier compte. Elle crée également un job planifié, `<service>-mixpost-publish`, qui publie les posts arrivant à échéance toutes les 5 minutes. Les premiers déploiements prennent environ **15 à 30 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~mixpost" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est accessible. Le démarrage et la sonde de vivacité sollicitent `/`, ce à quoi Mixpost répond par une redirection vers sa page de connexion :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 302
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous. Le job `first-account` a créé le seul compte avant que le site ne devienne public : l'e-mail est le paramètre `mixpost_admin_email` (par défaut `admin@example.com`) et le mot de passe est généré. Lisez-le (la sortie `admin_password_secret` indique le nom du secret) et changez-le après la première connexion :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~mixpost.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (**Update**) sur la page de détails du déploiement — le module gère la spécification du service, la mise à l'échelle constitue donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Le maximum est fixé à 1 par défaut : chaque conteneur exécute le planificateur et les workers de file d'attente de Mixpost, de sorte qu'avec plus d'un réplica, un post planifié peut être traité plusieurs fois. N'augmentez `max_instance_count` que si vous l'acceptez.

3. **Comprenez comment les posts planifiés sont publiés.** Ce module utilise par défaut `min_instance_count = 0` et `cpu_always_allocated = false` (démarrage à froid, facturation basée sur les requêtes). Le worker de file d'attente de Mixpost et le planificateur Laravel s'exécutent à l'intérieur du conteneur web, ils s'arrêtent donc lorsque le site est mis à l'échelle à zéro. Le job planifié `<service>-mixpost-publish` publie à la place les posts arrivant à échéance, avec un retard maximal d'environ 5 minutes. Examinez ses exécutions :

   ```bash
   gcloud run jobs executions list --job="${SERVICE}-mixpost-publish" \
     --project="$PROJECT" --region="$REGION"
   ```

   - Modifiez l'intervalle avec `scheduler_schedule` et appliquez les modifications via **Mettre à jour** (**Update**). La valeur par défaut (`*/5 * * * *`) coûte environ 10 $ par mois selon le tarif public, car chaque exécution est facturée pour au moins une minute ; un intervalle de 15 minutes en coûte un tiers.
   - Le job se contente de publier. Mixpost ne rafraîchit les statistiques des comptes connectés que lorsque le site est utilisé.
   - Pour que tout soit à l'heure, définissez `cpu_always_allocated = true` **et** `min_instance_count = 1`, puis désactivez le job avec `scheduler_schedule = ""`. Un réplica est alors facturé en continu.

4. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (**Update**) ; une nouvelle image est récupérée et une nouvelle révision est déployée — il n'y a pas de job de migration séparé, car l'image exécute `php artisan migrate --force` à chaque démarrage.

5. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~mixpost"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, the publishing job + any scheduled backup jobs
   ```

6. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. mixpostdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mixpost" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre de réplicas (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (désactivé par défaut — `uptime_check_config.enabled = false`) ; activez-le pour un déploiement de production et vérifiez qu'il passe au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus susceptibles d'être rencontrés. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Mixpost.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de démarrage (délai initial de 60s, seuil de défaillance élevé pour le premier démarrage) et la sonde de vivacité sont de type HTTP sur `/`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le job `db-init` s'est terminé. Ce module utilise par défaut `enable_cloudsql_volume =
  false` (TCP/IP privée, et non le socket Auth Proxy) — si l'application ne peut pas joindre la base de données, vérifiez l'environnement de la révision déployée pour voir si un chemin de socket ou TCP est réellement actif.
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Posts planifiés non publiés :** attendez au moins 5 minutes après l'heure d'échéance. Vérifiez ensuite que `scheduler_schedule` n'est pas vide, et examinez les exécutions du job `<service>-mixpost-publish` (voir la tâche 3, étape 3).
- **Identifiants de connexion inconnus :** le job `first-account` crée le compte `mixpost_admin_email` avec le mot de passe généré (tâche 2). Il ne fait rien sur un site qui possède déjà un compte, et le secret ne suit pas un mot de passe que vous modifiez dans Mixpost.
- **Le site ne démarre pas et son journal indique qu'il n'a pas de compte :** le job `first-account` a échoué. Lisez son journal, puis relancez **Mettre à jour** (**Update**).
- **Erreurs 403 / autorisations :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration et valeurs par défaut judicieuses* (*Configuration Pitfalls & Sensible Defaults*) du Guide de configuration pour connaître les spécificités propres à certains paramètres (notamment la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage, ainsi que l'immutabilité de `application_database_name` / `application_database_user`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Trash**) (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le serveur Cloud SQL partagé, l'hôte NFS/Redis, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), les secrets, le bucket de stockage, le job de publication planifiée, et exécute `db-init` |
| 2 — Accéder et vérifier | Manual | Le contrôle de santé réussit ; connectez-vous en tant que `mixpost_admin_email` avec le mot de passe généré et changez-le |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, vérifier le job de publication planifiée, les secrets/sau sauvegardes, l'accès à la BD |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et (éventuellement) le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de base de données, de planification et d'IAM |
| 6 — Supprimer | Automated | La suppression (Corbeille) supprime toutes les ressources du module |
