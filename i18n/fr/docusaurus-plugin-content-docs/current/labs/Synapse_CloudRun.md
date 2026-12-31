---
title: "Synapse sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Synapse sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Synapse_CloudRun.md @ ce7fdd13 sha256:2a0e92b324ad -->

# Synapse sur Cloud Run — Guide de lab {#synapse-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Synapse_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Synapse est le serveur domestique (homeserver) de référence [Matrix](https://matrix.org/) — le serveur open-source pour Matrix, un standard ouvert pour la communication décentralisée, fédérée et en temps réel. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Synapse sur Cloud Run** sur Google Cloud : déploiement, accès et vérification, connexion en tant qu'administrateur via l'API Matrix, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme Google Cloud**, et non sur les fonctionnalités produit de Matrix. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Synapse_CloudRun) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au serveur domestique en cours d'exécution, le vérifier et trouver le mot de passe de l'administrateur.
- Vous connecter via l'API client Matrix et connecter le client web Element.
- Effectuer des opérations de jour 2 : inspecter, mettre à jour et gérer les secrets et les sauvegardes.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'échelle et modifications n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Un **domaine que vous contrôlez** pour `server_name` si vous prévoyez de faire de la fédération (définissez-le avant le premier déploiement, car il est immuable).

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Synapse (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** [Conversational Assistant] si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et — point important — définissez **`server_name`** sur votre vrai domaine (il est intégré dans chaque ID utilisateur et est immuable après le premier démarrage). Examinez le reste des paramètres ; le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Synapse_CloudRun) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme provisionne le service Cloud Run, une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (le secret partagé d'enregistrement, le mot de passe de l'administrateur et le mot de passe de la base de données), un bucket de données Cloud Storage et un volume NFS pour la clé de signature et les médias, construit l'image conteneur et exécute un job unique `db-init` qui crée la base de données **avec le tri `C` obligatoire**. Il n'y a pas de job de migration séparé — Synapse construit son propre schéma au premier démarrage. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL prend le plus clair du temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres agnostiques (pour que les commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~synapse" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder, vérifier et se connecter en tant qu'administrateur [Manuel] {#task-2--access--verify-sign-in-as-the-administrator-manual}

1. Vérifiez que le serveur domestique est sain. Synapse expose une URL `200 OK` non authentifiée sur `/health`, et l'API client Matrix indique les versions de spécification prises en charge :

   ```bash
   curl -s "$SERVICE_URL/health"                     # expect: OK
   curl -s "$SERVICE_URL/_matrix/client/versions"    # expect JSON: {"versions":["r0.0.1",...]}
   ```

2. **Lisez le mot de passe de l'administrateur.** Le script de démarrage a créé l'utilisateur `admin` avant que le site ne soit accessible, avec le mot de passe généré stocké dans le secret `secret-<tenant><hash>-synapse-superuser-password` (sortie `admin_password_secret`). L'enregistrement ouvert est désactivé, ce qui est le comportement par défaut de Synapse.

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~synapse.*-superuser-password" --format="value(name.basename())" --limit=1)"; echo
   ```

3. **Connectez-vous via l'API Matrix** pour confirmer que le compte fonctionne de bout en bout :

   ```bash
   curl -s -XPOST "$SERVICE_URL/_matrix/client/v3/login" \
     -H 'Content-Type: application/json' \
     -d '{"type":"m.login.password","identifier":{"type":"m.id.user","user":"admin"},"password":"<the-password>"}'
   # A successful response returns an access_token, device_id, and user_id (@admin:<server_name>).
   ```

4. **Connectez un client.** Ouvrez l'application web [Element](https://app.element.io/), choisissez *Sign in* → *Edit* pour le serveur domestique, et saisissez `$SERVICE_URL` (ou votre domaine personnalisé). Connectez-vous en tant que `admin`. Vous disposez désormais d'un serveur domestique Matrix opérationnel.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez le service et ses révisions** (chaque déploiement crée une révision immuable ; le trafic bascule vers la plus récente qui est saine) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Maintenez le service actif (keep warm).** Par défaut, Synapse est configuré avec `min_instance_count = 1` et `cpu_always_allocated = true` afin que le serveur domestique continue de gérer la fédération et les tâches d'arrière-plan entre les requêtes. Ne le réduisez **pas** à zéro si vous utilisez la fédération — une instance froide manque le trafic de fédération entrant. La mise à l'échelle est une modification de configuration effectuée via **Update**, et non une modification manuelle d'un objet `gcloud` (une modification manuelle est annulée lors du apply suivant).

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et une nouvelle révision est déployée. Synapse applique lui-même les éventuelles mises à niveau de schéma au démarrage.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~synapse"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, create-admin (does nothing) + scheduled backup jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance — et confirmez le tri (collation) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. synapsedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^synapse" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   #   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<the database name above>';
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances et l'utilisation du processeur / de la mémoire.
   `uptime_check_config` prend par défaut la valeur `enabled = false` — aucun test de disponibilité n'est provisionné
   par défaut. Si vous l'activez, notez que le chemin cible par défaut est `/health` ;
   confirmez qu'il est au vert sous Monitoring → Tests de disponibilité (Uptime checks), et examinez Alerting → Stratégies (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Synapse.

- **Révision non saine / le service ne répond pas :** inspectez la dernière révision et ses logs
   à la recherche d'erreurs de démarrage. `startup_probe`/`liveness_probe` ont pour chemin par défaut `/health` sur le port
   8008 ; une sonde pointant vers un chemin Matrix authentifié renverrait
   401/403 et ne passerait jamais.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`Database has incorrect values for … collation` :** la base de données n'a pas été créée avec
   la collation `C`. Confirmez que le job `db-init` s'est exécuté et lisez son log : il recrée une base de données vide avec la collation `C`,
   copie celle qui contient des données et ne supprime rien en cas d'échec. Manuellement, créez la
   base de données avec `LC_COLLATE='C' LC_CTYPE='C'`.
- **Fédération rompue / sessions d'appareils perdues après un redéploiement :** la clé de signature a
   été régénérée (possible uniquement avec les versions de ce module antérieures à décembre 2026) car le répertoire de données n'était pas persistant. Assurez-vous que `enable_nfs = true`
   et `nfs_mount_path = "/data"` (tous deux par défaut) — tout autre chemin de montage ne
   correspond pas au répertoire de données du point d'entrée (`SYNAPSE_DATA_DIR = "/data"`), de sorte que la clé de
   signature ne atterrirait pas sur le montage persistant. La clé de signature ne doit jamais changer.
- **`[rad] STOPPED: …` dans le log :** le script de démarrage a détecté que le disque et la base de données ne correspondaient pas (par
   exemple des comptes dans la base de données et aucune clé de signature dans `/data`) et n'a rien modifié. Le message indique
   ce qu'il faut restaurer.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe
   de la base de données existe et que le job `db-init` s'est terminé avec succès.
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour voir le log du build en échec.
- **403 / erreurs de permission :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Pièges de configuration* (Configuration Pitfalls) du guide de configuration pour connaître les spécificités
liées à certains paramètres (notamment les règles critiques selon lesquelles `server_name` et la clé de signature sont
immutables après le premier démarrage).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Déploiements** (Deployments), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille**
(**Supprimer** / **Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement
est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus
le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez
plutôt **Purger** (**Purge**, à partir de la même boîte de dialogue **Supprimer** / **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire
les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module
a créé : le service Cloud Run, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS,
le volume NFS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC,
le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15, collation C), les secrets, le stockage et exécute l'initialisation de la base de données |
| 2 — Access & verify | Manual | Le test de santé réussit ; connexion en tant que `admin` via l'API Matrix ; connexion d'Element |
| 3 — Operate | Manual | Inspection des révisions, maintien à chaud, mise à jour de la version, gestion des secrets/sauvegardes, accès à la base de données |
| 4 — Observe | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Troubleshoot | Manual | Diagnostic de la révision, de la collation, de la clé de signature, de la base de données, du job d'initialisation, du build et des problèmes IAM |
| 6 — Tear down | Automated | La suppression (Corbeille) retire toutes les ressources du module |
