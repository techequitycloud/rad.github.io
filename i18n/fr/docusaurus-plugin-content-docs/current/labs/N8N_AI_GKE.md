---
title: "N8N_AI on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez N8N_AI sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/N8N_AI_GKE.md @ ce7fdd13 sha256:0212d0039593 -->

# N8N_AI on GKE Autopilot — Guide de lab {#n8n_ai-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

n8n AI est une plateforme d'automatisation de workflows open source étendue avec des capacités d'IA intégrées. En plus de la charge de travail n8n principale, elle déploie deux Deployments Kubernetes compagnons — **Qdrant** (une base de données vectorielle pour les embeddings et la recherche sémantique) et **Ollama** (un serveur d'inférence de LLM local) —, le tout s'exécutant dans le même espace de noms avec des services ClusterIP uniquement, permettant des workflows d'agents IA, des pipelines RAG et des chatbots intelligents sur votre propre infrastructure, sans dépendance envers des API d'IA externes. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **N8N_AI on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit n8n. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder aux charges de travail n8n, Qdrant et Ollama en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — est modifié ultérieurement avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **N8N AI (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des logs en temps réel.

2. La plateforme déploie n8n, Qdrant et Ollama en tant que Deployments Kubernetes dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager, un stockage NFS partagé, un bucket GCS pour la persistance des données d'IA, et exécute deux jobs ponctuels : `db-init` (la base de données) et `n8n-prepare` (le compte propriétaire). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep n8nai | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que toutes les charges de travail s'exécutent et trouvez l'adresse externe :

   ```bash
   kubectl get pods,svc,deploy,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Le site est publié via une Gateway dotée d'une adresse HTTPS sur `nip.io` ; son Service n'a pas d'adresse IP externe propre. La Gateway peut prendre 5 à 15 minutes après le déploiement pour répondre, et son certificat jusqu'une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80` et `http://localhost:8080/`.

2. Confirmez que n8n est opérationnel (la sonde de démarrage cible `GET /` sur le port 5678) :

   ```bash
   curl -s "${URL}/"
   ```

   Une redirection ou la page de connexion de n8n indique un service opérationnel.

3. Confirmez que les services Qdrant et Ollama au sein du cluster sont prêts :

   ```bash
   # Qdrant should have a ClusterIP on port 6333; Ollama on port 11434
   kubectl get svc -n "$NS" | grep -E "qdrant|ollama"
   kubectl get pods -n "$NS" | grep -E "qdrant|ollama"
   ```

4. Ouvrez `$URL` dans un navigateur et connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et le mot de passe provenant du secret `secret-<tenant><hash>-n8nai-admin-password` (sortie `admin_password_secret`). Le job `n8n-prepare` a créé ce propriétaire avant que le site ne soit public :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   La clé de chiffrement n8n est générée automatiquement et stockée dans Secret Manager — effectuez-la sauvegardez-la avant de détruire le module, car tous les identifiants enregistrés sont chiffrés avec celle-ci.

   ```bash
   ENC_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai AND name~encryption" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ENC_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — deployments, pods, HPA (n8n) et volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

   Qdrant et Ollama s'exécutent en tant que Deployments à réplica unique fixes aux côtés de n8n, qui est régi par un HPA.

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Le module exécute au plus une copie de n8n, sauf si vous configurez le mode file d'attente (queue mode).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite, l'ancien pod n8n s'arrête et un nouveau démarre (le site utilise un stockage NFS partagé), attendez-vous donc à une courte interruption.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~n8nai"
   kubectl get jobs,cronjobs -n "$NS"   # db-init, n8n-prepare and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. n8naidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   # n8n workload logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -l app=n8nai -o jsonpath='{.items[0].metadata.name}')" --tail=50

   # Qdrant logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" | grep qdrant | awk '{print $1}')" --tail=30

   # Ollama logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" | grep ollama | awk '{print $1}')" --tail=30
   ```

   Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les événements de mise à l'échelle HPA pour n8n. Le module provisionne un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de n8n.

- **Pod Not Ready / CrashLoopBackOff :** inspectez les événements et les journaux pour les trois charges de travail :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la BD a bien été matérialisé dans l'espace de noms et que le job `db-init` s'est terminé.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  kubectl logs -n "$NS" job/<n8n-prepare-job-name>
  ```
- **Qdrant ou Ollama injoignables depuis n8n :** confirmez que les pods compagnons sont en cours d'exécution (Running) et que `QDRANT_URL` / `OLLAMA_HOST` sont injectés dans les pods n8n.
  ```bash
  kubectl describe pod -n "$NS" -l app=n8nai | grep -E "QDRANT_URL|OLLAMA_HOST"
  ```
- **Pod en attente (Pending) / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la Gateway dispose d'une adresse et qu'elle est `PROGRAMMED`.
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres, y compris les notes critiques `N8N_ENCRYPTION_KEY` et `enable_redis`.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : les charges de travail et l'espace de noms Kubernetes (n8n, Qdrant, Ollama), la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, le dossier du site sur le serveur NFS partagé et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie les charges de travail GKE n8n, Qdrant et Ollama, Cloud SQL, les secrets, et exécute l'initialisation de la BD et la création du propriétaire |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; tous les pods en cours d'exécution ; connexion en tant que propriétaire généré ; clé de chiffrement sauvegardée |
| 3 — Exploiter | Manuel | Inspection des charges de travail, HPA, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la BD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de base de données, de job d'init, de compagnon IA, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
