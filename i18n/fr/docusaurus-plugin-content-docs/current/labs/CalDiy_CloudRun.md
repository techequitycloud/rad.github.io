---
title: "CalDiy sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer CalDiy sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/CalDiy_CloudRun.md @ ce7fdd13 sha256:6d250084ad13 -->

# CalDiy sur Cloud Run — Guide de lab {#caldiy-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CalDiy_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Cal.diy est le fork auto-hébergé sous licence MIT de Cal.com — une plateforme de planification open-source qui élimine les allers-retours liés à la coordination des réunions. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Cal.diy sur Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au jour le jour, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Cal.diy. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalDiy_CloudRun) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Cal.diy (Cloud Run)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, puis examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalDiy_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager (`NEXTAUTH_SECRET`, `CALENDSO_ENCRYPTION_KEY`, le mot de passe du premier administrateur et une clé pour les jobs planifiés), construit l'image conteneur wrapper personnalisée et exécute quatre jobs d'initialisation uniques (`db-init`, `db-migrate`, `seed-app-store` et `cal-prepare`, qui crée le premier administrateur). Elle crée également deux jobs planifiés (`caldiy-cron`, `caldiy-cron-daily`) pour les rappels et le nettoyage de Cal.diy. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et le build de l'image représentent la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agagnostiques (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~cal" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et que sa couche de session NextAuth est prête :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/auth/session"
   # expect 200
   ```

   > **Remarque sur le premier démarrage :** Cal.diy exécute une étape de réécriture d'URL et des migrations Prisma avant de pouvoir traiter les requêtes. La sonde de vivacité (startup probe) autorise jusqu'à 6 minutes. Si vous observez une réponse autre que 200, attendez 2 à 3 minutes et réessayez.

2. **Connectez-vous en tant qu'administrateur.** Ouvrez `$SERVICE_URL` dans un navigateur. Le job `cal-prepare` a créé le premier administrateur avant que le site ne devienne public : l'e-mail correspond au paramètre `admin_email` (`admin@example.com` sauf modification de votre part) et le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~caldiy-admin-password" --format="value(name)" | head -1)"
   ```

   Les visiteurs ne peuvent pas s'inscrire eux-mêmes. Cal.diy n'ouvre ses pages d'administration qu'après l'activation de l'authentification à deux facteurs (**Settings → Security**) et une nouvelle connexion. Un site comptant déjà des utilisateurs conserve ces derniers ainsi que leurs mots de passe.

3. Confirmez que les secrets spécifiques à l'application ont été créés automatiquement :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~cal" \
     --format="table(name,createTime)"
   ```

   Vous devriez voir des secrets correspondant à `*-nextauth-secret`, `*-encryption-key`, `*-admin-password` et `*-cron-api-key`.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification du service, la mise à l'échelle constitue donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~cal"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init, scheduled and backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" \
     --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. caldiydemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^caldiy" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Un **test de disponibilité** (uptime check) n'existe que si vous l'avez activé (`uptime_check_config`, désactivé par défaut) et que vous maintenez au moins une instance en cours d'exécution (`min_instance_count` supérieur ou égal à 1) ; si c'est le cas, confirmez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Cal.diy.

- **Révision malsaine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Boucle de démarrage / 503 sur `/api/auth/session` :** Cal.diy exécute une passe de réécriture d'URL, des migrations Prisma et un amorçage de boutique d'applications (app-store seed) avant de pouvoir traiter les requêtes. La sonde de vivacité (startup probe) autorise 6 minutes ; si l'instance est arrêtée avant ce délai, vérifiez que `startup_probe.failure_threshold` n'a pas été réduit en deçà de la valeur par défaut. Confirmez également que `memory_limit` est d'au moins `2Gi` — des arrêts dus à un manque de mémoire (OOM kills) surviennent avant que l'application ne soit prête.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que les quatre jobs d'initialisation se sont terminés avec succès.
- **Échec des jobs d'initialisation :** listez les exécutions et lisez les journaux du job défaillant :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="name~cal"
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-db-migrate" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-cal-prepare" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Le site ne démarre pas et son journal indique qu'il n'a pas d'utilisateurs :** le job `cal-prepare` n'a pas créé l'administrateur. Lisez le journal de ce job, puis redéployez.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour lire le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL, les secrets, et exécute l'initialisation/la migration/l'amorçage de la base de données ainsi que le job qui crée l'administrateur |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connexion en tant qu'administrateur ; secrets confirmés |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et (facultatif) du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des révisions, du démarrage, de la base de données, des jobs d'init, du build et des problèmes IAM |
| 6 — Supprimer | Automated | La suppression (corbeille) supprime toutes les ressources du module |
