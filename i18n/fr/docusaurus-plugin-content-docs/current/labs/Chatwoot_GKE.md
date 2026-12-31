---
title: "Chatwoot sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Chatwoot sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Chatwoot_GKE.md @ ce7fdd13 sha256:d475e983e2c9 -->

# Chatwoot sur GKE Autopilot — Guide de lab {#chatwoot-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Chatwoot est une plateforme de helpdesk et d'engagement client open-source et multicanal (e-mail, chat en direct, réseaux sociaux et boîtes de réception de messagerie, suivi des SLA et rapports) — une alternative conforme au RGPD à Zendesk ou Intercom. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Chatwoot on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Chatwoot. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer les opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail (et son worker Sidekiq colocalisé) avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, NFS/Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Chatwoot (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme compile une image conteneur Chatwoot personnalisée (`chatwoot/chatwoot` enveloppée avec un point d'entrée cloud), déploie la charge de travail dans le cluster GKE Autopilot derrière une passerelle (Gateway) avec HTTPS, provisionne une base de données Cloud SQL (PostgreSQL 15, avec `pgvector`) accompagnée de ses secrets Secret Manager (`SECRET_KEY_BASE`, le mot de passe du premier administrateur et le mot de passe de la base de données), des buckets Cloud Storage, un montage NFS pour les pièces jointes, et Redis. Elle exécute ensuite deux jobs d'initialisation **enchaînés** : `db-init` (crée la base de données, le rôle, les privilèges et les extensions PostgreSQL) suivi de `chatwoot-prepare` (`rails db:chatwoot_prepare`, utilisant l'image d'application construite, pour créer le schéma ; elle crée ensuite le premier administrateur). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et la construction de l'image personnalisée concentrent l'essentiel du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep chatwoot | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Avec les paramètres par défaut, le site est accessible via une passerelle (Gateway) dotée d'un certificat géré par Google. Le certificat prend généralement entre 10 et 60 minutes pour devenir actif ; jusque-là, HTTPS ne répond pas. Si vous avez défini `application_domains`, utilisez votre propre domaine comme `URL`.

2. Confirmez que les deux jobs d'initialisation enchaînés se sont terminés avec succès avant de considérer que le schéma est prêt :

   ```bash
   kubectl get jobs -n "$NS"
   # Job names start with the service name, which is also the namespace name by default.
   kubectl logs -n "$NS" job/"$NS"-db-init --all-containers
   kubectl logs -n "$NS" job/"$NS"-chatwoot-prepare --all-containers
   ```

3. Confirmez que le service est sain. La page d'intégrité de Chatwoot répond avec un code HTTP 200 et ne nécessite aucune authentification (`/` répond par une redirection vers la page de connexion) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

