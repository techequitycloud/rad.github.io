---
title: "PostHog sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez PostHog sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, exploitation, observabilité et suppression)."
---

<!-- translated-from: docs/labs/PostHog_GKE.md @ 2ea88681 sha256:c11f7ec17617 -->

# PostHog sur GKE Autopilot — Guide de lab {#posthog-on-gke-autopilot--lab-guide}

> **Ce module ne collecte pas encore d'événements.** L'application s'installe, l'administrateur peut se connecter
> et les requêtes s'exécutent, mais les événements envoyés au site sont perdus : chaque adresse répond `200` et rien
> n'arrive dans PostHog (testé en direct le 25 décembre 2026). PostHog a déplacé les composants qui reçoivent et
> traitent les événements, ainsi que les feature flags, dans des services distincts que ce module n'installe pas. Ne l'utilisez pas pour de la véritable analyse d'audience.

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PostHog_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 60 à 90 minutes

PostHog est une plateforme open source d'analyse de produit (analyse d'événements, enregistrement de sessions, feature flags, tests A/B et entonnoirs de conversion). Contrairement à la plupart des applications basées sur une base de données dans ce catalogue, le pipeline de données principal de PostHog s'exécute sur **quatre** services avec état indépendants (PostgreSQL, ClickHouse, Kafka et Redis), ce qui fait de ce lab une excellente opportunité pour s'entraîner à diagnostiquer des échecs de préparation (readiness) multi-dépendances, et pas seulement une simple connexion à une base de données. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **PostHog sur GKE Autopilot** : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit PostHog. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/PostHog_GKE). Ce lab évite délibérément de répéter ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Distinguer les quatre dépendances obligatoires de PostHog (Postgres, ClickHouse, Kafka, Redis) et confirmer que chacune est joignable.
- Effectuer des opérations de jour 2 (inspecter, mettre à jour et gérer les secrets et le stockage).
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris les échecs de préparation (readiness) liés aux dépendances et spécifiques à ce module.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- Optionnel mais recommandé : `ClickHouse_GKE` déjà déployé si vous souhaitez utiliser le parcours de production (ClickHouse externe) plutôt que le repli intégré (inline) de dev/test.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PostHog (GKE)** depuis la liste **Platform Modules** (Modules de la plateforme) pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (Le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin : le [Guide de configuration](https://docs.radmodules.dev/docs/modules/PostHog_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Si vous possédez déjà une instance `ClickHouse_GKE` déployée, définissez `clickhouse_host` sur son adresse IP ou son DNS de service interne pour un stockage d'événements de niveau production ; sinon, laissez `enable_inline_clickhouse = true` pour le repli de dev/test intégré. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) pour les propres métadonnées d'application de Django, ses secrets Secret Manager (`SECRET_KEY`, la paire de clés HMAC d'interopérabilité S3, le mot de passe du premier administrateur et le mot de passe de la base de données), un bucket Cloud Storage pour les données d'enregistrement de session/exportation, construit l'image de conteneur personnalisée et exécute quatre jobs uniques dans l'ordre : `db-init` (crée le rôle et la base de données Postgres), `postgres-migrate`, `clickhouse-migrate` (applique complètement le schéma ClickHouse de PostHog avant le démarrage de l'application) et `create-admin` (crée le premier administrateur). Sauf si vous avez fourni un `clickhouse_host` externe, une instance ClickHouse à nœud unique et un broker Redpanda (Kafka) à nœud unique sont également déployés en tant que services d'accompagnement. Les premiers déploiements prennent environ **25 à 40 minutes** — la création de Cloud SQL et la migration du schéma ClickHouse prennent du temps réel.

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep posthog | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est réellement sain. `/_readyz` effectue des vérifications approfondies des dépendances sur les quatre banques de données — il ne renverra pas 200 tant que les migrations Postgres, ClickHouse, Kafka, le broker Celery et le cache ne seront pas tous joignables :

   ```bash
   curl -s "$URL/_readyz"    # expect: {"clickhouse": true, "postgres": true, ...}
   curl -s "$URL/_livez"     # expect: {"http": true}
   ```

   La sonde de démarrage (startup probe) autorise une marge généreuse (~25 minutes) pour que cela réussisse lors du premier démarrage — l'historique complet des migrations de Django ainsi que la séquence d'importation du worker et du beat Celery colocalisés prennent du temps réel. Si `/_readyz` renvoie un `false` partiel pour une dépendance, consultez la tâche 5.

3. Lisez le mot de passe de l'administrateur. Le job `create-admin` crée l'administrateur `admin@example.com` et l'organisation "My organization" avant la création du site, afin qu'aucun visiteur ne puisse se l'approprier. Les **Sorties** (Outputs) du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui contient le mot de passe :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite le modifier dans PostHog.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et services d'accompagnement (ClickHouse/Kafka, si vous utilisez le repli intégré) :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   kubectl get pods -n "$NS" -l app --show-labels | grep -E 'clickhouse|kafka'
   ```

2. **La mise à l'échelle (scale)** est intentionnellement limitée : `max_instance_count` est strictement plafonné à `1` — le conteneur principal colocalise le worker Celery avec son planificateur beat, de sorte que l'exécution de plusieurs réplicas déclencherait chaque tâche périodique plusieurs fois. Il n'y a pas de modification de configuration de mise à l'échelle à effectuer ici ; la capacité est gérée via `cpu_limit`/`memory_limit` à la place.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et une mise à jour glissante (rolling update) remplace le pod. `latest` correspond à la version testée avec ce module, de sorte qu'un rebuild ne modifie pas la version de PostHog. Une version plus récente nécessite `application_version` et le `clickhouse_image_tag` correspondant conjointement.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~posthog"
   kubectl get jobs -n "$NS"          # db-init, postgres-migrate, clickhouse-migrate and create-admin
   ```

5. **Ouvrir une session de base de données** pour inspecter les métadonnées de l'application Django (pas les données d'analyse — celles-ci se trouvent dans ClickHouse) :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. posthogdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^posthog" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Interroger directement ClickHouse** pour inspecter le magasin d'événements réel :

   ```bash
   kubectl exec -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" -- \
     sh -c 'echo "SELECT count() FROM events" | curl -s "http://$CLICKHOUSE_HOST:8123/?database=$CLICKHOUSE_DATABASE" --data-binary @-'
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Les premières lignes d'un démarrage sain affichent la configuration résolue du point d'entrée cloud (les DSN sont masqués) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=100 | grep -A6 cloud-entrypoint
   ```

   Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (le premier démarrage de PostHog est véritablement gourmand en processeur et en mémoire — consultez le tableau des pièges du Guide de configuration pour connaître les seuils de dimensionnement par défaut de ce module), le nombre de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Ce niveau de diagnostic, propre à la plateforme et au module, ne change pas avec les versions de PostHog.

- **Pod non prêt, `/_readyz` bloqué sur une dépendance :** le corps de la réponse indique quelle vérification échoue (`clickhouse`, `postgres`, `celery_broker`, `cache`) — allez directement à cette dépendance au lieu de deviner :
  ```bash
  curl -s "$URL/_readyz" | python3 -m json.tool
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from a crashed container
  ```
- **Pod prêt mais processeur épinglé près de 100 % sans plantage évident :** il s'agit très probablement de la condition connue du serveur de plug-ins Node manquant (consultez le Guide de configuration) si vous exécutez une version de module antérieure au correctif `docker-boot.sh`, ou d'un `cpu_limit` sous-dimensionné lors du premier démarrage dans le cas contraire — `kubectl top pod` affichera une saturation soutenue dans les deux cas.
  ```bash
  kubectl top pod -n "$NS"
  ```
- **Le job d'initialisation `clickhouse-migrate` a échoué ou est en boucle de plantage (crash-loop) :** inspectez-le directement — c'est le job qui doit se terminer avant que l'application principale ne puisse valider la vérification ClickHouse de `/_readyz` :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/clickhouse-migrate
  ```
- **Erreurs de connexion à la base de données (Postgres) :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a été matérialisé dans l'espace de noms et que `db-init` est terminé.
- **ClickHouse inaccessible :** si vous utilisez un `clickhouse_host` externe, confirmez la connectivité réseau et vérifiez que `clickhouse_password_secret` (s'il est défini) correspond au mot de passe réel de l'instance cible. Si vous utilisez le repli intégré, confirmez que le pod `<service>-clickhouse` est en cours d'exécution et vérifiez ses propres journaux pour détecter d'éventuelles erreurs de fusion de configuration.
- **Kafka inaccessible :** confirmez que le pod `<service>-kafka` (repli intégré) est en cours d'exécution ; une utilisation de la mémoire soutenue et proche de la limite sur celui-ci `kubectl top pod` peut indiquer que le broker est sous-dimensionné pour le volume d'ingestion.
- **Erreurs de connexion Redis :** confirmez que `enable_redis = true` et soit `redis_host` est défini, soit `enable_nfs = true` — la règle de validation au moment de la planification aurait déjà dû détecter une combinaison manquante, mais un `redis_host` fourni manuellement qui est inaccessible échouera silencieusement au moment de la connexion à la place.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image construite sur mesure existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres, y compris les règles critiques concernant `max_instance_count`, la rotation de `SECRET_KEY` et l'épinglage du tag d'image ClickHouse.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (à partir de la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail Kubernetes et l'espace de noms (y compris les services d'accompagnement ClickHouse/Kafka intégrés, le cas échéant), la base de données Cloud SQL, les secrets Secret Manager, le bucket GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) — ainsi qu'un `ClickHouse_GKE` déployé séparément, si vous avez utilisé le parcours externe — sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, le bucket de stockage et exécute `db-init` + `clickhouse-migrate` |
| 2 — Accéder et vérifier | Manual | Se connecter au cluster ; `/_readyz` confirme que les quatre dépendances (Postgres, ClickHouse, Kafka, Redis) sont joignables ; se connecter en tant que `admin@example.com` avec le mot de passe généré |
| 3 — Exploiter | Manual | Inspecter la charge de travail, mettre à jour la version, gérer les secrets/le stockage, interroger directement Postgres et ClickHouse |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépanner | Manual | Diagnostiquer les échecs de préparation par dépendance, le job d'initialisation, la planification et les problèmes de récupération d'image |
| 6 — Supprimer | Automated | La suppression (corbeille) retire toutes les ressources du module |
