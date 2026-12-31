---
title: "Infisical sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Infisical sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Infisical_GKE.md @ ce7fdd13 sha256:00a5a3158ea5 -->

# Infisical sur GKE Autopilot — Guide de lab {#infisical-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Infisical_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 75 minutes

Infisical est une plateforme open source de gestion des secrets chiffrée de bout en bout : les équipes et les pipelines CI/CD y stockent, injectent et font pivoter les secrets applicatifs à partir d'une plateforme unique. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Infisical sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Infisical. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Infisical_GKE) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et initialiser le premier compte administrateur.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Infisical (GKE)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Infisical_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne la charge de travail GKE (un workload `Deployment` sans état derrière une Gateway dotée d'une IP statique réservée), une base de données Cloud SQL (PostgreSQL 15), ses secrets Secret Manager (`ENCRYPTION_KEY`, `AUTH_SECRET`, `ADMIN_PASSWORD` et le mot de passe de la base de données), compile l'image conteneur personnalisée et exécute le job `db-init`. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL, le build de l'image personnalisée et la Gateway occupent l'essentiel de ce temps).

3. Une fois l'opération terminée, récupérez les identifiants du cluster et découvrez les ressources :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NAMESPACE=$(kubectl get ns -o name | grep infisical | sed 's|namespace/||' | head -1)
   SERVICE=$(kubectl get svc -n "$NAMESPACE" -o name | grep infisical | sed 's|service/||' | head -1)
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Namespace: $NAMESPACE"
   echo "Service:   $SERVICE"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le service si vous ne souhaitez pas attendre.

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain et connecté à sa base de données. Infisical expose un point de terminaison de statut non authentifié :

   ```bash
   curl -s "$URL/api/status"   # expect HTTP 200 with a JSON body
   ```

2. **Vérifiez que le site dispose de son administrateur.** Le serveur le crée lors de son démarrage ; jusqu'alors, n'importe quelle personne ouvrant le site peut s'y inscrire en tant qu'administrateur :

   ```bash
   curl -s "$URL/api/v1/admin/config" | grep -o '"initialized":[a-z]*'   # expect true
   ```

   Un paramètre `site_url` vide désigne l'adresse que la plateforme attribue au site. Ne le définissez que pour un domaine personnalisé.

3. Récupérez le mot de passe administrateur généré et connectez-vous à l'adresse `$URL` :

   ```bash
   gcloud secrets versions access latest \
     --secret="$(gcloud secrets list --project="$PROJECT" \
       --filter="name~infisical-admin-password" --format='value(name)')" \
     --project="$PROJECT"
   ```

   L'e-mail de l'administrateur correspond au paramètre `admin_email` du module (valeur par défaut : `admin@example.com`). Si le compte n'existe toujours pas, consultez les logs du pod du job (tâche 5).

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail et ses pods :**

   ```bash
   kubectl get pods,svc,hpa -n "$NAMESPACE"
   kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=100
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration, pas une édition manuelle `kubectl`.

3. **Mettez à jour le tag de version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et un nouveau déploiement progressif démarre. `"latest"` pointe vers une version stable connue et épinglée en tant qu'argument de build Dockerfile.

4. **Gérez les secrets et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~infisical"
   kubectl get jobs -n "$NAMESPACE"   # db-init + admin-bootstrap
   ```

5. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. infisicaldemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^infisical" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
     --project="$PROJECT" --limit 50
   ```

2. **Surveillance** — examinez les métriques de la charge de travail GKE (utilisation du processeur et de la mémoire, mise à l'échelle HPA) et les métriques Cloud SQL. Le module peut provisionner un **test de disponibilité** (uptime check) via `uptime_check_config` ; si cette option est activée, vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'Infisical.

- **Pod not Ready / CrashLoopBackOff :** les sondes de démarrage et de vivacité ciblent le code HTTP `/api/status`, qui ne renvoie un code 2xx qu'une fois que les connexions à la base de données (et à Redis, si activé) sont saines — prévoyez le délai/seuil par défaut généreux lors du premier démarrage.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app=infisical
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=200
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé. Vérifiez que le conteneur sidecar Cloud SQL Auth Proxy est en cours d'exécution (`enable_cloudsql_volume =
  true`).
- **Le site n'a pas d'administrateur** (`"initialized":false` à la tâche 2 ; le déploiement se termine alors par une erreur mentionnant `admin-bootstrap`) : recherchez `[admin-bootstrap]` dans les logs du site. Le serveur effectue des tentatives pendant 10 minutes après chaque démarrage.
  ```bash
  kubectl logs -n "$NAMESPACE" "deployment/$SERVICE" --all-containers --tail=-1 | grep admin-bootstrap
  ```
- **Crash au démarrage lié à `REDIS_URL` / `REDIS_SENTINEL_HOSTS` / `REDIS_CLUSTER_HOSTS` devant être définis :** confirmez que `enable_redis` a été correctement transmis et, si `redis_auth` est défini, que le secret Redis s'est propagé.
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter les logs du build en échec.
- **Erreurs IAM / Workload Identity :** vérifiez les rôles IAM du compte de service de la charge de travail et la liaison Workload Identity.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `ENCRYPTION_KEY` après le premier démarrage, et l'exigence `site_url` mentionnée ci-dessus).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (RAD « oublie » simplement le déploiement). La commande Delete supprime tout ce que le module a créé — la charge de travail et le service GKE, l'IP statique réservée, la base de données Cloud SQL et les secrets Secret Manager. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le service Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, compile l'image personnalisée et exécute `db-init` |
| 2 — Accès et vérification | Manual | Le test de santé réussit ; connectez-vous avec le mot de passe administrateur généré |
| 3 — Exploiter | Manual | Inspecter les pods, mettre à l'échelle, mettre à jour la version, gérer les secrets/jobs, accès à la base de données |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques GKE/Cloud SQL et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de pods, de base de données, de job d'initialisation, de build et d'IAM |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module |
