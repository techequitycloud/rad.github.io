---
title: "GoToSocial sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer GoToSocial sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/GoToSocial_CloudRun.md @ ce7fdd13 sha256:c1d5e292dc4d -->

# GoToSocial sur Cloud Run — Guide de lab {#gotosocial-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_CloudRun)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

GoToSocial est un serveur ActivityPub/Fediverse léger et auto-hébergé — une petite alternative à Mastodon, écrite sous forme de binaire Go statique unique. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **GoToSocial on Cloud Run** sur Google Cloud : déploiement, accès et vérification (y compris la création du premier compte administrateur, qui nécessite une étape manuelle), exécution au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit GoToSocial. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_CloudRun) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et le vérifier, correctement (avec un en-tête `User-Agent`), et créer le premier compte administrateur de l'instance via le déclenchement manuel du job requis.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris le blocage de la création du compte administrateur.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — est modifié par la suite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont compris dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **GoToSocial (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), configurez `project_id`, et définissez **`host`** sur votre vrai domaine si vous en avez un (cette valeur est intégrée dans chaque URI ActivityPub au moment de la création et est **immuable** une fois que de vrais comptes/publications existent — laissez-le vide pour ce lab : le site utilise alors sa propre adresse). Examinez les autres paramètres — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15, créée avec le collationnement obligatoire `C`) avec ses secrets Secret Manager (`SUPERUSER_PASSWORD`, une paire de clés HMAC pour le stockage d'objets compatible S3 et le mot de passe de la base de données), un bucket Cloud Storage `storage`, et exécute le job d'initialisation `db-init`. Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL domine).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques quant au nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~gotosocial" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. **Confirmez que le service est actif — mais vous devez envoyer un en-tête `User-Agent`, sinon GoToSocial rejettera la requête.** Les points de terminaison de santé de GoToSocial (`/readyz`, `/livez`) sont réels et non authentifiés, mais ils rejetteront délibérément toute requête dépourvue d'un `User-Agent` avec une réponse `418 I'm a teapot` — il s'agit d'une mesure anti-copie (anti-scraper), et non d'un bug :

   ```bash
   curl -s "$SERVICE_URL/readyz"                         # 418 — no User-Agent sent
   curl -A "gotosocial-lab-check/1.0" -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/readyz"   # expect 200
   ```

2. **Créez le premier compte administrateur de l'instance — il s'agit d'une étape manuelle OBLIGATOIRE, et non optionnelle.** GoToSocial ne dispose d'aucun flux d'inscription basé sur le Web ni de point de terminaison REST pour le tout premier compte ; il s'utilise uniquement en CLI, et la CLI refuse de s'exécuter tant que le serveur principal n'a pas terminé son premier démarrage. Le job `admin-create` n'est délibérément **pas** exécuté automatiquement sur Cloud Run (les jobs d'initialisation s'exécutent toujours avant qu'une révision du service n'existe), déclenchez-le donc maintenant que le service est confirmé comme étant sain :

   ```bash
   gcloud run jobs execute "${SERVICE}-admin-create" --project="$PROJECT" --region="$REGION" --wait
   ```

   S'il échoue parce que le serveur n'avait pas encore fini de démarrer, attendez une minute et réexécutez la même commande — le script du job effectue également des nouvelles tentatives en interne (20 tentatives, espacées de 15 secondes) avant d'abandonner.

3. **Récupérez le `SUPERUSER_PASSWORD` généré depuis Secret Manager :**

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~superuser-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

4. Connectez-vous à l'instance avec le nom d'utilisateur par défaut `admin` (ou celui défini par `superuser_username`) et le mot de passe récupéré, en utilisant n'importe quel client compatible ActivityPub/GoToSocial, ou vérifiez l'API client directement :

   ```bash
   curl -A "gotosocial-lab-check/1.0" -s "$SERVICE_URL/api/v1/instance" | head -c 500
   ```

---

