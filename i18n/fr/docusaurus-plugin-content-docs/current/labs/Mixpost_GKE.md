---
title: "Mixpost sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Mixpost sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Mixpost_GKE.md @ ce7fdd13 sha256:43c820c1bfe7 -->

# Mixpost sur GKE Autopilot — Guide de lab {#mixpost-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Mixpost est une plateforme open source d'auto-hébergement, de planification et de gestion de réseaux sociaux — une alternative à Buffer/Hootsuite pour composer, planifier, publier et analyser des posts sur plusieurs comptes sociaux depuis un seul tableau de bord. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Mixpost sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités produit de Mixpost. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Comprendre pourquoi cette variante maintient au moins un réplica toujours en cours d'exécution, et ce que cela implique pour la publication de posts planifiés.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, l'hôte NFS/Redis, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Mixpost (GKE)** depuis la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mixpost_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot (l'image préconstruite `inovector/mixpost` — aucun build personnalisé), provisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager (le `APP_KEY` de Laravel, le mot de passe du premier compte et le mot de passe de la base de données), un bucket Cloud Storage, met en miroir l'image préconstruite dans Artifact Registry, et exécute deux jobs uniques : `db-init` crée la base de données de l'application et l'utilisateur via le sidecar Cloud SQL Auth Proxy, et `first-account` crée le premier compte. Les premiers déploiements prennent environ **15 à 30 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep mixpost | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Les sondes de démarrage et de vivacité au niveau du réplica sont toutes deux **TCP sur le port 80** (Mixpost répond à `/` par une redirection `302` qu'une sonde kubelet HTTP suivrait autrement pour aboutir à une impasse sur `:443`), de sorte qu'un réplica `1/1 Running` constitue ici le bon signal de santé plutôt qu'un résultat de sonde HTTP.

2. Confirmez que le service répond :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200 or 302
   ```

3. Ouvrez `$URL` dans un navigateur et connectez-vous. Le job `first-account` a créé le seul compte avant que le site ne soit public : l'e-mail correspond au paramètre `mixpost_admin_email` (par défaut `admin@example.com`) et le mot de passe est généré. Lisez-le (la sortie `admin_password_secret` nomme le secret), et modifiez-le après la première connexion :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~mixpost.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, réplicas et PVC :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** (scale) en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page de détails du déploiement — le module détient la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Le maximum est fixé à 1 par défaut : chaque conteneur exécute le planificateur et les workers de file d'attente de Mixpost, de sorte qu'avec plus d'un réplica, un post planifié peut être traité plusieurs fois. N'augmentez `max_instance_count` que si vous l'acceptez. L'affinité de session (`ClientIP`) est activée par défaut pour maintenir un client acheminé vers le même réplica. La charge de travail s'appuyant sur NFS, les mises à jour se déploient selon la stratégie `Recreate` (l'ancien réplica est terminé avant que le nouveau ne démarre) afin d'éviter que deux réplicas ne s'interbloquent (deadlock) sur le volume NFS partagé et la base de données.

3. **Comprendre pourquoi cette variante est activée en permanence par défaut.** Contrairement au comportement par défaut de démarrage à froid de la variante Cloud Run, ce module conserve `min_instance_count = 1` — au moins un réplica est toujours en cours d'exécution, de sorte que le planificateur Laravel géré par supervisord et le worker de file d'attente publient les posts sociaux planifiés sans aucun câblage Cloud Scheduler externe. Réduire cela à `0` arrête complètement la publication planifiée ; ne le faites pas si la publication planifiée est utilisée.

4. **Mettre à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est récupérée et le réplica est recréé — il n'y a pas de job de migration séparé, car l'image exécute `php artisan migrate --force` à chaque démarrage.

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~mixpost"
   kubectl get jobs -n "$NS"          # db-init job
   ```

6. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. mixpostdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mixpost" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des réplicas, les nombres de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus susceptibles d'être rencontrés. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Mixpost.

- **Réplica non prêt / boucle de redémarrage malgré une application fonctionnant correctement sur `:80` :** confirmez que `startup_probe_config` / `health_check_config` sont toujours `type =
  "TCP"` — les basculer en HTTP réintroduit le piège de la redirection 302 (la sonde HTTP du kubelet suit la redirection de Mixpost vers `https://<pod-ip>:443`, où rien n'écoute).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Le job `db-init` se bloque indéfiniment :** confirmez que `enable_cloudsql_volume = true` est activé (requis sur GKE). Le désactiver empêche la requête POST d'arrêt `quitquitquit` du job d'atteindre le sidecar Auth Proxy non encore démarré, ce qui bloque le job indéfiniment.
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms via le pilote Secret Store CSI.
- **Les posts planifiés ne se publient pas :** confirmez que `min_instance_count >= 1` — passer à `0` arrête le planificateur et le worker de file d'attente internes au réplica.
- **Réplica en attente / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que le service LoadBalancer possède une IP attribuée (`reserve_static_ip = true` la maintient stable d'un redéploiement à l'autre).
- **Identifiants de connexion inconnus :** le job `first-account` crée le compte `mixpost_admin_email` avec le mot de passe généré (Tâche 2). Il ne fait rien sur un site qui possède déjà un compte, et le secret ne suit pas un mot de passe que vous modifiez dans Mixpost.
- **Le site ne démarre pas et son journal indique qu'il n'a pas de compte :** le job `first-account` a échoué. Lisez son journal, puis relancez **Update**.
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image mise en miroir existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage, et l'immutabilité de `application_database_name` / `application_database_user`).

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, l'hôte NFS/Redis, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), les secrets, le bucket de stockage, et exécute `db-init` via le sidecar Auth Proxy |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; sondes TCP saines ; connexion en tant que `mixpost_admin_email` avec le mot de passe généré et modification de celui-ci |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, confirmation de la planification active en permanence, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépanner | Manual | Diagnostic de la sonde du réplica, de `db-init`, de la base de données, de la planification et des problèmes de tirage d'image |
| 6 — Supprimer | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
