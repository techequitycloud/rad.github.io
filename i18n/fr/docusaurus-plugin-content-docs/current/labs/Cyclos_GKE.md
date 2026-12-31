---
title: "Cyclos sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Cyclos sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Cyclos_GKE.md @ ce7fdd13 sha256:3094d668b5a9 -->

# Cyclos sur GKE Autopilot — Guide de lab {#cyclos-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Cyclos_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Cyclos est une plateforme bancaire et de paiement utilisée par les institutions de microfinance, les caisses de crédit et les réseaux de monnaie complémentaire. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Cyclos sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Cyclos. Pour la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Cyclos_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont compris dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Cyclos (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Cyclos_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un bucket de stockage de fichiers GCS, compile l'image conteneur et exécute un job unique d'initialisation de la base de données (installe les six extensions PostgreSQL requises et crée la base de données et l'utilisateur de l'application). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps). Cyclos initialise ensuite son schéma au premier démarrage, ce qui ajoute 2 à 5 minutes supplémentaires avant que le service ne soit pleinement opérationnel.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep cyclos | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Confirmez que le service est sain et entièrement initialisé (l'endpoint `/api` ne renvoie un code HTTP 200 qu'une fois le contexte Spring de Cyclos et le schéma de base de données prêts) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}" "$URL/api"   # expect 200
   ```

3. Lisez le mot de passe de configuration (le nom du secret correspond également à la sortie de déploiement `setup_password_secret`) :

   ```bash
   SETUP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cyclos AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$SETUP_SECRET" --project="$PROJECT"
   ```

   Ouvrez l'interface web de Cyclos à l'adresse `$URL` dans un navigateur. Lorsque le navigateur le demande, saisissez le nom d'utilisateur `setup` et ce mot de passe. Terminez ensuite la configuration de Cyclos et créez l'administrateur. La configuration nécessite un compte auprès du serveur de licences Cyclos. Ensuite, le navigateur ne demandera plus le mot de passe de configuration et vous vous connecterez avec l'administrateur que vous avez créé.

   Le mot de passe de la base de données et le secret du superutilisateur PostgreSQL se trouvent également dans Secret Manager pour les opérations d'infrastructure (il ne s'agit pas des identifiants de l'administrateur Cyclos) :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~cyclos"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration et non une action manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). Remarque : l'édition communautaire (Community Edition) de Cyclos utilise par défaut un réplica unique ; l'augmentation au-delà d'un réplica nécessite une configuration de clustering Hazelcast.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~cyclos"
   kubectl get jobs -n "$NS"          # DB-init and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. cyclosdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^cyclos" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^cyclos" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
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

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Cyclos.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Démarrage lent ou échecs de sonde :** Cyclos initialise son schéma PostgreSQL au premier démarrage (2 à 5 minutes). La sonde de vivacité et la sonde de disponibilité ciblent toutes deux `/api`, qui ne renvoie un code HTTP 200 qu'une fois Cyclos entièrement initialisé. Si les pods sont éliminés avant la fin de l'initialisation du schéma, augmentez les paramètres de la sonde de démarrage `failure_threshold` ou `initial_delay_seconds` dans la configuration de la plateforme RAD.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données s'est matérialisé dans l'espace de noms et que le job `db-init` s'est terminé.
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait « oublier » le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), GCS, les secrets et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit sur `/api` ; saisie du mot de passe de configuration ; création de l'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, d'initialisation du schéma, de base de données, de planification et de tirage d'image |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
