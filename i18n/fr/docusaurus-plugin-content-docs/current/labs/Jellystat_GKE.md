---
title: "Jellystat sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Jellystat sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Jellystat_GKE.md @ 2ea88681 sha256:5d7bc2e54733 -->

# Jellystat sur GKE Autopilot — Guide de lab {#jellystat-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–75 minutes

Jellystat est un tableau de bord open source de statistiques et d'analytique pour les serveurs multimédias Jellyfin. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Jellystat sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Jellystat. Pour obtenir la liste complète des services approvisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 (day-2) — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- (Facultatif, pour l'étape d'association de la Tâche 2) Un serveur **Jellyfin** en cours d'exécution — déployez-en un d'abord avec le module **Jellyfin (GKE)** ou **Jellyfin (Cloud Run)** si vous n'en avez pas déjà un.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Jellystat (GKE)** dans la liste des **Platform Modules** (Modules de la plateforme) pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Jellystat_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot (l'image préconstruite officielle `cyfershepard/jellystat` — pas d'étape de build), provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`JWT_SECRET`, le mot de passe d'installation et le mot de passe de la base de données), et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques par nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep jellystat | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Confirmez que le service est sain. Jellystat expose un point de terminaison public et non authentifié qui ne répond que lorsque le serveur est actif :

   ```bash
   curl -s "$URL/auth/isConfigured"   # expect 200 with a JSON body
   ```

3. Lisez le mot de passe d'installation (le nom du secret correspond également à la sortie de déploiement `setup_password_secret`) :

   ```bash
   SETUP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellystat AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$SETUP_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur. Lorsque le navigateur le demande, saisissez le nom d'utilisateur `setup` et ce mot de passe. Créez ensuite le compte d'administrateur initial.

4. **Associer à un serveur Jellyfin (manuel, ne peut pas être automatisé).** Après la connexion :
   - Dans le tableau de bord (Dashboard) de votre propre serveur Jellyfin, allez dans API Keys (Clés API) et générez une nouvelle clé API pour Jellystat.
   - Dans les paramètres de Jellystat, saisissez l'URL de votre serveur Jellyfin et collez cette clé API. Le navigateur ne demande plus le mot de passe d'installation après cela.
   - Confirmez que Jellystat commence à afficher les données de bibliothèque/utilisateur récupérées depuis Jellyfin.
   Il n'y a pas de variable d'environnement ou de paramètre Terraform pour cette association — elle est entièrement gérée via l'interface utilisateur par conception de l'application en amont.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2 / Day-2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement et pods :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module possède la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration, et non une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** (Mettre à jour) ; une mise à jour progressive (rolling update) remplace les pods par l'image mise à jour `cyfershepard/jellystat:<tag>`.

4. **Gérer les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~jellystat"
   kubectl get jobs -n "$NS"          # db-init job
   ```

5. **Ouvrir une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. jellystatdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^jellystat" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance (Logging & Monitoring) [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Jellystat.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de démarrage et de vivacité ciblent `/auth/isConfigured` ; un échec de connexion à PostgreSQL empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que le job d'initialisation est terminé. Confirmez que le pod a effectivement reçu `POSTGRES_IP`/`POSTGRES_USER`/`POSTGRES_DATABASE`/`POSTGRES_PASSWORD` (et pas seulement `DB_*`) :
  ```bash
  kubectl exec -n "$NS" <pod> -- env | grep POSTGRES
  ```
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Jellystat n'affiche aucune donnée même si le pod est sain :** cela est presque toujours dû à l'étape d'association Jellyfin (Tâche 2, étape 4) qui n'a pas encore été effectuée — elle n'est pas automatisée par ce module.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; la vérification de santé réussit ; saisie du mot de passe d'installation ; création du compte administrateur ; association avec un serveur Jellyfin |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | La suppression (corbeille / Delete) supprime toutes les ressources du module |
