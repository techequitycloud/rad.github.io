---
title: "Focalboard on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Focalboard sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Focalboard_GKE.md @ 2ea88681 sha256:81daac655187 -->

# Focalboard on GKE Autopilot — Guide de lab {#focalboard-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Focalboard est un outil open-source auto-hébergé de gestion de projet et de tableau Kanban
proposé par Mattermost — une alternative aux tableaux Trello/Asana/Notion offrant
plusieurs vues (kanban, tableau, galerie, calendrier) pour organiser les tâches à l'aide
de tableaux et de cartes. Ce lab vous guide à travers l'ensemble du cycle de vie
opérationnel du module **Focalboard on GKE Autopilot** sur Google Cloud : déploiement,
accès et vérification, exploitation quotidienne, observabilité, diagnostic des
problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google
Cloud**, et non sur les fonctionnalités du produit Focalboard. Pour obtenir la liste
complète des services provisionnés et de chaque paramètre de configuration (organisé
par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- La **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation de déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle de **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tout compte tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- L'**accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **Focalboard (GKE)** depuis la liste des **Modules de la plateforme** (**Platform Modules**) pour lancer la configuration, choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment ?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Focalboard_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Déployer le module** (**Deploy Module**), examinez le coût estimé dans la boîte de dialogue de **Confirmation de déploiement** (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)), ce qui ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot sous forme de **StatefulSet** (valeur par défaut du module — `stateful_pvc_enabled = true` résout automatiquement `workload_type`), dotant le pod unique d'un PVC de type bloc par pod `10Gi` pour les pièces jointes des tableaux. Elle provisionne également une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`FOCALBOARD_ADMIN_PASSWORD` et le mot de passe de la base de données), un dossier réseau partagé (NFS) (activé par défaut, bien qu'il ne corresponde pas au chemin utilisé par les pièces jointes de Focalboard — voir la tâche 5), un bucket Cloud Storage, compile l'image conteneur (un wrapper léger `FROM mattermost/focalboard`) et exécute un job unique d'initialisation de la base de données qui crée le rôle applicatif et la base de données. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep focalboard | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc,statefulset -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusqu'à ce qu'il soit prêt, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. Focalboard ne dispose pas d'API de santé dédiée — les sondes de démarrage, de vivacité et de disponibilité (readiness) ciblent toutes la racine de l'interface Web, qui ne renvoie 200 qu'une fois que le serveur Go a lié son port et terminé ses propres migrations de schéma sur Cloud SQL (via le proxy d'authentification Auth Proxy sur `127.0.0.1:5432`) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

3. Ouvrez `$URL` dans un navigateur. Focalboard s'exécute dans `authMode = native`. Le premier compte d'un nouveau site est créé avant que le site ne soit public : `siteadmin`, avec ce mot de passe.

   ```bash
   gcloud secrets versions access latest --secret=<admin-password-secret-name> --project="$PROJECT"
   ```

   Les tableaux partagés publics sont activés par défaut.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pods et PVC par pod :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Mettre à l'échelle avec précaution.** Modifier les paramètres d'instances min/max et cliquer sur **Mettre à jour** (**Update**) sur la page des détails du déploiement permet au module de s'approprier la spécification de la charge de travail (un `kubectl scale` manuel serait annulé lors du prochain apply) — mais contrairement aux applications dont l'état réside entièrement dans une base de données partagée, les **pièces jointes** des tableaux de Focalboard résident sur un PVC de type bloc par pod, et non sur un système de fichiers partagé. Augmenter `max_instance_count` au-delà de `1` répartit silencieusement les pièces jointes téléchargées sur des volumes isolés sans générer d'erreur ; conservez cette valeur à `1` à moins de réarchitecturer le stockage (par exemple, en déplaçant les pièces jointes vers un bucket partagé). L'affinité de session (`ClientIP`) est configurée par défaut pour maintenir les requêtes d'un client sur le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Mettre à jour** (**Update**) ; une nouvelle image est construite et une mise à jour par roulement (rolling update) remplace le pod. Focalboard applique ses propres migrations de schéma à chaque démarrage en tant qu'utilisateur de base de données de l'application, de sorte que la mise à niveau de la version applique automatiquement les modifications de schéma — il n'y a pas de job de migration séparé.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets,jobs -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~focalboard"
   kubectl get pvc -n "$NS"                # per-pod attachment PVC(s)
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. focalboarddemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^focalboard" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Le point d'entrée affiche l'hôte de base de données résolu, le nom, l'utilisateur et `sslmode` au démarrage (sur GKE, il s'agit toujours du cas de la boucle locale, en texte clair vers le proxy d'authentification) :

   ```bash
   kubectl logs -n "$NS" -l app=focalboard --tail=50
   ```

   Filtre de l'explorateur de journaux (Logs Explorer) :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. Le test de disponibilité du module (`uptime_check_config`) est **désactivé par défaut** ; activez-le et vérifiez qu'il passe au vert sous Surveillance → Tests de disponibilité (Monitoring → Uptime checks) si vous avez besoin d'une surveillance synthétique de la disponibilité.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Focalboard.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage cible `/` et autorise jusqu'à **~8,5 minutes** au premier démarrage (délai initial de 60 s, période de 15 s, 30 essais) ; un échec de connexion à PostgreSQL via le sidecar Auth Proxy empêchera le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données s'est matérialisé dans l'espace de noms via le pilote Secret Store CSI, et que le job `db-init` s'est terminé (il indique également au sidecar Auth Proxy de s'arrêter via `quitquitquit` pour que le pod du job se termine).
- **Le job `db-init` a échoué :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Le téléchargement des pièces jointes échoue ou "disparaît" entre les requêtes :** confirmez que vous consultez le bon volume. Focalboard écrit les pièces jointes sur le PVC de bloc monté sur `stateful_pvc_mount_path` (par défaut `/data`) — et **non** sur le point de montage Filestore (NFS) sur `nfs_mount_path` (`/opt/focalboard/storage`), qui est provisionné par défaut mais inutilisé par le chemin de stockage propre à Focalboard. Si vous avez dépassé un réplica, chaque pod possède son propre PVC isolé — une pièce jointe téléchargée via un pod est invisible sur un autre (voir la tâche 3).
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter les problèmes de ressources ou de provisionnement de PVC (y compris le quota SSD — le `stateful_pvc_storage_class = standard-rwo` par défaut sollicite le quota `SSD_TOTAL_GB` plus strict), et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* (*Configuration Pitfalls*) du Guide de configuration pour connaître les spécificités liées à certains paramètres (y compris la raison pour laquelle `database_type` est verrouillé sur PostgreSQL par une condition préalable au moment de la planification, et pourquoi `application_database_name`/`application_database_user` sont effectivement immuables après le premier déploiement).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Déploiements** (**Deployments**), ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Trash**) (**Supprimer** (**Delete**)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purger** (**Purge**) (depuis la même boîte de dialogue **Supprimer** (**Delete**)) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le StatefulSet Kubernetes et l'espace de noms (y compris son PVC par pod), la base de données Cloud SQL, l'instance Filestore (NFS), les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie le StatefulSet GKE (PVC par pod), Cloud SQL (PostgreSQL 15), Filestore, les secrets, le bucket de stockage et exécute l'initialisation de la base de données |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé (`/`) réussit ; connexion |
| 3 — Exploiter | Manual | Inspection de la charge de travail/du PVC, mise à l'échelle avec précaution (stockage par pod), mise à jour de la version, gestion des secrets/du stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de chemin de stockage, de planification et de récupération d'image |
| 6 — Supprimer | Automated | Supprimer (Corbeille) supprime toutes les ressources du module |
