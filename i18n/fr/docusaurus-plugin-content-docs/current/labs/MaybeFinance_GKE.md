---
title: "Maybe Finance sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployez Maybe Finance sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/MaybeFinance_GKE.md @ ce7fdd13 sha256:404ef857ffd3 -->

# Maybe Finance sur GKE Autopilot — Guide du lab {#maybe-finance-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Maybe (Maybe Finance) est une alternative open-source et auto-hébergée à Mint/Monarch pour la gestion des finances personnelles et du patrimoine (budget, suivi de la valeur nette, catégorisation des transactions et agrégation multi-comptes), construite sur Ruby on Rails. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Maybe Finance on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités produit de Maybe. Pour la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris ses dépendances obligatoires PostgreSQL et Redis.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Comprendre pourquoi le worker de tâches d'arrière-plan Sidekiq co-localisé a besoin d'au moins un réplica (pod) en cours d'exécution à tout moment (`min_instance_count = 1`).
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le stockage NFS/Redis partagé, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Maybe Finance (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou êtes partenaire ou administrateur), configurez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme compile une légère image de surcouche personnalisée `FROM
   ghcr.io/maybe-finance/maybe:0.6.0`, déploie la charge de travail dans le cluster GKE Autopilot avec un sidecar `cloud-sql-proxy` (`enable_cloudsql_volume
   = true` sur GKE) à l'écoute sur `127.0.0.1:5432`, provisionne une base de données Cloud SQL (PostgreSQL 15), monte le volume NFS partagé sur `/opt/maybefinance/storage` (qui est également la source par défaut de l'hôte Redis), crée les secrets `SECRET_KEY_BASE` et du mot de passe administrateur dans Secret Manager, provisionne un bucket de données `storage` et exécute trois jobs uniques enchaînés — `db-init` (crée la base de données, l'utilisateur et les privilèges, et pré-crée `pgcrypto`), `maybefinance-migrate` (`rails db:prepare`) et `maybefinance-prepare` (crée l'administrateur et rend l'inscription sur invitation uniquement). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep maybefinance | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Le site est publié via une passerelle (Gateway) avec une adresse HTTPS sur `nip.io` ; son Service n'a pas d'adresse IP externe propre. La passerelle peut prendre 5 à 15 minutes après le déploiement pour répondre, et son certificat jusqu'une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80` et `http://localhost:8080/up`.

2. Confirmez que le service est sain. L'application Rails de Maybe expose un point de terminaison de santé public et non authentifié que ciblent également les sondes de démarrage et de vivacité de la plateforme :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/up"   # expect 200
   ```

3. Ouvrez `$URL` dans un navigateur. Connectez-vous en tant que `admin_email` (par défaut `admin@example.com`) avec le mot de passe provenant du secret `secret-<tenant><hash>-maybefinance-admin-password`. Le job `maybefinance-prepare` a créé cet administrateur avant que le site ne soit public, et les comptes ultérieurs nécessitent un code d'invitation :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~maybefinance AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"; echo
   ```

4. Confirmez que le worker d'arrière-plan est actif — Sidekiq s'exécute in-process dans le même pod que Rails/Puma, et n'est démarré que si Redis était joignable au démarrage :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     --tail=50 | grep -i sidekiq
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et sidecar proxy :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   kubectl exec -n "$NS" deploy/<service-name> -- ps aux | grep -E 'puma|sidekiq'
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page de détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du prochain apply). `min_instance_count = 1` est la valeur par défaut sur GKE (contrairement à `min = 0` pour la variante Cloud Run) précisément pour que le worker Sidekiq co-localisé dispose toujours d'un pod pour exécuter la synchronisation des comptes, le traitement des importations et les notifications — ne pas mettre à l'échelle à zéro en production. L'affinité de session (`ClientIP`) est activée par défaut pour conserver les sessions authentifiées sur le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée `FROM
   ghcr.io/maybe-finance/maybe:<tag>` (via l'ARG de build `MAYBE_VERSION` spécifique à l'application), l'ancien pod s'arrête et un nouveau démarre (le site utilise un stockage NFS partagé), attendez-vous donc à une courte interruption.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~maybefinance"
   kubectl get jobs -n "$NS"          # db-init, maybefinance-migrate, maybefinance-prepare
   ```

   Ne faites jamais pivoter le secret `SECRET_KEY_BASE` après le premier démarrage — cela invalide toutes les sessions actives et rend les colonnes chiffrées par ActiveRecord définitivement illisibles.

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. maybefinancedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^maybefinance" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (le processus combiné Rails + Sidekiq est gourmand en mémoire lors des charges d'importation/synchronisation), le nombre de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) lorsqu'il est activé ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Maybe.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité cible `/up` avec environ 8 minutes de marge au premier démarrage (`initial_delay_seconds=60`, `failure_threshold=30` sur la sonde de démarrage) ; un sidecar `cloud-sql-proxy` bloqué ou une base de données inaccessible empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`. Les pods GKE l'atteignent via le **sidecar Auth Proxy sur `127.0.0.1:5432`** (`enable_cloudsql_volume = true`, requis sur GKE) avec `PGSSLMODE=disable` sur cette connexion de bouclage (loopback) — vérifiez les journaux du conteneur sidecar ainsi que ceux du conteneur de l'application.
- **Échec du job d'initialisation/de migration :** inspectez le job et les journaux de son pod, dans cet ordre : `db-init`, `maybefinance-migrate`, `maybefinance-prepare` (chacun dépendant du précédent). Le site ne démarre pas tant qu'il n'a pas d'administrateur :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  kubectl logs -n "$NS" job/<maybefinance-migrate-job-name>
  kubectl logs -n "$NS" job/<maybefinance-prepare-job-name>
  ```
- **Tâches d'arrière-plan (synchronisation des comptes, importations, notifications) ne s'exécutant pas :** signifie généralement que Sidekiq n'a jamais démarré — vérifiez que `REDIS_URL` s'est résolu avec une valeur non vide :
  ```bash
  kubectl exec -n "$NS" deploy/<service-name> -- env | grep -E 'REDIS_URL|REDIS_HOST'
  ```
- **Pod en attente / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la passerelle (Gateway) possède une adresse et est `PROGRAMMED`.
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment les règles critiques de ne jamais faire pivoter `SECRET_KEY_BASE` après le premier démarrage, et le fait que `database_type` et `enable_redis` sont appliqués par des contrôles au moment de la planification qui rejettent tout ce qui n'est pas PostgreSQL et un hôte Redis fonctionnel).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**,ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager et les buckets GCS `storage`/`data`. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la VM NFS/Redis partagée, l'hôte Cloud SQL partagé, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module compile une image de surcouche personnalisée, déploie la charge de travail GKE avec un sidecar Cloud SQL Auth Proxy, Cloud SQL (PostgreSQL 15), le câblage NFS/Redis, les secrets, les buckets de stockage, et exécute `db-init`, `maybefinance-migrate` et `maybefinance-prepare` |
| 2 — Accès et vérification | Manual | Connexion au cluster ; la vérification de santé `/up` réussit ; connexion avec le mot de passe administrateur généré ; confirmation du démarrage de Sidekiq |
| 3 — Exploitation | Manual | Inspection de la charge de travail, mise à l'échelle (conserver `min_instance_count ≥ 1` pour Sidekiq), mise à jour de la version, gestion des secrets/stockage, accès à la BD |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépannage | Manual | Diagnostic des problèmes de pod, de base de données (sidecar Auth Proxy), de job d'init/migration, de tâche d'arrière-plan, de planification et de tirage d'image |
| 6 — Suppression | Automated | Delete (corbeille) supprime toutes les ressources du module ; NFS/Redis partagés, cluster GKE et hôte Cloud SQL restent intacts |
