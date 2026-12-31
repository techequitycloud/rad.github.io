---
title: "OpenClaw sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer OpenClaw sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenClaw_CloudRun.md @ 2ea88681 sha256:9900c72e00b4 -->

# OpenClaw sur Cloud Run — Guide de lab {#openclaw-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

OpenClaw est une passerelle d'agents IA multi-tenant permettant d'exécuter des assistants IA isolés et persistants propulsés par les modèles Anthropic, dotés d'espaces de travail GCS-Fuse dédiés et d'une intégration optionnelle aux canaux Telegram ou Slack. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **OpenClaw sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, opérations au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit OpenClaw. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de garantir sa pérennité au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et vérifier son bon fonctionnement.
- Effectuer des opérations de jour 2 (day-2) : inspection, mise à l'échelle, mise à jour et gestion des secrets et des sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, l'accès VPC sans serveur, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (Get verification code), d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Vérifier** (Verify)) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules) dans la navigation supérieure de la plateforme RAD, ouvrez **OpenClaw (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules) pour lancer la configuration, choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Une clé API Anthropic est requise lors du premier déploiement — renseignez-la dans le champ de saisie correspondant. Ne configurez que le strict nécessaire — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenClaw_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (Confirm)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme construit une image de conteneur personnalisée (en superposant `entrypoint.sh` sur l'image OpenClaw en amont), crée un bucket d'espace de travail GCS monté sur `/data` via GCS Fuse, stocke la clé API Anthropic et le jeton de la passerelle dans Secret Manager, et déploie le service Cloud Run. OpenClaw ne nécessite ni Cloud SQL ni job d'initialisation — l'état de l'agent réside entièrement sur GCS. Les premiers déploiements prennent environ **10 à 20 minutes** (Cloud Build représentant la majeure partie du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~openclaw" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Par défaut, `ingress_settings = "all"` rend le service directement accessible via son URL `run.app` — aucun proxy ni tunnel n'est nécessaire. Si vous avez défini `ingress_settings = "internal"` (ce qui restreint le service au trafic VPC, par exemple lors de l'utilisation d'un routeur OpenClaw en façade), utilisez plutôt le proxy `gcloud` :

   ```bash
   gcloud run services proxy "$SERVICE" \
     --region="$REGION" --project="$PROJECT" --port=8080
   # Access at http://localhost:8080
   ```

2. Confirmez que le service est sain :

   ```bash
   curl -s "$SERVICE_URL/health"   # expect {"status":"ok"}
   ```

3. Récupérez le jeton de la passerelle (gateway token) depuis Secret Manager pour authentifier les appels d'API :

   ```bash
   GW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~openclaw~gateway-token" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$GW_SECRET" --project="$PROJECT"
   ```

   Le jeton de la passerelle est l'identifiant utilisé par les clients et intégrations OpenClaw. La clé API Anthropic peut de même être récupérée depuis son secret Secret Manager si nécessaire (filtrez sur `~openclaw~anthropic-api-key`).

4. Ouvrez l'adresse du service dans un navigateur et saisissez le jeton de la passerelle. OpenClaw demande alors une approbation unique pour ce navigateur et affiche la commande à exécuter. Autorisez un shell une seule fois, rechargez la page, saisissez à nouveau le jeton et collez la commande de la page dans le shell :

   ```bash
   gcloud beta run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --ssh
   gcloud beta run services ssh "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --container=<application_name>
   openclaw devices approve <id>
   ```

   La page se connecte d'elle-même. L'approbation persiste après les redémarrages.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement — le module gère la spécification du service, de sorte que la mise à l'échelle constitue une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du apply suivant). Notez qu'OpenClaw gère un état (stateful) ; conservez `max_instance_count = 1` par tenant, sauf si un routage avec affinité (sticky routing) est en place.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Mettre à jour** (Update) sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~openclaw"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # scheduled backup jobs
   ```

5. **Inspectez l'espace de travail GCS** qui contient les fichiers de l'agent :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~openclaw~storage" --format="value(name)" --limit=1)
   gcloud storage ls "gs://${BUCKET}/"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre pour l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; vérifiez qu'il est au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks), et examinez Alertes → Politiques (Alerting → Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'OpenClaw.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour identifier les erreurs de démarrage. La sonde de vivacité cible `GET /health` sur le port 8080 et alloue environ 2 minutes pour le montage GCS Fuse et le démarrage de Node.js.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Échec du montage GCS Fuse :** confirmez que le bucket de l'espace de travail existe et que le compte de service d'exécution dispose du rôle Administrateur d'objets Storage (Storage Object Admin) sur celui-ci. Le service requiert l'environnement d'exécution Gen2 — la version Gen1 ne prend pas en charge GCS Fuse et échouera silencieusement.
- **Erreurs de l'API Anthropic (401) :** confirmez que le secret `anthropic-api-key` possède une version valide. Récupérez-la et vérifiez-la via Secret Manager.
- **Erreurs de jeton de passerelle :** si les clients rencontrent des échecs d'authentification après une rotation de secret, le service doit être mis à jour pour prendre en compte la nouvelle valeur du jeton.
- **Échec du clonage du dépôt de compétences (skills repository) :** une URL `skills_repo_url` / `skills_repo_ref` inaccessible ou inexistante provoque l'échec du conteneur au démarrage. Vérifiez Cloud Logging pour trouver les entrées `skill-library` et corrigez l'URL ou la référence (ref) dans la plateforme RAD.
- **Échec de la construction de l'image :** consultez l'historique de Cloud Build pour examiner le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Supprimer** (Delete)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** (Delete)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela amène RAD à « oublier » le déploiement). Cette action supprime tout ce que le module a créé — le service Cloud Run, le bucket de l'espace de travail GCS, les secrets Secret Manager et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module construit l'image, provisionne l'espace de travail GCS, stocke les secrets et déploie Cloud Run |
| 2 — Accéder et vérifier | Manuel | Proxy ou accès public ; le test de santé réussit ; le jeton de la passerelle est récupéré |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, inspection de l'espace de travail GCS |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic de la révision, de GCS Fuse, de l'API Anthropic, du jeton de passerelle, de la synchronisation des compétences et des problèmes IAM |
| 6 — Supprimer | Automatisé | La suppression (icône Corbeille) retire toutes les ressources du module |
