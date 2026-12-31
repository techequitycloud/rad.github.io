---
title: "Calibre-Web sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Calibre-Web sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/CalibreWeb_CloudRun.md @ ce7fdd13 sha256:c825c93698e4 -->

# Calibre-Web sur Cloud Run — Guide de lab {#calibre-web-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Calibre-Web est une application web auto-hébergée permettant de parcourir, lire et télécharger des ebooks depuis une bibliothèque Calibre. Elle propose un lecteur intégré au navigateur, un flux OPDS et la synchronisation Kobo par-dessus l'image amont LinuxServer.io. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Calibre-Web on Cloud Run** sur Google Cloud : déploiement, accès et vérification, opérations quotidiennes, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Calibre-Web. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_CloudRun). Ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier.
- Effectuer des opérations de jour 2 (inspecter et gérer la connexion administrateur et le bucket `/config`).
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Calibre-Web (Cloud Run)** depuis la liste des **Platform Modules**. Choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CalibreWeb_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme compile et met en miroir l'image conteneur (épinglée à un tag `0.6.24` connu et fonctionnel lorsque `application_version = "latest"`), provisionne le service Cloud Run, un secret Secret Manager (`CALIBRE_ADMIN_PASSWORD`) et un bucket Cloud Storage (`create_cloud_storage = true` — créé, mais **non** monté à `/config`). `/config` s'appuie plutôt sur le volume **NFS** partagé (`enable_nfs` par défaut à `true`, `nfs_mount_path` à `/config`) ; le volume GCS FUSE est délibérément désactivé (`enable_gcs_storage_volume = false`) car la base de données SQLite `app.db` de Calibre-Web y réside. Il n'y a pas de base de données ni de job d'initialisation — Calibre-Web gère son propre stockage SQLite au premier démarrage. Les premiers déploiements prennent généralement **entre 5 et 15 minutes** (principalement en raison du build du conteneur).

3. Une fois l'opération terminée, recherchez la ressource à l'aide d'un filtre indépendant du nom (pour que la commande continue de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~calibreweb" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Les sondes de démarrage et de vivacité de Calibre-Web ciblent toutes deux le chemin racine, qui sert la page de connexion sans authentification :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. Connectez-vous en tant que `admin` avec le mot de passe généré depuis Secret Manager, puis modifiez-le dans l'interface utilisateur de Calibre-Web si vous le souhaitez (Admin → Edit User) :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~admin-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

3. Ajoutez des livres. La bibliothèque est prête et vide. Activez **Enable Uploads** sous Admin → Edit Basic Configuration → Feature Configuration, puis utilisez le bouton **Upload**. Les livres sont conservés dans `/config/books`.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **N'augmentez pas `max_instance_count` au-delà de `1`.** Chaque instance Cloud Run monte le même volume basé sur NFS à `/config` ; plus d'une instance écrivant simultanément dans les mêmes fichiers SQLite (`app.db`, `metadata.db` de Calibre) risque de corrompre les données. Le dimensionnement s'effectue par ailleurs via une modification de la configuration dans la plateforme RAD (modifiez les entrées des instances min/max et cliquez sur **Update**), et non via une modification manuelle `gcloud` — une modification manuelle serait annulée lors du apply suivant.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée (épinglée via l'ARG de build spécifique à l'application `CALIBREWEB_VERSION`) et une nouvelle révision est déployée.

4. **Inspectez le bucket `/config`** (contient les bases de données SQLite, la configuration, le cache et les journaux) :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~calibreweb" \
     --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/"
   ```

5. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~calibreweb"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # the files backup job (…-files-export) and any jobs you supplied
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur et de la mémoire. Les tests de disponibilité sont **désactivés par défaut** (`uptime_check_config.enabled = false`) — activez-en un dans la plateforme RAD si vous souhaitez des alertes de disponibilité automatisées.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Calibre-Web.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux à la recherche d'erreurs de démarrage. La sonde de démarrage cible `/` (la page de connexion, `200`, aucune authentification requise) avec un délai généreux de `failure_threshold=10` à `period=10s`, ce qui laisse à un conteneur à démarrage lent le temps de réussir.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Échec de la connexion :** utilisez `admin` avec la valeur `CALIBRE_ADMIN_PASSWORD` provenant de Secret Manager. Le mot de passe de l'image amont, `admin123`, ne fonctionne pas ici.
- **`/config` semble vide ou réinitialisé après un redéploiement :** confirmez que le serveur NFS partagé est toujours détecté et toujours monté à `/config` (`enable_nfs = true`, `nfs_mount_path = "/config"`) ; un volume NFS nouvellement provisionné expliquerait une bibliothèque apparemment « réinitialisée ». Le bucket GCS `storage` est toujours créé (`create_cloud_storage = true`) mais ne sert pas de support à `/config`.
- **Suspicion de corruption de SQLite sous charge :** `/config` s'appuie sur NFS par défaut (`enable_nfs = true`), précisément parce que GCS FUSE ne peut pas prendre en charge le journal de restauration SQLite de Calibre-Web (confirmé en conditions réelles sur ce module : `BufferedWriteHandler.OutOfOrderError for object: app.db-journal`). Si vous observez cette erreur, c'est que les valeurs par défaut ont été modifiées — `enable_gcs_storage_volume` activé, ou `enable_nfs` désactivé —, rétablissez-les donc plutôt que d'effectuer d'autres réglages. Pour un véritable bloc de stockage, utilisez `CalibreWeb_GKE` (PVC de bloc).
- **Échec du build de l'image :** examinez l'historique de Cloud Build pour consulter le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres. Notez deux divergences confirmées entre la documentation et le code source à garder à l'esprit lors du dépannage : le texte de description de la variable `liveness_probe` mentionne un point de terminaison `/health` qui n'existe pas (le chemin réellement configuré est `/` — ne le modifiez pas en `/health`).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : le service Cloud Run, le secret `CALIBRE_ADMIN_PASSWORD`, le bucket Cloud Storage `/config` et les images d'Artifact Registry (y compris votre bibliothèque d'ebooks et les bases de données SQLite de Calibre-Web, puisqu'elles résident uniquement dans ce bucket). Les ressources appartenant à **Services_GCP** (le VPC, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, un secret Secret Manager pour le mot de passe administrateur, un montage `/config` basé sur NFS et un bucket GCS (séparé et non monté) ; pas de base de données |
| 2 — Accès et vérification | Manual | Le test de santé réussit ; connectez-vous en tant que `admin` avec le mot de passe provenant de Secret Manager |
| 3 — Exploitation | Manual | Inspection des révisions, conservation de `max_instance_count=1`, mise à jour de la version, inspection du bucket `/config` |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring (test de disponibilité optionnel, désactivé par défaut) |
| 5 — Dépannage | Manual | Diagnostic des problèmes de révision, de connexion, de stockage et de build ; deux divergences documentaires/code source connues signalées |
| 6 — Suppression | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module, y compris la bibliothèque d'ebooks et l'état SQLite |
