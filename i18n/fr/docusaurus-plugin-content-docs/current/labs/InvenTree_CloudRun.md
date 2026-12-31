---
title: "InvenTree sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez InvenTree sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---
<!-- translated-from: docs/labs/InvenTree_CloudRun.md @ ce7fdd13 sha256:a80b5f134fe6 -->

# InvenTree sur Cloud Run — Guide de lab {#inventree-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/InvenTree_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

InvenTree est un système de gestion des stocks open source — pièces, emplacements de stock, fournisseurs, nomenclatures (bills of materials), bons de commande et ordres de vente. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **InvenTree on Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au quotidien, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit InvenTree. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/InvenTree_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service via l'URL acceptée par InvenTree et vérifier qu'il est sain.
- Confirmer la révision à deux conteneurs (web + worker `qcluster`) et la chaîne de jobs `db-init` → `migrate`.
- Effectuer des opérations d'administration courantes — inspecter, mettre à l'échelle, mettre à jour, et gérer le répertoire de données et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, le serveur NFS, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement, de stockage et de version des tâches d'administration — se modifient ensuite via **Update** (mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **InvenTree (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/InvenTree_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (un conteneur web plus un sidecar worker `qcluster`), une base de données Cloud SQL (MySQL 8.0) dont le mot de passe est stocké dans Secret Manager, deux buckets Cloud Storage, compile l'image conteneur personnalisée (encapsulant `inventree/inventree`) et exécute la chaîne d'initialisation : `db-init` (base de données, utilisateur, privilèges) suivie de `migrate` (migrations Django). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL, le build de l'image et les migrations représentant l'essentiel du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement). Construisez l'URL basée sur le **numéro de projet** — InvenTree rejette l'URL sous forme de hachage rapportée par `status.url` (voir la tâche 2) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~inventree" --format="value(metadata.name)" --limit=1)
   PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
   SERVICE_URL="https://${SERVICE}-${PROJECT_NUMBER}.${REGION}.run.app"
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

   Cette même URL correspond à la sortie `service_url` du déploiement.

---

## Tâche 2 — Accès et vérification [Manuel] {#task-2--access--verify-manual}

1. Confirmez que le service est sain. Le chemin racine redirige vers l'interface web — attendez-vous à une réponse **HTTP 302** :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 302
   ```

2. Comprenez pourquoi l'URL a de l'importance. L'URL sous forme de hachage également communiquée par Cloud Run ne correspond pas à `INVENTREE_SITE_URL`, et InvenTree y répond par une erreur (`INVE-E7`) :

   ```bash
   HASH_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   curl -s -o /dev/null -w "%{http_code}\n" "$HASH_URL/"      # expect 500
   ```

   Utilisez `$SERVICE_URL` (ou un domaine personnalisé) — jamais la forme hachée.

3. Confirmez que la révision exécute deux conteneurs — le conteneur web et le sidecar `qcluster` :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[].name)"
   ```

4. Confirmez que la chaîne d'initialisation s'est exécutée et que le schéma existe. Les logs du job `migrate` indiquent le nombre de tables trouvées (`[migrate] tables present: N`) et échouent s'il y en a moins de 10 :

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~inventree"
   gcloud logging read "resource.type=\"cloud_run_job\" AND textPayload:\"[migrate]\"" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)"
   ```

5. Ouvrez `$SERVICE_URL` dans un navigateur. Connectez-vous en tant que `admin`. Le job de configuration a créé cet administrateur avec un mot de passe généré stocké dans Secret Manager ; la sortie `admin_password_secret` nomme le secret :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Day-2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Rendez le répertoire de données persistant.** Par défaut, le répertoire de données d'InvenTree (`/home/inventree/data` : médias, plugins, `config.yaml`, la clé secrète générée) se trouve sur le propre système de fichiers du conteneur et est perdu à chaque démarrage à froid. Pour tout déploiement que vous prévoyez de conserver, définissez `enable_nfs = true` et `nfs_mount_path = "/home/inventree/data"`, puis cliquez sur **Update**. Les deux sont nécessaires — NFS configuré au chemin par défaut monte un répertoire qu'InvenTree n'utilise jamais.

3. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du service, de sorte que la mise à l'échelle est une modification de configuration, et non une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Définissez `min_instance_count = 1` si les tâches planifiées ont de l'importance : tant que le service est ramené à zéro, le worker `qcluster` ne s'exécute pas non plus.

4. **Mettez à jour la version de l'application** en modifiant `application_version` pour y indiquer un tag exact dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée `FROM inventree/inventree:<version>` et le job `migrate` applique les nouvelles migrations avant le déploiement de la nouvelle révision.

5. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init + scheduled backup jobs
   ```

6. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # User and database are tenant-prefixed — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^inventree" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Logs et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de logs (Logs Explorer). Les deux conteneurs écrivent leurs logs dans le même service ; la ligne de démarrage du conteneur web indique `[startup] InvenTree site=… db=…` :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre pour l'Explorateur de logs :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Le **test de disponibilité** (uptime check) du module est désactivé par défaut (`uptime_check_config.enabled = false`) ; activez-le avec **Update** si vous en souhaitez un, puis vérifiez qu'il est au vert sous Monitoring → Uptime checks et examinez Alerting → Policies.

---

## Tâche 5 — Dépannage et correction [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'InvenTree.

- **Erreur HTTP 500 avec `INVE-E7` dans les logs :** la requête a utilisé un hôte autre que `INVENTREE_SITE_URL` — presque toujours l'URL sous forme de hachage `*.a.run.app`. Utilisez l'URL basée sur le numéro de projet (sortie `service_url`) ou un domaine personnalisé.
- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs à la recherche d'erreurs de démarrage. Le point d'entrée refuse de démarrer si `INVENTREE_SITE_URL`/`CLOUDRUN_SERVICE_URL` ou l'une des variables `DB_IP`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` est manquante, et indique le nom de la variable manquante. Une défaillance dans le sidecar `qcluster` entraîne également l'échec de toute la révision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Tout le monde est déconnecté / les téléchargements disparaissent après une période d'inactivité :** le répertoire de données n'est pas persistant — voir la tâche 3, étape 2.
- **`Database Migrations required` ou tables manquantes :** le job `migrate` ne s'est pas terminé. Lisez ses logs d'exécution :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions list --job="${SERVICE}-migrate" \
    --project="$PROJECT" --region="$REGION"
  ```
  Si le schéma a été appliqué partiellement, relancer `migrate` échoue avec `Duplicate column name` ; la base de données doit être supprimée et recréée.
- **L'interface s'affiche sans style :** recherchez `WARNING: collectstatic failed` dans les logs de démarrage du conteneur web.
- **Les tâches d'arrière-plan ne s'exécutent jamais :** vérifiez que `enable_background_worker` et `cpu_always_allocated` sont tous deux définis sur `true` et qu'une instance existe (`min_instance_count = 1`).
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour examiner les logs du build en échec.
- **Erreurs 403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Suppression [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud. Cette action supprime tout ce que le module a créé — le service Cloud Run, les jobs d'initialisation, la base de données Cloud SQL, les secrets Secret Manager, les buckets Cloud Storage et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, l'instance Cloud SQL partagée, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run (web + `qcluster`), Cloud SQL (MySQL 8.0), des buckets, et exécute `db-init` → `migrate` |
| 2 — Accès et vérification | Manuel | 302 sur l'URL avec numéro de projet, 500 sur l'URL hachée ; deux conteneurs ; schéma présent |
| 3 — Exploitation | Manuel | Rendre le répertoire de données persistant sur NFS, mise à l'échelle, mise à jour de version, gestion des secrets/sau sauvegardes, accès DB |
| 4 — Observation | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring ; test de disponibilité optionnel |
| 5 — Dépannage | Manuel | Diagnostic des problèmes d'hôte, de démarrage, de perte de données, de migration et de worker |
| 6 — Suppression | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
