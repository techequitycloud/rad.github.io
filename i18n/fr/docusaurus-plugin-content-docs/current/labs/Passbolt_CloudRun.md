---
title: "Passbolt sur Cloud Run — Guide de lab"
description: "Lab pratique : déployez Passbolt sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Passbolt_CloudRun.md @ ce7fdd13 sha256:9d1c8aaae1ac -->

# Passbolt sur Cloud Run — Guide de lab {#passbolt-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Passbolt_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 30 à 60 minutes

Passbolt (Community Edition) est un gestionnaire de mots de passe gratuit, open source et axé sur le travail en équipe, doté d'un chiffrement basé sur GPG et du partage d'identifiants par utilisateur/groupe (AGPL-3.0). Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Passbolt on Cloud Run** sur Google Cloud : déployez-le, accédez-y et vérifiez-le (y compris le processus d'initialisation administrateur spécifique utilisé par cette application), exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Passbolt. Pour consulter la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), reportez-vous au [Guide de configuration](https://docs.radmodules.dev/docs/modules/Passbolt_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Récupérer l'URL de configuration administrateur à usage unique depuis Cloud Logging et finaliser l'enregistrement via une extension de navigateur compatible Passbolt.
- Effectuer les opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les volumes de paires de clés GPG/JWT.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Une **extension de navigateur compatible Passbolt** installée (Chrome, Firefox ou Edge) — requise pour finaliser la configuration du compte administrateur à la Tâche 2. Installez-la depuis [passbolt.com/download](https://www.passbolt.com/download) avant de commencer.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD**, puis ouvrez **Passbolt (Cloud Run)** dans la liste des **Modules de la plateforme**, choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Définissez `admin_email`, `admin_first_name` et `admin_last_name` avec vos informations réelles — celles-ci initialisent l'unique compte administrateur. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Passbolt_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. En cas de déploiement en parallèle d'une instance `Passbolt_GKE` dans le même projet, définissez `tenant_id = "cr"` (et `"gke"` sur le déploiement GKE) pour éviter que les deux variantes ne se chevauchent sur les noms de ressources partagés. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** [Confirm]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) avec son secret de mot de passe dans Secret Manager, deux buckets GCS dédiés (`storage` pour la paire de clés GPG du serveur, `jwt` pour la paire de clés JWT), et exécute la chaîne de jobs d'initialisation en 2 étapes dans l'ordre (`db-init` → `admin-bootstrap`). Le job `admin-bootstrap` est le plus lent des deux — il reproduit la séquence de démarrage propre à l'éditeur (génération de la clé GPG, installation du schéma) avant d'enregistrer le compte administrateur. Il crée également un job planifié, `<service>-passbolt-mail`, qui envoie les e-mails en attente toutes les 5 minutes. Les premiers déploiements prennent généralement environ **10 à 20 minutes**.

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~passbolt" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

La configuration du compte administrateur de Passbolt diffère sensiblement de presque toutes les autres applications de ce catalogue : il n'y a pas de mot de passe administrateur côté serveur, ni d'assistant de configuration web lors de la première visite. Le job d'initialisation `admin-bootstrap` affiche une **URL de configuration à usage unique** dans Cloud Logging, que vous devez ouvrir dans une extension de navigateur compatible Passbolt — l'extension génère ensuite votre paire de clés GPG et votre mot de passe maître localement, puis les enregistre auprès du serveur via cette URL.

1. Confirmez que le service est sain. Passbolt expose un point de terminaison de statut public et non authentifié :

   ```bash
   curl -s "$SERVICE_URL/healthcheck/status.json"
   # expect: {"header":{"status":"success",...},"body":"OK"}
   ```

2. **Récupérez l'URL de configuration à usage unique depuis Cloud Logging.** Le job `admin-bootstrap` l'a affichée sur la sortie standard lors de son exécution `cake passbolt register_user` (exécuté sans le drapeau `-q`/quiet précisément pour que cette URL soit visible) :

   ```bash
   gcloud logging read \
     'resource.type="cloud_run_job" AND resource.labels.job_name~admin-bootstrap' \
     --project="$PROJECT" --limit=50 --format='value(textPayload)' \
     | grep '/setup/start/'
   ```

   Vous devriez voir une ligne contenant une URL de la forme :
   ```
   https://<your-service-url>/setup/start/<user-id>/<token>
   ```

   Si rien ne correspond, le job est peut-être encore en cours d'exécution (vérifiez `gcloud run jobs executions list --job="${SERVICE}-admin-bootstrap"
   --project="$PROJECT" --region="$REGION"`) ou s'est peut-être déjà terminé lors d'un apply précédent — réexécutez les derniers entrées de log sans le filtre `grep` pour inspecter la sortie complète.

3. **Installez l'extension de navigateur Passbolt** (Chrome, Firefox ou Edge) depuis [passbolt.com/download](https://www.passbolt.com/download) si ce n'est pas déjà fait.

4. **Ouvrez l'URL de configuration** de l'étape 2 dans le navigateur où l'extension est installée. L'extension vous guide à travers les étapes suivantes :
   - Génération d'une nouvelle paire de clés GPG en local (il s'agit de *votre* clé personnelle, distincte de la propre paire de clés GPG du serveur générée à la Tâche 1).
   - Choix d'un mot de passe maître (celui-ci ne quitte jamais votre navigateur en clair).
   - Enregistrement de votre clé publique auprès du serveur Passbolt.

5. Une fois la configuration terminée, vous êtes connecté en tant qu'utilisateur administrateur que vous avez configuré dans `admin_email`/`admin_first_name`/`admin_last_name`. Confirmez que vous pouvez voir la liste vide des mots de passe — il n'y a encore rien à voir, mais une session fonctionnelle confirme que toute la chaîne (clé GPG du serveur, clé JWT, schéma, compte administrateur, votre clé GPG personnelle) est opérationnelle.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle relève donc d'une modification de configuration et non d'une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply). La valeur par défaut `min_instance_count = 0` signifie que Passbolt démarre à froid après une période d'inactivité ; définissez `min_instance_count = 1` pour une équipe qui en dépend pendant les heures de travail. Lorsque le site est mis à l'échelle à zéro, le job planifié `<service>-passbolt-mail` envoie les e-mails en attente, avec un retard maximal d'environ 5 minutes (`scheduler_schedule` ; environ 10 $ par mois à l'intervalle par défaut). L'avis quotidien concernant les mots de passe expirés ne fait pas partie du job : Passbolt le crée à 08:00 UTC, uniquement si le site est en cours d'exécution à ce moment-là. Pour tout avoir à l'heure, définissez `min_instance_count = 1`, `cpu_always_allocated = true` et `scheduler_schedule = ""`.

3. **Mettez à jour le tag de version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Mettre à jour** (Update). Les jobs `db-init` et `admin-bootstrap` s'exécutent à nouveau — les deux étant idempotents, un schéma et un compte administrateur existants ne sont pas modifiés.

4. **Inspectez les volumes de paires de clés GPG/JWT** (ne les supprimez pas et ne les videz pas — voir la Tâche 5 pour les conséquences) :

   ```bash
   gsutil ls -p "$PROJECT" | grep passbolt
   gsutil ls gs://<storage-bucket-name>/   # expect serverkey.asc, serverkey_private.asc
   gsutil ls gs://<jwt-bucket-name>/       # expect jwt.key, jwt.pem (or similar)
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. passboltdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^passbolt" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Gérez les utilisateurs, les groupes et les dossiers** — opérations de jour 2 spécifiques à Passbolt effectuées dans l'interface web (ou via son API REST / sa CLI une fois que vous disposez d'une session) plutôt que via Terraform ; il s'agit de données d'application Passbolt, non d'infrastructure. Invitez de nouveaux membres d'équipe depuis l'interface d'administration — chaque nouvel utilisateur suit le même processus de configuration par extension de navigateur qu'à la Tâche 2. L'e-mail d'invitation peut prendre environ 5 minutes pour partir.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances et l'utilisation du processeur et de la mémoire. Le module peut provisionner un **test de disponibilité** (uptime check) (quand `uptime_check_config.enabled = true` — la valeur par défaut est `false`) ; s'il est activé, vérifiez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Passbolt.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler des erreurs au démarrage, et confirmez que les variables d'environnement et les secrets ont bien été résolus. La sonde de vivacité cible `GET /healthcheck/status.json` avec un seuil d'échec généreux pour tolérer la latence du premier démarrage.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```

- **Le job `admin-bootstrap` échoue avec une erreur interne (Internal Error) / 500 sur `register_user` :** c'est précisément le mode de défaillance que le job est conçu pour éviter en reproduisant d'abord la séquence de génération de clé GPG / d'installation de schéma propre à l'éditeur — s'il échoue toujours, vérifiez dans ses journaux d'exécution quelle étape a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-admin-bootstrap" \
    --project="$PROJECT" --region="$REGION"
  gcloud run jobs executions logs read <execution-name> --project="$PROJECT" --region="$REGION"
  ```
  Confirmez d'abord que `db-init` s'est terminé avec succès (`admin-bootstrap` en dépend) et que les volumes GCS `storage`/`jwt` sont réellement montés (`mount_gcs_volumes = ["storage", "jwt"]` sur le job).

- **L'URL de configuration n'apparaît jamais dans les journaux :** confirmez que `admin-bootstrap` s'est réellement terminé (et pas seulement lancé) — `gcloud run jobs executions list` indique l'état d'exécution. Si le job a échoué en cours de route, ses étapes idempotentes GPG/JWT/schéma peuvent être relancées sans risque ; réexécutez le job manuellement :
  ```bash
  gcloud run jobs execute "${SERVICE}-admin-bootstrap" --project="$PROJECT" --region="$REGION" --wait
  ```

- **Les e-mails d'invitation ou de récupération ne partent pas :** vérifiez que `scheduler_schedule` n'est pas vide, puis examinez les exécutions du job de messagerie :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-passbolt-mail" \
    --project="$PROJECT" --region="$REGION"
  ```

- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`. Passbolt lit des variables d'environnement `DATASOURCES_DEFAULT_*` distinctes (et non une unique chaîne de connexion DSN) — vérifiez que les valeurs injectées dans la révision correspondent à l'hôte/au socket réel de l'instance.

- **Perte des volumes de paires de clés GPG/JWT :** si le bucket GCS `storage` ou `jwt` est supprimé ou vidé, chaque identifiant chiffré par Passbolt côté serveur et chaque session JWT émise devient irrécupérable — le serveur génère une toute nouvelle paire de clés au prochain démarrage, qui ne peut pas déchiffrer les données chiffrées avec l'ancienne. Il n'existe aucune récupération possible côté Terraform pour cela ; la criticité est la même que la perte de la clé maîtresse d'un gestionnaire de mots de passe. Traitez ces buckets avec au moins autant de soin que l'instance Cloud SQL.

- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (Trash) (**Supprimer** [Delete]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les buckets GCS `storage`/`jwt` (et les paires de clés GPG/JWT qu'ils contiennent) ainsi que les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), les buckets GCS GPG/JWT, le job de messagerie planifié, et exécute la chaîne `db-init` → `admin-bootstrap` |
| 2 — Accéder et vérifier | Manuel | Le test de santé réussit sur `/healthcheck/status.json` ; récupération de l'URL de configuration à usage unique depuis Cloud Logging et finalisation de l'enregistrement via une extension de navigateur |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de version, inspection des volumes de paires de clés, accès à la base de données, gestion des utilisateurs/groupes |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, d'amorçage administrateur, de base de données et de perte de paires de clés |
| 6 — Supprimer | Automatisé | La suppression (Corbeille) retire toutes les ressources du module |
