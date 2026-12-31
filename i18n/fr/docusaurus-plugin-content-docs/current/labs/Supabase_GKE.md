---
title: "Supabase sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Supabase sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Supabase_GKE.md @ ce7fdd13 sha256:d657bac76e5c -->

# Supabase sur GKE Autopilot — Guide de lab {#supabase-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Supabase_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Supabase est une alternative open-source à Firebase qui fournit PostgreSQL 15, une passerelle API Kong, l'authentification GoTrue, des API REST PostgREST, des abonnements en temps réel et un service de stockage compatible S3 — le tout déployé sous forme de charges de travail Kubernetes derrière une adresse externe unique. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Supabase sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Supabase. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Supabase_GKE). Ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

> **GKE uniquement.** Supabase est disponible uniquement dans la variante GKE. Son architecture multi-service nécessite des connexions persistantes et des primitives Kubernetes que Cloud Run ne prend pas en charge.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Lire les clés API générées par le module.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le projet cible possède déjà ces éléments et les provisionne avant ce module si ce n'est pas le cas (voir l'étape 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — se modifient ensuite à l'aide du bouton **Update** (mettre à jour) sur la page du déploiement après avoir coché la case **Enable advanced mode** (activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Supabase (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (formulaire de configuration) sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Supabase_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (confirmation du déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail de la passerelle Kong dans le cluster GKE Autopilot, déploie les services backend de Supabase — y compris une **base de données `supabase/postgres` intégrée à l'espace de noms** (`database_type` est `NONE`, de sorte qu'aucune instance Cloud SQL n'est provisionnée pour elle) —, crée sept secrets dans Secret Manager (secret JWT, clé anon, clé de rôle de service, mot de passe Studio, et autres), provisionne un bucket Cloud Storage pour les téléchargements de fichiers, builde l'image de conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes**.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant aux noms :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep supabase | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la passerelle Kong est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Si l'adresse est vide, attendez que la passerelle en obtienne une :

   ```bash
   kubectl get gateway -n "$NS" --watch
   ```

2. Confirmez que la passerelle Kong achemine les requêtes. `kong.yml` est une configuration déclarative sans base de données, sans route `/health` (seulement `/rest/v1`, `/auth/v1`, `/realtime/v1`, `/storage/v1`, `/pg` et `/` pour Studio). Par conséquent, une requête vers `/health` renvoie une erreur 404 — utilisez plutôt la route racine de Studio :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   # expect 401: Studio asks for a name and a password
   DASHBOARD_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~supabase.*dashboard-password" --format="value(name)" --limit=1)
   DASHBOARD_PASSWORD=$(gcloud secrets versions access latest --secret="$DASHBOARD_SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -L -u "supabase:$DASHBOARD_PASSWORD" "$URL/"   # expect 200
   ```

   Pour ouvrir Studio, entrez le nom d'utilisateur `supabase` et ce mot de passe dans le navigateur (`echo "$DASHBOARD_PASSWORD"` l'affiche).

3. Lisez la clé pour les applications et les navigateurs depuis Secret Manager. Le module l'a créée, ainsi que le secret de signature et la clé pour les serveurs :

   ```bash
   ANON_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~supabase.*anon-key" --format="value(name)" --limit=1)
   ANON_KEY=$(gcloud secrets versions access latest --secret="$ANON_SECRET" --project="$PROJECT")
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — les déploiements, les pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module détient la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration et non une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image Kong est buildée et une mise à jour propagée (rolling update) remplace les pods.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~supabase"
   kubectl get jobs -n "$NS"          # db-init and any additional jobs
   gcloud storage buckets list --project="$PROJECT"   # gcs-<app><tenant-prefix>-storage bucket
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance. La base de données est le déploiement `supabase/postgres` intégré à l'espace de noms (`<service-name>-db`) et non Cloud SQL. Connectez-vous donc via le pod :

   ```bash
   kubectl exec -n "$NS" -it deploy/<service-name>-db -- \
     psql -U supabase_admin -d postgres
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. `uptime_check_config` est désactivé par défaut (`enabled = false`), et sa valeur par défaut `path` est `/health` — `kong.yml` ne définit aucune route de ce type. Par conséquent, activer le test de disponibilité sans remplacer également `path` produira un test en échec permanent. `/` n'est pas un bon choix non plus : sans le mot de passe Studio, il répond par une erreur 401. Si vous l'activez, consultez Monitoring → Uptime checks et Alerting → Policies pour confirmer qu'il réussit effectivement.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Supabase.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **401 sur toutes les requêtes :** la clé utilisée dans l'appel n'est pas signée avec la valeur `jwt_secret` du site. Laissez les trois paramètres vides pour que le module les crée, ou définissez-les tous les trois ensemble ; une valeur modifiée dans Secret Manager seule n'atteint pas les services.
- **Erreurs de connexion à la base de données :** confirmez que le pod `<service-name>-db` intégré à l'espace de noms est `Running` et que le job `db-init` (qui définit les mots de passe sur les rôles de connexion du service Supabase) s'est terminé avec succès.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<service-name>-db-init
  ```
- **Pod en attente / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image Kong existe dans Artifact Registry (la mise en miroir des images est toujours activée) et que le compte de service du nœud peut la tirer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres, notamment l'immutabilité du jeu de secrets JWT et l'exigence d'unités binaires pour les valeurs de quota de mémoire.

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms (avec la base de données à l'intérieur), les secrets Secret Manager, le bucket Cloud Storage et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la passerelle Kong, la base de données `supabase/postgres` intégrée à l'espace de noms, les secrets, le bucket de stockage, et exécute l'initialisation de la BDD |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; le test de santé réussit ; les clés API sont lues |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage/jobs, accès BDD |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, JWT/authentification, base de données, job d'init, planification et tirage d'image |
| 6 — Supprimer | Automatisé | La suppression (Delete / Corbeille) retire toutes les ressources du module |
