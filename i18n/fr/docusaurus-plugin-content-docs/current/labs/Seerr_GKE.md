---
title: "Seerr sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Seerr sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Seerr_GKE.md @ 2ea88681 sha256:27762c03bd64 -->

# Seerr sur GKE Autopilot — Guide de lab {#seerr-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Seerr_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 30 à 60 minutes

Seerr est la fusion de Jellyseerr et Overseerr intervenue en 2026 — une interface utilisateur de demandes placée en amont de Jellyfin, Plex ou Emby, permettant aux utilisateurs de parcourir et de demander des titres qu'un administrateur peut approuver. Ce lab vous guide à travers le cycle de vie opérationnel complet du module **Seerr on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Seerr. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Seerr_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à la charge de travail en cours d'exécution et la vérifier, puis vous connecter en tant qu'administrateur créé par le module.
- Confirmer que la correction des permissions GCS-FUSE spécifique à GKE à `/app/config` est effective et comprendre ce qui échoue sans elle.
- Effectuer des opérations de jour 2 : inspection, mise à l'échelle et mise à jour.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** [Get verification code], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Vérifier** [Verify]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les entrées de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- (Facultatif) Une instance Jellyfin, Emby ou Plex existante, ainsi que Sonarr/Radarr, à connecter dans les paramètres de Seerr.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export NAMESPACE="<deployment-namespace>"   # reported in the deployment Outputs
gcloud container clusters get-credentials <cluster-name> --region "$REGION" --project "$PROJECT"
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Seerr (GKE)** dans la liste des **Modules de plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Seerr_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le déploiement Kubernetes (Deployment ou StatefulSet, si vous avez opté pour `stateful_pvc_enabled = true`), une base de données / un rôle Cloud SQL PostgreSQL 15, un bucket GCS `storage` monté sur `/app/config` via GCS FUSE, et deux secrets Secret Manager : le mot de passe de base de données généré et le mot de passe généré de l'administrateur de Seerr (sortie `admin_password_secret`). Les premiers déploiements prennent généralement **entre 5 et 10 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms :

   ```bash
   SERVICE=$(kubectl get svc -n "$NAMESPACE" -o name | grep seerr | head -1 | cut -d/ -f2)
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Service: $SERVICE"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

---

## Tâche 2 — Accéder & vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est sain et actif — 3/3 `Ready`, ce qui correspond à ce qui a été confirmé lors du déploiement en direct :

   ```bash
   kubectl get pods -n "$NAMESPACE" -l app="$SERVICE"    # expect N/N Running, 0 restarts
   curl -s "$URL/api/v1/status" | head -c 300; echo
   # expect JSON: {"version":"...","commitTag":"...", ...}
   ```

   Vous pouvez également le vérifier directement depuis l'intérieur du pod :

   ```bash
   POD=$(kubectl get pods -n "$NAMESPACE" -l app="$SERVICE" -o jsonpath='{.items[0].metadata.name}')
   kubectl exec -n "$NAMESPACE" "$POD" -- curl -s http://localhost:5055/api/v1/status
   ```

2. **Connectez-vous en tant qu'administrateur.** Il n'y a pas d'assistant de configuration. Avant que Seerr ne commence à écouter pour la première fois, la commande de démarrage du conteneur a créé un administrateur local avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et un mot de passe généré stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret. Elle a également marqué le site comme configuré et désactivé la connexion via un serveur multimédia. Un inconnu ne peut plus devenir administrateur en se connectant en premier avec un compte Plex, Jellyfin ou Emby ou en nommant son propre serveur. Un site qui possède déjà des utilisateurs et sa propre configuration n'est jamais modifié.

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~seerr AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Ouvrez `$URL/login` et connectez-vous avec l'e-mail et ce mot de passe (connexion "Compte Seerr" [Seerr account]).

   **Connectez le serveur multimédia.** Ces étapes ont été testées avec un serveur Jellyfin ; Emby et Plex n'ont pas été testés :

   1. Sous **Paramètres** (Settings), entrez votre serveur multimédia. Son type est celui indiqué dans `media_server_type` (`jellyfin` par défaut, `emby` ou `plex`). Pour Jellyfin ou Emby, entrez l'adresse du serveur et une clé API créée dans le tableau de bord du serveur multimédia ; jusque-là, la clé stockée est un texte indicatif.
   2. Si les utilisateurs du serveur multimédia doivent se connecter à Seerr, activez la connexion via le serveur multimédia sous **Paramètres → Utilisateurs** (Settings → Users).
   3. Connectez Sonarr/Radarr si vous les utilisez.

   Le serveur multimédia doit être accessible depuis le cluster. `media_server_type` peut être modifié et appliqué à nouveau tant qu'aucun serveur n'est connecté ; ensuite, il est ignoré. La connexion d'un serveur Plex avec cet administrateur local n'est pas testée.

3. **Confirmez que la correction des permissions GCS-FUSE GKE a pris effet.** Si le pod est `Running` avec `0` redémarrages (vérifié ci-dessus), c'est déjà fait — une option de montage `uid`/`gid` manquante ou mal configurée se manifesterait par un `CrashLoopBackOff` avec `EACCES: permission denied` dans les événements du pod, et non par un échec silencieux. Pour une confirmation positive, vérifiez que le répertoire des paramètres monté est accessible en écriture et peuplé :

   ```bash
   kubectl exec -n "$NAMESPACE" "$POD" -- ls -la /app/config
   # expect: settings.json, settings.old.json, db/, logs/ — all owned by uid 1000
   ```

4. **Confirmez que Postgres est réellement utilisé, et non le mécanisme de repli (fallback) SQLite :**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NAMESPACE" -o jsonpath='{.spec.template.spec.containers[0].env}' | grep -o '"name":"DB_TYPE"[^}]*'
   # expect: "name":"DB_TYPE","value":"postgres"
   ```

