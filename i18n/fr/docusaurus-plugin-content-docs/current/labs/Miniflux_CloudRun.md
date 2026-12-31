---
title: "Miniflux sur Cloud Run — Guide de lab"
description: "Lab pratique : déployer Miniflux sur Cloud Run dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Miniflux_CloudRun.md @ ce7fdd13 sha256:07bedf42074e -->

# Miniflux sur Cloud Run — Guide de lab {#miniflux-on-cloud-run--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Miniflux_CloudRun)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Miniflux est un lecteur de flux RSS/Atom minimaliste et auto-hébergé — un unique
binaire Go statique qui stocke l'ensemble de son état dans PostgreSQL. Ce lab vous
guide à travers tout le cycle de vie opérationnel du module **Miniflux sur Cloud Run**
sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien,
observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module Cloud Run et de la plateforme
Google Cloud**, et non sur les fonctionnalités du produit Miniflux. Pour obtenir la
liste complète des services provisionnés et l'ensemble des paramètres de
configuration (organisés par groupe), consultez le [Guide de
configuration](https://docs.radmodules.dev/docs/modules/Miniflux_CloudRun) — ce lab
ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder au service en cours d'exécution, le vérifier et vous connecter avec le compte administrateur préconfiguré.
- Effectuer des opérations de jour 2 (day-2) — inspecter les révisions, mettre à l'échelle, mettre à jour la version et gérer les secrets ainsi que le collecteur de flux.
- Observer le service avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, Cloud SQL, Artifact Registry et les comptes de
  service partagés dont ce module dépend). Vous n'avez pas besoin de déployer
  cela vous-même au préalable — la plateforme détecte automatiquement si le service
  existe déjà dans le projet cible et le provisionne avant ce module le cas
  échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite à l'aide du bouton **Update** sur la page du déploiement après avoir coché la case **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Miniflux (Cloud Run)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Miniflux_CloudRun)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne le service Cloud Run (2 vCPU / 4 GiB, avec un
   processeur toujours alloué grâce à `min = 1` afin que le collecteur de flux
   intégré continue de s'exécuter), une base de données Cloud SQL (PostgreSQL 15)
   avec ses secrets Secret Manager (le mot de passe généré automatiquement
   `ADMIN_PASSWORD` et le mot de passe de la base de données), un bucket Cloud Storage par
   défaut (inutilisé) `data`, compile l'image conteneur et exécute un job unique
   d'initialisation de la base de données qui crée la base de données/le rôle
   `miniflux` et installe l'extension `hstore`. Les premiers déploiements prennent
   généralement **20 à 35 minutes** (la création de Cloud SQL prend le plus de temps).

3. Une fois l'opération terminée, recherchez les ressources à l'aide de filtres agnostiques (pour que les
   commandes continuent de fonctionner quel que soit le suffixe de déploiement) :

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~miniflux" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Vérifiez que le service est sain. Miniflux sert un point de terminaison non authentifié `200 OK` à
   la racine, qui constitue également la cible de la sonde :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Récupérez le mot de passe initial du propriétaire généré à partir de Secret Manager (le compte est
   créé au premier démarrage — il n'y a pas d'inscription en libre-service) :

   ```bash
   gcloud secrets versions access latest \
     --secret=secret-<resource-prefix>-miniflux-admin-password --project="$PROJECT"
   ```

   Remplacez `<resource-prefix>` par le nom réel du secret provenant de
   `gcloud secrets list --project="$PROJECT" --filter="name~miniflux"`.

