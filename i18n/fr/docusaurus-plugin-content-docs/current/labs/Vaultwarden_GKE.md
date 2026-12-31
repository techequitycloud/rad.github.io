---
title: "Vaultwarden sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployez Vaultwarden sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et suppression)."
---
<!-- translated-from: docs/labs/Vaultwarden_GKE.md @ 2ea88681 sha256:c9efc509c71c -->

# Vaultwarden sur GKE Autopilot — Guide du lab {#vaultwarden-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Vaultwarden_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Vaultwarden est un gestionnaire de mots de passe léger, auto-hébergé et compatible avec Bitwarden, écrit en Rust. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Vaultwarden sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Vaultwarden ou la configuration du client Bitwarden. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Vaultwarden_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir un code de vérification], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Vaultwarden (GKE)** depuis la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Vaultwarden_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

   > **Remarque :** `signups_allowed` est défini par défaut sur `false`, et le module ne crée aucun compte.
   > La tâche 2 active l'inscription le temps de créer le premier.

2. La plateforme déploie un StatefulSet avec une PersistentVolumeClaim de 10 Gi dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager, un bucket de pièces jointes Cloud Storage, compile l'image conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep vaultwarden | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,pvc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/alive"   # expect: OK
   ```

2. Le coffre-fort web Vaultwarden est accessible à l'adresse `$URL` dans un navigateur. Aucun compte n'existe encore et l'inscription est fermée. Pour créer le premier compte, appliquez une mise à jour (**Update**) avec `signups_allowed = true`, inscrivez-vous, puis appliquez immédiatement une mise à jour (**Update**) avec `false`.
   Aucun identifiant d'administrateur généré automatiquement n'est stocké dans Secret Manager — le panneau `/admin` est désactivé par défaut et n'est activé que lorsque `ADMIN_TOKEN` est fourni dans `environment_variables` au moment du déploiement.

3. Récupérez le mot de passe de la base de données depuis Secret Manager (pour référence ou accès DBA) :

   ```bash
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~vaultwarden" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pods, autoscaler horizontal et volumes persistants :

   ```bash
   kubectl get deploy,statefulset,pods,hpa,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). Le maximum est de 1 par défaut : chaque conteneur exécute le planificateur de jobs de Vaultwarden, donc avec plus d'un réplica, les tâches planifiées telles que les e-mails de rappel s'exécutent une fois par conteneur.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et une mise à jour progressive (rolling update) remplace les pods tandis que la PVC conserve toutes les données du coffre-fort.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~vaultwarden"
   kubectl get jobs -n "$NS"          # DB-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. vaultwardendemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^vaultwarden" --limit=1)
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
   kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et l'utilisation des PVC. Le module peut provisionner un **test de disponibilité** (uptime check) ciblant `/alive` ; examinez Surveillance (Monitoring) → Tests de disponibilité (Uptime checks) et Alertes (Alerting) → Politiques (Policies) lorsqu'ils sont activés.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Vaultwarden.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux ; les sondes de démarrage et de vivacité ciblent toutes deux `/alive` :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que le job d'initialisation s'est terminé. Confirmez également que `enable_cloudsql_volume = true` — Vaultwarden requiert le sidecar Cloud SQL Auth Proxy via un socket Unix.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **PVC non liée (not bound) / pod bloqué à l'état Pending :** vérifiez les événements `kubectl describe pvc -n "$NS"` pour détecter des problèmes de StorageClass ou de capacité.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de téléchargement d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres (notamment `signups_allowed`, `container_port`, `enable_cloudsql_volume` et l'exigence d'unité binaire `quota_memory_requests`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Trash**, **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la PersistentVolumeClaim, la base de données Cloud SQL, les secrets Secret Manager, les buckets Cloud Storage et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé (Automated) | Le module déploie le StatefulSet GKE, la PVC, Cloud SQL, le bucket GCS, les secrets et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel (Manual) | Connexion au cluster ; la sonde de santé réussit à `/alive` ; le coffre-fort web est accessible |
| 3 — Exploiter | Manuel (Manual) | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manuel (Manual) | Consultation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel (Manual) | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de PVC, de planification et de téléchargement d'image |
| 6 — Supprimer | Automatisé (Automated) | La suppression (Trash) supprime toutes les ressources du module |
