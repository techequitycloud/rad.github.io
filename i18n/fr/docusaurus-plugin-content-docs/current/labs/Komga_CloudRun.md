---
title: "Komga sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Komga sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Komga_CloudRun.md @ ce7fdd13 sha256:5b1bafa0a371 -->

# Komga sur Cloud Run — Guide de lab {#komga-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 60 minutes

Komga est un serveur de lecture de bandes dessinées et de mangas open source et auto-hébergé, doté d'une interface web épurée, de flux OPDS, de collections, de listes de lecture et d'une recherche textuelle. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Komga on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Komga. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer les opérations de jour 2 — inspecter, mettre à jour et gérer le stockage persistant.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés ultérieurement à l'aide de **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Komga (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les entrées. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, un bucket Cloud Storage monté à `/config` via GCS FUSE, et construit une image légère par andrographie au-dessus de l'image officielle `gotson/komga` avec Cloud Build. Il n'y a pas de base de données à provisionner ni de job d'initialisation à exécuter ; un premier déploiement prend plusieurs minutes, y compris le build de l'image.

3. Une fois l'opération terminée, découvrez les ressources avec des filtres indépendants du nom (pour que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~komga" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès & vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Komga expose un point de terminaison de santé Spring Boot Actuator non authentifié :

   ```bash
   curl -s "$SERVICE_URL/actuator/health"   # expect {"status":"UP"}
   ```

   Remarque : `$SERVICE_URL/api/v1/actuator/health` est un point de terminaison **différent et protégé par authentification** qui renvoie `401 Unauthorized` — c'est attendu et il ne s'agit pas d'une anomalie.

2. Ouvrez `$SERVICE_URL` dans un navigateur. Le module a déjà créé l'administrateur, de sorte que personne d'autre ne peut s'approprier le site. Lisez le mot de passe (le nom du secret est également la sortie de déploiement `admin_password_secret`), connectez-vous avec l'e-mail de `admin_email` (par défaut `admin@example.com`) et modifiez le mot de passe dans Komga :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~komga AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ajoutez ensuite une **bibliothèque** (library) pointant vers un chemin de média monté (voir `gcs_volumes` dans le Guide de configuration pour l'ajout d'un bucket de stockage de bandes dessinées/livres séparé) et lancez un scan.

---

## Tâche 3 — Exploitation & maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **La mise à échelle est intentionnellement fixée à 1.** Komga dessert une bibliothèque SQLite partagée unique à partir d'un volume monté unique — n'augmentez pas `max_instance_count` au-delà de `1` ; plusieurs rédacteurs simultanés risqueraient de corrompre la base de données.

3. **Mettez à jour le tag de version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** — Cloud Build reconstruit l'image sur le tag `gotson/komga` correspondant.

4. **Inspectez le stockage :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~komga"
   ```

---

## Tâche 4 — Observation : Journaux & surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances et l'utilisation du processeur et de la mémoire (les applications JVM bénéficient d'une surveillance étroite de la mémoire lors de scans de grandes bibliothèques). Le module peut provisionner un **test de disponibilité** (uptime check) (lorsque `uptime_check_config.enabled = true` — par défaut `false`) ; s'il est activé, confirmez qu'il est au vert dans Monitoring → Uptime checks.

---

## Tâche 5 — Dépannage & correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Komga.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage. La sonde de vivacité cible `/actuator/health` ; confirmez que le chemin de la sonde n'a pas été modifié accidentellement vers le point de terminaison protégé `/api/v1/actuator/health` (qui renvoie toujours 401, indépendamment de l'état de santé de l'application).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **État de la bibliothèque manquant après un redéploiement :** confirmez que `enable_gcs_storage_volume` est toujours `true` et que le bucket `storage` est correctement monté à `/config` — si ce montage est désactivé sans remplacement, tout l'état de la bibliothèque (y compris la base de données SQLite) est perdu au prochain démarrage à froid.
- **Scans de bibliothèque lents ou en échec :** recherchez des erreurs OOM dans les logs — l'index Lucene de Komga et le cache des miniatures sont conservés dans le tas (heap) de la JVM ; augmentez `memory_limit` (et éventuellement `jvm_heap_max`) pour les très grandes bibliothèques.
- **Échec du build de l'image :** examinez l'historique de Cloud Build et vérifiez que `application_version` est un tag `gotson/komga` existant.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le service Cloud Run, les entrées Secret Manager, le bucket de stockage GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le dépôt Artifact Registry lui-même) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, un bucket de stockage GCS monté à `/config`, et construit et déploie l'image — pas de base de données, pas de job d'initialisation |
| 2 — Accès & vérification | Manual | Le test de santé réussit ; connectez-vous avec le mot de passe provenant de Secret Manager et ajoutez une bibliothèque dans l'interface |
| 3 — Exploitation | Manual | Inspection des révisions, mise à jour de la version, inspection du stockage — la mise à échelle reste fixée à 1 |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépannage | Manual | Diagnostic des problèmes de révision, de montage de stockage, de mémoire, de build et d'IAM |
| 6 — Suppression | Automated | Delete (Corbeille) supprime toutes les ressources du module |
