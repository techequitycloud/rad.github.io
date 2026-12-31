---
title: "Medusa on GKE Autopilot — Lab Guide"
description: "Lab pratique : déployer Medusa sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Medusa_GKE.md @ ce7fdd13 sha256:55022cc99364 -->

# Medusa on GKE Autopilot — Lab Guide {#medusa-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Medusa_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 60 à 90 minutes — c'est l'un des labs les plus longs de ce catalogue. Contrairement à presque tous les autres modules d'application ici, `Medusa_GKE` build son image de conteneur **depuis les sources** (il n'existe pas d'image Docker Medusa officielle) et exécute une chaîne d'initialisation en **quatre étapes** au lieu du job unique ou double habituel. Ces deux éléments ajoutent un temps réel et observable à un premier déploiement, en plus du provisionnement normal de Cloud SQL.

Medusa est une plateforme e-commerce open source headless — orientée API, offrant un contrôle programmatique complet sur les produits, les paniers, les commandes, les clients et les paiements, ainsi qu'une interface d'administration intégrée servie par le même processus. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Medusa on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités e-commerce de Medusa. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Medusa_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et comprendre pourquoi il prend plus de temps que la plupart des modules de ce catalogue.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution, y compris à l'interface d'administration intégrée.
- Effectuer les opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris les échecs de **build** d'image — un type de panne auquel ce module est particulièrement exposé.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud
  auth application-default login` terminés.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Medusa (GKE)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment ?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Medusa_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. **Ce déploiement prend sensiblement plus de temps que la plupart des modules de ce catalogue.** Trois phases s'exécutent principalement à la suite :
   - **Build de l'image (~10 minutes) :** Cloud Build clone `medusajs/dtc-starter`, exécute `pnpm install` et `medusa build`, puis empaquète une image d'exécution — un véritable `git clone` + installation des dépendances + build de l'application, et non pas un simple `docker pull`.
   - **Provisionnement de Cloud SQL (~20-35 minutes lors d'un premier déploiement) :** standard pour tout module adossé à PostgreSQL dans ce catalogue, mais domine la durée totale.
   - **La chaîne d'initialisation en quatre étapes (Jobs Kubernetes) :** `db-init` → `medusa-migrate` → `medusa-verify` → `medusa-admin-create`, chacun attendant le précédent et affichant chacun une réelle latence de plusieurs minutes en pratique (`medusa-migrate` se voit à lui seul allouer jusqu'à 30 minutes).

   Au total, prévoyez **30 à 45 minutes (voire plus)** pour un premier déploiement — c'est normal et cela ne signifie pas que le déploiement est bloqué. Surveillez le flux de logs en direct pour suivre la progression de chaque phase plutôt que de supposer un blocage.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep medusa | head -1 | cut -d/ -f2)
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

2. Confirmez que le service est sain :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

3. Récupérez les identifiants administrateur créés automatiquement depuis Secret Manager — contrairement à de nombreuses applications de ce catalogue, le premier utilisateur administrateur de Medusa est initialisé automatiquement par le job d'init `medusa-admin-create`, et non créé de manière interactive lors de la première visite :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~medusa-admin-password" --format="value(name)")
   ADMIN_PASSWORD=$(gcloud secrets versions access latest \
     --secret="$ADMIN_SECRET" --project="$PROJECT")
   echo "Admin password: $ADMIN_PASSWORD"
   # Admin email is whatever admin_email was set to at deploy time
   # (default: admin@example.com)
   ```

4. Ouvrez `$URL/app` dans un navigateur — Medusa sert son interface d'administration intégrée à partir du même processus et du même port que l'API. Connectez-vous avec l'e-mail et le mot de passe récupérés.

5. Parcourez les données de démonstration préremplies. Sur une installation fraîche, `medusa-migrate` injecte des données d'exemple de boutique/région/produit/inventaire dans le cadre du propre processus de migration de Medusa — vous devriez voir un catalogue de produits de démonstration déjà peuplé dans l'interface d'administration (Products, Regions) sans aucune configuration manuelle.

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement et pods :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres du nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement. Notez l'implication en matière de mise à l'échelle spécifique à ce module : `MEDUSA_WORKER_MODE = "shared"` signifie que **chaque** pod en cours d'exécution gère à la fois les requêtes API et les jobs d'arrière-plan/abonnés/workflows de Medusa — il n'y a pas de tier de worker séparé à mettre à l'échelle indépendamment. La mise à l'échelle verticale ou horizontale ajoute une capacité redondante pour le traitement des requêtes et le travail en arrière-plan en même temps, et non l'un ou l'autre. Contrairement à Cloud Run, GKE n'applique pas de limitation du processeur basée sur les requêtes — la limite de CPU de chaque pod est disponible en continu, quel que soit le trafic entrant.

