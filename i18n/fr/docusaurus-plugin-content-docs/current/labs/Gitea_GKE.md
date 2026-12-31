---
title: "Gitea sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Gitea sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Gitea_GKE.md @ ce7fdd13 sha256:3926c782436e -->

# Gitea sur GKE Autopilot — Guide de lab {#gitea-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Gitea est un service Git léger et auto-hébergé ainsi qu'une forge logicielle — hébergement de dépôts, tickets, pull requests, revue de code et registre de paquets réunis en un seul binaire Go. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Gitea on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Gitea. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_GKE) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Accéder à la forge, vous connecter en tant qu'administrateur et vérifier l'état de santé.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets ainsi que le stockage basé sur NFS.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Cloud Filestore (NFS), Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont compris dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'échelle ne s'accompagnent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gitea (GKE)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Gitea_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`SECRET_KEY` et `INTERNAL_TOKEN` générés automatiquement, ainsi que le mot de passe de la base de données), un dossier réseau partagé (NFS) monté sur `/mnt/nfs` pour les dépôts, les objets Git LFS et les pièces jointes (aucun bucket GCS n'est créé pour ce module), construit l'image personnalisée légère par-dessus `gitea/gitea` via Cloud Build, et exécute un job unique d'initialisation de base de données PostgreSQL. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL et de Filestore représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep gitea | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusqu'à ce qu'il soit prêt, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Les sondes de démarrage et de vivacité ciblent toutes deux `GET /api/healthz`, que Gitea sert sans authentification avec le code HTTP 200 une fois son démarrage terminé :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthz"
   ```

3. Ouvrez `$URL` dans un navigateur. L'assistant d'installation Web du premier lancement est ignoré (`INSTALL_LOCK=true` : les paramètres sont des variables d'environnement). Connectez-vous en tant que `siteadmin` avec le mot de passe généré :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~gitea.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Modifiez le mot de passe dans les paramètres utilisateur. L'inscription est désactivée, empêchant des inconnus de créer un compte ; vous ajoutez des utilisateurs sous **Site Administration → Accounts**. Pour autoriser tout le monde à s'inscrire, définissez `registration = "open"`.

4. Laissez `public_url` vide pour utiliser l'adresse du site ; Gitea générera alors des URL de clonage correctes. Si vous utilisez votre propre domaine, définissez `public_domain` et `public_url` avec celui-ci.

5. Créez un dépôt de test dans l'interface utilisateur et clonez-le via **HTTPS** — seul le port HTTP est connecté au Service Kubernetes ; l'adresse `sshd` propre à l'image n'est pas exposée, de sorte que les URL de clonage SSH ne sont pas joignables :

   ```bash
   git clone "$URL/<your-user>/<test-repo>.git"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et demandes de volume persistant (PVC) :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Les valeurs par défaut sont min `0` / max `3`. Étant donné que les données des dépôts résident sur un stockage NFS partagé plutôt que sur un stockage propre à chaque pod, l'exécution de plusieurs réplicas est généralement sans danger pour les requêtes HTTP sans état (stateless), mais le verrouillage propre à Git et les éventuels background jobs en cours ne sont pas explicitement coordonnés entre les réplicas par ce module — maintenez `max_instance_count` à une valeur prudente tant que cela n'a pas été vérifié. L'affinité de session (`ClientIP`) est activée par défaut pour maintenir le routage d'un client vers le même pod.

3. **Mettre à jour la version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; Cloud Build reconstruit l'image et un nouveau déploiement remplace les pods. **Attendez-vous à une brève interruption pendant le déploiement, et non à un blocage :** comme cette application utilise NFS, la stratégie de déploiement (rollout strategy) est `Recreate` plutôt que la valeur par défaut `RollingUpdate` — le socle (foundation) termine délibérément le pod existant avant de démarrer son remplacement au lieu de faire tourner les deux simultanément sur le même volume NFS et la même base de données Cloud SQL (un pod de surcapacité sous `RollingUpdate` ne deviendrait jamais Ready, bloquant indéfiniment le déploiement). Une courte interruption de disponibilité lors d'une mise à jour est donc un comportement attendu et sûr ; suivez sa fin avec :

   ```bash
   kubectl rollout status deploy/<service-name> -n "$NS"
   ```

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~gitea"
   kubectl get jobs -n "$NS"          # db-init and any scheduled backup jobs
   gcloud filestore instances list --project="$PROJECT"
   kubectl exec -n "$NS" deploy/<service-name> -- df -h /mnt/nfs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. giteademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gitea" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gitea" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journalisation et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes, ainsi que les tableaux de bord Cloud SQL et Filestore pour la base de données et le partage NFS. Le module peut provisionner un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Gitea.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de démarrage et de vivacité ciblent toutes deux `/api/healthz` ; un échec de connexion à PostgreSQL empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`lookup $(DB_HOST): no such host` ou variables de base de données non résolues dans les journaux :** l'image officielle en amont (upstream) a été déployée à la place de la construction personnalisée. `container_image_source` doit être `custom` — le point d'entrée de la plateforme qui compose `GITEA__database__*` à partir de `DB_HOST`/`DB_IP` injectés n'existe que dans la construction personnalisée.
- **Erreurs de connexion à la base de données :** vérifiez que l'instance Cloud SQL (PostgreSQL 15) est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que le job `db-init` s'est terminé. `database_type` doit rester sur une valeur Postgres — la valeur par défaut `db-init.sh` intégrée est codée en dur sur `psql`, de sorte qu'une valeur MySQL passe la validation mais laisse la base de données non initialisée.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Mise à jour / déploiement bloqué :** vérifiez que la stratégie de déploiement est `Recreate` (attendu pour cette application basée sur NFS) et que le pod précédent s'est réellement arrêté avant de supposer un réel blocage :
  ```bash
  kubectl get deploy -n "$NS" -o jsonpath='{.spec.strategy.type}'
  kubectl get pods -n "$NS" -w
  ```
  Un véritable blocage (pod bloqué à l'état `Terminating` au-delà de sa période de grâce, ou nouveau pod bloqué en `Pending`/`Init`) indique une cause différente — vérifiez la santé du montage NFS et le placement des nœuds, et non le mécanisme de mise à jour lui-même.
- **URL de clonage cassées / redirections vers `localhost` :** un paramètre `public_url` vide indique l'adresse du site. Si vous utilisez votre propre domaine, définissez `public_domain` et `public_url` avec celui-ci via **Update**.
- **Échec du clonage SSH :** attendu — seul le port HTTP est connecté au Service Kubernetes. Utilisez des remotes HTTPS avec un jeton d'accès Gitea.
- **Montage NFS / dépôts manquants :** vérifiez `enable_nfs = true`, que l'instance Filestore est disponible, et que la PVC du pod est `Bound` :
  ```bash
  kubectl get pvc -n "$NS"
  kubectl exec -n "$NS" deploy/<service-name> -- df -h /mnt/nfs
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** vérifiez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment la règle critique de ne jamais modifier `SECRET_KEY` ou `INTERNAL_TOKEN` après le premier démarrage).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données Cloud SQL, les secrets Secret Manager et les données de dépôt hébergées sur Filestore (NFS). Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), NFS (Filestore), les secrets, construit l'image et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; session ouverte en tant qu'administrateur |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version (déploiement Recreate — brève interruption, pas un blocage), gestion des secrets/NFS, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'init, de déploiement, d'URL de clonage, de NFS et de récupération d'image |
| 6 — Supprimer | Automated | Delete (corbeille) supprime toutes les ressources du module |
