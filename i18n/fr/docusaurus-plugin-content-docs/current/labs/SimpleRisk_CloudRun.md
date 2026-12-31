---
title: "SimpleRisk sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer SimpleRisk sur Cloud Run dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/SimpleRisk_CloudRun.md @ 2ea88681 sha256:4c364a96fb49 -->

# SimpleRisk sur Cloud Run — Guide de lab {#simplerisk-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SimpleRisk_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 60 minutes

SimpleRisk est une plateforme de gouvernance, de gestion des risques et de conformité (GRC) open source — un registre des risques avec notation, planification des mesures d'atténuation, revues de direction et historique d'audit. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **SimpleRisk sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit SimpleRisk. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/SimpleRisk_CloudRun) — ce lab ne duplique délibérément pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution et vous connecter en tant qu'administrateur SimpleRisk.
- Effectuer des opérations de jour-2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets, le stockage et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL pour MySQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (Get verification code), exécuter les commandes affichées en tant que Propriétaire du projet, puis **Vérifier** (Verify)) et d'attribuer le rôle de **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour-2 — se modifient ensuite via **Mettre à jour** (Update) sur la page du déploiement après avoir coché **Activer le mode avancé** (Enable advanced mode), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**), puis ouvrez **SimpleRisk (Cloud Run)** dans la liste des **Modules de la plateforme** (Platform Modules). Choisissez **Formulaire de configuration** (Configuration Form) sous *Comment souhaitez-vous configurer ce déploiement ?* (le formulaire s'ouvre sur l'**Assistant conversationnel** (Conversational Assistant) si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/SimpleRisk_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (Deploy Module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (Deployment Confirmation) lorsqu'elle apparaît et cliquez sur **Soumettre** (Submit) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirmer** (Confirm)), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (MySQL 8.0) et son secret de mot de passe, un bucket `storage` monté avec GCS FUSE sur `/var/www/simplerisk/files`, compile l'image conteneur wrapper et exécute la chaîne d'initialisation : `db-init` (crée la base de données, l'utilisateur et les privilèges), `schema-load` (charge le schéma de SimpleRisk dans la base de données vide) et `create-admin` (crée l'administrateur avant la création du site). Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL et le build de l'image constituent l'essentiel du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants du nom (afin que les commandes continuent de fonctionner quel que soit le suffixe du déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~simplerisk" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le service répond sur son URL :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

2. **Connectez-vous en tant qu'administrateur.** Le job d'installation `create-admin` crée l'utilisateur `admin` avec un mot de passe généré avant la création du site, afin qu'aucun visiteur ne puisse s'approprier le compte. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe.

3. Ajoutez un risque de test. Confirmez ensuite que le schéma est bien présent dans Cloud SQL — `schema-load` indique le nombre de tables trouvées ou chargées :

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~simplerisk"
   gcloud logging read \
     'resource.type="cloud_run_job" AND textPayload:"tables"' \
     --project="$PROJECT" --limit=5 --format="value(textPayload)"
   ```

   Attendez-vous à une ligne telle que `Schema loaded: 154 tables in ...` lors du premier déploiement, ou `Schema already present ... -- nothing to do` lors des apply ultérieurs.

---

## Tâche 3 — Exploiter et maintenir en service (Jour-2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente et saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Mettre à jour** (Update) sur la page des détails du déploiement — le module gère la spécification du service, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `gcloud` (une modification manuelle serait annulée lors du prochain apply). Les sessions sont stockées dans la base de données, l'utilisation de plusieurs instances ne pose donc aucun problème.

3. **Mettez à jour la version de l'application** en modifiant `application_version` par un autre tag SimpleRisk daté et en l'appliquant via **Mettre à jour** (Update) ; une nouvelle image est compilée `FROM simplerisk/simplerisk:<version>` et une nouvelle révision est déployée.
   Changez toujours de tag — relancer un build sous le même tag ne produit aucune nouvelle révision.

4. **Gérez les secrets, le stockage et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~simplerisk"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep -i simplerisk
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # init jobs, simplerisk-cron + scheduled backup jobs
   # simplerisk-cron runs SimpleRisk's timed work once every 15 minutes (scheduler_schedule)
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~simplerisk-cron"
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. simpleriskdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^simplerisk" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis la CLI ou l'explorateur de journaux (Logs Explorer). Chaque démarrage de conteneur enregistre dans `config.php` (`config.php rendered against Cloud SQL
   at ...`) la base de données qu'il a configurée :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run du service et examinez le nombre de requêtes, la latence des requêtes, le nombre d'instances (comportement de mise à l'échelle) et l'utilisation du processeur et de la mémoire. Un test de disponibilité (uptime check) n'est créé que lorsqu'il est activé et que `min_instance_count` est d'au moins `1` ; si c'est le cas, confirmez qu'il est au vert sous Surveillance (Monitoring) → Tests de disponibilité (Uptime checks), et examinez Alertes (Alerting) → Politiques (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les types de pannes que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de SimpleRisk.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses journaux. Le point d'entrée se termine avec `DB_IP is not set` (ou `DB_NAME`, `DB_USER`, `DB_PASSWORD`) lorsqu'une variable de base de données est manquante — vérifiez que `db_host_env_var_name` est toujours `DB_IP`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **La page se charge mais rien ne peut être enregistré, ou la connexion échoue avec une erreur de base de données :** les sondes de santé HTTP passent sans contacter la base de données, une connexion de base de données rompue ne marque donc pas le service comme non sain. La cause habituelle est une inéquation de mot de passe après la modification de `database_password_length`. Relancez le job `db-init`, qui réinitialise le mot de passe de l'utilisateur à partir de Secret Manager :
  ```bash
  gcloud run jobs execute "$(gcloud run jobs list --project="$PROJECT" --region="$REGION" \
    --filter="metadata.name~db-init" --format="value(metadata.name)" --limit=1)" \
    --project="$PROJECT" --region="$REGION" --wait
  ```
- **Échec de `schema-load` :** lisez ses journaux d'exécution. Notez qu'il indique `database not reachable after 60s` pour **n'importe quel** échec de connexion, y compris un échec d'authentification — vérifiez le mot de passe avant le réseau.
  ```bash
  gcloud run jobs executions list --job="$(gcloud run jobs list --project="$PROJECT" \
    --region="$REGION" --filter="metadata.name~schema-load" --format="value(metadata.name)" --limit=1)" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Le mot de passe généré ne permet pas de se connecter :** c'est le *premier* mot de passe. Le job `create-admin` ne touche pas à un site qui possède déjà des utilisateurs, et un mot de passe choisi dans SimpleRisk n'est jamais modifié.
- **Une modification de configuration n'a pas atteint le service en cours d'exécution :** si vous avez recompilé l'image sans modifier `application_version`, aucune nouvelle révision n'a été créée.
  Modifiez le tag et appliquez à nouveau.
- **Échec du build de l'image :** consultez l'historique Cloud Build pour afficher le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du Guide de configuration pour connaître les spécificités de certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Supprimer** (Delete)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (Purge) (depuis la même boîte de dialogue **Supprimer** (Delete)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression retire tout ce que le module a créé — le service Cloud Run, la base de données et l'utilisateur SimpleRisk, le secret du mot de passe de la base de données, les buckets GCS (y compris les fichiers importés) et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, l'instance Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne Cloud Run, Cloud SQL (MySQL 8.0), le volume GCS FUSE `storage` et exécute la chaîne d'init `db-init` → `schema-load` → `create-admin` |
| 2 — Accéder et vérifier | Manual | Le service répond ; connexion en tant que `admin` avec le mot de passe généré ; schéma confirmé dans Cloud SQL |
| 3 — Exploiter | Manual | Inspection des révisions, mise à l'échelle, mise à jour du tag de version daté, gestion des secrets/stockage/sauvegardes, accès à la BD |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de révision, d'authentification à la base de données, de chargement du schéma, de connexion, d'image obsolète et de build |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module |