3. **Mettez à jour la version de l'application.** Modifier le paramètre de version et l'appliquer via **Update** ne consiste **pas** simplement à échanger un tag d'image — comme il n'y a pas d'image en amont, cela déclenche un nouveau build Cloud Build complet (~10 minutes pour l'étape de build) à partir des sources, suivi d'une mise à jour propagée (rolling update) des pods. `application_version` lui-même ne sélectionne même pas ce qui est reconstruit (le Dockerfile ne consomme aucun `ARG`) ; seul `MEDUSA_STARTER_REF` (un commit fixe de `dtc-starter`) détermine quel code est récupéré.

4. **Gérez les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~medusa"
   kubectl get jobs -n "$NS"          # the four init jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. medusademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^medusa" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Recherchez `"Server is ready on port: 9000"` confirmant un démarrage sain.
   Filtre de l'explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages. Si un pod est tué par le gestionnaire OOM (OOM-killed) sous une charge combinée d'API et de workflows d'arrière-plan, envisagez d'augmenter `container_resources.memory_limit` au-delà de sa valeur par défaut de 1Go (1Gi).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les types de pannes que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Medusa.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données ou à Redis :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que Redis est réellement accessible — rappelez-vous que Medusa journalise le message faussement calme `"redisUrl not found. A fake redis instance will be used."` et démarre quand même au lieu d'échouer complètement, de sorte qu'une connexion Redis manquante peut ressembler à un déploiement sain qui se comporte mal sous la charge.
- **Échecs de migration ou de vérification :** inspectez le job et les logs de son pod. `medusa-verify` est conçu pour faire échouer l'apply de manière visible (plutôt que de déployer silencieusement un pod semblant sain face à une base de données vide) — en cas d'échec, le message d'erreur indique le nombre de tables qu'il a trouvé :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<service-name>-medusa-migrate
  kubectl logs -n "$NS" job/<service-name>-medusa-verify
  ```
- **Échecs de build d'image — le type de panne le plus caractéristique de ce module.** L'image étant construite à partir des sources à chaque déploiement, ce module est celui du lot le plus susceptible de rencontrer un véritable échec Cloud Build — par exemple, une modification en amont du dépôt `dtc-starter` rompant le clone, `pnpm install`, ou l'étape `medusa build`. Examinez l'historique de Cloud Build pour obtenir le log complet du build en échec :
  ```bash
  gcloud builds list --project="$PROJECT" --limit=5
  gcloud builds log <build-id> --project="$PROJECT"
  ```
  Un build échouant avec `"medusa: not found"` au démarrage du conteneur (plutôt qu'au moment du build) correspond au bug d'isolation d'espace de travail pnpm documenté dans la section *Configuration Pitfalls* du Guide de configuration — le correctif est déjà présent dans le Dockerfile fourni, mais il est bon de le reconnaître si vous le modifiez un jour. Lorsqu'une version exclusive à Cloud Run de ce type de problème ressemble à un blocage permanent sans cause diagnostiquable à partir des seuls logs, l'accès shell `kubectl exec` de GKE constitue un véritable avantage — `kubectl exec <pod> -- ps aux` peut montrer si une étape de démarrage lente progresse toujours réellement ou si elle est bloquée.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la Gateway possède une adresse (`kubectl get gateway -n "$NS"`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les images Artifact Registry et le bucket de stockage contenant chaque photo de produit qui y a été téléchargée. Copiez d'abord les images si vous souhaitez les conserver. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Deploy | Automated | Le module build l'image Medusa à partir des sources (~10 min), se déploie sur GKE Autopilot avec Cloud SQL (PostgreSQL 15), des secrets, et exécute la chaîne d'init en quatre étapes (~30-45+ min au total) |
| 2 — Access & verify | Manual | Connexion au cluster ; le test de santé réussit ; récupération des identifiants admin créés automatiquement depuis Secret Manager ; connexion à l'interface d'administration intégrée sur `/app` ; exploration des produits de démo préremplis |
| 3 — Operate | Manual | Inspection de la charge de travail, mise à l'échelle (mode worker partagé — chaque pod gère à la fois l'API et le travail en arrière-plan), mise à jour de la version (déclenche un rebuild complet depuis les sources), gestion des secrets, accès à la base de données |
| 4 — Observe | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring |
| 5 — Troubleshoot | Manual | Diagnostic des problèmes de pod, de base de données/Redis, de migration/job de vérification, de planification et de **build d'image** |
| 6 — Tear down | Automated | Delete (Corbeille) supprime toutes les ressources du module |
