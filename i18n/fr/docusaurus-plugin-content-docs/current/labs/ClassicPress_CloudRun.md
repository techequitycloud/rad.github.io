---
title: "ClassicPress sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer ClassicPress sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/ClassicPress_CloudRun.md @ 2ea88681 sha256:e1f512321ffd -->

# ClassicPress sur Cloud Run — Guide de lab {#classicpress-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

ClassicPress est un CMS gratuit, open source et orienté entreprise — un fork léger de WordPress 4.9.x qui préserve l'expérience d'édition classique (pré-Gutenberg), avec des plugins, des thèmes, une médiathèque et une API REST. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **ClassicPress on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit ClassicPress. Pour la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et terminer l'assistant d'installation initial de ClassicPress.
- Effectuer les opérations de jour 2 (day-2) : inspecter, dimensionner, mettre à jour et gérer les secrets et les sauvegardes.
- Confirmer la manière dont le montage NFS par défaut assure la persistance des uploads, plugins et thèmes sur Cloud Run, et connaître les réserves résiduelles associées.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé pour vous par RAD ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé pour vous par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — est modifié ultérieurement via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **ClassicPress (Cloud Run)** dans la liste des **Platform Modules**. Choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/ClassicPress_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît, puis cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** (**Confirm**)). Cela ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme construit une image personnalisée légère (`FROM classicpress/classicpress`) via Cloud Build, provisionne le service Cloud Run, une base de données Cloud SQL pour MySQL 8.0 avec ses secrets Secret Manager (`CLASSICPRESS_SALT_SEED`, le mot de passe d'installation et le mot de passe de la base de données), monte le serveur NFS partagé (`enable_nfs = true` par défaut), crée deux buckets Cloud Storage (`data` et `classicpress-uploads`) et exécute un job d'initialisation de base de données unique (`db-init`) qui crée la base de données de l'application et l'utilisateur. Les premiers déploiements prennent environ **15 à 30 minutes** (la création de Cloud SQL et le build de l'image constituent la majeure partie du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~classicpress" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est actif. ClassicPress ne possède pas de point de terminaison de santé dédié avant l'installation, une simple vérification d'accessibilité constitue donc la bonne première sonde :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   # expect 200 (already installed) or 302 (redirect to the first-run installer)
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Sur une base de données vierge, ClassicPress mène à son installateur, `/wp-admin/install.php`. L'installateur demande d'abord un **mot de passe d'installation** (**setup password**) afin que vous soyez le seul à pouvoir configurer le site. Il se trouve dans le secret désigné par la sortie `setup_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~classicpress-setup-password" --format="value(name)" | head -1)"
   ```

   Saisissez-le, puis terminez l'installation (titre du site, nom d'utilisateur administrateur, mot de passe et e-mail) pour créer le schéma et le compte administrateur. Vous choisissez vous-même le nom et le mot de passe de l'administrateur ; le module ne les stocke pas dans Secret Manager. Un site qui est déjà configuré ne demande pas le mot de passe d'installation.

3. Connectez-vous sur `$SERVICE_URL/wp-login.php` avec le compte que vous venez de créer et confirmez que le tableau de bord se charge.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Dimensionnez** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Mettre à jour** (**Update**) sur la page des détails du déploiement — le module gère la spécification du service, le dimensionnement est donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Conservez `max_instance_count = 1` : `wp-content` (uploads, plugins, thèmes) est partagé entre les instances via le montage NFS, mais les fichiers du noyau de ClassicPress situés en dehors de `wp-content` sont copiés indépendamment par chaque instance au démarrage, et la sécurité des écritures concourantes sur le montage partagé `wp-content` à travers plusieurs réplicas n'a pas été validée pour ce module.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (**Update**) ; une nouvelle image est construite et une nouvelle révision est déployée.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~classicpress"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + scheduled backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. classicpressdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^classicpress" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Les fichiers multimédias importés, les plugins et les thèmes persistent par défaut lors des démarrages à froid.** Ce module utilise par défaut `min_instance_count = 0` (mise à l'échelle à zéro) et `enable_nfs = true`, qui monte le partage NFS sur `/var/www/html/wp-content` — le répertoire où ClassicPress (un fork de WordPress) lit et écrit les médias importés, les plugins installés et les thèmes. La logique de copie au premier démarrage du point d'entrée amont ignore explicitement un répertoire `wp-content` existant plutôt que de l'écraser, de sorte que le montage NFS à cet endroit permet de préserver ce contenu face au renouvellement des instances (délai d'inactivité, redéploiement, remplacement d'instance). Seuls les fichiers du *noyau* ClassicPress situés en dehors de `wp-content` sont fraîchement copiés dans `/var/www/html` à chaque démarrage à froid — ce qui est attendu, dans la mesure où ces fichiers sont fournis avec l'image et ne nécessitent pas de persistance. Vous pouvez le vérifier vous-même : importez un fichier multimédia, déclenchez un démarrage à froid (attendez que le délai d'inactivité soit dépassé ou forcez une nouvelle révision) et vérifiez que le fichier est toujours présent.

   Deux réserves résiduelles à connaître :

   - **Les deux buckets GCS que le module provisionne (`data` et `classicpress-uploads`) ne sont pas configurés en tant que montage `gcs_volumes` par défaut.** Ils existent mais ne sont pas utilisés, sauf si vous ajoutez une entrée `gcs_volumes` — le NFS est le chemin de persistance qui est réellement actif par défaut, et non ces buckets.
   - **`max_instance_count` reste à `1` par défaut.** `wp-content` est partagé entre les instances via NFS, mais la sécurité des écritures concourantes entre plusieurs réplicas simultanés écrivant sur ce montage partagé n'a pas été validée pour ce module — voir le point 2 ci-dessus.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. `uptime_check_config` est désactivé (`enabled = false`) par défaut pour ce module — activez-le dans la plateforme si vous souhaitez qu'un test de disponibilité Monitoring (uptime check) et une alerte d'échec de test soient configurés.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de ClassicPress.

- **Les fichiers importés ou les plugins installés semblent disparaître après une période d'inactivité :** avec le paramètre par défaut `enable_nfs = true`, `wp-content` (uploads, plugins, thèmes) se trouve sur le partage NFS à `/var/www/html/wp-content` et doit survivre aux démarrages à froid consécutifs à une mise à l'échelle à zéro — la logique de copie du point d'entrée amont ignore ce répertoire plutôt que de l'écraser. Si le contenu disparaît réellement, confirmez d'abord que `enable_nfs` n'a pas été désactivé et que le serveur de fichiers est en cours d'exécution (`gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`) plutôt que de supposer que la persistance est défectueuse par conception. Comparez les nombres de fichiers `wp-content/uploads` avant et après une période d'inactivité suffisamment longue pour déclencher la mise à l'échelle à zéro, ou vérifiez que l'identité de la révision ou de l'instance a changé :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  ```
- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité (liveness) est en TCP sur le port 80 et alloue environ cinq minutes et demie (`failure_threshold = 330`, un essai par seconde), ce qui donne au point d'entrée amont le temps de peupler `/var/www/html` lors du premier démarrage.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Site bloqué sur l'installateur initial alors que vous pensiez l'avoir terminé :** `wp-config.php` et les fichiers du noyau ClassicPress sont recréés à neuf à chaque démarrage à froid (ce qui est attendu — ils sont fournis avec l'image), tandis que la base de données et `wp-content` (via NFS) persistent. Si l'installateur semble s'exécuter à nouveau, vérifiez que le schéma de la base de données a bien été écrit lors de la tentative précédente — `db-init` crée uniquement la base de données vide et l'utilisateur ; l'installateur lui-même doit s'exécuter avec succès pour créer le schéma et le compte administrateur. L'installateur demande à nouveau le mot de passe d'installation (tâche 2, étape 2). Il n'est pas sûr de réexécuter l'installateur sur une base de données déjà peuplée ; vérifiez d'abord l'état du schéma dans Cloud SQL Studio avant de réessayer.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le job `db-init` s'est terminé avec succès. MySQL est joint via TCP sur IP privée par défaut (`enable_cloudsql_volume = false`) ; aucune configuration SSL n'est requise.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration et valeurs par défaut judicieuses* (*Configuration Pitfalls & Sensible Defaults*) du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `CLASSICPRESS_SALT_SEED` après le premier démarrage, et les détails complets sur le mécanisme de persistance basé sur NFS décrit ci-dessus).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé à des fins d'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), le montage NFS, les secrets, les buckets de stockage et exécute `db-init` |
| 2 — Accéder et vérifier | Manual | La vérification d'accessibilité réussit ; saisissez le mot de passe d'installation et terminez l'assistant pour créer le compte administrateur |
| 3 — Exploiter | Manual | Inspection des révisions, dimensionnement, mise à jour de version, gestion des secrets/sauvegardes, accès à la base de données ; confirmation de la persistance des uploads/plugins/thèmes via NFS lors des démarrages à froid |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring |
| 5 — Dépanner | Manual | Diagnostic des problèmes de révision, de base de données, de job d'initialisation, de build et d'IAM ; vérification de la persistance des uploads/plugins via NFS lors des démarrages à froid |
| 6 — Supprimer | Automated | La suppression (icône corbeille) efface toutes les ressources du module |
