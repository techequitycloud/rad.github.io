---
title: "Django sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Django sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Django_GKE.md @ ce7fdd13 sha256:a3eeb0a09dd4 -->

# Django sur GKE Autopilot — Guide de lab {#django-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Django_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Django est un framework web Python éprouvé qui favorise le développement rapide et
une conception propre et pragmatique. Ce lab vous guide à travers tout le cycle de vie
opérationnel du module **Django on GKE Autopilot** sur Google Cloud : déploiement,
accès et vérification, exploitation au quotidien, observation, diagnostic des
problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**,
et non sur les fonctionnalités du produit Django. Pour la liste complète des services
approvisionnés et chaque paramètre de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Django_GKE) — ce
lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez
  pas besoin de le déployer vous-même au préalable — la plateforme détecte
  automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce
  module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Django (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur le **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), configurez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Django_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une
   base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager, un partage
   NFS Filestore et un bucket de médias Cloud Storage, builde l'image de conteneur et
   exécute deux jobs uniques : `db-init` (crée la base de données, l'utilisateur et les
   extensions PostgreSQL) et `db-migrate` (exécute `manage.py migrate` et
   `collectstatic`). Les premiers apply prennent environ **20 à 35 minutes**
   (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep django | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/"   # expect HTTP 200
   ```

2. Aucun superutilisateur n'est créé par défaut et il n'y a pas de page d'inscription. Le point d'entrée en crée un au
   démarrage lorsque `DJANGO_SUPERUSER_USERNAME` et `DJANGO_SUPERUSER_PASSWORD` sont définis. Placez le mot
   de passe dans un secret Secret Manager personnel et nommez-le dans `secret_environment_variables`. Si vous
   l'avez fait, connectez-vous au panneau d'administration à l'adresse `$URL/admin/` avec ce nom et le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret="<your-superuser-secret>" --project="$PROJECT"
   ```

   Le secret auto-généré `SECRET_KEY` suit le modèle
   `secret-<resource_prefix>-django-key`. La documentation produit de Django
   traite du panneau d'administration et des fonctionnalités de l'application.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler
   horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification de la charge de travail, la mise à l'échelle est donc
   un changement de configuration et non une modification manuelle `kubectl scale` (une
   modification manuelle serait annulée lors du prochain apply).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée et une mise à jour glissante (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~django"
   kubectl get jobs -n "$NS"          # db-init, db-migrate, and any scheduled jobs
   kubectl get cronjobs -n "$NS"      # any cron_jobs configured at deploy time
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. djangodemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^django" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation
   du processeur et de la mémoire des pods, les compteurs de redémarrage et les
   métriques de requêtes. Le module provisionne également un **test de disponibilité**
   (quand il est activé) ; consultez Monitoring → Uptime checks et
   Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Django.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL
  est `RUNNABLE`, que le secret du mot de passe de la base de données a été matérialisé
  dans l'espace de noms et que les deux jobs d'initialisation sont terminés.
- **Échec du job d'initialisation :** inspectez les jobs et les journaux de leurs pods :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/db-init
  kubectl logs -n "$NS" job/db-migrate
  ```
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod`
  pour des problèmes de ressources ou de quota (n'oubliez pas que `quota_memory_requests` /
  `quota_memory_limits` doivent utiliser des suffixes d'unités binaires tels que `4Gi`),
  et confirmez que le service LoadBalancer s'est vu attribuer une IP.
- **Erreurs de récupération d'image (image pull) :** confirmez que l'image existe dans
  Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail
et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager,
les buckets GCS, le partage NFS Filestore et les images Artifact Registry. Les ressources
appartenant à **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL
partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL, NFS, GCS, les secrets et exécute db-init + db-migrate |
| 2 — Accès et vérification | Manual | Connexion au cluster ; le test de santé réussit ; connexion au panneau d'administration |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/jobs, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, sonde de santé, base de données, job d'initialisation, planification et récupération d'image |
| 6 — Supprimer | Automated | La suppression (Delete / corbeille) retire toutes les ressources du module |
