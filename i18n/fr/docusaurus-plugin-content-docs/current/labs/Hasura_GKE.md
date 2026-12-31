---
title: "Hasura sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Hasura sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Hasura_GKE.md @ 2ea88681 sha256:139968b86b89 -->

# Hasura sur GKE Autopilot — Guide de lab {#hasura-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Hasura_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45–90 minutes

Hasura est un moteur open source qui vous offre instantanément une API GraphQL et REST en temps réel sur une base de données PostgreSQL, avec une autorisation par rôle et une console d'administration intégrée. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Hasura on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, ouverture de la console et exécution d'une requête GraphQL, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les mécanismes internes du produit Hasura. Pour obtenir la liste complète des services provisionnés et de tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Hasura_GKE) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Récupérer le secret administrateur, ouvrir la console, suivre une table et exécuter une requête GraphQL.
- Effectuer des opérations du jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner) ou équivalents sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes affichées en tant que Propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'accorder le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches du jour 2 — sont modifiés par la suite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Hasura (GKE)** dans la liste des **Platform Modules** (Modules de plateforme) pour démarrer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Hasura_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`HASURA_GRAPHQL_ADMIN_SECRET` et le mot de passe de la base de données), build l'image conteneur (un wrapper léger autour de `hasura/graphql-engine`) et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep hasura | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès & vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Hasura expose un point de terminaison de santé public qui renvoie 200 uniquement lorsque le moteur est opérationnel et connecté à PostgreSQL :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/healthz"   # expect 200
   ```

3. Récupérez le secret administrateur depuis Secret Manager — vous en avez besoin pour la console et pour chaque appel d'API GraphQL/métadonnées :

   ```bash
   ADMIN_SECRET_NAME=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~admin-secret" --format="value(name)" --limit=1)
   ADMIN=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET_NAME" --project="$PROJECT")
   echo "Admin secret: $ADMIN"
   ```

4. Ouvrez `$URL/console` dans un navigateur. Hasura demande le secret administrateur — collez la valeur obtenue à l'étape 3. La console s'ouvre sur l'onglet **Data**, connectée à votre base de données Cloud SQL (la source `default`).

---

## Tâche 3 — Exemple pratique : suivre une table et exécuter une requête GraphQL [Manual] {#task-3--worked-example-track-a-table-and-run-a-graphql-query-manual}

1. **Créer une table.** Dans la console, allez sur **Data → default → public → Create Table**. Nommez-la `todos` avec les colonnes `id` (Entier, incrémentation automatique, clé primaire) et `title` (Texte). Cliquez sur **Add Table**. (Vous préférez le SQL ? Ouvrez **Data → SQL**, exécutez `CREATE TABLE todos (id serial primary key, title text);` et cochez *Track this table*.)

2. **Suivre la table.** Si vous l'avez créée via SQL, Hasura la liste sous *Untracked tables* — cliquez sur **Track**. Le suivi (tracking) est ce qui expose la table via l'API GraphQL ; il écrit une entrée dans le catalogue de métadonnées d'Hasura (stocké dans Postgres, ce qui lui permet de survivre aux redémarrages de pods et aux mises à jour progressives).

3. **Insérer une ligne** via l'API (en utilisant le secret administrateur comme en-tête `x-hasura-admin-secret`) :

   ```bash
   curl -s "$URL/v1/graphql" \
     -H "x-hasura-admin-secret: $ADMIN" \
     -H 'Content-Type: application/json' \
     -d '{"query":"mutation { insert_todos_one(object: {title: \"Ship the docs\"}) { id title } }"}'
   ```

4. **Exécuter une requête GraphQL** pour la relire :

   ```bash
   curl -s "$URL/v1/graphql" \
     -H "x-hasura-admin-secret: $ADMIN" \
     -H 'Content-Type: application/json' \
     -d '{"query":"query { todos { id title } }"}'
   # => {"data":{"todos":[{"id":1,"title":"Ship the docs"}]}}
   ```

   Vous pouvez également exécuter la même requête de manière interactive dans l'onglet **API** (GraphiQL) de la console — elle envoie l'en-tête du secret administrateur pour vous.

---

## Tâche 4 — Exploitation & maintien en condition opérationnelle (Jour 2) [Manual] {#task-4--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). Hasura effectue une mise à l'échelle horizontale en toute sécurité car tout l'état se trouve dans Postgres et `session_affinity = "None"` ; une mise à jour progressive (rolling update) remplace les pods sans interrompre les requêtes.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est buildée et une mise à jour progressive remplace les pods. Les métadonnées de vos tables suivies persistent dans la base de données lors de la mise à niveau.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~hasura"
   kubectl get jobs -n "$NS"          # DB-init and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. hasurademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^hasura" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^hasura" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 5 — Observation : Logs & Monitoring [Manual] {#task-5--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de logs : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 6 — Dépannage & débogage [Manual] {#task-6--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Hasura.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs. La sonde de vivacité cible `/healthz` ; un échec de connexion à PostgreSQL empêche le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`/console` ou `/v1/graphql` renvoie 401 :** vous omettez ou transmettez mal le secret administrateur. Récupérez-le (Tâche 2, étape 3) et envoyez-le sous la forme `x-hasura-admin-secret`. Ne pointez jamais les sondes de santé vers ces chemins — utilisez `/healthz`.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms et que le job d'initialisation s'est terminé. Sur GKE, le sidecar Auth Proxy écoute sur `127.0.0.1` ; le DSN est en loopback simple (pas de SSL).
- **Échec du job d'initialisation :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de pull d'image :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres (notamment le maintien des sondes sur `/healthz` et le fait de ne jamais exposer le secret administrateur).

---

## Tâche 7 — Suppression [Automated] {#task-7--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le serveur Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets et exécute l'initialisation de la BDD |
| 2 — Accès & vérification | Manual | Connexion au cluster ; le test de santé réussit ; récupération du secret administrateur ; ouverture de la console |
| 3 — Exemple pratique | Manual | Suivi d'une table et exécution d'un insert + requête GraphQL de bout en bout |
| 4 — Exploitation | Manual | Inspection de la charge de travail, mise à échelle, mise à jour de version, gestion des secrets/stockage, accès BDD |
| 5 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 6 — Dépannage | Manual | Diagnostic des problèmes de pod, d'authentification (401), de base de données, de job d'init, de planification et de pull d'image |
| 7 — Suppression | Automated | La suppression (corbeille) retire toutes les ressources du module |