## Tâche 3 — Exploiter et maintenir en marche (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et la plus saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module possède la spécification du service, la mise à l'échelle est donc une modification de configuration, et non une édition manuelle `gcloud` (une édition manuelle serait annulée lors du prochain apply). GoToSocial utilise par défaut `min_instance_count = 0` (mise à l'échelle à zéro) et `max_instance_count = 1` — **n'augmentez pas `max_instance_count`** : le cache en mémoire de GoToSocial ne dispose d'aucune synchronisation inter-instance, et l'amont (upstream) ne prend pas en charge plusieurs instances sur la même base de données / le même stockage.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle révision extrait le tag `docker.io/superseriousbusiness/gotosocial` mis à jour. Les migrations de schéma s'exécutent automatiquement au démarrage de la nouvelle révision — il n'y a pas de job de migration distinct à exécuter.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~gotosocial"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, admin-create jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. gotosocialdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gotosocial" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Vérifiez que le stockage d'objets est utilisé** (les médias/avatars/pièces jointes vont directement dans GCS via le client S3 natif de GoToSocial, et non via un montage de système de fichiers) :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances (comportement de mise à l'échelle — doit rester à 0 entre les requêtes de test puisque `min_instance_count
   = 0` par défaut), et l'utilisation du processeur et de la mémoire. Le `uptime_check_config` de GoToSocial est désactivé par défaut ; si vous l'activez, sachez qu'un test de disponibilité (uptime check) `/` simple (et non `/readyz`/`/livez`) évite le risque de faux positif lié au filtre User-Agent, à moins que le vérificateur n'envoie un `User-Agent`.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de GoToSocial.

- **Les vérifications de santé / curl renvoient `418 I'm a teapot` :** c'est attendu — GoToSocial rejette toute requête sans en-tête `User-Agent` en tant que mesure anti-copie (anti-scraper), même sur ses points de terminaison "non authentifiés" `/readyz`/`/livez`. Passez toujours `curl -A "<some-agent>" ...`. Ce n'est *pas* le signe que le service n'est pas sain.
- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux pour y déceler des erreurs de démarrage. La sonde de vivacité (startup probe) est **TCP** sur le port 8080 (et non HTTP), de sorte qu'une révision "saine" peut tout de même renvoyer une erreur sur les requêtes si Postgres ou GCS est inaccessible — vérifiez les journaux de l'application, et pas seulement l'état de la révision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`error opening storage backend: ... Access Denied` :** lors d'un *premier déploiement à neuf*, il peut s'agir d'une course de propagation IAM ponctuelle (l'attribution du rôle `roles/storage.objectAdmin` au compte de service de stockage peut prendre 1 à 2 minutes pour se propager) — attendez une minute et laissez Cloud Run réessayer, ou forcez une nouvelle révision. Si le problème persiste au-delà de quelques minutes, vérifiez l'attribution :
  ```bash
  BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
  gcloud storage buckets get-iam-policy "gs://$BUCKET"
  ```
- **Le job `admin-create` échoue avec la mention "instance application not yet created" :** le serveur principal n'a pas encore terminé son premier démarrage. Confirmez que le service est réellement `Ready` (`gcloud run services describe`) avant de relancer le job ; le script du job effectue de nouvelles tentatives en interne, mais s'il épuise ses 20 tentatives, attendez que le service se stabilise et réexécutez la commande `gcloud run
  jobs execute ... --wait` de la Tâche 2.
- **La nouvelle tentative `admin-create` échoue avec `sql: no rows in result set` / `IsUsernameAvailable` indique que le nom d'utilisateur est déjà pris, mais vous ne l'avez jamais créé avec succès :** cela signifie qu'une tentative précédente a laissé une ligne `accounts` orpheline sans ligne `users` correspondante (GoToSocial insère d'abord le compte, puis provoque une panique à l'étape de la ligne utilisateur si l'application d'instance n'était pas prête). Récupérez la situation en vous connectant directement à la base de données et en nettoyant la ligne orpheline avant de réessayer :
  ```bash
  # If the project has several database servers, this takes the first: compare it with
  # the site's output database_instance_name.
  INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
  # Role and database are tenant-prefixed (e.g. gotosocialdemo426161cf) — not the bare app name.
  DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
    --format="value(name)" --filter="name~^gotosocial" --limit=1)
  DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
    --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
  gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
  echo "Instance $INSTANCE, database and user $DB_USER"
  # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
  # The database has no public address, so "gcloud sql connect" cannot reach it.
  ```
  ```sql
  SELECT id, username, domain FROM accounts WHERE username='admin';  -- or your superuser_username
  DELETE FROM account_settings WHERE account_id='<the id above>';
  DELETE FROM account_stats WHERE account_id='<id>';
  DELETE FROM accounts WHERE id='<id>';
  ```
  Réexécutez ensuite le job `admin-create` de la Tâche 2.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le job `db-init` s'est terminé avec la base de données affichant le collationnement `C` :
  ```sql
  SELECT datname, datcollate, datctype FROM pg_database WHERE datname = 'gotosocial';
  ```
  Si `GTS_DB_TLS_MODE` a été remplacé manuellement au profit d'autre chose que `"enable"` sur Cloud Run, restaurez-le — `"disable"` échoue ("no encryption" sur l'IP privée brute) et `"require"` échoue lors de la vérification du certificat par rapport au certificat Cloud SQL.
- **Échec du job d'initialisation :** listez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris l'exigence concernant `GTS_DB_TLS_MODE`, le fait que `max_instance_count` constitue une limite architecturale stricte, et l'immuabilité de `host`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS `storage` et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15, collationnement `C`), les secrets, le bucket `storage`, et exécute `db-init` |
| 2 — Accéder et vérifier | Manual | Confirmer la santé avec un en-tête `User-Agent` ; déclencher manuellement `admin-create` ; récupérer `SUPERUSER_PASSWORD` |
| 3 — Exploiter | Manual | Inspecter les révisions, mettre à l'échelle (jamais au-dessus de `max_instance_count = 1`), mettre à jour la version, gérer les secrets/sau sauvegardes, accès à la base de données et au stockage |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring |
| 5 — Dépanner | Manual | Diagnostiquer la particularité 418/User-Agent, la propagation IAM du stockage, les échecs de création d'administrateur, les lignes de compte orphelines, les problèmes de base de données / TLS |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
