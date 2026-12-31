---
title: "CloudBeaver sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez CloudBeaver sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/CloudBeaver_CloudRun.md @ ce7fdd13 sha256:32e182b65320 -->

# CloudBeaver sur Cloud Run — Guide de lab {#cloudbeaver-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

CloudBeaver est la console de gestion de bases de données Web du projet DBeaver — une interface unique dans le navigateur pour se connecter à PostgreSQL, MySQL, SQL Server, Oracle et de nombreux autres moteurs, et y exécuter des requêtes. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **CloudBeaver sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit CloudBeaver. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun) — ce lab omet délibérément ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service via son entrée (ingress) publique par défaut `all` et vérifier qu'il est sain.
- Vous connecter en tant qu'administrateur créé par le module et lire son mot de passe depuis Secret Manager.
- Effectuer des opérations de jour 2 — inspecter les révisions, gérer l'espace de travail (workspace) stocké sur GCS et mettre à jour la version.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **CloudBeaver (Cloud Run)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme build l'image conteneur (un wrapper léger `FROM dbeaver/cloudbeaver` — pas de point d'entrée personnalisé, le propre démarrage de l'image amont est utilisé tel quel), provisionne le service Cloud Run (port 8978, 1 vCPU / 1 Gio) et crée un **bucket d'espace de travail** (workspace bucket) GCS dédié, monté via GCS FUSE à l'emplacement `/opt/cloudbeaver/workspace`. Il n'y a **aucune instance Cloud SQL, aucun Redis et aucun secret d'application** — CloudBeaver conserve l'intégralité de son propre état dans l'espace de travail. Les premiers déploiements prennent généralement **10 à 20 minutes** (le build du conteneur représente l'essentiel du temps — il n'y a pas de base de données à attendre).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant aux noms (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~cloudbeaver" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. **Attention d'abord au mode d'entrée (ingress).** Par défaut, le module utilise `ingress_settings = "all"` — l'URL du service est accessible depuis l'internet public immédiatement après le déploiement, ce qui est pratique pour ce lab mais représente un point important à prendre en compte pour une console d'administration de base de données (voir la Tâche 2, étape 3, concernant la réclamation rapide du compte administrateur). Vérifiez le mode actuel :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"
   ```

   Pour restreindre l'accès au sein du VPC, définissez `ingress_settings = "internal"` via **Update** sur la page des détails du déploiement, ou placez un équilibreur de charge HTTPS externe et IAP en amont du service pour un accès public contrôlé.

2. Une fois le service accessible, confirmez qu'il est sain. Le chemin de santé de CloudBeaver est `/`, qui renvoie HTTP 200 une fois que la JVM a fini de démarrer (prévoyez environ 15 à 30 secondes après un démarrage à froid) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur. Le module a déjà créé l'administrateur `cbadmin`, de sorte que personne d'autre ne peut s'approprier le site. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`), connectez-vous et modifiez-le dans votre profil utilisateur :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudbeaver AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

4. Après vous être connecté en tant qu'administrateur, ajoutez une connexion de base de données (New Connection → choisissez le driver → fournissez l'hôte, le port et les identifiants). Pour atteindre les bases de données privées sur le VPC (y compris le Cloud SQL partagé de Services_GCP), la sortie VPC gérée par le socle doit être en place — vérifiez-le avec :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.metadata.annotations)"
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne procédez pas à un scale-out.** Ce module utilise délibérément par défaut `min_instance_count = 1` (pour éviter les démarrages à froid lents de la JVM) et `max_instance_count = 1`. L'espace de travail est un **stockage à écriture unique (single-writer store)** (une base de données H2 intégrée sur le point de montage GCS FUSE) — augmenter `max_instance_count` au-delà de 1 risque de corrompre les données. Les modifications de mise à l'échelle, comme toutes les modifications de spécifications, s'effectuent via **Update** sur la page des détails du déploiement, et non par des modifications manuelles de `gcloud` (une modification manuelle serait annulée lors du apply suivant).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est buildée à partir de `dbeaver/cloudbeaver:<version>` et une nouvelle révision est déployée. `latest` désigne la version testée `26.3.1` ; pour passer à une version plus récente, indiquez son tag exact.

