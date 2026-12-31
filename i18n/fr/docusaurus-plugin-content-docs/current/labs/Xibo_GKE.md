---
title: "Xibo sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Xibo sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Xibo_GKE.md @ ce7fdd13 sha256:2c219455b89e -->

# Xibo sur GKE Autopilot — Guide de lab {#xibo-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Xibo_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Xibo est une plateforme open-source d'affichage dynamique dont le CMS planifie et distribue
des mises en page, des listes de lecture et des médias à des réseaux de lecteurs d'affichage. Ce lab vous
guide à travers le cycle de vie opérationnel complet du module **Xibo sur GKE Autopilot** sur
Google Cloud : déployez-le, accédez-y et vérifiez-le, exécutez-le au quotidien, observez-le,
diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur
les fonctionnalités du produit Xibo. Pour la liste complète des services provisionnés et de chaque
entrée de configuration (organisée par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/Xibo_GKE) — ce
lab ne duplique délibérément pas ces détails afin qu'ils restent précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD avec une bibliothèque de médias persistante, et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder au CMS en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter, mettre à jour et gérer les secrets, le stockage et le job de base de données.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et le provisionne avant ce module si
  ce n'est pas le cas (voir Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Rôle IAM de **Propriétaire de projet** (ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page d'entrées (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Chaque autre entrée du Guide de configuration — y compris les entrées de mise à l'échelle et de version dans les tâches de jour 2 — est modifiée par la suite avec **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Xibo (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, puis examinez les entrées.
   Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Xibo_GKE)
   documente chaque entrée par groupe, avec ses valeurs par défaut. La médiathèque se trouve par défaut sur le disque partagé du tenant. Pour utiliser un disque dédié, définissez
   `stateful_pvc_enabled = true`, `stateful_pvc_mount_path = "/var/www/cms/library"`
   ainsi qu'un `stateful_pvc_size` adapté à vos médias actuels : la taille pourra augmenter par la suite mais pas diminuer, et les deux autres paramètres ne pourront pas être modifiés en place. Définissez `max_instance_count = 1` (ces paramètres ne sont accessibles qu'en mode Avancé ; consultez les prérequis). Cliquez sur **Deploy Module**, vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page de statut du déploiement avec les journaux en temps réel.

2. La plateforme build l'image Xibo (une fine surcouche de
   `ghcr.io/xibosignage/xibo-cms`) avec Cloud Build, provisionne une base de données Cloud SQL
   (MySQL 8.0) avec ses secrets Secret Manager, exécute le job unique `db-init`,
   et déploie le CMS dans le cluster GKE Autopilot derrière une Gateway. Au premier
   démarrage, Xibo installe son propre schéma. Les premiers déploiements prennent environ **20 à 35 minutes**
   (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep xibo | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Vérifiez que la charge de travail est en cours d'exécution et que le job de base de données est terminé :

   ```bash
   kubectl get deploy,statefulset,pods,pvc,jobs -n "$NS"
   POD=$(kubectl get pods -n "$NS" -o name | grep -v db-init | head -1 | cut -d/ -f2)
   kubectl logs -n "$NS" "$POD" | grep "\[startup\]"
   ```

   La ligne `[startup]` indique l'hôte et le port de la base de données (l'IP privée Cloud SQL
   sur `3306`) ainsi que le `server_name` dérivé pour les players.

2. Vérifiez si la médiathèque se trouve sur un volume persistant :

   ```bash
   kubectl exec -n "$NS" "$POD" -- df -h /var/www/cms/library
   ```

   Si cela affiche le système de fichiers de superposition du conteneur plutôt qu'un volume monté,
   les imports seront perdus lorsque le pod sera remplacé — voir la tâche 5.

3. Recherchez l'URL. Sur la page du déploiement dans la plateforme RAD, lisez la
   sortie `service_url` ; il s'agit de l'URL `nip.io` de la Gateway, sauf si vous avez défini un domaine
   personnalisé. Vérifiez la page de connexion :

   ```bash
   SERVICE_URL="<service_url from the deployment outputs>"
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login"   # expect 200
   ```

