---
title: "OpenClaw sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer OpenClaw sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenClaw_GKE.md @ 2ea88681 sha256:7e1054bcc30a -->

# OpenClaw sur GKE Autopilot — Guide de lab {#openclaw-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

OpenClaw est une passerelle d'agents IA multi-tenant permettant d'exécuter des assistants IA isolés et persistants propulsés par des modèles Anthropic, dotés d'espaces de travail GCS-Fuse dédiés et d'une intégration optionnelle avec les canaux Telegram ou Slack. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **OpenClaw sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités produit d'OpenClaw. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **CLI gcloud** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Les droits IAM **Propriétaire du projet** (Project Owner) ou équivalents sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite à l'aide de **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **OpenClaw (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**) pour démarrer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur **Assistant conversationnel** (**Conversational Assistant**) si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres.
   Une clé API Anthropic est requise lors du premier déploiement — définissez-la dans le champ de saisie correspondant. Configurez uniquement les autres éléments nécessaires — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme construit une image de conteneur personnalisée (en superposant `entrypoint.sh` sur l'image OpenClaw en amont), crée un bucket d'espace de travail GCS monté sur `/data` via le pilote CSI GCS Fuse, stocke la clé API Anthropic et le jeton de passerelle (gateway token) dans Secret Manager, et déploie la charge de travail Kubernetes. OpenClaw ne nécessite pas de Cloud SQL ni de job d'initialisation — l'état de l'agent réside entièrement sur GCS. Les premiers déploiements prennent environ **15 à 25 minutes** (Cloud Build domine ; le provisionnement des nœuds GKE ajoute du temps pour les nouveaux clusters).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep openclaw | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Pendant que le certificat est en cours d'émission, utilisez plutôt un port-forward :

   ```bash
   kubectl port-forward svc/$(kubectl get svc -n "$NS" -o jsonpath='{.items[0].metadata.name}') \
     8080:8080 -n "$NS"
   # Access at http://localhost:8080
   ```

2. Confirmez que le service est sain :

   ```bash
   curl -s "$URL/health"   # expect {"status":"ok"}
   ```

3. Récupérez le jeton de passerelle (gateway token) depuis Secret Manager pour authentifier les appels API :

   ```bash
   GW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~openclaw~gateway-token" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$GW_SECRET" --project="$PROJECT"
   ```

   Le jeton de passerelle est l'identifiant utilisé par les clients et intégrations OpenClaw. La clé API Anthropic peut de même être récupérée depuis son secret Secret Manager si nécessaire (filtrez sur `~openclaw~anthropic-api-key`).

4. Ouvrez l'adresse du service dans un navigateur et entrez le jeton de passerelle. OpenClaw demande alors une approbation unique pour ce navigateur et affiche la commande à exécuter. Exécutez-la dans le pod :

   ```bash
   kubectl exec -n "$NS" \
     deploy/$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}') \
     -- openclaw devices approve <id>
   ```

   La page se connecte d'elle-même. L'approbation survit aux redémarrages.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et autoscaleur horizontal :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (**Update**) sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). Notez qu'OpenClaw a un état (stateful) ; le Service utilise l'affinité de session `ClientIP` afin que les connexions WebSocket soient systématiquement acheminées vers le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (**Update**) sur la page des détails du déploiement ; une nouvelle image est construite et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~openclaw"
   kubectl get jobs,cronjobs -n "$NS"   # any scheduled backup jobs
   ```

5. **Inspecter l'espace de travail GCS** qui contient les fichiers de l'agent et confirmer qu'il est monté à l'intérieur du pod :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~openclaw~storage" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${BUCKET}/"
   kubectl exec -n "$NS" \
     deploy/$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}') \
     -- ls /data
   ```

---

## Tâche 4 — Observer : Journalisation et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Lorsque le test de disponibilité (uptime check) est activé, examinez Surveillance → Tests de disponibilité (Monitoring → Uptime checks) et Alertes → Politiques (Alerting → Policies).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'OpenClaw.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs. La sonde de vivacité cible `GET /health` sur le port 8080 et alloue environ 3 minutes pour le montage GCS Fuse et le démarrage de Node.js (36 tentatives de 5 s).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Échec du montage GCS Fuse :** confirmez que le bucket de l'espace de travail existe et que le compte de service Workload Identity du pod dispose du rôle Administrateur d'objets Storage (Storage Object Admin) sur celui-ci.
- **Erreurs de l'API Anthropic (401) :** confirmez que le secret `anthropic-api-key` possède une version valide matérialisée dans l'espace de noms. Récupérez-la et vérifiez-la via Secret Manager.
- **Erreurs de jeton de passerelle :** si les clients reçoivent des échecs d'authentification après une rotation de secret, les pods doivent être recyclés (redémarrage propagé) pour prendre en compte la nouvelle valeur du jeton.
- **Échec du clonage du référentiel de compétences (skills repository) :** un `skills_repo_url` / `skills_repo_ref` inaccessible ou inexistant place le pod en CrashLoopBackOff. Vérifiez les logs à la recherche d'entrées `skill-library` et corrigez l'URL/la référence dans la plateforme RAD.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la Gateway dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Trash**) (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, le bucket d'espace de travail GCS, les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module construit l'image, provisionne l'espace de travail GCS, stocke les secrets et déploie la charge de travail GKE |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; le test de santé réussit ; jeton de passerelle récupéré |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, inspection de l'espace de travail GCS |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, GCS Fuse, API Anthropic, jeton de passerelle, synchronisation des compétences, planification et tirage d'image |
| 6 — Supprimer | Automatisé | La suppression (icône Corbeille) retire toutes les ressources du module |
