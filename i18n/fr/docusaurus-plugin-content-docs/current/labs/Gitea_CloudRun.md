---
title: "Gitea sur Cloud Run — Guide de lab"
description: "Lab pratique : déploie Gitea sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/Gitea_CloudRun.md @ ce7fdd13 sha256:babff5d8f9c3 -->

# Gitea sur Cloud Run — Guide de lab {#gitea-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Gitea est un service Git hébergé et une forge logicielle légère — hébergement de dépôts, tickets, pull requests, revue de code et registre de paquets à partir d'un unique binaire Go. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Gitea sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Gitea. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à la forge, vous connecter en tant qu'administrateur et vérifier la santé du service.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gitea (Cloud Run)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (mot de passe de la base de données, `SECRET_KEY` et `INTERNAL_TOKEN` de Gitea), un partage NFS hébergeant les dépôts, LFS et pièces jointes, un seau (bucket) GCS `data`, compile l'image personnalisée légère sur `gitea/gitea` via Cloud Build, et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques (de sorte que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~gitea" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Le chemin de santé de Gitea est `/api/healthz`, qui renvoie un code HTTP 200 sans authentification une fois le serveur démarré (le premier démarrage exécute également les migrations de schéma — prévoyez jusqu'à environ 60 secondes sur un déploiement neuf) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthz"
   ```

2. Ouvrez `$SERVICE_URL` dans un navigateur. L'assistant d'installation du premier lancement est ignoré (`INSTALL_LOCK=true` : les paramètres sont des variables d'environnement). Connectez-vous en tant que `siteadmin` avec le mot de passe généré :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~gitea.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Modifiez le mot de passe dans les paramètres utilisateur. L'inscription est fermée, de sorte que des inconnus ne peuvent pas créer de compte ; vous ajoutez des personnes sous **Site Administration → Accounts**. Pour permettre à tout le monde de s'inscrire, définissez `registration = "open"`.

3. Définissez `public_domain` / `public_url` sur l'hôte réel du service afin que les URL de clonage soient correctes (la valeur par défaut `localhost` les invalide).

4. Créez un dépôt de test dans l'interface utilisateur et clonez-le via **HTTPS** (Cloud Run n'achemine que le port HTTP, les URL de clonage SSH ne sont donc pas joignables sur cette plateforme) :

   ```bash
   git clone "$SERVICE_URL/<your-user>/<test-repo>.git"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les entrées des instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply). Les valeurs par défaut sont min `0` / max `1` ; définissez min `1` pour les équipes qui remarquent des démarrages à froid (cold starts), et `cpu_always_allocated = true` uniquement si vous dépendez d'une synchronisation planifiée de miroirs ou d'une livraison chronométrée de webhooks.

3. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` via **Update** sur la page des détails du déploiement ; Cloud Build reconstruit l'image à partir du tag `gitea/gitea` correspondant et une nouvelle révision est déployée (Gitea migre automatiquement son schéma au démarrage).

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~gitea"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init + backup jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~gitea"
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance. Le rôle de l'application et la base de données possèdent un préfixe de locataire — lisez les vrais noms dans les variables d'environnement du service plutôt que de supposer `gitea` :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   DB_USER=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="json" | grep -A1 '"name": "DB_USER"' | grep value | cut -d'"' -f4)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.
   À chaque démarrage, le point d'entrée de la plateforme enregistre une ligne `Gitea DB wired: host=… sslmode=…` — une confirmation utile du raccordement de la base de données.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur / de la mémoire. Le **test de disponibilité** (uptime check) du module est désactivé par défaut — activez `uptime_check_config` pour la production et confirmez qu'il est au vert sous Monitoring → Uptime checks ; examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Gitea.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux ; la sonde de vivacité (liveness) cible `/api/healthz` avec un délai initial de 30 secondes :
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL (PostgreSQL 15) est `RUNNABLE`, que le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé. Vérifiez la ligne de journal `Gitea DB wired:` — l'utilisateur et le nom doivent correspondre aux valeurs préfixées par le locataire, jamais à un `gitea` en dur.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **`lookup $(DB_HOST): no such host` dans les journaux :** l'image officielle en amont a été déployée à la place du build personnalisé. `container_image_source` doit être `custom` — Cloud Run n'interpole pas les références de variables d'environnement `$(VAR)`, le point d'entrée de la plateforme dans l'image personnalisée est donc requis pour composer la connexion à la base de données.
- **URL de clonage cassées / redirections vers `localhost` :** `public_domain` / `public_url` conservent leurs valeurs par défaut — définissez-les sur l'hôte du service via **Update**.
- **Échec du clonage SSH :** attendu — Cloud Run n'expose que le port HTTP. Utilisez des dépôts distants HTTPS avec un jeton d'accès Gitea.
- **Montage NFS / dépôts manquants :** vérifiez `enable_nfs = true` et que l'environnement d'exécution est `gen2` (requis pour les montages NFS dans Cloud Run).
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour lire le journal du build en échec.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager (mot de passe de la base de données, `SECRET_KEY`, `INTERNAL_TOKEN`), les seaux GCS, les données de dépôt hébergées sur NFS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), NFS, GCS, les secrets, compile l'image et exécute l'init de la BDD |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manuel | Inspecter les révisions, mettre à l'échelle, mettre à jour la version, gérer les secrets/sau sauvegardes/stockage, accès BDD |
| 4 — Observer | Manuel | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostiquer les problèmes de révision, de base de données, de job d'init, de source d'image, d'URL de clonage, de NFS, de build et d'IAM |
| 6 — Supprimer | Automatisé | La suppression (Trash) retire toutes les ressources du module |