4. Ouvrez le CMS en **HTTPS** dans un navigateur (les cookies de session sont marqués `Secure`,
   donc une connexion en HTTP simple ne fonctionnera pas). Connectez-vous en tant que `xibo_admin`
   avec le mot de passe généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~xibo AND name~admin-password" --format="value(name)")
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — la charge de travail du CMS, son pod et (si activé) son
   volume persistant :

   ```bash
   kubectl get deploy,statefulset,pods,pvc -n "$NS"
   kubectl describe pod -n "$NS" "$POD"
   ```

2. **Conservez un seul réplica.** Chaque réplica aurait sa propre bibliothèque, donc laissez
   `min_instance_count`/`max_instance_count` sur `1`. Les modifications passent par **Update** sur
   la page des détails du déploiement — le module gère la spécification de la charge de travail, de sorte qu'un
   `kubectl scale` manuel serait annulé lors du prochain apply.

3. **Mettez à jour la version de Xibo** en modifiant `application_version` via **Update** pour
   pointer vers un autre tag exact publié sur `ghcr.io/xibosignage/xibo-cms`. Une nouvelle image est buildée,
   le pod est remplacé et le point d'entrée de Xibo migre le schéma au démarrage.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~xibo"
   kubectl get jobs -n "$NS"          # db-init and any scheduled jobs
   ```

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^xibo" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Domaine personnalisé.** Si vous servez le CMS sur votre propre domaine, définissez également
   `CMS_SERVER_NAME` sur cet hôte dans `environment_variables` — Xibo l'écrit dans
   la configuration reçue par les players.

---

## Tâche 4 — Observer : Journalisation et Surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'Explorateur de logs :

   ```bash
   kubectl logs -n "$NS" "$POD" --tail=50
   ```

   Filtre de l'Explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du CPU et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (lorsqu'il est activé) ; examinez Surveillance → Tests de disponibilité et Alertes → Règles.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme, qui ne changent pas selon les versions de Xibo.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les logs. Les sondes ciblent `/login` ; un chemin de sonde de `/healthz` renvoie 404 et redémarre un pod sain.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le job `db-init` est terminé et que la ligne `[startup]` affiche l'IP privée sur `3306`. Si `MYSQL_ATTR_SSL_VERIFY_SERVER_CERT` a été remplacé par `true`, PDO refuse la connexion Cloud SQL.
- **Le job d'initialisation a échoué :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Les médias téléchargés ont disparu après un redémarrage :** la bibliothèque n'était pas sur un disque monté (Tâche 2, étape 2). Les déploiements effectués avant décembre 2026 présentaient ce défaut : mettez-les à jour. Vérifiez que `enable_nfs` est `true`. Les fichiers perdus avant la mise à jour doivent être téléchargés à nouveau.
- **La connexion ne persiste pas :** utilisez l'URL HTTPS ; les cookies sont `Secure`.
- **Les players pointent vers la mauvaise adresse :** vérifiez `server_name` dans la ligne `[startup]` et définissez `CMS_SERVER_NAME` pour un domaine personnalisé.
- **Échec du build de l'image :** consultez **Cloud Build → History** ; confirmez que le tag `application_version` existe sur `ghcr.io/xibosignage/xibo-cms` (pas sur Docker Hub).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements**, ouvrez le déploiement et cliquez sur l'icône **Corbeille** (**Supprimer**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (depuis la même boîte de dialogue **Supprimer**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes (y compris tout volume de bibliothèque), la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module construit l'image Xibo, provisionne Cloud SQL (MySQL 8.0) et les secrets, exécute `db-init`, et déploie le CMS |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; persistance de la bibliothèque vérifiée ; `/login` renvoie 200 ; mot de passe administrateur modifié |
| 3 — Opérer | Manuel | Inspecter la charge de travail, conserver un réplica, mettre à jour la version, gérer les secrets/stockage/jobs, accès à la base de données |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépannage | Manuel | Diagnostiquer les problèmes de pod, de base de données, de job d'initialisation, de médias perdus, de connexion, d'adresse de lecteur et de build |
| 6 — Suppression | Automatisé | La suppression (Corbeille) supprime toutes les ressources du module |
