---
title: "Radicale sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployer Radicale sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Radicale_GKE.md @ ce7fdd13 sha256:80e11e5e58ae -->

# Radicale sur GKE Autopilot — Guide du lab {#radicale-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 30 à 60 minutes

Radicale est un serveur CalDAV/CardDAV auto-hébergé open-source pour la synchronisation des calendriers et des contacts. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Radicale on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observabilité, résolution des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Radicale. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD (avec un PVC en mode bloc de type production) et localiser les ressources qu'il provisionne.
- Accéder à la charge de travail en cours d'exécution et la vérifier, récupérer l'identifiant administrateur généré et connecter un client CalDAV/CardDAV.
- Créer un NOUVEAU calendrier sur GKE (ce qui fonctionne de manière native, contrairement à Cloud Run) et comprendre où atterrissent les éléments par défaut pré-injectés lorsqu'un PVC est utilisé.
- Effectuer des opérations de jour 2 (day-2) : inspection, mise à l'échelle (scaling) et mise à jour.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- (Facultatif) Un client CalDAV/CardDAV pour vérifier la synchronisation de bout en bout — par exemple Thunderbird, Calendrier/Contacts Apple ou DAVx5.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export NAMESPACE="<deployment-namespace>"   # reported in the deployment Outputs
gcloud container clusters get-credentials <cluster-name> --region "$REGION" --project "$PROJECT"
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD**, puis ouvrez **Radicale (GKE)** dans la liste des **Modules de la plateforme**, choisissez **Formulaire de configuration** sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Radicale_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. **Définissez explicitement `application_display_name = "Radicale"`** (la valeur par défaut actuelle du module comporte une valeur obsolète héritée de sa source de clonage), et **conservez `stateful_pvc_enabled = true`** (la valeur par défaut) : la création d'un calendrier ou d'un carnet d'adresses échoue sur l'alternative GCS FUSE. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer**). La page de statut du déploiement s'ouvre alors avec les logs en temps réel.

2. La plateforme provisionne la charge de travail Kubernetes (un StatefulSet avec un PVC en mode bloc par défaut), un secret Secret Manager contenant un élément `ADMIN_PASSWORD` généré, et exécute le job d'initialisation `seed-default-collections`. Les premiers déploiements prennent généralement **entre 5 et 10 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(kubectl get svc -n "$NAMESPACE" -o name | grep radicale | head -1 | cut -d/ -f2)
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Service: $SERVICE"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le service si vous ne souhaitez pas attendre.

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le pod est sain et opérationnel :

   ```bash
   kubectl get pods -n "$NAMESPACE" -l app="$SERVICE"    # expect N/N Running, 0 restarts
   curl -s "$URL/" -o /dev/null -w '%{http_code}\n'   # expect 302
   ```

2. Radicale est fourni **sans compte administrateur par défaut intégré** — récupérez l'identifiant généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~radicale-admin-password" \
     --format="value(name)" --limit=1)
   ADMIN_PASSWORD=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
   echo "Username: admin"
   echo "Password: $ADMIN_PASSWORD"
   ```

3. Confirmez que l'accès authentifié fonctionne avec un appel `PROPFIND` sur le principal de l'administrateur (attendez-vous à `207 Multi-Status`) :

   ```bash
   curl -s -u "admin:$ADMIN_PASSWORD" -X PROPFIND "$URL/admin/" \
     -H "Depth: 1" -o /dev/null -w '%{http_code}\n'
   ```

4. **Si vous avez déployé le module avec `stateful_pvc_enabled = true`**, le calendrier par défaut et le carnet d'adresses par défaut pré-injectés n'apparaîtront **pas** (le job de pré-injection ne peut pas monter le PVC du StatefulSet — voir la tâche 5). Créez votre premier calendrier directement — cela fonctionne de manière native sur GKE, contrairement à Cloud Run :

   ```bash
   curl -s -u "admin:$ADMIN_PASSWORD" -X MKCOL "$URL/admin/my-calendar/" \
     -o /dev/null -w '%{http_code}\n'   # expect 201 Created
   ```

   Si vous avez déployé **sans** PVC, connectez un client CalDAV/CardDAV (Thunderbird, Calendrier Apple, DAVx5) à `$URL/admin/` et vous devriez voir le **Calendrier par défaut** (Default Calendar) et le **Carnet d'adresses par défaut** (Default Address Book) pré-injectés.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail et l'historique de ses déploiements (rollout) :**

   ```bash
   kubectl get statefulset "$SERVICE" -n "$NAMESPACE"     # if stateful_pvc_enabled = true
   kubectl get deploy "$SERVICE" -n "$NAMESPACE"           # otherwise
   kubectl rollout status statefulset/"$SERVICE" -n "$NAMESPACE"
   ```

2. **Mise à l'échelle (Scale)** — `max_instance_count` est fixé à `1` et ne doit **pas** être augmenté : le backend de stockage de Radicale n'est pas conçu pour un accès concurrent multi-instance. `min_instance_count` peut être augmenté à `1` via le flux de **Mise à jour** (Update) de la plateforme RAD si vous souhaitez éviter les démarrages à froid (cold starts).

3. **Mettre à jour le tag de version de l'application** via le flux de **Mise à jour** (Update) de la plateforme RAD. N'oubliez pas : les tags du registre de conteneurs de Radicale n'ont **pas de préfixe `v`** (par exemple, `3.7.7`, et non `v3.7.7`).

4. **Gérer les secrets et le PVC :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~radicale"
   kubectl get jobs -n "$NAMESPACE"
   kubectl get pvc -n "$NAMESPACE"    # only when stateful_pvc_enabled = true
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs) :**

   ```bash
   kubectl logs -n "$NAMESPACE" statefulset/"$SERVICE" --tail=100
   ```

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord GKE Workloads pour la charge de travail et examinez l'utilisation du processeur et de la mémoire ainsi que le nombre de réplicas.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Pod non sain / CrashLoopBackOff :** inspectez les événements et les journaux du pod. La sonde de vivacité cible `/`.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app="$SERVICE"
  kubectl logs -n "$NAMESPACE" statefulset/"$SERVICE" --tail=200
  ```