---

## Tâche 3 — Exploiter & maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail et son historique de déploiement (rollout) :**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NAMESPACE"           # Deployment mode (default)
   kubectl get statefulset "$SERVICE" -n "$NAMESPACE"       # StatefulSet mode, if stateful_pvc_enabled = true
   kubectl rollout status deploy/"$SERVICE" -n "$NAMESPACE"
   ```

2. **Mise à l'échelle (Scale)** — la valeur par défaut du module est `min_instance_count = 1` / `max_instance_count = 5`. Si plusieurs pods sont susceptibles de modifier les paramètres de Seerr (configuration du serveur multimédia, curseurs de découverte, agents de notification) en même temps, envisagez de réduire `max_instance_count` à `1` via le flux de **Mise à jour** (Update) de la plateforme RAD — `settings.json` est un fichier mutable unique, et non une base de données transactionnelle, de sorte que des écritures concurrentes risquent de provoquer une perte de données.

3. **Mettez à jour le tag de version de l'application** via le flux de **Mise à jour** (Update) de la plateforme RAD. L'image étant véritablement préconstruite (`ghcr.io/seerr-team/seerr`), aucune étape Cloud Build locale n'est nécessaire.

4. **Gérez les secrets et le stockage :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~seerr"
   kubectl get pvc -n "$NAMESPACE"    # only when stateful_pvc_enabled = true
   ```

---

## Tâche 4 — Observer : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs) :**

   ```bash
   kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=100
   ```

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord GKE Workloads pour la charge de travail et examinez l'utilisation du processeur et de la mémoire ainsi que le nombre de réplicas.

---

## Tâche 5 — Dépanner & déboguer [Manual] {#task-5--troubleshoot--debug-manual}

- **Pod `CrashLoopBackOff` avec `EACCES: permission denied` sur `/app/config/logs/`.** Il s'agit du bug UID/GID GCS-FUSE de GKE que ce module corrige — si vous le voyez, vous exécutez très probablement un fork ou une surcharge `gcs_volumes` personnalisée qui a contourné `Seerr_Common` de `mount_options` (`uid=1000`, `gid=1000`, `file-mode=0664`, `dir-mode=0775`). Confirmez :
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app="$SERVICE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=200
  ```

- **Les paramètres (connexion au serveur multimédia, curseurs, agents de notification) semblent "se réinitialiser" après un redéploiement ou un redémarrage.** C'est le symptôme classique du piège `DB_TYPE` — Seerr s'est replié silencieusement sur une base de données SQLite par pod. Vérifiez que `DB_TYPE=postgres` est réellement injecté (voir la tâche 2, étape 4).

- **Pod non sain pour une autre raison :** inspectez les événements et les logs du pod. La sonde de vivacité (startup probe) cible `/api/v1/status`.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app="$SERVICE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" --tail=200
  ```

- **L'application démarre et réussit les tests de santé (health checks), mais l'historique des demandes est vide après un déplacement (reschedule) de pod.** Confirmez que l'instance Cloud SQL et le rôle de base de données existent, et que `enable_cloudsql_volume = true` :
  ```bash
  gcloud sql instances list --project="$PROJECT"
  gcloud sql databases list --instance=<instance-name> --project="$PROJECT"
  ```

- **Erreurs 401/403 lors d'appels vers Sonarr/Radarr depuis le flux d'approbation des demandes de Seerr.** Problème d'identifiants au niveau de l'application dans les paramètres propres de Seerr, et non un problème de plateforme ou de module — revérifiez la clé API et l'URL de base saisies dans la page Paramètres → Services (Settings → Services) de Seerr.

- **Erreurs 403 / de permission provenant de GCP lui-même :** vérifiez la liaison Workload Identity (Workload Identity binding).

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible. Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer, utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** [Delete]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes, le Service, le PVC (le cas échéant), la base de données / le rôle Cloud SQL, les secrets Secret Manager et le bucket de paramètres GCS. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre, l'instance Cloud SQL elle-même) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne la charge de travail GKE, Cloud SQL PostgreSQL et un volume de paramètres GCS-FUSE |
| 2 — Accéder & vérifier | Manual | Pod Ready, `0` redémarrages ; `/api/v1/status` renvoie du JSON ; confirmation de la correction des permissions GCS-FUSE et de `DB_TYPE=postgres` |
| 3 — Exploiter | Manual | Inspection du déploiement (rollout), compréhension du compromis concurrence / écriture des paramètres, mise à jour de la version, gestion du stockage |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring |
| 5 — Dépanner | Manual | Diagnostic des permissions GCS-FUSE, du repli DB_TYPE et des problèmes de santé des pods |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module, y compris le stockage et la base de données |
