---
title: "LimeSurvey sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez LimeSurvey sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/LimeSurvey_GKE.md @ ce7fdd13 sha256:67fba8b02bce -->

# LimeSurvey sur GKE Autopilot — Guide de lab {#limesurvey-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

LimeSurvey est une plateforme de sondages et de questionnaires en ligne libre et open-source (PHP/Yii) prenant en charge un nombre illimité de sondages, le branchement conditionnel, les quotas et les enquêtes multilingues. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **LimeSurvey on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de création de sondages de LimeSurvey. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris la première connexion super-admin.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Filestore/NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LimeSurvey (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LimeSurvey_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager (`ADMIN_PASSWORD` et le mot de passe de la base de données), un dossier réseau partagé (NFS) pour le répertoire des téléchargements, un bucket Cloud Storage `limesurvey-uploads`, construit l'image de conteneur et exécute le job `db-init` (base de données et utilisateur vides) ainsi que le job `limesurvey-setup` (clé de chiffrement et tables). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et de Filestore représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep limesurvey | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès & vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. La sonde de vivacité (liveness) de LimeSurvey est un `GET /` non authentifié sur la page d'accueil (délai initial de 300 s, 3 échecs) — prévoyez quelques minutes pour la passerelle (Gateway) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

3. Récupérez le mot de passe super-admin généré automatiquement depuis Secret Manager :

   ```bash
   gcloud secrets versions access latest --secret=secret-<resource-prefix>-limesurvey-admin-password \
     --project="$PROJECT"
   ```

4. Ouvrez `$URL` dans un navigateur et connectez-vous au panneau d'administration (`/admin`) en tant que `admin` / `admin@example.com` en utilisant le mot de passe récupéré ci-dessus. Créez un sondage de test pour confirmer que la base de données et les chemins de téléchargement NFS fonctionnent tous les deux de bout en bout.

---

## Tâche 3 — Exploitation & maintien en condition opérationnelle (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et PVC :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Conservez `max_instance_count = 1` sauf si le comportement de partage de session est vérifié — LimeSurvey conserve l'état de session PHP, et `session_affinity = ClientIP` est défini par défaut pour maintenir les requêtes d'un client sur le même pod.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et une mise à jour glissante (rolling update) remplace les pods. `latest` pointe vers la version exacte `6.17.18-261222-apache` via l'argument de build spécifique à l'application `LIMESURVEY_VERSION`, il n'y a donc pas de mise à niveau de schéma imprévue.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~limesurvey"
   kubectl get jobs -n "$NS"          # db-init job
   gcloud filestore instances list --project="$PROJECT"
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. limesurveydemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^limesurvey" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Vérifiez également les métriques de capacité et de débit de l'instance Filestore, car les téléchargements de sondages s'y accumulent. Le module peut provisionner un **test de disponibilité** (uptime check) lorsqu'il est activé ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage & débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de LimeSurvey.

- **Pod prêt (Ready) mais chaque page renvoie une erreur 500 avec "table settings_global not found" :** des tables sont manquantes. Le job `limesurvey-setup` arrête normalement le déploiement dans ce cas. Vérifiez son journal dans l'explorateur de journaux (Logs Explorer) et le journal du pod.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Le pod se ferme immédiatement au démarrage :** `ADMIN_PASSWORD` est requis — le conteneur s'arrête sans lui. Confirmez que le secret a bien été matérialisé dans l'espace de noms via le pilote CSI Secret Store.
- **Le job `db-init` a échoué :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Les ressources téléchargées disparaissent après le redémarrage d'un pod :** confirmez `enable_nfs = true` et vérifiez que l'instance Filestore est accessible — sans NFS, `/var/www/html/upload` est éphémère par pod.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le sidecar cloud-sql-proxy (boucle locale `127.0.0.1:3306`, nécessite `enable_cloudsql_volume = true`) s'exécute aux côtés du conteneur de l'application.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris la règle critique de ne jamais rétrograder le moteur `InnoDB` forcé, et de ne jamais renommer `application_database_name`/`application_database_user` après le premier déploiement).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, le dossier réseau partagé, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), Filestore (NFS), le bucket de stockage, les secrets, et exécute db-init |
| 2 — Accès & vérification | Manual | Connexion au cluster ; le test de santé réussit ; récupération du mot de passe admin ; définition de PUBLIC_URL ; connexion et création d'un sondage de test |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Supprimer | Automated | La suppression (Trash) efface toutes les ressources du module |