- **`seed-default-collections` a réussi, mais aucun calendrier par défaut n'apparaît sur un déploiement adossé à un PVC.** C'est **attendu et ce n'est pas un bug**, lorsque `stateful_pvc_enabled = true`. Le job de pré-injection (un job du module commun Cloud-Run/GKE partagé) monte uniquement le bucket GCS `storage` partagé — il ne peut pas s'attacher au PVC en mode bloc `ReadWriteOnce` du StatefulSet, qui est déjà détenu par le pod en cours d'exécution. Les écritures du job atterrissent sans conséquence dans le bucket GCS inutilisé. Créez plutôt votre premier calendrier via `curl -X MKCOL` ou un véritable client CalDAV (voir la tâche 2, étape 4) — cela fonctionne de manière native sur GKE.
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<seed-default-collections-job-name>
  ```
- **PVC bloqué à l'état `Pending` :** vérifiez la StorageClass et le quota régional. `stateful_pvc_storage_class` utilise par défaut `rad-hdd-rwo` (HDD) spécifiquement pour éviter le quota strict `SSD_TOTAL_GB` — si vous l'avez remplacé par `standard-rwo`/`premium-rwo` (SSD), vérifiez que vous disposez d'une marge de quota SSD suffisante.
  ```bash
  kubectl describe pvc -n "$NAMESPACE"
  ```
- **401 Unauthorized sur chaque requête, même avec un identifiant qui semble correct :** vérifiez à nouveau que vous avez récupéré l'identifiant *actuel* `ADMIN_PASSWORD` depuis Secret Manager, et que vous utilisez `admin` (ou `ADMIN_USERNAME` configuré), et non une adresse e-mail.
- **Erreurs 403 / d'autorisation :** vérifiez la liaison Workload Identity (Workload Identity binding).

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page des **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Supprimer** / Delete). La suppression exécute `terraform destroy` et est irréversible. Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer, utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue de **Suppression**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé : la charge de travail Kubernetes, le service, le PVC (le cas échéant), les secrets Secret Manager et le bucket GCS. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne la charge de travail GKE (StatefulSet + PVC recommandé), un secret administrateur généré et exécute le job de pré-injection des collections par défaut |
| 2 — Accéder et vérifier | Manuel | Pod Ready 0 redémarrage ; récupération du mot de passe administrateur généré ; création/vérification d'un calendrier (MKCOL fonctionne de manière native sur GKE) |
| 3 — Exploiter | Manuel | Inspection du déploiement (rollout), compréhension de la limite de mise à l'échelle `max=1`, mise à jour de la version, gestion du PVC |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring |
| 5 — Dépanner | Manuel | Diagnostic du pod, du job de pré-injection / montage du PVC, et des problèmes d'authentification |
| 6 — Supprimer | Automatisé | La suppression (icône Corbeille) supprime toutes les ressources du module, y compris le PVC et toutes les collections stockées |
