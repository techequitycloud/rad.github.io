---
title: "Ghostfolio sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Ghostfolio sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Ghostfolio_GKE.md @ ce7fdd13 sha256:f8e8ac891d2a -->

# Ghostfolio sur GKE Autopilot — Guide de lab {#ghostfolio-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghostfolio_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Ghostfolio est une application de gestion de patrimoine open source permettant de suivre la valeur nette, les portefeuilles d'investissement et la répartition des actifs sur plusieurs comptes de courtage. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Ghostfolio on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Ghostfolio. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghostfolio_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Accéder à la charge de travail en cours d'exécution et la vérifier, y compris sa sonde de santé combinée DB + Redis.
- Effectuer des opérations de jour 2 (day-2) : inspecter, mettre à l'échelle, mettre à jour, et gérer les secrets et les sauvegardes.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le cluster GKE Autopilot, le VPC, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si cela existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **CLI gcloud** authentifiée : `gcloud auth login` et `gcloud auth application-default login`.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisies (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 (day-2) — sont modifiés ultérieurement à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export NAMESPACE="<deployment-namespace>"   # from the deployment outputs

gcloud container clusters get-credentials <cluster-name> --region "$REGION" --project "$PROJECT"
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Dans la plateforme RAD, ouvrez **Solutions → Solution Catalog → RAD modules**, puis ouvrez **Ghostfolio (GKE)** dans la liste **Platform Modules**. Choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghostfolio_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Notez que `enable_redis` a pour valeur par défaut `true` et est OBLIGATOIRE — ne le désactivez pas. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme provisionne le déploiement GKE (Deployment) et son service (Service), une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`ACCESS_TOKEN_SALT`, `JWT_SECRET_KEY`, le jeton de sécurité de l'administrateur et le mot de passe de la base de données), construit l'image de conteneur et exécute un job unique d'initialisation de la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Une fois l'opération terminée, découvrez les ressources à l'aide de filtres indépendants des noms :

   ```bash
   kubectl get deployment -n "$NAMESPACE" | grep -i ghostfolio
   kubectl get svc -n "$NAMESPACE" | grep -i ghostfolio
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est sain et connecté À LA FOIS à sa base de données ET à Redis. L'endpoint de santé de Ghostfolio vérifie ces deux dépendances et renvoie 503 tant qu'elles ne sont pas toutes les deux joignables :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/v1/health"   # expect 200
   curl -s "$URL/api/v1/health"                                    # expect {"status":"OK"}
   kubectl get pods -n "$NAMESPACE" -l app=ghostfolio   # expect N/N Running, 0 restarts
   ```

2. **Connectez-vous en tant qu'administrateur.** Le script de démarrage a créé le compte avant que le site ne soit public. Il n'y a pas de nom d'utilisateur : ouvrez `$URL` dans un navigateur, choisissez de vous connecter et entrez le mot de passe généré en tant que **Security Token** :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~ghostfolio.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les personnes non autorisées ne peuvent pas créer de compte sur un nouveau site. Le paramètre `registration` (`auto`, `open` ou `closed`) détermine qui le peut.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail et son historique de déploiement (rollout) :**

   ```bash
   kubectl describe deployment <deployment-name> -n "$NAMESPACE"
   kubectl rollout history deployment/<deployment-name> -n "$NAMESPACE"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification du Deployment, la mise à l'échelle est donc une modification de configuration et non une action manuelle `kubectl scale` (une mise à l'échelle manuelle serait annulée lors du apply suivant, bien que `kubectl scale --replicas=0` soit la méthode documentée pour parquer temporairement un déploiement vérifié).

3. **Mettez à jour le tag de version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite et le Deployment est redéployé.

4. **Gérez les secrets et les sauvegardes :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~ghostfolio"
   kubectl get jobs -n "$NAMESPACE"   # init jobs
   ```

5. **Ouvrez une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. ghostfoliodemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ghostfolio" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : Logging et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis la CLI ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NAMESPACE" -l app=ghostfolio --tail=100
   ```

   Filtre de l'explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — examinez l'utilisation du processeur (CPU) et de la mémoire des pods ainsi que le nombre de redémarrages. Le module peut provisionner un **test de disponibilité** (uptime check) (lorsque `uptime_check_config.enabled = true` — sa valeur par défaut est `false`) ; s'il est activé, confirmez qu'il est au vert sous Monitoring → Uptime checks.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Ghostfolio.

- **Pod Non Ready / en boucle de redémarrage (crash-looping) :** inspectez les événements et les logs du pod à la recherche d'erreurs au démarrage. La sonde de démarrage cible `/api/v1/health`, qui échoue tant que LA BASE DE DONNÉES ET Redis ne sont pas joignables — une erreur 503 ici signifie souvent que Redis n'est pas encore joignable, et non un problème de base de données.
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app=ghostfolio
  kubectl logs -n "$NAMESPACE" -l app=ghostfolio --previous
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le sidecar cloud-sql-proxy s'exécute dans le pod (`kubectl get pod <pod> -o jsonpath='{.spec.containers[*].name}'`). Sur GKE, le point d'entrée cloud de Ghostfolio s'attend à ce que `DB_IP` se résolve en `127.0.0.1` (la boucle de retour (loopback) du proxy) avec `sslmode=disable`.
- **Erreurs de connexion à Redis :** si `redis_host` a été laissé vide, confirmez que la machine virtuelle du serveur NFS de la plateforme est `RUNNING` ; sinon, `REDIS_HOST` est vide et la sonde de santé ne réussit jamais.
- **Échec du job d'initialisation :**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```
- **Échec de la construction d'image (image build) :** examinez l'historique de Cloud Build pour consulter le log du build ayant échoué.
- **Injoignable depuis un navigateur :** confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NAMESPACE"`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment la règle critique de ne jamais faire pivoter `ACCESS_TOKEN_SALT` après le premier démarrage).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression (Delete) supprime tout ce que le module a créé — le Deployment et le Service GKE, la base de données Cloud SQL, les secrets Secret Manager et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le cluster GKE, le VPC, la base Cloud SQL partagée, le registre, l'hôte NFS Redis) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module provisionne le Deployment/Service GKE, Cloud SQL (PostgreSQL 15), les secrets et exécute l'initialisation de la BD |
| 2 — Accès et vérification | Manual | La sonde de santé réussit (DB + Redis) ; connexion avec le Security Token généré |
| 3 — Exploiter | Manual | Inspection du déploiement, mise à l'échelle, mise à jour de version, gestion des secrets/sauvegardes, accès à la BD |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de Redis, de job d'init, de build et réseau |
| 6 — Supprimer | Automated | La suppression (Delete/Corbeille) supprime toutes les ressources du module |
