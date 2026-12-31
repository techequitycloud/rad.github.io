---
title: "Flarum sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Flarum sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Flarum_GKE.md @ ce7fdd13 sha256:74813e83fc53 -->

# Flarum sur GKE Autopilot — Guide de lab {#flarum-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Flarum_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–90 minutes

Flarum est un forum et une plateforme de discussion libre et open source — une alternative moderne et extensible aux logiciels de forums traditionnels, construite en PHP avec un front-end JavaScript/Mithril. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Flarum sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du forum Flarum. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Flarum_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et récupérer le secret d'administration généré.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire [tenant] et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifie ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Flarum (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* [Comment souhaitez-vous configurer ce déploiement ?] (le formulaire s'ouvre sur **Conversational Assistant** [Assistant conversationnel] si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Flarum_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager (le `FLARUM_ADMIN_PASS` généré automatiquement ; le mot de passe de la base de données est géré séparément), un dossier réseau partagé (NFS) pour les avatars et pièces jointes importés, un bucket Cloud Storage `flarum-assets`, construit l'image conteneur (un wrapper léger `FROM mondedie/flarum`), et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NAMESPACE=$(kubectl get ns -o name | grep flarum | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NAMESPACE"
   kubectl get all -n "$NAMESPACE"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse (une IP statique est réservée par défaut, de sorte qu'elle survit aux redéploiements) :

   ```bash
   kubectl get pods,svc -n "$NAMESPACE"
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusque-là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Flarum sert la page d'accueil de son forum public sur `/` une fois installé et que la base de données est accessible :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

3. Récupérez le mot de passe administrateur généré — le nom d'utilisateur et l'e-mail de l'administrateur sont fixés par le module à `admin` / `admin@example.com` et ne sont pas exposés en tant que paramètres de configuration :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~flarum AND name~admin-pass" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

4. Ouvrez `$URL` dans un navigateur et connectez-vous avec `admin` / le mot de passe récupéré ci-dessus. Le script de démarrage récupère `FORUM_URL` à partir de l'adresse du service. Avec votre propre domaine, définissez `FORUM_URL` dans le paramètre `environment_variables` du module.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement et pods :

   ```bash
   kubectl get deploy,pods,pvc -n "$NAMESPACE"
   kubectl describe deploy -n "$NAMESPACE"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée au prochain apply). Conservez `max_instance_count` à `1` à moins d'avoir vérifié le comportement de Flarum avec plusieurs pods simultanés partageant le même volume d'assets NFS et la même base de données. L'affinité de session (`ClientIP`) est activée par défaut pour qu'un client reste routé vers le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; la valeur est transmise par le build ARG spécifique à l'application `FLARUM_VERSION` (et non l'arg de version générique), une nouvelle image est construite et — la charge de travail étant basée sur NFS — le déploiement progressif utilise la stratégie **`Recreate`** (l'ancien pod se termine avant que le nouveau ne démarre) plutôt qu'une mise à jour roulante, afin d'éviter que deux pods ne se bloquent mutuellement (deadlock) sur le volume NFS partagé et la base de données.

4. **Gérer les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NAMESPACE"
   gcloud secrets list --project="$PROJECT" --filter="name~flarum"
   kubectl get jobs -n "$NAMESPACE"          # db-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. flarumdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^flarum" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^flarum" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Vérifier la persistance des assets importés** — les avatars et pièces jointes résident sur le dossier réseau partagé (NFS) à `/flarum/app/public/assets`, monté parce que `enable_nfs = true` par défaut, et partagés entre les pods :

   ```bash
   gcloud filestore instances list --project="$PROJECT"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'Explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NAMESPACE" deploy/"$(kubectl get deploy -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'Explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requête. Le module peut provisionner un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme, qui ne changent pas selon les versions de Flarum.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage (startup probe) est un test **TCP** sur le port 8888 avec une marge généreuse d'environ 5 minutes (`failure_threshold=20`, `period_seconds=15`) pour accommoder l'installateur du premier démarrage, et la sonde de vivacité est une requête HTTP `GET /` avec un délai initial de 300 secondes.
  ```bash
  kubectl describe pod -n "$NAMESPACE" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NAMESPACE" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** sur GKE, Flarum se connecte via le **sidecar Cloud SQL Auth Proxy sur `127.0.0.1:3306`** (`enable_cloudsql_volume =
  true`, requis dès qu'un véritable moteur de base de données est configuré). Vérifiez que l'instance Cloud SQL est `RUNNABLE`, que le conteneur du sidecar est sain et que le job `db-init` est terminé.
- **Échec du job db-init :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la Gateway possède bien une adresse (`reserve_static_ip = true` par défaut permet de la maintenir stable d'un redéploiement à l'autre).
- **Liens rompus / ressources pointant vers le mauvais hôte :** le script de démarrage récupère `FORUM_URL` à partir de l'adresse du site ; si vous utilisez votre propre domaine, définissez-le vous-même (voir la tâche 2, étape 4).
- **Erreurs de pull d'image :** vérifiez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.
- **Verrouillage hors du compte administrateur :** le secret `FLARUM_ADMIN_PASS` n'est lu qu'au premier démarrage ; le faire pivoter ultérieurement ne modifie pas le mot de passe administrateur actif. Réinitialisez-le plutôt depuis l'interface d'administration de Flarum ou la base de données.

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques (notamment l'immutabilité de `application_database_name`/`application_database_user` après le premier apply, ainsi que les validations au moment du plan autour de `enable_redis`/`redis_host`/`enable_nfs` et `min_instance_count ≤ max_instance_count`).

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail Kubernetes et l'espace de noms, la base de données Cloud SQL, les secrets Secret Manager, le partage Filestore (NFS), le bucket GCS `flarum-assets` et les images Artifact Registry.
Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la base Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), Filestore (NFS), le bucket de stockage, les secrets, et exécute db-init |
| 2 — Access & verify | Manual | Connexion au cluster ; le test de santé réussit ; récupération de `FLARUM_ADMIN_PASS`, et connexion en tant que `admin` |
| 3 — Operate | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version (Recreate rollout), gestion des secrets/du stockage, accès à la base de données, vérification de la persistance NFS |
| 4 — Observe | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Troubleshoot | Manual | Diagnostic des problèmes de pod, de base de données, de db-init, de planification, de pull d'image et de FORUM_URL |
| 6 — Tear down | Automated | La suppression (Corbeille) retire toutes les ressources du module |
