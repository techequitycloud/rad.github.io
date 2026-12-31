---
title: "Filebrowser sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Filebrowser sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Filebrowser_GKE.md @ ce7fdd13 sha256:568e700adf79 -->

# Filebrowser sur GKE Autopilot — Guide de lab {#filebrowser-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Filebrowser_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

File Browser est un gestionnaire de fichiers web open-source léger écrit en Go — il expose une arborescence de répertoires via HTTP pour parcourir, téléverser, éditer et partager des fichiers, sans base de données externe. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Filebrowser sur GKE Autopilot** sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Filebrowser. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Filebrowser_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris la connexion administrateur.
- Effectuer des opérations de jour 2 — inspecter la charge de travail, choisir entre GCS FUSE et le stockage PVC par blocs, et gérer l'ingress.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Filebrowser (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Filebrowser_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Conservez le PVC par blocs par défaut pour `/database` (`stateful_pvc_enabled = true`) : la base de données bbolt de Filebrowser a besoin d'un véritable stockage par blocs, et non de GCS FUSE. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**) ; cela ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot et provisionne soit un bucket Cloud Storage (GCS FUSE, par défaut), soit un PVC par blocs (mode StatefulSet) monté sur `/database`, puis builde l'image de conteneur. Un secret Secret Manager contient le premier mot de passe administrateur. Il n'y a pas d'instance Cloud SQL ni de job d'initialisation de base de données — Filebrowser est autonome. Les premiers déploiements prennent généralement **10 à 15 minutes**.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep filebrowser | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution (un Deployment à réplica unique, ou un StatefulSet lorsque `stateful_pvc_enabled = true`) et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   kubectl get statefulset,pvc -n "$NS"     # only present when stateful_pvc_enabled = true
   EXTERNAL_IP=$(kubectl get svc -n "$NS" \
     -o jsonpath='{.items[?(@.spec.type=="LoadBalancer")].status.loadBalancer.ingress[0].ip}')
   echo "External IP: $EXTERNAL_IP"
   ```

   Le Service utilise `ClusterIP` par défaut, l'IP externe est donc vide. Accédez à la charge de travail avec `kubectl port-forward`, comme à l'étape 3.

2. Confirmez que le service est sain. Filebrowser expose un point de terminaison de santé non authentifié qui renvoie `200` dès que le serveur est à l'écoute :

   ```bash
   kubectl exec -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -- wget -qO- http://localhost:80/health
   ```

3. Ouvrez la charge de travail dans un navigateur à l'aide d'un port-forward. Elle n'a pas d'adresse publique par défaut, car ses créateurs ne fournissent plus de correctifs de sécurité :

   ```bash
   kubectl port-forward -n "$NS" svc/<service-name> 8080:80
   # then browse to http://localhost:8080
   ```

   Connectez-vous en tant que **`admin`**. Le premier mot de passe est remplacé par un mot de passe généré avant l'ouverture du site. Les **Sorties** (Outputs) du déploiement indiquent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Vous pouvez ensuite modifier le mot de passe (et le nom d'utilisateur) sous **Settings → Profile**.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — deployment/statefulset, pods et PVC :

   ```bash
   kubectl get deploy,statefulset,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"           # or: kubectl describe statefulset -n "$NS"
   ```

2. **Ne pas mettre à l'échelle au-delà d'un réplica.** `min_instance_count = max_instance_count = 1` est intentionnel — la base de données SQLite intégrée ne tolère pas les rédacteurs concurrents, même avec le verrouillage de fichiers approprié d'un PVC par blocs. Laissez les deux à `1` dans la plateforme RAD ; un `kubectl scale` manuel serait de toute façon annulé lors du apply suivant.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est buildée et une mise à jour propagée (rolling update) remplace le pod. Épinglez explicitement `application_version` en production plutôt que de suivre `latest`.

4. **Changer de backend de stockage ou d'ingress** — basculez `stateful_pvc_enabled` (GCS FUSE vs PVC par blocs ; Common désactive automatiquement GCS FUSE lorsque le PVC est actif, ne forcez donc pas les deux), ou ajustez `enable_custom_domain` / `application_domains`, puis appliquez via **Update**.

5. **Inspecter l'état persistant :**

   ```bash
   # GCS FUSE mode (default)
   gcloud storage buckets list --project="$PROJECT" --filter="name~storage"
   gcloud storage ls gs://<data-bucket>/filebrowser.db

   # StatefulSet / block PVC mode
   kubectl get pvc -n "$NS"
   ```

   Ne supprimez jamais le bucket ou le PVC `/database` — cela détruirait tous les utilisateurs, paramètres et liens de partage.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages (qui doit rester à un pod unique et stable). Si `uptime_check_config` est activé, examinez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Filebrowser.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de démarrage et de vivacité ciblent `/health` ; un échec de montage ou une mauvaise image empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Double montage sur `/database` :** si vous avez modifié `stateful_pvc_enabled`, confirmez que `enable_gcs_storage_volume` a bien été désactivé automatiquement par `Filebrowser_Common` (les deux montés en même temps constituent une mauvaise configuration, et non un état pris en charge).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # check Volumes / Mounts section
  ```
- **L'état ne persiste pas entre les redémarrages :** confirmez que `stateful_pvc_mount_path` correspond au répertoire de `FB_DATABASE` (`/database` par défaut) ; une non-correspondance stocke la base de données sur un disque éphémère et entraîne la perte de l'état au redémarrage.
- **Pod en attente (Pending) :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources ou de quotas, et confirmez que la Gateway dispose d'une adresse IP attribuée si `enable_custom_domain = true`.
- **Erreurs de tirage d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la tirer ; les images personnalisées/mises en miroir utilisent `imagePullPolicy = Always`, un cache local obsolète n'est donc pas la cause — vérifiez plutôt le registre et l'IAM.
- **Le mot de passe généré ne fonctionne pas :** il s'agit du *premier* mot de passe. Un mot de passe choisi dans File Browser n'est jamais modifié par le déploiement, et le secret ne le suit pas. Si le bucket GCS ou le PVC sur `/database` a été remplacé ou vidé, le démarrage du conteneur suivant définit à nouveau le mot de passe généré.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment la règle critique de conserver `max_instance_count = 1`, de ne jamais supprimer le volume `/database`, et de laisser Common gérer l'exclusivité GCS-FUSE/PVC).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le bucket GCS ou le PVC `/database` (y compris la base de données SQLite intégrée — cette opération est destructive et irrécupérable), ainsi que les images d'Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, l'Artifact Registry partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE et le stockage `/database` (GCS FUSE ou PVC par blocs) ; pas de Cloud SQL, pas de job d'init |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant que `admin` avec le mot de passe généré |
| 3 — Exploiter | Manual | Inspection de la charge de travail, maintien des réplicas à 1, mise à jour de la version, changement du backend de stockage/de l'ingress, inspection de l'état persistant |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de montage, de planification et de tirage d'image |
| 6 — Supprimer | Automated | La suppression (corbeille) retire la charge de travail et le bucket ou PVC `/database` (destructif) |
