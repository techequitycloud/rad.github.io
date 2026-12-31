---
title: "Twenty sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Twenty sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Twenty_GKE.md @ ce7fdd13 sha256:8a0e8ae65782 -->

# Twenty sur GKE Autopilot — Guide de lab {#twenty-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Twenty_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Twenty est une plateforme CRM open-source conçue comme une alternative moderne et conviviale pour les développeurs à Salesforce et HubSpot. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Twenty sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Twenty. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Twenty_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Twenty (GKE)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Twenty_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Notez que `SERVER_URL` et `FRONT_BASE_URL` doivent être définis via `environment_variables` avant la première utilisation. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un service Redis optionnel, le bucket Cloud Storage pour les fichiers importés, compile l'image conteneur et exécute quatre jobs d'initialisation uniques en séquence (`db-init`, puis `twenty-migrate`, puis `twenty-verify` — un job de garde qui fait échouer le déploiement si le schéma s'avère vide — et `create-admin`, qui crée le premier administrateur).
   Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep twenty | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/healthz"   # expect {"status":"ok"} or similar healthy response
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le service si vous ne souhaitez pas attendre.

2. Lisez le mot de passe administrateur. Le job `create-admin` crée l'utilisateur `admin@example.com` et un espace de travail nommé « Twenty » avant que le site ne soit créé, afin qu'aucun visiteur ne puisse se l'approprier. Les **sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite modifier le mot de passe et renommer l'espace de travail dans Twenty. Le secret `APP_SECRET` / `ENCRYPTION_KEY` dans Secret Manager est la clé secrète de signature JWT, et non un mot de passe :

   ```bash
   APP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~twenty-app-secret" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$APP_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en état de marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~twenty"
   kubectl get jobs -n "$NS"          # db-init, twenty-migrate, twenty-verify, create-admin, and any scheduled jobs
   ```

   Les fichiers importés (photos de profil, pièces jointes) sont conservés dans le bucket dont le nom se termine par `-storage`. Il est monté par défaut dans le pod sur `/app/packages/twenty-server/.local-storage`. Pour prouver qu'un fichier survit à un redémarrage, importez une photo de profil dans Twenty, puis :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep -- '-storage$')
   gcloud storage ls -r "gs://$BUCKET/"        # the uploaded file is listed
   kubectl rollout restart deploy -n "$NS"
   kubectl rollout status deploy -n "$NS"
   gcloud storage ls -r "gs://$BUCKET/"        # the same file is still listed
   ```

   Rechargez la page dans Twenty : la photo est toujours là. Testé sur un vrai site Twenty sur GKE le 25 décembre 2026 : avec l'ancien code, le fichier avait disparu après un redémarrage (HTTP 404) ; avec le point de montage par défaut, il était toujours là, identique, après un redémarrage et après un deuxième apply. Vos propres `gcs_volumes` sont ajoutés au montage par défaut (vérifié dans un plan, pas sur un site en cours d'exécution). Sur un site déployé avant l'existence du montage, les fichiers importés précédemment se trouvent à l'intérieur du pod et sont perdus lorsque la mise à jour le remplace. Rien ne les copie ; téléchargez-les depuis Twenty avant d'appliquer la mise à jour.

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. twentydemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^twenty" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (uptime check) sur `/healthz` (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Twenty.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, que `enable_cloudsql_volume` est `true` et que les quatre jobs d'initialisation (`db-init`, `twenty-migrate`, `twenty-verify`, `create-admin`) sont terminés.
- **Échec d'un job d'initialisation :** inspectez les jobs et les journaux de leurs pods :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/db-init
  kubectl logs -n "$NS" job/twenty-migrate
  kubectl logs -n "$NS" job/twenty-verify
  kubectl logs -n "$NS" job/create-admin
  ```
- **« Unable to Reach Back-end » dans l'interface utilisateur sur un pod par ailleurs Ready (spécifique à Twenty) :** l'échec d'un job d'initialisation ne fait PAS échouer le apply du module de lui-même, de sorte qu'un job `twenty-migrate` exécuté en concurrence ou en échec sur un nouveau locataire peut laisser le pod Ready et opérationnel face à une base de données **vide** — chaque requête backend échoue alors avec `relation "core.keyValuePair" does not exist`. C'est exactement le mode de défaillance pour lequel le job de garde `twenty-verify` existe (il fait échouer bruyamment le apply si le schéma `core` ne contient aucune table). Si vous rencontrez tout de même ce problème — par exemple si la garde a été contournée via une surcharge `initialization_jobs` personnalisée —, vérifiez `kubectl logs -n "$NS" job/twenty-migrate` pour détecter une condition de concurrence (race condition) de Cloud SQL sur une instance tout juste provisionnée, puis relancez-le :
  ```bash
  kubectl delete job -n "$NS" twenty-migrate twenty-verify   # allows the next apply to recreate and re-run them
  ```
- **Échec de connexion Redis :** Twenty v0.4+ requiert Redis. Si `enable_redis = true` et les pods ne parviennent pas à démarrer, confirmez que `redis_host` est défini ou que `enable_nfs = true`.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL, les secrets et exécute db-init + twenty-migrate + twenty-verify + create-admin |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; la vérification de l'état (health check) réussit ; connexion en tant que `admin@example.com` avec le mot de passe généré |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de base de données, de job d'init (y compris la garde de base de données vide), de Redis, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
