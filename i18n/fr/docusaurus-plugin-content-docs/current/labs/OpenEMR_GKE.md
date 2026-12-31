---
title: "OpenEMR sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployer OpenEMR sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/OpenEMR_GKE.md @ ce7fdd13 sha256:6ba2b05cda3a -->

# OpenEMR sur GKE Autopilot — Guide du lab {#openemr-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

OpenEMR est le système de dossiers médicaux électroniques (EHR) et de gestion de cabinet open source le plus utilisé au monde, employé par des professionnels de santé dans plus de 100 pays. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **OpenEMR sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit OpenEMR. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **OpenEMR (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres.
   Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un dossier sur le disque partagé (NFS) pour le répertoire `sites/`, Redis pour le stockage des sessions PHP, compile l'image conteneur et exécute séquentiellement trois jobs uniques d'initialisation : `nfs-init` (configuration du répertoire NFS), `db-init` (création de l'utilisateur et de la base de données MySQL) et `openemr-install` (installation du schéma et création de l'administrateur `admin`). **Les premiers déploiements prennent environ 20 à 40 minutes** (la création de Cloud SQL et l'installation du schéma OpenEMR y contribuent toutes les deux).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep openemr | head -1 | cut -d/ -f2)
   PREFIX="${NS#openemr}"     # tenant prefix: tenant_id and an 8-character hash
   echo "Cluster: $CLUSTER   Namespace: $NS   Prefix: $PREFIX"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse. Par défaut (`enable_custom_domain = true`), OpenEMR se trouve derrière une passerelle (Gateway) disposant de sa propre adresse IP, d'un nom d'hôte `nip.io` et d'un certificat géré par Google :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://${IP//./-}.nip.io"
   echo "OpenEMR: $URL"
   ```

   Le certificat prend généralement entre 10 et 60 minutes sur un nouveau site.

   Chaque pod OpenEMR comporte deux conteneurs (l'application et le sidecar Cloud SQL Auth Proxy), de sorte que `READY` indique `2/2` lorsqu'il est entièrement opérationnel.

2. Confirmez que le service est sain. La sonde de vivacité d'OpenEMR vérifie la page de connexion, de sorte qu'un code HTTP 200 sur ce chemin signifie qu'Apache, PHP-FPM et la connexion à la base de données sont tous opérationnels :

   ```bash
   curl -s -o /dev/null -w "%{http_code}" \
     "${URL}/interface/login/login.php"
   # expect: 200
   ```

   Prévoyez jusqu'à **20 minutes** après le premier déploiement pour que le job `openemr-install` et l'installeur de schéma se terminent avant que cette vérification ne réussisse.

3. **Connectez-vous.** Le job `openemr-install` a déjà créé l'administrateur, il n'y a donc pas de page de configuration. Le nom d'utilisateur est `admin` ; le mot de passe généré se trouve dans le secret `secret-<PREFIX>-openemr-admin-password` (sortie `admin_password_secret_id`) :

   ```bash
   gcloud secrets versions access latest --secret="secret-${PREFIX}-openemr-admin-password" --project="$PROJECT"; echo
   ```

   Ouvrez `$URL/interface/login/login.php`, connectez-vous et modifiez le mot de passe. Le secret conserve le premier mot de passe ; une modification effectuée au sein d'OpenEMR ne le met pas à jour.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et (si activés) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre minimal/maximal d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). Notez que l'augmentation du nombre de réplicas au-delà de 1 nécessite que le partage de session Redis soit opérationnel ; `session_affinity = ClientIP` épingle également les navigateurs à un seul pod.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée, le job `openemr-install` met à niveau la base de données et de nouveaux pods remplacent les anciens. Une version plus ancienne que celle installée est refusée, et le passage d'OpenEMR 7 à 8 nécessite `allow_openemr_8_upgrade = true` et une sauvegarde préalable.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~openemr"
   kubectl get jobs -n "$NS"          # …-nfs-init, …-db-init, …-openemr-install
   ```

   Le mot de passe de la base de données est toujours injecté sous la forme `MYSQL_PASS` — le paramètre générique du module `db_password_env_var_name` est un champ reflété par le module socle (Foundation) que ce module ne transmet pas, sa configuration n'a donc aucun effet. De même, plusieurs autres paramètres (`container_port`, `database_type`, `application_database_name`/`application_database_user`, `db_name`/`db_user`) ne modifient rien : la base de données et son utilisateur portent le nom du déploiement. Consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/OpenEMR_GKE) pour obtenir la liste complète.

5. **Ouvrez une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. openemrdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^openemr" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c openemr --tail=50
   ```

   Pour inspecter séparément le sidecar Cloud SQL Auth Proxy :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     -c cloud-sql-proxy --tail=20
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module configure également un **test de disponibilité** (lorsqu'il est activé) ; consultez Surveillance (Monitoring) → Tests de disponibilité (Uptime checks) et Alertes (Alerting) → Règles (Policies).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus probables. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'OpenEMR.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Notez que la sonde de vivacité (liveness) est de type **TCP** sur le port 80 ; un échec ici signifie que le port n'est pas encore ouvert — le job `openemr-install` ou l'installateur de schéma est peut-être encore en cours d'exécution.
  ```bash
  kubectl describe pod -n "$NS" <pod>        # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> -c openemr --previous   # logs from the crashed container
  ```
- **Le pod semble bloqué indéfiniment lors du premier démarrage, sans pour autant crasher :** avant de supposer que l'application est défectueuse, faites la distinction entre un démarrage réellement bloqué et un démarrage anormalement lent. Confirmé sur OpenEMR : sa passe de sécurisation des permissions au premier démarrage exécute un balayage récursif `find`/`chmod` sur `vendor/`/`node_modules/` (dizaines de milliers de fichiers), ce qui peut ressembler exactement à un blocage d'après les seuls journaux. Contrairement à Cloud Run, GKE vous offre un shell en direct, ce qui vous permet de vérifier directement l'état réel des processus du pod :
  ```bash
  kubectl exec -n "$NS" <pod> -- ps aux
  ```
  Si le balayage (ou une autre étape de configuration) apparaît toujours comme un processus en cours d'exécution, le démarrage est simplement lent et non bloqué ; laissez-le se poursuivre. Si aucun processus de ce type ne s'exécute et que le pod ne progresse pas, considérez qu'il s'agit d'un blocage réel et étudiez plutôt les journaux/événements.
- **Échec des jobs d'initialisation :** inspectez chaque job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" "job/$NS-nfs-init"
  kubectl logs -n "$NS" "job/$NS-db-init"
  kubectl logs -n "$NS" "job/$NS-openemr-install"
  ```
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que les trois jobs d'initialisation sont terminés.
- **Le pod s'arrête avec `[setup] STOPPED, nothing was changed` :** OpenEMR a trouvé des données dans la base de données ou sur le disque partagé, mais aucun site installé. Il ne s'installe jamais par-dessus des données existantes ; le message indique ce qu'il faut restaurer.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour les problèmes de ressources ou de quotas, et `kubectl describe gateway -n "$NS"` pour l'adresse et le certificat.
- **Erreurs de téléchargement d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités à surveiller.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le stockage Cloud SQL partagé, le disque partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module déploie la charge de travail GKE, Cloud SQL MySQL, NFS, Redis, les secrets, et exécute les jobs nfs-init, db-init et openemr-install |
| 2 — Access & verify | Manual | Connexion au cluster ; la page de connexion renvoie HTTP 200 ; connexion avec les identifiants administrateur provenant de Secret Manager |
| 3 — Operate | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/du stockage, accès à la base de données |
| 4 — Observe | Manual | Interrogation de Cloud Logging (conteneurs de l'application et d'Auth Proxy) ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Troubleshoot | Manual | Diagnostic du pod, sonde de vivacité TCP, base de données, séquence de jobs d'initialisation en trois étapes, planification et problèmes de récupération d'image |
| 6 — Tear down | Automated | La suppression (Trash) supprime toutes les ressources du module |
