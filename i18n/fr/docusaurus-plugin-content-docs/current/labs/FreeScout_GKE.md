---
title: "FreeScout sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez FreeScout sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/FreeScout_GKE.md @ 12d6f1a9 sha256:0db856d6f973 -->

# FreeScout sur GKE Autopilot — Guide de lab {#freescout-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

FreeScout est une plateforme de centre de support et de boîte de réception partagée gratuite et auto-hébergée, conçue sur Laravel (PHP). Elle transforme les boîtes mail partagées en une file d'attente de tickets collaborative dotée de conversations, de tags, de réponses enregistrées et d'une API REST. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **FreeScout sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit FreeScout. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_GKE) — ce lab ne duplique délibérément pas ces détails afin de garantir sa pérennité au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris le compte administrateur préconfiguré pour le premier lancement.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail à l'aide de Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **FreeScout (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* [Comment souhaitez-vous configurer ce déploiement ?] (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), configurez `project_id`, puis examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/FreeScout_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL pour **MySQL 8.0** avec ses secrets Secret Manager (le `APP_KEY` de Laravel, le `ADMIN_PASS` préconfiguré et le mot de passe de la base de données), un partage NFS pour les pièces jointes (activé par défaut), un bucket Cloud Storage pour les téléversements, construit l'image de conteneur personnalisée légère (`FROM nfrastack/freescout`) et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL monopolisant l'essentiel du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep freescout | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Le site est publié via une passerelle (Gateway) disposant d'une adresse HTTPS sur `nip.io` ; son Service ne possède pas d'adresse IP externe propre. La passerelle peut prendre 5 à 15 minutes après le déploiement pour répondre, et son certificat jusqu'une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80` et `http://localhost:8080/`.

2. Confirmez que le service répond. FreeScout ne possède pas d'endpoint de santé JSON dédié — un pod sain renvoie la page de connexion (HTTP 200) ou une redirection vers celle-ci sur `GET /` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"   # expect 200 (or 302 to login)
   ```

3. FreeScout pré configure automatiquement un administrateur pour le premier lancement — il n'y a pas d'étape d'inscription manuelle. Le mot de passe se trouve dans le secret `secret-<tenant><hash>-freescout-admin-password`. Récupérez-le et connectez-vous en tant que `admin@example.com` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~freescout AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec cet e-mail et ce mot de passe. **Modifiez immédiatement le mot de passe dans l'interface** — la valeur générée n'existe que dans Secret Manager et cette modification côté application vous fournit un identifiant appartenant à un utilisateur réel.

---

## Tâche 3 — Exploiter et maintenir en état de marche (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et état des PVC/stockage :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instance min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration et non une action manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). Par défaut, FreeScout utilise `min_instance_count = 1` et `max_instance_count = 1` (toujours au moins un pod, ce qui garantit l'accessibilité de l'endpoint du centre de support) — maintenez le maximum à 1 tant qu'un comportement multi-pod sur un stockage NFS ou une base de données partagée n'a pas été validé comme sûr. L'affinité de session (`ClientIP`) est activée par défaut pour diriger les requêtes d'un client vers le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update**. Étant donné que FreeScout repose sur NFS, le socle utilise une stratégie de déploiement par `Recreate` — l'ancien pod est entièrement arrêté avant que le nouveau ne démarre (évitant ainsi que deux pods n'entrent en concurrence sur le même volume NFS et la même base de données), prévoyez donc une courte interruption lors d'une mise à jour plutôt qu'un remplacement progressif sans interruption (zero-downtime). L'image `nfrastack/freescout` exécute `php artisan migrate --force` à chaque démarrage de conteneur, de sorte que les modifications de schéma s'appliquent automatiquement au démarrage.

4. **Gérer les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~freescout"
   kubectl get jobs -n "$NS"          # db-init and any scheduled jobs
   ```

   **Ne faites jamais pivoter le secret `APP_KEY` après le premier démarrage** — il chiffre les données de session ainsi que les colonnes chiffrées de la base de données (identifiants de boîte mail stockés, jetons OAuth) ; le faire invaliderait définitivement toutes les données précédemment chiffrées.

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~MYSQL" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. freescoutdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^freescout" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) lorsqu'il est activé ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de FreeScout.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage (startup probe) est de type TCP sur le port du conteneur (délai de 30 s, 20 échecs) et la sonde de vivacité (liveness probe) est de type HTTP `GET /` (délai initial de 300 s) — prévoyez plusieurs minutes lors du premier démarrage pendant l'exécution des migrations.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Échecs de migration au démarrage :** `php artisan migrate --force` s'exécute à chaque démarrage du conteneur (il n'y a pas de job de migration séparé) ; une migration échouée se traduit par une boucle de plantage (crash loop) sur le pod — lisez les journaux du conteneur ci-dessus pour identifier l'erreur Laravel/PDO.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le sidecar Cloud SQL Auth Proxy est sain — GKE accède à MySQL via l'adresse de bouclage (loopback) du proxy (`127.0.0.1:3306`) et non directement via l'IP privée.
  ```bash
  kubectl logs -n "$NS" <pod> -c cloud-sql-proxy
  ```
- **Échec du job db-init :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **La mise à jour semble « bloquée » :** étant donné que FreeScout utilise un déploiement par `Recreate` (avec support NFS), l'ancien pod s'arrête complètement avant que le nouveau ne soit planifié — une brève fenêtre Ready `0/1` pendant une mise à jour est normale et ne constitue pas un blocage.
- **Disparition des pièces jointes / des téléversements :** confirmez que `enable_nfs = true` (valeur par défaut) est utilisé et vérifiez `kubectl get pvc,pv -n "$NS"` — sans NFS, les fichiers téléversés ne sont pas partagés entre les pods ni en cas de replanification.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour identifier d'éventuels problèmes de ressources ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la passerelle (Gateway) possède une adresse et est `PROGRAMMED`.
- **Erreurs de récupération d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage, et la raison pour laquelle `database_type` doit rester `MYSQL_8_0`).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à « oublier » le déploiement). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), le stockage NFS partagé, les secrets, le bucket de stockage et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; le test de santé réussit ; connexion avec le compte administrateur préconfiguré et modification du mot de passe |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version (déploiement par Recreate), gestion des secrets/stockage (ne jamais faire pivoter `APP_KEY`), accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de migration, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) retire toutes les ressources du module |