4. Ouvrez `$URL` dans un navigateur et **connectez-vous en tant qu'administrateur**. Le job `chatwoot-prepare` a créé le premier super-administrateur et fermé la page de configuration publique de Chatwoot : l'e-mail correspond au paramètre `admin_email` (`admin@example.com` sauf si vous l'avez modifié) et le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~chatwoot-admin-password" --format="value(name)" | head -1)"
   ```

   Modifiez l'e-mail et le mot de passe dans votre profil. Un site qui disposait déjà d'un super-administrateur conserve ses propres utilisateurs et mots de passe. `ENABLE_ACCOUNT_SIGNUP` a pour valeur par défaut `"false"`, de sorte que seuls les utilisateurs invités peuvent s'inscrire ; définissez-le sur `"true"` dans `environment_variables` si vous avez besoin d'une inscription publique en libre-service.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et budget de perturbation :

   ```bash
   kubectl get deploy,pods,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas une intervention `kubectl scale` manuelle (une modification manuelle serait annulée lors du apply suivant). Le worker Sidekiq de Chatwoot (distribution des tâches en arrière-plan, notifications, rapports) et ActionCable (mises à jour de l'UI en temps réel) s'exécutent de manière colocalisée dans le même pod, au moins un pod doit donc continuer à tourner. L'autoscaler s'en assure : il ne descend jamais en dessous d'un pod. L'affinité de session (`ClientIP`) est activée par défaut pour maintenir les requêtes d'un client sur le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre `application_version` (le tag d'image `chatwoot/chatwoot`) dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et les pods sont recréés (il ne s'agit pas d'une mise à jour glissante — `enable_nfs = true` par défaut, et `App_GKE` déploie les applications reposant sur NFS avec la stratégie `Recreate` afin que deux pods ne se disputent jamais le même volume de pièces jointes NFS et la même base de données partagée lors d'une mise à jour). Attendez-vous à une brève interruption de service pendant que l'ancien pod se termine et que le nouveau démarre.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~chatwoot"
   kubectl get jobs -n "$NS"          # db-init + chatwoot-prepare
   kubectl get pvc -n "$NS"
   ```

5. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. chatwootdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^chatwoot" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Vérifier la persistance des pièces jointes** — les fichiers importés résident sur le partage NFS à l'emplacement `/opt/chatwoot/storage`, et non dans le bucket GCS provisionné automatiquement et portant le suffixe `storage` :

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~storage"
   gcloud compute instances list --project="$PROJECT" --filter="name~nfs"   # the shared file server
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Le processus web Rails et le worker Sidekiq colocalisé écrivent tous deux sur la sortie standard (stdout/stderr) du même pod :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Chatwoot.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage (startup probe) cible `GET /` ; elle autorise un délai initial de 60 secondes et jusqu'à 30 tentatives à un intervalle de 15 secondes. La sonde de vivacité (liveness probe) cible `GET /health`, qui pilote également la vérification de santé de la Gateway ; conservez ce chemin, car la Gateway a besoin d'un simple 200 alors que `/` redirige.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Échec du job d'initialisation :** `chatwoot-prepare` dépend de la fin préalable de `db-init` ; si la préparation du schéma échoue avec une erreur de permission sur `CREATE
  EXTENSION`, `db-init` n'a pas pu créer l'extension : recherchez ses lignes `WARNING: could
  not create`. Inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que les jobs d'initialisation sont terminés. Sur GKE, les pods atteignent Postgres via un sidecar `cloud-sql-proxy` sur `127.0.0.1:5432` — un mécanisme différent de la variante Cloud Run et de son socket Unix.
- **Les tâches d'arrière-plan / notifications ne sont pas distribuées mais l'UI se charge correctement :** Sidekiq ne s'exécute que tant que le pod est en vie. Confirmez qu'un pod est en cours d'exécution. Le worker s'exécute à l'intérieur du pod : lorsqu'il se termine, il est relancé et le journal affiche `the background worker ended`.
- **Pod en attente (Pending) / pas d'adresse externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la Gateway dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer. Un tag `application_version` inexistant (par exemple, une valeur par défaut héritée d'une autre application) fait échouer le build avec l'erreur `MANIFEST_UNKNOWN` — confirmez que le tag existe sur Docker Hub pour `chatwoot/chatwoot`.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris la règle critique de ne jamais faire pivoter `SECRET_KEY_BASE` après le premier démarrage, et de ne jamais désactiver `enable_redis`).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS, les pièces jointes hébergées sur NFS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, NFS/Redis, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit l'image Chatwoot personnalisée, déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15 + pgvector), les secrets, le stockage, NFS, Redis, et exécute les jobs enchaînés `db-init` → `chatwoot-prepare` |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; validation de la réussite des jobs d'initialisation ; passage de la vérification de santé (`GET /health`) ; connexion en tant qu'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données, vérification de la persistance des pièces jointes |
| 4 — Observer | Manual | Interrogation de Cloud Logging (web + Sidekiq) ; examen des métriques Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pods, de jobs d'initialisation, de base de données, de distribution en arrière-plan, de planification et de récupération d'images |
| 6 — Supprimer | Automated | La suppression (Delete/Corbeille) retire toutes les ressources du module |
