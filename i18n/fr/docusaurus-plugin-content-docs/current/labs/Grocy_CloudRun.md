---
title: "Grocy sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Grocy sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Grocy_CloudRun.md @ ce7fdd13 sha256:d9bc3bcde899 -->

# Grocy sur Cloud Run — Guide de lab {#grocy-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Grocy_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 60 minutes

Grocy est un ERP d'épicerie et de gestion domestique auto-hébergé — suivi des stocks avec lecture de codes-barres, gestion des corvées/tâches, listes de courses et planification des repas. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Grocy sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Grocy. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Grocy_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, notamment en vous connectant avec les identifiants par défaut et en les modifiant.
- Effectuer des opérations de jour 2 — inspecter, mettre à jour et gérer le volume persistant `/config`.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris le piège du stockage backend que la configuration par défaut de ce module évite.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Filestore/NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible en dispose déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Grocy (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Grocy_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, met en miroir l'image conteneur de Grocy dans Artifact Registry et monte un dossier réseau partagé (NFS) sur `/config` — **et non** un compartiment GCS ; voir la tâche 5 pour en comprendre la raison. Il n'y a pas de base de données à provisionner (Grocy utilise une base de données SQLite intégrée) ni de job d'initialisation par défaut. Un premier déploiement prend environ **10 à 20 minutes**, principalement en raison de la création de l'instance Filestore si aucun serveur NFS partagé n'existe déjà dans le projet.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques par rapport aux noms (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~grocy" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service répond. Grocy ne dispose pas de point de terminaison de santé dédié — la page de connexion elle-même (`200`, non authentifiée) constitue la cible de la sonde :

   ```bash
   curl -s -o /dev/null -w '%{http_code} %{size_download}\n' "$SERVICE_URL/"
   # expect: 200 <nonzero size>
   curl -s "$SERVICE_URL/" | grep -o '<title>[^<]*</title>'
   # expect: <title>Login | Grocy</title>
   ```

2. Lisez le mot de passe administrateur. L'utilisateur intégré de Grocy est `admin` ; son mot de passe public est remplacé par un mot de passe généré avant le démarrage du serveur web. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Pour utiliser votre propre mot de passe, allez dans le menu utilisateur → **Manage users** (Gérer les utilisateurs) → modifiez `admin`.

4. Ajoutez un véritable élément — par exemple un produit sous **Master data → Products**, ou une corvée sous **Chores** — et confirmez qu'il apparaît dans la vue de liste correspondante. Il s'agit de l'écriture avec état qui prouve que le volume `/config` (qui contient la base de données SQLite intégrée) est véritablement accessible en écriture et durable, et non pas seulement que la page de connexion s'est affichée.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **La mise à l'échelle est intentionnellement verrouillée à une seule instance.** Contrairement à la plupart des modules de ce catalogue, n'augmentez pas `max_instance_count` au-delà de `1` — la base de données SQLite intégrée de Grocy n'accepte qu'un seul écrivain et ne prend pas en charge le clustering. Aucun Redis ou équivalent n'est disponible pour rendre la mise à l'échelle horizontale sûre ici.

3. **Mettez à jour le tag de version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Update** (Mettre à jour) ; une nouvelle image est compilée (épinglée via l'ARG de build `GROCY_VERSION`, et non le générique `APP_VERSION`) et une nouvelle révision est déployée. Le volume persistant `/config` n'est pas affecté par une mise à jour d'image.

4. **Inspectez le volume persistant `/config`** (Filestore/NFS) qui contient la base de données SQLite intégrée, la configuration, les fichiers téléchargés et les sauvegardes :

   ```bash
   gcloud filestore instances list --project="$PROJECT" --zone="${REGION}-a"
   ```

5. **`/config` fait l'objet d'une sauvegarde chaque nuit** — Grocy n'ayant pas de base de données SQL, le module crée le job `$SERVICE-files-export`, démarré par le planificateur `$SERVICE-backup-schedule` (`backup_schedule`). Il écrit `backups/backup-<time>.tar.gz` dans le compartiment de sauvegardes : chaque fichier de `/config` et une copie vérifiée de la base de données SQLite. Une restauration (`enable_backup_import`) s'effectue dans un **nouveau** site, consultez le [guide App_CloudRun](https://docs.radmodules.dev/docs/modules/App_CloudRun). Testé en direct sur Grocy : une sauvegarde effectuée pendant que des enregistrements étaient écrits, restaurée dans un nouveau site, a restitué chaque enregistrement accepté avant le début de la sauvegarde. Vous pouvez également effectuer un instantané de l'instance Filestore directement via la console.

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

   Lors de la vérification spécifique de la santé du stockage, recherchez l'absence de ces chaînes (leur présence indique l'échec du modèle d'écriture GCS-FUSE que la valeur par défaut NFS de ce module permet d'éviter — voir la tâche 5) :
   `OutOfOrderError`, `429`, `stale file`, `database is locked`, `disk I/O error`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (doit rester exactement à `1`) et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsque `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; si cette option est activée, confirmez qu'elle est au vert sous Monitoring → Uptime checks.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Grocy.

- **Le piège du stockage backend que les paramètres par défaut de ce module visent à prévenir.** Si vous observez un jour des messages `BufferedWriteHandler.OutOfOrderError` répétés, des réponses HTTP `429` ou des erreurs de descripteur de fichier obsolète (stale-file-handle) dans les journaux accompagnés d'une boucle de plantage/redémarrage (crash-restart loop), la cause la plus probable est que `/config` a été basculé (intentionnellement ou par une mauvaise configuration) sur GCS FUSE au lieu de NFS. La base de données SQLite intégrée de Grocy écrit un fichier journal toutes les 1 à 2 secondes — une fréquence d'écriture que la couche de traduction de stockage d'objets de GCS FUSE ne peut pas supporter. Confirmez que `enable_nfs = true` et `nfs_mount_path = "/config"` sont tous deux définis, et que `enable_gcs_storage_volume` sur le module Common sous-jacent est `false`.
  ```bash
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" \
    --limit=200 | grep -E 'OutOfOrderError|429|stale file|database is locked'
  ```
- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs de démarrage, et confirmez que le montage NFS s'est attaché avec succès.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **La page de connexion se charge mais les données ne persistent pas après un redémarrage de révision :** cela indique que `/config` n'est pas réellement monté sur un stockage durable — revérifiez le câblage NFS ci-dessus plutôt que de supposer un bug applicatif.
- **Échecs de build lors d'un déploiement ou d'une mise à jour de version :** consultez l'historique de Cloud Build pour voir le journal du build ayant échoué. Une surcharge de `container_image_source = "prebuilt"` parasite dans `deploy.tfvars` est une erreur courante (footgun) qui ignore silencieusement la construction du Dockerfile personnalisé — vérifiez que la variable n'est pas définie ou qu'elle est à `"custom"`.
- **Erreurs 403 / de permission :** vérifiez les rôles IAM du compte de service d'exécution, y compris l'accès à l'instance Filestore.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression retire tout ce que le module a créé — le service Cloud Run, le compartiment Cloud Storage `storage` et les images Artifact Registry. Une instance Filestore (NFS) partagée avec d'autres applications du même tenant n'est **pas** supprimée ici ; les ressources appartenant à **Services_GCP** (le VPC, le Filestore partagé, le registre) sont gérées séparément.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, met en miroir l'image conteneur et monte `/config` via NFS |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; connectez-vous en tant qu'`admin` avec le mot de passe généré, écrivez un véritable élément |
| 3 — Exploiter | Manuel | Inspectez les révisions, mettez à jour la version, confirmez que la mise à l'échelle reste à 1, inspectez/sauvegardez le volume NFS |
| 4 — Observer | Manuel | Interrogez Cloud Logging (y compris la vérification de la signature d'échec de stockage) ; examinez Cloud Monitoring |
| 5 — Dépanner | Manuel | Diagnosez le piège de stockage GCS-FUSE vs NFS, ainsi que les problèmes de révision, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) retire toutes les ressources du module à l'exception de l'instance Filestore partagée |
