---
title: "SnipeIT sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer SnipeIT sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/SnipeIT_GKE.md @ 2ea88681 sha256:89dc305faf80 -->

# SnipeIT sur GKE Autopilot — Guide de lab {#snipeit-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Snipe-IT est un système de gestion des stocks et des actifs informatiques gratuit et open-source permettant de suivre le matériel, les licences logicielles, les accessoires et les consommables, avec des fonctionnalités de sortie/entrée d'actifs, de journaux d'audit, d'amortissement et une API REST complète. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Snipe-IT sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observabilité, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Snipe-IT. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et vous connecter en tant qu'administrateur généré.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** (Obtenir le code de vérification), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Verify** (Vérifier)) et d'attribuer le rôle de **propriétaire** au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version dans les tâches de jour 2 — sont modifiés par la suite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Snipe-IT (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? — le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/SnipeIT_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** (Confirmer)), ce qui ouvre la page d'état du déploiement affichant les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot exécutant l'image officielle PHP/Apache `snipe/snipe-it` (sans build personnalisé), provisionne une base de données Cloud SQL pour MySQL 8.0 avec ses secrets Secret Manager (le secret Laravel `APP_KEY`, le mot de passe de l'administrateur et le mot de passe de la base de données), un dossier sur le serveur de fichiers NFS du projet monté sur `/var/lib/snipeit` pour les images d'actifs, signatures et codes-barres téléchargés, un bucket Cloud Storage `snipeit-uploads`, et exécute trois jobs d'initialisation ordonnés (`db-init`, `migrate`, puis `snipe-prepare`, qui crée le premier administrateur). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NAMESPACE=$(kubectl get ns -o name | grep snipeit | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NAMESPACE"
   kubectl get all -n "$NAMESPACE"
   ```

---

## Tâche 2 — Accès & vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse publique. Par défaut (`enable_custom_domain = true`), il s'agit d'une passerelle (Gateway) dotée d'une adresse HTTPS sur `nip.io` ; c'est également la sortie `service_url` du déploiement :

   ```bash
   kubectl get pods,svc,gateway -n "$NAMESPACE"
   GW_IP=$(kubectl get gateway -n "$NAMESPACE" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Confirmez que le service est sain. `/health` est la page de santé non authentifiée de Snipe-IT ; `/` répond par une redirection vers la page de connexion. Un nouveau certificat peut prendre jusqu'à une heure avant que le protocole HTTPS ne réponde :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

3. Connectez-vous. Le job `snipe-prepare` a déjà créé le premier administrateur, il n'y a donc pas d'assistant de configuration ni d'inscription ouverte. Le nom d'utilisateur est **`admin`** et son e-mail est `admin_email` (par défaut `admin@example.com`). Le mot de passe généré se trouve dans le secret `secret-<tenant><hash>-snipeit-admin-password` (sortie `admin_password_secret`) :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~snipeit-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous. Le secret ne contient que le premier mot de passe ; il ne prend pas en compte une modification effectuée ultérieurement dans Snipe-IT. Un site configuré plus tôt conserve son propre administrateur. Si une redirection mène au mauvais hôte, comparez `APP_URL` avec l'adresse que vous consultez : le conteneur met cette valeur à jour à chaque démarrage à partir de l'adresse propre du déploiement (`GKE_SERVICE_URL`).

---

## Tâche 3 — Exploitation & maintien en condition opérationnelle (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et réclamations de volumes persistants (PVC) :

   ```bash
   kubectl get deploy,pods,pvc -n "$NAMESPACE"
   kubectl describe deploy -n "$NAMESPACE"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre minimal/maximal d'instances et en cliquant sur **Update** (Mettre à l'heure/Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non une modification manuelle `kubectl scale` (une modification manuelle serait annulée lors du apply suivant). `min_instance_count` et `max_instance_count` ont tous deux pour valeur par défaut `1` ; une mise à l'échelle au-delà d'un seul réplica sans comportement vérifié de NFS partagé ou de pilote de session risque de provoquer des sessions partagées et des conflits de verrouillage. L'affinité de session (`ClientIP`) est activée par défaut afin que les requêtes d'un client atteignent le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est téléchargée et une mise à jour roulante (rolling update) remplace les pods. Définissez `application_version` sur un tag de version exact `snipe/snipe-it` (la valeur par défaut est `v8.8.7`) plutôt que sur un tag mobile tel que `v8-latest`.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NAMESPACE"
   gcloud secrets list --project="$PROJECT" --filter="name~snipeit"
   kubectl get jobs -n "$NAMESPACE"          # db-init, migrate and snipe-prepare
   ```

   Ne faites jamais pivoter (rotate) le secret `APP_KEY` après le premier démarrage — cela invaliderait toutes les sessions actives ainsi que toutes les données d'application que Snipe-IT a chiffrées avec l'ancienne clé.

5. **Ouvrir une session de base de données** à des fins d'inspection ou de maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. snipeitdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^snipeit" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^snipeit" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observabilité : Journaux & Surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NAMESPACE" deploy/"$(kubectl get deploy -n "$NAMESPACE" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. `uptime_check_config` est **désactivé par défaut** pour ce module — activez-le dans les paramètres du déploiement si vous souhaitez un test de disponibilité (uptime check) provisionné et une alerte en cas d'échec de test sous Monitoring → Uptime checks / Alerting → Policies.

---

## Tâche 5 — Dépannage & débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Snipe-IT.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité (liveness probe) est de type TCP sur le port du conteneur (délai initial de 30 s, fenêtre d'échec d'environ 5 minutes) pour permettre la configuration initiale de la base de données au premier démarrage ; la sonde de disponibilité (readiness) est de type HTTP `GET /health` (délai initial de 300 s) — un échec de connexion à MySQL empêchera le pod de passer à l'état Ready.
  ```bash
  kubectl describe pod -n "$NAMESPACE" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NAMESPACE" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`. Cette variante accède à Cloud SQL via le **sidecar Auth Proxy sur `127.0.0.1:3306`** (`enable_cloudsql_volume = true`) ; confirmez que le conteneur du sidecar s'exécute aux côtés du conteneur de l'application dans le pod.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod pour chaque job de la chaîne (`db-init` s'exécute en premier, puis `migrate`, et enfin `snipe-prepare`) :
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl logs -n "$NAMESPACE" job/<migrate-job-name>
  kubectl logs -n "$NAMESPACE" job/<snipe-prepare-job-name>
  ```
  Sans administrateur, le site ne démarre pas : le journal du pod indique alors que le site n'est pas encore configuré. Réparez le job et réexécutez **Update**.
- **Les redirections mènent au mauvais hôte :** il s'agit presque toujours d'une inéquation de `APP_URL` — confirmez que la variable `APP_URL` du conteneur correspond à l'hôte que vous consultez.
- **Les téléchargements / images d'actifs disparaissent après un redémarrage :** confirmez que `enable_nfs =
  true` et que le serveur de fichiers NFS est en cours d'exécution et accessible depuis le pod.
- **Pod en attente (Pending) / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NAMESPACE"`).
- **Erreurs de téléchargement d'image :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris la règle critique de ne jamais faire pivoter `APP_KEY` après le premier démarrage, et les gardes au moment du plan `upload_max_filesize ≤ post_max_size` / `min_instance_count ≤ max_instance_count`).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, l'instance Filestore (NFS), les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), NFS, les secrets, le bucket de stockage et exécute `db-init` → `migrate` → `snipe-prepare` |
| 2 — Accès & vérification | Manual | Connexion au cluster ; le test de santé réussit ; connexion en tant qu'administrateur généré |
| 3 — Exploitation | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observabilité | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépannage | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, d'adresse de connexion et de NFS/planification |
| 6 — Suppression | Automated | La suppression (Delete / Corbeille) supprime toutes les ressources du module |