4. **Gérez l'espace de travail et le stockage** — le bucket d'espace de travail GCS est le cœur durable du déploiement (connexions enregistrées, utilisateurs, paramètres, base de données de métadonnées intégrée). Sauvegardez-le avant toute modification risquée :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~cloudbeaver"
   WORKSPACE_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~cloudbeaver" --format="value(name)" --limit=1)
   gcloud storage ls -r "gs://$WORKSPACE_BUCKET/" | head -20
   # One-off backup copy:
   gcloud storage cp -r "gs://$WORKSPACE_BUCKET" "gs://<your-backup-bucket>/cloudbeaver-$(date +%F)"
   ```

5. **Il n'y a pas de base de données d'application à gérer.** `database_type = "NONE"` — pas d'instance Cloud SQL, pas de job db-init, pas de secret de mot de passe de base de données. Les bases de données que CloudBeaver *gère* sont des cibles externes que vous enregistrez dans son interface utilisateur.

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (qui doit rester stable à 1) et l'utilisation processeur/mémoire (surveillez la mémoire — CloudBeaver repose sur la JVM). Notez que `uptime_check_config.enabled` utilise par défaut `false`, de sorte que la section Monitoring → Uptime checks est légitimement vide à moins de l'activer ; si vous le faites, un test de disponibilité (uptime check) Cloud Monitoring n'est provisionné que lorsque le point de terminaison est accessible publiquement — l'entrée (ingress) par défaut `all` remplit cette condition, mais le passage à `ingress_settings = "internal"` supprime le point de terminaison public et la possibilité d'en provisionner un.

---

## Tâche 5 — Dépannage et correction des bugs [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour faire face aux modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de CloudBeaver.

- **L'URL renvoie une erreur 404 depuis votre machine :** si vous avez basculé `ingress_settings` vers `internal` pour un déploiement plus strict, la stratégie d'entrée (ingress) fonctionne normalement et il ne s'agit pas d'une panne — dans ce mode, le service n'est accessible que depuis l'intérieur du VPC. Vérifiez l'annotation d'entrée (Tâche 2) avant de lire les journaux.
- **Révision non saine / le service ne répond pas :** la sonde de vivacité (liveness probe) cible `/` avec un délai initial de 15 secondes et une fenêtre de nouvelle tentative de 10 échecs (le démarrage de la JVM est rapide mais pas instantané). Inspectez la dernière révision et ses journaux :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **État de l'espace de travail manquant / paramètres réinitialisés :** vérifiez que le point de montage GCS FUSE est présent et que le bucket d'espace de travail existe toujours — tout l'état de CloudBeaver y réside. GCS FUSE requiert l'environnement d'exécution `gen2` (valeur par défaut du module ; ne le remplacez pas par `gen1`).
- **Espace de travail corrompu / erreurs de métadonnées inhabituelles :** vérifiez si `max_instance_count` a été augmenté au-delà de 1 — deux rédacteurs simultanés corrompent le stockage H2 intégré. Restaurez le bucket d'espace de travail à partir d'une copie de sauvegarde.
- **Impossible d'atteindre une base de données privée depuis l'interface utilisateur :** vérifiez que la sortie VPC est configurée sur le service (Tâche 2, étape 4) et que la base de données cible accepte les connexions provenant du VPC.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec. L'image est construite sur mesure à partir de `dbeaver/cloudbeaver:<version>` via l'argument de build `CLOUDBEAVER_VERSION`.
- **Erreurs 403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cette action supprime tout ce que le module a créé — le service Cloud Run, le bucket d'espace de travail GCS (et avec lui **toutes les connexions enregistrées, les utilisateurs et les paramètres**) ainsi que les images d'Artifact Registry. Copiez d'abord le bucket d'espace de travail si vous souhaitez conserver la configuration. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module build l'image et provisionne Cloud Run + le bucket d'espace de travail GCS (pas de BD, pas de Redis, pas de secrets) |
| 2 — Accès et vérification | Manual | Comprendre l'entrée (ingress) publique par défaut `all` ; le test de santé réussit ; connexion en tant que `cbadmin` avec le mot de passe récupéré depuis Secret Manager |
| 3 — Exploiter | Manual | Inspecter les révisions, maintenir une instance unique, mettre à jour la version, sauvegarder le bucket d'espace de travail |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring ; comprendre quand le test de disponibilité existe |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes d'entrée, de révision, d'espace de travail, de sortie VPC, de build et d'IAM |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module, y compris le bucket d'espace de travail |
