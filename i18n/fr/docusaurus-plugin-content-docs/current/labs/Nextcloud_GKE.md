---
title: "Nextcloud sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Nextcloud sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Nextcloud_GKE.md @ 2ea88681 sha256:0fbbfeb37fb2 -->

# Nextcloud sur GKE Autopilot — Guide de lab {#nextcloud-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Nextcloud est une plateforme open source d'hébergement de fichiers, de synchronisation et de collaboration. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Nextcloud sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Nextcloud. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le partage NFS Filestore, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Verify** [Vérifier]) et d'attribuer le rôle **Owner** (Propriétaire) au compte de service de déploiement RAD. Un projet créé par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Nextcloud (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Nextcloud_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un partage NFS Filestore pour les données de fichiers des utilisateurs, un point de terminaison Redis optionnel, construit l'image de conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps). Nextcloud exécute également `occ maintenance:install` de manière synchrone lors du tout premier démarrage du pod — la sonde de vivacité (liveness) accorde jusqu'à 10 minutes pour cela avant que le trafic ne soit acheminé.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep nextcloud | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/status.php"   # expect {"installed":true,"maintenance":false,...}
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

   Si `"installed": false`, Nextcloud effectue toujours sa configuration de premier démarrage — attendez 60 secondes et réessayez.

2. Récupérez le mot de passe administrateur depuis Secret Manager et connectez-vous sur `$URL` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~nextcloud AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Le nom d'utilisateurs administrateur par défaut est `admin` (configurable via `nextcloud_admin_user` au moment du déploiement). La documentation produit officielle de Nextcloud couvre Fichiers, Calendrier, Contacts et l'API OCS.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Notez que Nextcloud nécessite Redis et NFS lorsque `max_instance_count > 1` pour éviter les erreurs de verrouillage de fichiers entre réplicas concurrents.

3. **Mettre à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** (Mettre à jour). Nextcloud progresse d'une version majeure à la fois et ne peut pas revenir en arrière, et les visiteurs voient une page de maintenance entre-temps. Effectuez d'abord une sauvegarde ; consultez *Upgrading Nextcloud* dans le [guide du module](https://docs.radmodules.dev/docs/modules/Nextcloud_GKE).

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~nextcloud"
   kubectl get jobs -n "$NS"          # DB-init and any scheduled jobs
   kubectl get cronjob -n "$NS"       # nextcloud-cron: Nextcloud's background jobs (cron.php), every 5 minutes (scheduler_schedule)
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. nextclouddemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^nextcloud" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Le module peut également provisionner un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Nextcloud.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Délai d'attente du premier démarrage / `occ maintenance:install` toujours en cours :** la sonde de démarrage (startup) accorde jusqu'à 10 minutes ; vérifiez la progression dans les journaux du pod. Sur une instance Cloud SQL fraîchement créée, la première installation peut prendre plusieurs minutes — attendez et réessayez plutôt de redémarrer le pod de force.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que le job db-init s'est terminé. Le conteneur d'accompagnement Cloud SQL Auth Proxy doit s'exécuter aux côtés du conteneur Nextcloud.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Erreurs HTTP 503 "File is locked" :** cela se produit lorsque plusieurs réplicas partagent des écritures sans backend de verrouillage Redis. Confirmez que `enable_redis = true` et que l'hôte Redis est joignable depuis l'espace de noms.
- **Erreur "Access through untrusted domain" :** le nom d'hôte utilisé pour accéder à Nextcloud ne figure pas dans `NEXTCLOUD_TRUSTED_DOMAINS`. Ajoutez-le à `application_domains` et appliquez la modification via **Update** (Mettre à jour).
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé à des fins d'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, le partage NFS Filestore, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), le partage NFS Filestore, les secrets et exécute l'initialisation de la base de données |
| 2 — Accès et vérification | Manuel | Connexion au cluster ; la vérification de santé sur `/status.php` réussit ; connexion avec les identifiants administrateur provenant de Secret Manager |
| 3 — Exploitation | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observation | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manuel | Diagnostic des problèmes de pod, de premier démarrage, de base de données, de verrouillage de fichiers, de job d'initialisation, de planification et de récupération d'image |
| 6 — Suppression | Automatisé | La suppression (icône Corbeille) supprime toutes les ressources du module |
