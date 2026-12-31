---
title: "Firefly III sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Firefly III sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/FireflyIII_GKE.md @ 12d6f1a9 sha256:17129a07edc8 -->

# Firefly III sur GKE Autopilot — Guide de lab {#firefly-iii-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–90 minutes

Firefly III est un gestionnaire de finances personnelles gratuit, open source et auto-hébergé permettant de suivre les comptes, les transactions, les budgets, les factures et les opérations récurrentes. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Firefly III sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Firefly III. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à la charge de travail en cours d'exécution et la vérifier, définir `APP_URL` et vous connecter en tant que propriétaire créé par le déploiement.
- Effectuer des opérations de jour 2 — inspecter les pods, mettre à l'échelle, mettre à jour, gérer les secrets et les sauvegardes, et configurer le point de terminaison cron.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** authentifiés : `gcloud auth login`, `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export NAMESPACE="<workload-namespace>"   # from the deployment Outputs
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Firefly III (GKE)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), configurez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FireflyIII_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet apporté, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne la charge de travail GKE Autopilot (Deployment, Service et Gateway), une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (le `APP_KEY` Laravel, `STATIC_CRON_TOKEN`, le mot de passe du propriétaire et le mot de passe de la base de données), un bucket de téléversement Cloud Storage, un volume NFS/Filestore pour les pièces jointes, et exécute deux jobs uniques : `db-init` (création du rôle et de la base de données) puis `firefly-prepare`, qui, sur un nouveau site, crée le schéma et le compte propriétaire avant que le site ne soit public. Les premiers déploiements prennent environ **20 à 35 minutes**.

3. Récupérez les identifiants du cluster et découvrez les ressources :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"
   kubectl get pods,svc -n "$NAMESPACE"
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Une fois que la Gateway dispose d'une adresse, **définissez `APP_URL`** sur l'hôte externe afin que Firefly III génère des liens absolus corrects. Pour ce faire, utilisez `application_domains` / `environment_variables` et **Update**, ou patchez le Deployment :

   ```bash
   SVC=$(kubectl get deploy -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')
   kubectl patch deploy "$SVC" -n "$NAMESPACE" \
     -p '{"spec":{"template":{"spec":{"containers":[{"name":"fireflyiii","env":[
       {"name":"APP_URL","value":"'"$URL"'"}
     ]}]}}}}'
   ```

2. Confirmez que la charge de travail est saine via le point de terminaison non authentifié `/status` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/status"   # expect 200
   ```

3. **Connectez-vous en tant que propriétaire.** Le déploiement a créé le compte avec l'adresse e-mail indiquée dans `admin_email` (`admin@example.com` par défaut), et l'inscription publique est fermée. Lisez son mot de passe, puis ouvrez `/login` à cette adresse :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~fireflyiii-admin-password" --format="value(name)" | head -1)"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter les pods et les événements :**

   ```bash
   kubectl get pods -n "$NAMESPACE"
   kubectl describe pod -n "$NAMESPACE" -l app="$SVC"
   kubectl logs -n "$NAMESPACE" deploy/"$SVC" --tail=100
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** — le module gère la spécification du Deployment. GKE requiert au moins un réplica (replica) ; il n'y a pas de mise à l'échelle à zéro. `session_affinity = ClientIP` maintient la session d'un utilisateur sur un même pod.

3. **Mettre à jour la version de l'application** dans la plateforme RAD et l'appliquer via **Update** ; une mise à jour continue (rolling update) remplace le pod et l'image migre automatiquement le schéma au démarrage.

4. **Configurer le point de terminaison cron** pour que les transactions récurrentes, les rappels de factures et les auto-budgets s'exécutent. Lisez le jeton et déclenchez-le manuellement, puis créez un CronJob Kubernetes quotidien (ou utilisez le paramètre `cron_jobs`) :

   ```bash
   CRON_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cron-token" --format="value(name)" --limit=1)
   TOKEN=$(gcloud secrets versions access latest --secret="$CRON_SECRET" --project="$PROJECT")
   curl -s "$URL/api/v1/cron/$TOKEN"
   ```

5. **Ouvrir une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. fireflyiiidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^fireflyiii" --limit=1)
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
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
     --project="$PROJECT" --limit=50
   ```

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord de la charge de travail GKE et examinez le CPU/la mémoire des pods, les redémarrages et la latence des requêtes. Examinez les métriques Cloud SQL pour les connexions et le CPU. Si vous avez activé un test de disponibilité (uptime check), confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Firefly III.

- **Pod non Ready / CrashLoopBackOff :** inspectez le pod et les journaux à la recherche d'erreurs de démarrage et confirmez que les secrets/variables d'environnement sont résolus. La sonde de vivacité (liveness probe) utilise TCP sur le port 8080 ; la sonde de disponibilité (readiness) cible `/status`.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app="$SVC"
  kubectl logs -n "$NAMESPACE" deploy/"$SVC" --previous --tail=100
  ```
- **Erreurs de connexion à la base de données :** sur GKE, la connexion s'effectue en boucle locale via le sidecar Cloud SQL Auth Proxy (`DB_HOST = 127.0.0.1`, `PGSQL_SSL_MODE = prefer`). Forcer `require` échoue avec le message « SSL is not enabled on the server ». Confirmez que le sidecar est en cours d'exécution et que `db-init` s'est terminé.
- **`Firefly III was not started: the site has no users yet` :** le job `firefly-prepare` n'a pas créé le propriétaire, et le site refuse de s'exécuter sans lui. Lisez les journaux de ce job, puis redéployez avec **Update**.
- **Échec du job d'initialisation :** `kubectl get jobs -n "$NAMESPACE"` puis lisez les journaux du pod du job en échec.
- **Liens absolus / redirections incorrects :** confirmez que `APP_URL` est défini sur l'hôte externe.
- **Transactions récurrentes ne s'exécutant pas :** vérifiez qu'un CronJob quotidien appelle `/api/v1/cron/<STATIC_CRON_TOKEN>`.
- **Pièces jointes téléversées qui disparaissent :** confirmez que `enable_nfs = true` et le volume NFS sont montés sur `/var/lib/fireflyiii`.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et le Service GKE, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, le volume NFS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, le bucket de téléversement, le NFS, et exécute les jobs `db-init` et `firefly-prepare` |
| 2 — Accéder et vérifier | Manuel | Définir `APP_URL` ; `/status` renvoie 200 ; se connecter en tant que propriétaire |
| 3 — Exploiter | Manuel | Inspecter les pods, mettre à l'échelle, mettre à jour la version, configurer le cron, gérer les secrets/sau sauvegardes, accès à la BD |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes de pod, de base de données, de job d'init, d'URL, de cron et de NFS |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
