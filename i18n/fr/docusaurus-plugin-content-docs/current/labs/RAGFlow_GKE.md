---
description: "Lab pratique : déployez RAGFlow sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
title: "RAGFlow sur GKE Autopilot — Guide de lab"
---

<!-- translated-from: docs/labs/RAGFlow_GKE.md @ ce7fdd13 sha256:999d8bf5553c -->

# RAGFlow sur GKE Autopilot — Guide de lab {#ragflow-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–90 minutes

RAGFlow est une plateforme open-source d'intelligence documentaire et de génération augmentée par récupération (RAG). Elle ingère des PDF, des documents Word, des pages HTML et d'autres formats, les découpe (chunks) et les vectorise (embeddings), stocke les vecteurs dans Elasticsearch, et expose une API REST ainsi qu'une interface web pour la gestion de bases de données de connaissances et la recherche d'entreprise. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **RAGFlow on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, opérations quotidiennes, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit RAGFlow. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- **Elasticsearch_GKE déployé** et sa sortie `elasticsearch_endpoint` disponible — il s'agit d'un prérequis de déploiement strict ; le plan est rejeté si `elasticsearch_hosts` est vide alors que `deploy_application = true`.
- Un **stockage d'objets externe compatible S3** doté d'une clé d'accès. RAGFlow y conserve chaque document importé, à raison d'un compartiment (bucket) par base de données de connaissances. Le module ne dispose pas de stockage intégré pour un nouveau site, le plan est donc rejeté sans `minio_host`, `minio_user` et `minio_password_secret` (le nom d'un secret Secret Manager qui contient le mot de passe de la clé). Indiquez l'adresse sous la forme `https://host` pour tout stockage situé en dehors de votre réseau VPC.
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, pour un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 (Day-2) — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **RAGFlow (GKE)** depuis la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou êtes partenaire ou administrateur), définissez `project_id` et `elasticsearch_hosts` (la sortie `elasticsearch_endpoint` de votre déploiement `Elasticsearch_GKE`), configurez `enable_inline_minio = false` avec `minio_host`, `minio_user` et `minio_password_secret` (votre stockage d'objets), et examinez les paramètres restants. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un partage Filestore (NFS), un compartiment Cloud Storage `documents` (que RAGFlow n'utilise pas), construit l'image de conteneur, et exécute deux jobs ponctuels : `db-init` crée la base de données et `ragflow-first-admin` crée l'administrateur. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep ragflow | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe. Par défaut (`enable_custom_domain = true`), il s'agit d'une passerelle (Gateway) portant un nom `nip.io` et dotée d'un certificat géré ; le Service lui-même n'a pas d'IP externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export URL="https://$(echo "$GW_IP" | tr . -).nip.io"      # with your own domain: https://<that domain>
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/v1/health"   # expect 200 once the certificate is ACTIVE
   ```

   Le certificat prend généralement 10 à 60 minutes après le premier déploiement.

   RAGFlow charge les modèles d'embedding au premier démarrage ; si la sonde de santé ne répond pas immédiatement, patientez quelques minutes le temps que le démarrage se termine.

2. Ouvrez `$URL` dans un navigateur. L'inscription est fermée et il n'y a pas d'assistant de configuration. Connectez-vous en tant qu'administrateur créé par le job `ragflow-first-admin` avant l'ouverture du site : l'adresse est `admin_email` (`admin@example.com` sauf si vous l'avez modifié) et le mot de passe se trouve dans le secret `secret-<prefix>-ragflow-admin-password`, que la sortie `admin_password_secret` nomme :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~ragflow-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   Pour permettre aux utilisateurs de s'inscrire eux-mêmes, définissez `registration_open = true` via **Update**.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, le dimensionnement est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). Notez que `min_instance_count` a pour valeur par défaut 1 et que le site ne se réduit pas à zéro : RAGFlow charge les modèles d'embedding au démarrage.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une mise à jour glissante (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~ragflow"
   gcloud storage buckets list --project="$PROJECT"
   kubectl get jobs -n "$NS"          # db-init, ragflow-first-admin and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. ragflowdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ragflow" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de RAGFlow.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que le job d'initialisation s'est terminé. RAGFlow nécessite MySQL 8.0 — vérifiez `database_type = MYSQL_8_0`.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Documents non traités (bloqués dans la file d'attente) :** confirmez que Redis est joignable — sans Redis, les workers de documents de RAGFlow ne démarrent jamais. Sur GKE, un `redis_host` vide se replie sur l'adresse IP du serveur NFS ; confirmez que l'instance NFS est saine. Vérifiez également le stockage d'objets (`minio_host`).
- **Erreurs Elasticsearch / échec d'indexation :** vérifiez que `elasticsearch_hosts` pointe vers le bon point de terminaison Elasticsearch et que l'état (santé) du cluster est vert.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter d'éventuels problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse et que son certificat est `ACTIVE`.
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données Cloud SQL (MySQL), les secrets Secret Manager, le compartiment Cloud Storage, l'instance Filestore (NFS), l'IP statique et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici. Le déploiement Elasticsearch_GKE doit également être supprimé séparément.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL), NFS, Storage, les secrets, et exécute les jobs de base de données et d'administrateur |
| 2 — Accès et vérification | Manual | Connexion au cluster ; la sonde de santé réussit ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage/jobs, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'init, de Redis/Elasticsearch, de planification et de récupération d'image |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) retire toutes les ressources du module |
