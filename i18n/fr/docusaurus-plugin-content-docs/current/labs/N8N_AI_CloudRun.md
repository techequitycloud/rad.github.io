---
title: "N8N_AI on Cloud Run — Guide de lab"
description: "Lab pratique : déployez N8N_AI sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/N8N_AI_CloudRun.md @ 2ea88681 sha256:92fcacfddeff -->

# N8N_AI on Cloud Run — Guide de lab {#n8n_ai-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

n8n AI est une plateforme open-source d'automatisation de workflows dotée de fonctionnalités d'IA intégrées.
En plus du service n8n principal, elle déploie deux services Cloud Run compagnons — **Qdrant** (une
base de données vectorielle pour les embeddings et la recherche sémantique) et **Ollama** (un
serveur d'inférence LLM local) — permettant d'exécuter des workflows d'agents IA, des pipelines RAG et des chatbots intelligents sur votre propre infrastructure, sans dépendre d'API d'IA externes. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **N8N_AI on Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Ce lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit n8n. Pour consulter la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), reportez-vous au
[Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_CloudRun) — ce lab
évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder aux services n8n, Qdrant et Ollama en cours d'exécution et vérifier leur état.
- Effectuer des opérations de jour 2 (day-2) : inspection, mise à l'échelle, mise à jour, ainsi que gestion des secrets et des sauvegardes.
- Observer les services avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service
  partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela
  vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà
  dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche
  1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement, après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **N8N AI (Cloud Run)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/N8N_AI_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne trois services Cloud Run (n8n, Qdrant interne, Ollama interne),
   une base de données Cloud SQL (PostgreSQL) avec ses secrets Secret Manager, un stockage NFS partagé, un bucket GCS
   pour la persistance des données de l'IA, et exécute deux jobs uniques (one-shot) : `db-init` (la base de données) et
   `n8n-prepare` (le compte propriétaire). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent
   de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~n8nai" --format="value(metadata.name)" \
     --sort-by="metadata.creationTimestamp" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"

   # List all three services (n8n, Qdrant, Ollama)
   gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~n8nai"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que n8n est opérationnel et s'est connecté à sa base de données :

   ```bash
   curl -s "${SERVICE_URL}/"
   ```

   Une redirection ou la page de connexion de n8n indique un service en bon état de fonctionnement. Cloud Run n'acheminera pas
   le trafic tant que la sonde de démarrage (startup probe, ciblant `GET /` sur le port 5678) n'aura pas réussi ; une réponse
   ici confirme donc qu'une révision est saine.

2. Confirmez que les services compagnons Qdrant et Ollama sont prêts :

   ```bash
   QDRANT_SVC=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~qdrant" --format="value(metadata.name)" --limit=1)
   OLLAMA_SVC=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ollama" --format="value(metadata.name)" --limit=1)
   gcloud run services describe "$QDRANT_SVC" \
     --project="$PROJECT" --region="$REGION" --format="value(status.conditions)"
   gcloud run services describe "$OLLAMA_SVC" \
     --project="$PROJECT" --region="$REGION" --format="value(status.conditions)"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec l'adresse e-mail indiquée dans `admin_email` (par défaut
   `admin@example.com`) et le mot de passe provenant du secret
   `secret-<tenant><hash>-n8nai-admin-password`. Le job `n8n-prepare` a créé ce propriétaire
   avant que le site ne soit rendu public :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   La clé de chiffrement n8n est générée automatiquement et stockée dans Secret Manager — sauvegardez-la
   avant de détruire le module, car tous les identifiants enregistrés sont chiffrés avec celle-ci.

   ```bash
   ENC_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai AND name~encryption" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ENC_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter les services et leurs révisions** (chaque déploiement crée une révision immuable ;
   le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle (scaler)** en modifiant les paramètres de nombre minimal/maximal d'instances et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le
   module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud`
   (une modification manuelle serait écrasée lors du prochain apply). Le module n'exécute au plus qu'une seule copie
   de n8n, sauf si vous configurez le mode file d'attente (queue mode). Par défaut, une instance n8n reste active
   (`min_instance_count = 1`, `cpu_always_allocated = true`), de sorte que les workflows planifiés s'exécutent même lorsque personne
   n'utilise le site ; l'instance est facturée en continu. Pour permettre à n8n de se mettre en veille en cas d'inactivité, configurez
   `min_instance_count = 0` et `cpu_always_allocated = false`. Cette option est plus économique, mais les workflows
   planifiés attendront alors la prochaine visite.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est compilée et une nouvelle révision est déployée.

4. **Gérer les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~n8nai"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, n8n-prepare + scheduled backup jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. n8naidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) (pour les trois services) :

   ```bash
   # n8n service logs
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50

   # Qdrant service logs
   gcloud run services logs read "$QDRANT_SVC" --project="$PROJECT" --region="$REGION" --limit=30

   # Ollama service logs
   gcloud run services logs read "$OLLAMA_SVC" --project="$PROJECT" --region="$REGION" --limit=30
   ```

   Filtre de l'explorateur de journaux pour tous les services n8nai :
   `resource.type="cloud_run_revision" AND resource.labels.service_name=~"n8nai"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run et examinez le nombre de requêtes, la latence des requêtes
   (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire pour chaque
   service. Un **test de disponibilité** (uptime check) pour le service n8n n'existe que si vous l'activez
   (`uptime_check_config`, désactivé par défaut) ; confirmez ensuite qu'il est au vert sous Monitoring → Uptime
   checks, et consultez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas avec les versions de n8n.

- **Révision défectueuse / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter
  des erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont été résolus. La sonde de démarrage attend jusqu'à
  120 secondes que n8n se connecte à PostgreSQL avant de déclarer une défaillance.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe
  de la base de données existe et que le job d'initialisation `db-init` s'est terminé avec succès.
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="name~n8nai"
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-n8n-prepare" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Qdrant ou Ollama inaccessibles depuis n8n :** vérifiez que les services compagnons disposent d'une révision
  saine et que `QDRANT_URL` / `OLLAMA_HOST` sont correctement injectés dans les variables d'environnement
  du service n8n.
  ```bash
  gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```
- **Échec de la construction de l'image (build) :** consultez l'historique de Cloud Build pour lire le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres,
notamment les notes critiques `N8N_ENCRYPTION_KEY` et `enable_redis`.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (Trash) (**Delete** / Supprimer). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cette action supprime tout ce que le module a créé — les trois services Cloud Run
(n8n, Qdrant, Ollama), la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, le
dossier du site sur le serveur NFS partagé et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données
Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne les services Cloud Run n8n, Qdrant et Ollama, Cloud SQL, les secrets, et exécute l'initialisation de la BDD et la création du propriétaire |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; les services compagnons sont prêts ; connexion en tant que propriétaire généré ; clé de chiffrement sauvegardée |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/sauvegardes, accès à la BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging pour les trois services ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de base de données, de job d'init, de compagnon IA, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (corbeille) efface toutes les ressources du module |