3. Ouvrez `$SERVICE_URL` dans un navigateur et connectez-vous avec le nom d'utilisateur `admin` (ou
   celui que vous avez configuré `ADMIN_USERNAME`) et le mot de passe récupéré. Si vous placez
   le service derrière un domaine personnalisé ou un équilibreur de charge, définissez `BASE_URL` (via
   `environment_variables`) sur cette URL afin que Miniflux émette des liens absolus corrects
   et des URL d'images pour le proxy de flux.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter le service et ses révisions** (chaque déploiement crée une révision
   immuable ; le trafic bascule vers la révision saine la plus récente) :

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page
   de détails du déploiement — le module gère la spécification du service, la mise à l'échelle
   constitue donc une modification de configuration et non une modification manuelle `gcloud` (une modification manuelle serait
   annulée lors du prochain apply). Conservez `min_instance_count = 1` (la valeur par défaut) pour que le
   collecteur de flux intégré continue de s'rafraîchir entre les requêtes ; passer à `0`
   (mise à l'échelle à zéro) arrête l'interrogation en arrière-plan, sauf si vous l'externalisez avec un appel Cloud
   Scheduler vers `/v1/feeds/refresh`.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et une nouvelle révision
   est déployée. Miniflux applique ses propres migrations de schéma au démarrage, aucune étape de migration
   séparée n'est donc nécessaire — prévoyez un délai supplémentaire lors du premier démarrage après une mise à niveau.

4. **Gérer les secrets et les jobs :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~miniflux"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"        # db-init + any scheduled jobs
   gcloud run jobs executions list --job="${SERVICE}-db-init" \
     --project="$PROJECT" --region="$REGION"
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. minifluxdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^miniflux" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^miniflux" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis la CLI ou l'explorateur de journaux (Logs Explorer). Le point d'entrée journalise son
   mode de connexion `DATABASE_URL` (socket / loopback / TCP IP privée) au démarrage —
   ce qui est utile lors du diagnostic de la connectivité à la base de données :

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Surveillance (Monitoring)** — ouvrez le tableau de bord Cloud Run pour le service et examinez le nombre
   de requêtes, la latence des requêtes (P50/P95/P99), le nombre d'instances et l'utilisation
   du processeur et de la mémoire. Étant donné que `cpu_always_allocated = true` et `min = 1` sont les valeurs par
   défaut, attendez-vous à ce qu'une instance reste active en permanence (c'est le compromis
   à accepter pour le collecteur de flux intégré). Le module peut également provisionner un **test de disponibilité** (uptime check) ;
   s'il est activé, vérifiez qu'il est au vert sous Monitoring → Uptime checks, et
   examinez Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit
de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Miniflux.

- **Révision non saine / Le service ne répond pas :** inspectez la dernière révision et ses
   journaux pour détecter les erreurs de démarrage, et vérifiez que les variables d'environnement et les secrets ont bien été résolus. La sonde de démarrage (startup probe) cible `/` (racine, non authentifié) avec une fenêtre de premier démarrage généreuse.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que
   le secret du mot de passe de la base de données existe et que le job `db-init` s'est terminé avec succès (il
   crée la base de données/le rôle `miniflux` et l'extension `hstore` appartenant au rôle
   de l'application).
- **Échec du job d'initialisation :** répertoriez les exécutions et lisez les journaux de celle qui a échoué :
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Les flux ne se rafraîchissent pas :** le collecteur de flux s'exécute en mode intégré sur
   `POLLING_FREQUENCY`. Si le service est mis à l'échelle à zéro (`cpu_always_allocated =
  false` / `min_instance_count = 0`), l'interrogation s'arrête en cas d'inactivité, à moins de déclencher
   `/v1/feeds/refresh` de manière externe via Cloud Scheduler.
- **Impossible de se connecter / Mot de passe administrateur perdu :** relisez le secret `ADMIN_PASSWORD`
   (voir la Tâche 2) ; `CREATE_ADMIN` n'initialise le compte qu'au premier démarrage et
   se comporte de manière idempotente lors des démarrages ultérieurs.
- **Échec de la compilation de l'image :** consultez l'historique de Cloud Build pour lire le journal du build en échec.
- **Erreurs 403 / d'autorisation :** vérifiez les rôles IAM du compte de service d'exécution.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques
aux paramètres (notamment l'immuabilité de `db_name`/`db_user` après le premier déploiement et
les conséquences de la désactivation de `cpu_always_allocated`/`min_instance_count`).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — le service Cloud Run,
la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS, ainsi que tout
montage NFS Filestore et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC,
la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module provisionne Cloud Run, Cloud SQL (PostgreSQL 15), les secrets, un bucket de stockage par défaut et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manuel | La vérification de l'état de santé réussit ; récupération du mot de passe administrateur préconfiguré et connexion |
| 3 — Exploiter | Manuel | Inspection des révisions, mise à l'échelle, mise à jour de la version, gestion des secrets/jobs, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de révision, de base de données, de job d'initialisation, de collecteur de flux et de build/IAM |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
