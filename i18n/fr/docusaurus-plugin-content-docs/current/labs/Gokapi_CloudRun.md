---
title: "Gokapi sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Gokapi sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Gokapi_CloudRun.md @ 2ea88681 sha256:ee30f0171c14 -->

# Gokapi sur Cloud Run — Guide de lab {#gokapi-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Gokapi est un serveur de partage de fichiers léger et auto-hébergé écrit en Go — une alternative auto-hébergée à WeTransfer, générant des liens de téléchargement partageables avec une expiration facultative, des limites du nombre de téléchargements et une protection par mot de passe. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Gokapi sur Cloud Run** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Gokapi. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter en tant qu'administrateur.
- Effectuer des opérations de niveau 2 (day-2) — inspecter le service, le dimensionner correctement, mettre à jour la version et gérer la clé d'API facultative.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (Get verification code), d'exécuter les commandes affichées en tant que Propriétaire du projet, puis de cliquer sur **Vérifier** (Verify)) et de conférer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de niveau 2 — est modifié ultérieurement avec **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (Solutions → Solution Catalog → RAD modules), puis ouvrez **Gokapi (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules), choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (How would you like to configure this deployment ? (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gokapi_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirmer** (Confirm)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne un service Cloud Run à instance unique, un bucket Cloud Storage monté dans le conteneur via **GCS Fuse** sur `/data` (ce bucket est la seule persistance de Gokapi — il n'y a pas d'instance Cloud SQL ; `database_type` est fixé à `NONE` et Gokapi conserve sa propre base de données SQLite interne sur le point de montage), et construit l'image de conteneur à partir d'un wrapper léger autour de l'image amont `f0rc3/gokapi`. Aucun job d'initialisation de base de données ne s'exécute — Gokapi gère son propre stockage. Comme il n'y a pas d'instance Cloud SQL à provisionner, les premiers déploiements sont considérablement plus rapides que pour les modules adossés à une base de données — généralement **10 à 20 minutes**, dominés par le build de l'image.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~gokapi" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est actif. Les sondes de santé de Gokapi ciblent la racine publique, une simple requête `curl` constitue donc un test de vivacité suffisant (aucun point de terminaison d'API ni authentification requis) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Lisez le mot de passe administrateur généré (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~gokapi AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL/admin` dans un navigateur, connectez-vous en tant que `admin` avec ce mot de passe, puis modifiez-le. Le compte a été créé avant que le service ne soit joignable, il n'y a donc pas d'assistant de configuration à compléter. Le secret conserve l'ancienne valeur.

3. Confirmez que les données atterrissent effectivement sur le point de montage GCS Fuse une fois que vous avez utilisé l'interface utilisateur pour télécharger un fichier :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --format="value(name)" --filter="name~storage" | grep -i gokapi | head -1)
   gcloud storage ls "gs://${BUCKET}/config"   # SQLite DB + app config
   gcloud storage ls "gs://${BUCKET}/data"     # uploaded files
   ```

---

## Tâche 3 — Exploiter et maintenir en service (niveau 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Ne procédez pas à une mise à l'échelle au-delà d'une seule instance.** `min_instance_count = 1` / `max_instance_count = 1` constitue une limite opérationnelle stricte, et non une valeur par défaut modifiable — la base de données SQLite de Gokapi ne gère qu'un seul écrivain sans architecture de clustering ni de réplication, par conséquent augmenter `max_instance_count` risque de corrompre la base de données et d'entraîner des téléchargements incohérents. Il n'y a rien à configurer ici ; laissez les deux valeurs à 1.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update). Le Dockerfile de Gokapi résout la valeur par défaut `latest` de la plateforme vers un tag épinglé et reconnu comme stable (`v2.2.4`) via un argument de build spécifique à l'application, laisser la version à `latest` est donc sûr et reproductible ; épinglez explicitement si vous avez besoin d'une version différente.

4. **Gérez la clé d'API opérateur facultative** (présente uniquement si `enable_api_key =
   true` au moment du déploiement) :

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~api-key"
   gcloud secrets versions access latest --secret=<api-key-secret-name> --project="$PROJECT"
   ```

   Ce jeton est uniquement une commodité — les véritables clés d'API de téléchargement/versement de Gokapi sont normalement générées depuis l'interface d'administration après la configuration.

5. **Inspectez directement le bucket de stockage** pour obtenir un instantané de l'état persistant (il n'y a pas de session de base de données à ouvrir — Gokapi n'a pas d'instance Cloud SQL) :

   ```bash
   gcloud storage ls "gs://${BUCKET}/config" "gs://${BUCKET}/data"
   ```

---

## Tâche 4 — Observer : journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur/de la mémoire (Gokapi étant un binaire Go léger, attendez-vous à une faible utilisation en régime permanent). Le test de disponibilité est **désactivé par défaut** (`uptime_check_config.enabled = false`) — activez-le pour un déploiement de production étant donné que le service est joignable publiquement par défaut, puis confirmez-le sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Gokapi.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour détecter les erreurs de démarrage. Les sondes de démarrage et de vivacité ciblent toutes deux `/` (non authentifié, aucune dépendance envers une base de données externe) — le démarrage autorise un budget de nouvelles tentatives d'environ 100 secondes après un délai initial de 15 secondes.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Les téléchargements ou la base de données SQLite semblent disparaître ou se corrompre par intermittence :** le point de montage GCS Fuse sur `/data` est le seul chemin de persistance de Gokapi sur Cloud Run et ne fournit pas de véritable verrouillage de fichier POSIX — c'est une combinaison de risques connue inhérente à l'exécution d'une application adossée à SQLite sur Cloud Run, et non une erreur de configuration à corriger. Confirmez `execution_environment = "gen2"` (requis pour le point de montage GCS Fuse) et examinez le point de montage sous Cloud Run → service → Révisions → **Volumes**.
- **Le mot de passe de Secret Manager ne fonctionne pas :** le secret ne contient que le premier mot de passe de `admin`. Il ne change pas lorsque le mot de passe est modifié dans Gokapi, et un site configuré plus tôt ne l'utilise pas.
- **Secret de clé d'API facultative introuvable :** confirmez que `enable_api_key` a été défini sur `true` au moment du déploiement — la valeur par défaut est `false` et aucun secret n'est créé autrement.
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour voir le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration et valeurs par défaut judicieuses* (Configuration Pitfalls & Sensible Defaults) du Guide de configuration pour connaître les subtilités spécifiques aux paramètres (notamment pourquoi `max_instance_count` et `container_port` doivent conserver leurs valeurs par défaut).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Supprimer** (Delete)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** (Delete)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, le bucket Cloud Storage (et avec lui la base de données SQLite et chaque fichier téléchargé), le bucket de sauvegardes contenant la sauvegarde nocturne des fichiers, les secrets du mot de passe administrateur et de la clé d'API facultative, ainsi que les images d'Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne un service Cloud Run à instance unique, un bucket de stockage monté via GCS Fuse et construit l'image Gokapi épinglée |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connectez-vous en tant que `admin` avec le mot de passe provenant de Secret Manager |
| 3 — Exploiter | Manual | Inspecter les révisions, maintenir la mise à l'échelle à 1, mettre à jour la version, gérer la clé d'API facultative, inspecter le stockage |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques de Cloud Monitoring et le test de disponibilité (facultatif) |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de GCS Fuse/SQLite, de connexion, de secret et de build |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module, y compris la base de données SQLite et les fichiers téléchargés |
