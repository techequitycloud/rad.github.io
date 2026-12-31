---
title: "LubeLogger sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer LubeLogger sur Cloud Run dans votre propre projet Google Cloud (installation guidée, vérification, exploitation, observabilité et suppression)."
---

<!-- translated-from: docs/labs/LubeLogger_CloudRun.md @ ce7fdd13 sha256:c87801deade3 -->

# LubeLogger sur Cloud Run — Guide de lab {#lubelogger-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LubeLogger_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

LubeLogger est un outil gratuit et open source de suivi de l'entretien des véhicules et de la consommation de carburant (ASP.NET Core, base de données LiteDB intégrée). Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **LubeLogger on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Ce lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit LubeLogger. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LubeLogger_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, y compris la première connexion en tant qu'administrateur.
- Effectuer des opérations de jour 2 : inspecter, dimensionner (en comprenant pourquoi le nombre d'instances est fixé à une), mettre à jour et gérer le stockage.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **LubeLogger (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/LubeLogger_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (pas de Cloud SQL — le mode par défaut de LubeLogger utilise un fichier de base de données LiteDB interne intégré), deux buckets Cloud Storage (`storage` pour les données de l'application, `dpkeys` pour les clés de protection des données ASP.NET Core), un secret Secret Manager contenant le mot de passe du premier administrateur, et build une image de surcouche (wrapper) légère à partir de l'image officielle LubeLogger avec Cloud Build. Il n'y a pas de job d'initialisation de base de données, les premiers déploiements sont donc rapides — généralement **5 à 10 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agagnostiques (pour que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~lubelogger" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. LubeLogger expose sa page publique non authentifiée `/Login` — le même chemin que celui utilisé par les sondes de santé de la plateforme :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/Login"   # expect 200
   ```

2. **Connectez-vous** en tant que `siteadmin` (l'entrée `admin_username`) avec le mot de passe généré, puis modifiez-le dans LubeLogger :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~lubelogger.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes non autorisées ne peuvent pas créer de compte.

3. Après vous être connecté, ajoutez un véhicule et un enregistrement d'entretien/carburant pour confirmer que le chemin d'écriture dans la base de données (LiteDB intégré, persistant sur le volume GCS `storage`) fonctionne. Actualisez la page et confirmez que l'enregistrement est toujours présent.

---

## Tâche 3 — Exploiter et maintenir le service en marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Le dimensionnement est intentionnellement fixé à une seule instance.** `min_instance_count = 1` et `max_instance_count = 1` sont appliqués par une règle de validation au moment de la planification — le mode par défaut de LubeLogger sert un fichier de base de données intégré partagé à partir d'un seul volume, de sorte que l'exécution de plusieurs réplicas présente un risque de corruption. Il n'existe aucun moyen pris en charge de mettre à l'échelle horizontalement ce module dans sa configuration par défaut (LiteDB intégré).

3. **Mettez à jour le tag de version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; l'image de surcouche est reconstruite à partir du tag de version `ghcr.io/hargata/lubelogger` correspondant et une nouvelle révision est déployée.

4. **Inspectez le stockage :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~lubelogger"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99) et l'utilisation du processeur / de la mémoire (attendez-vous à une instance unique stable, sans activité de mise à l'échelle). Le module peut provisionner un **test de disponibilité** (uptime check) (quand `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; s'il est activé, vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de LubeLogger.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y détecter des erreurs de démarrage. La sonde de vivacité cible `/Login` et doit réussir quelques secondes après le démarrage du conteneur — un échec persistant à ce niveau signifie généralement que le conteneur n'écoute pas sur le port 8080, et non une migration lente au premier démarrage (il n'y en a pas).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Les données ne persistent pas entre les révisions / redémarrages :** confirmez que le volume GCS `storage` est effectivement monté sur `/App/data` — vérifiez les montages de volume de la révision dans `gcloud run revisions describe`.
- **Déconnexion inattendue après un redéploiement :** confirmez que le bucket `dpkeys` existe et est monté sur `/root/.aspnet/DataProtection-Keys` — s'il a été supprimé ou recréé, toutes les sessions existantes sont invalidées (ce n'est pas critique, cela nécessite simplement une reconnexion).
- **`/` renvoie une redirection ou un 401 au lieu de l'application :** comportement attendu lorsque `EnableAuth = "true"` et que vous n'êtes pas connecté — la racine de l'application est protégée par `[Authorize]`. Accédez directement à `/Login`.
- **Échec du build de l'image :** examinez l'historique de Cloud Build — le module build sa surcouche à partir de l'image officielle ; un échec ici indique généralement une limite de taux (rate limit) GHCR ou un problème réseau transitaire, et non un bug applicatif.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment la règle critique de conserver `max_instance_count = 1`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run et les deux buckets Cloud Storage (**tous les dossiers de véhicules et documents téléchargés sont perdus**). Les ressources appartenant à **Services_GCP** (le VPC, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, deux buckets Cloud Storage et le mot de passe administrateur, et build l'image de surcouche (pas de base de données) |
| 2 — Accéder et vérifier | Manual | Le test de santé réussit ; connectez-vous en tant que `siteadmin` et confirmez qu'un enregistrement persiste |
| 3 — Exploiter | Manual | Inspecter les révisions, comprendre la contrainte d'instance unique fixe, mettre à jour la version, inspecter le stockage |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de révision, de stockage/persistance, de session et de build |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module, y compris toutes les données |
