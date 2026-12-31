---
title: "NodeRED on Cloud Run — Guide de lab"
description: "Lab pratique : déployez NodeRED sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/NodeRED_CloudRun.md @ ce7fdd13 sha256:9b5ef7ad6736 -->

# NodeRED on Cloud Run — Guide de lab {#nodered-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Node-RED est un outil de programmation visuelle open source basé sur des flux pour connecter des appareils IoT, des API et des services en ligne via un éditeur visuel dans le navigateur. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Node-RED on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Node-RED. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun). Ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes).
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le serveur NFS partagé, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **NodeRED (Cloud Run)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, puis examinez les paramètres. Configurez uniquement ce dont vous avez besoin : le [Guide de configuration](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). Cela ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (gen2, requis pour NFS), un dossier NFS partagé monté sur `/data` pour le stockage persistant des flux, un bucket Cloud Storage et un secret Secret Manager contenant le mot de passe de l'éditeur, et compile l'image conteneur. Aucun base de données n'est provisionnée. Les premiers déploiements prennent environ **8 à 18 minutes**.

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques par rapport au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~nodered" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain : la sonde de démarrage de Node-RED cible HTTP GET `/`, qui renvoie l'interface utilisateur de l'éditeur une fois que le service est entièrement démarré :

   ```bash
   curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL/"
   # expect: 200
   ```

   Si vous voyez `503`, patientez 30 à 60 secondes pour que le remontage NFS et la sonde de démarrage se terminent, puis réessayez.

2. Ouvrez l'éditeur Node-RED dans votre navigateur à l'adresse `$SERVICE_URL` et connectez-vous en tant que `admin` avec le mot de passe généré issu du secret `secret-<tenant><hash>-nodered-admin-password` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~nodered-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   La connexion provient de l'image construite par le module. Un `settings.js` personnel dans `/data` avec une section `adminAuth` la remplace. Conservez `container_image_source = "custom"` : `prebuilt` exécute une image sans cette connexion. Pour la production, IAP ajoute une connexion Google en amont (consultez le Guide de configuration).

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` sauf si les flux sont sans état ou si un stockage de contexte externe basé sur Redis est activé.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérer les secrets et les jobs de sauvegarde :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~nodered"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # scheduled backup jobs
   ```

5. **Inspecter le stockage basé sur NFS** — tous les flux, identifiants et nœuds de palette installés sont persistants dans le dossier NFS partagé monté sur `/data` :

   ```bash
   gcloud compute instances list --project="$PROJECT" --filter="tags.items=nfsserver"   # the NFS server
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format='value(spec.template.spec.volumes)'
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le module provisionne également un **test de disponibilité** (uptime check) sur `/` (lorsqu'il est activé) ; confirmez qu'il est au vert sous Monitoring → Uptime checks, et examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus susceptibles d'être rencontrés. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Node-RED.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage. La sonde de démarrage cible `/` avec un délai initial de 30 secondes ; le remontage NFS allonge le temps de démarrage à froid (cold-start).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Échec du montage NFS :** confirmez que la VM du serveur NFS est `RUNNING`, que `execution_environment = "gen2"` est défini (NFS nécessite gen2) et que le connecteur VPC permet au service d'atteindre l'adresse IP du serveur NFS.
- **Identifiants de flux illisibles après une mise à jour (**Update**) :** Node-RED les chiffre avec une clé qu'il conserve dans `/data`, à côté des flux. Confirmez que `enable_nfs` et `nfs_mount_path` sont inchangés et que le dossier NFS est monté sur `/data`. Si vous restaurez `/data` à partir d'une copie, restaurez tous ses fichiers ensemble.
- **La connexion est rejetée :** lisez à nouveau la dernière version du secret admin-password (Tâche 2).
- **Échec de la construction ou du pull de l'image :** examinez l'historique de Cloud Build pour le log du build en échec. Confirmez que l'image se trouve dans Artifact Registry.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution et l'accès à Secret Manager.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) : cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, les secrets Secret Manager, le bucket GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le serveur NFS, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run (gen2), un dossier NFS partagé, un bucket GCS et le secret du mot de passe de l'éditeur |
| 2 — Accéder et vérifier | Manuel | La vérification de l'état de santé réussit (HTTP 200 depuis `/`) ; connectez-vous à l'éditeur avec le mot de passe généré |
| 3 — Exploiter | Manuel | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sauvegardes, inspecter NFS |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquer la révision, le montage NFS, les identifiants, le build et les problèmes IAM |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
