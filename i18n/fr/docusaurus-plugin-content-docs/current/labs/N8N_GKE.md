---
title: "N8N sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez N8N sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/N8N_GKE.md @ ce7fdd13 sha256:c72ed2b81536 -->

# N8N sur GKE Autopilot — Guide de lab {#n8n-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

n8n est une plateforme d'automatisation de workflows "fair-code" dotée d'un éditeur visuel, de plus de 400 intégrations, de déclencheurs par webhook et d'un planificateur de tâches intégré. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **N8N on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit n8n. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installées ; `gcloud auth login` et `gcloud auth application-default login` terminées.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **N8N (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, puis examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager, un dossier NFS partagé pour le stockage des fichiers binaires, un point de terminaison Redis optionnel, compile l'image conteneur et exécute deux jobs uniques : `db-init` (la base de données) et `n8n-prepare` (le compte propriétaire). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep n8n | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}" "${URL}/"
   # expect 200 (or 301/302 redirect to the login page)
   ```

   Le site est publié via une passerelle (Gateway) disposant d'une adresse HTTPS sur `nip.io` ; son service n'a pas d'adresse IP externe propre. La passerelle peut prendre 5 à 15 minutes après le déploiement pour répondre, et son certificat jusqu'une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80` et `http://localhost:8080/`.

2. Lisez le mot de passe du propriétaire dans le secret `secret-<tenant><hash>-n8n-admin-password`, puis connectez-vous sur `$URL` avec l'adresse e-mail indiquée dans `admin_email` (par défaut `admin@example.com`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~n8n-admin-password" --format="value(name)" | head -1)"
   ```

   Le job `n8n-prepare` a créé ce propriétaire avant que le site ne soit public, afin qu'un visiteur ne puisse pas se l'approprier. Un site qui a déjà un propriétaire n'est pas modifié.

   Pour confirmer que le secret de la clé de chiffrement existe :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~n8n-encryption-key"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activés) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Garder un seul réplica.** Le module exécute un seul pod quel que soit le paramètre `max_instance_count`, car sans le mode file d'attente (queue mode), plusieurs copies pourraient exécuter le même déclencheur plusieurs fois. Un `kubectl scale` manuel ne contourne pas ce comportement. Une modification de `cpu_limit` ou de `memory_limit` remplace le pod ; attendez-vous donc à une brève interruption.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update**. Sauvegardez d'abord la base de données. Une nouvelle image est compilée, l'ancien pod s'arrête et le nouveau met à jour la base de données ; le site a été indisponible environ trois minutes lors de notre test.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~n8n"
   kubectl get jobs -n "$NS"          # db-init, n8n-prepare and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. n8ndemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8n" --limit=1)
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

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, ainsi que le nombre de redémarrages. Le module provisionne également un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les types de pannes que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de n8n.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que les jobs d'initialisation se sont terminés. Le conteneur n8n traduit les variables `DB_*` injectées par la plateforme en variables natives n8n `DB_POSTGRESDB_*` au démarrage ; une variable manquante ou incorrecte apparaîtra ici.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour détecter d'éventuels problèmes de ressources ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la passerelle (Gateway) dispose d'une adresse et est `PROGRAMMED`.
- **Erreurs de téléchargement d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.
- **Problèmes de clé de chiffrement :** le secret `N8N_ENCRYPTION_KEY` ne doit pas être permuté (rotated) ni supprimé — cela corromprait définitivement tous les identifiants de workflow enregistrés. Confirmez que la version du secret est `ENABLED`.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, le dossier du site sur le serveur NFS partagé et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), NFS, les secrets, et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le site répond en HTTPS ; connexion en tant que propriétaire généré |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à jour de la version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de planification, de téléchargement d'image et de clé de chiffrement |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
