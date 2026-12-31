---
title: "Komga sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Komga sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Komga_GKE.md @ ce7fdd13 sha256:f6114aff70aa -->

# Komga sur GKE Autopilot — Guide de lab {#komga-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Komga est un serveur de lecture de comics et de mangas rapide et auto-hébergé, doté d'une interface web de lecture, de flux OPDS, de collections, de listes de lecture et d'une recherche textuelle complète. Il est développé en Kotlin/Java (Spring Boot) avec une base de données SQLite intégrée. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Komga sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Komga. Pour obtenir la liste complète des services provisionnés et l'ensemble des paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_GKE). Ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et vous connecter en tant qu'administrateur créé par le module.
- Effectuer des opérations de jour 2 (day-2) : inspecter le StatefulSet et le PVC, effectuer une mise à jour et gérer le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend — Komga lui-même n'a pas besoin de Cloud SQL). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Komga (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Komga_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec des logs en temps réel.

2. La plateforme déploie Komga sous forme de **StatefulSet** (sélectionné automatiquement car `stateful_pvc_enabled = true`) dans le cluster GKE Autopilot avec un PVC bloc par pod monté sur `/config`, construit une image légère par-dessus l'image officielle `gotson/komga` avec Cloud Build, et l'expose via la Gateway API avec une adresse IP statique réservée. Il n'y a **pas de base de données à provisionner ni de job d'initialisation à attendre** — Komga gère sa propre base de données SQLite intégrée. Les premiers déploiements prennent généralement **8 à 12 minutes**, plus le temps de build de l'image.

3. Connectez-vous au cluster et découvrez l'espace de noms avec un filtre agnostique quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep komga | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get statefulset,pvc,pods,svc -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est en cours d'exécution et trouvez l'adresse externe :

   ```bash
   kubectl get pods,svc,gateway,httproute -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" \
     -o jsonpath='{.items[0].status.addresses[0].value}' 2>/dev/null)
   export SERVICE_URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "Service URL: $SERVICE_URL"
   ```

2. Confirmez que le service est sain. Komga expose un point de terminaison de santé public et non authentifié de Spring Boot Actuator qui renvoie `200 {"status":"UP"}` une fois que le serveur est opérationnel :

   ```bash
   kubectl port-forward -n "$NS" svc/<service-name> 25600:25600 &
   curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:25600/actuator/health   # expect 200
   ```

   Ou, une fois que la Gateway dispose d'une adresse, accédez-y directement :
   `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"`.

   Remarque : le chemin versionné `/api/v1/actuator/health` est un point de terminaison **différent, protégé par authentification**, et renvoie `401` — c'est le comportement attendu et il ne s'agit pas d'une anomalie.

3. Ouvrez l'URL du service dans un navigateur. Le module a déjà créé l'administrateur, de sorte que personne d'autre ne peut s'approprier le site. Lisez le mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`), connectez-vous avec l'e-mail issu de `admin_email` (par défaut `admin@example.com`) et modifiez le mot de passe dans Komga :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~komga AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

4. Ce module conserve uniquement le répertoire d'**état** (state) de Komga (`/config` — paramètres, base de données SQLite intégrée, index de recherche, cache de miniatures) sur le PVC. Il ne provisionne pas le contenu réel de la bibliothèque. Pour lire quoi que ce soit, ajoutez votre propre `gcs_volumes` (ou activez NFS) pointant vers vos fichiers de comics/mangas, puis connectez-vous et ajoutez ce chemin en tant que **library** (bibliothèque) dans l'interface de Komga et lancez un scan.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail et son stockage :**

   ```bash
   kubectl get statefulset,pvc,pods -n "$NS"
   kubectl describe statefulset -n "$NS"
   kubectl describe pvc -n "$NS"
   gcloud compute disks list --project="$PROJECT" --filter="name~komga"
   ```

2. **Ne dimensionnez pas au-delà d'un seul réplica.** `min_instance_count` et `max_instance_count` ont tous deux pour valeur par défaut `1`. Komga ne dispose d'aucune coordination de clustering ou de stockage partagé — exécuter plusieurs réplicas sur le même PVC n'est pas sûr et risque de corrompre l'index de la bibliothèque SQLite.

3. **Le stockage est un véritable PVC bloc par défaut** — `stateful_pvc_enabled = true`, `stateful_pvc_size = "20Gi"`, classe de stockage `standard-rwo` (sur SSD, consommant le quota `SSD_TOTAL_GB` du projet). Ce choix est délibéré : l'absence de véritable verrouillage de fichiers de gcsfuse corrompt les fichiers WAL de SQLite, le PVC bloc de GKE constitue donc le choix par défaut le plus sûr par rapport à [Komga_CloudRun](https://docs.radmodules.dev/docs/modules/Komga_CloudRun), qui ne propose pas d'option de PVC bloc et doit utiliser GCS Fuse. Si le quota SSD est restreint, envisagez `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) — les besoins en I/O de Komga ne nécessitent pas les IOPS d'un SSD.

4. **Mettez à jour la version de l'application** en modifiant le paramètre `application_version` dans la plateforme RAD et en l'appliquant via **Update** — Cloud Build reconstruit l'image sur le tag `gotson/komga` correspondant et le pod est remplacé.

5. **Inspectez le bucket de stockage (normalement non monté) :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~komga"
   ```

   `Komga_Common` crée toujours un bucket `storage`, mais avec la disposition par défaut en PVC bloc, il existe et **n'est pas monté** — il n'est monté sur `/config` via GCS Fuse que si vous définissez `stateful_pvc_enabled = false`.

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/<service-name> --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (surveillez de près la mémoire lors des grands scans de bibliothèque — l'index Lucene et le cache de miniatures sont conservés dans le tas JVM), le nombre de redémarrages et l'utilisation du disque du PVC. Un **test de disponibilité** (uptime check) optionnel ciblant `/actuator/health` peut être activé (`uptime_check_config`, désactivé par défaut pour ce module) ; s'il est activé, consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous risquez le plus de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Komga.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité (startup probe) cible `/actuator/health` avec un budget d'échec généreux (10 tentatives). Confirmez que la sonde n'a pas été accidentellement pointée vers le point de terminaison protégé par authentification `/api/v1/actuator/health` (renvoie toujours 401, indépendamment de la santé de l'application).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **PVC bloqué `Pending` :** vérifiez l'épuisement du quota `SSD_TOTAL_GB` (un problème courant sur les projets aux quotas restreints — la classe par défaut `standard-rwo` de Komga est basée sur SSD) ; basculez vers `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) si nécessaire.
- **Bibliothèque/données manquantes après un redéploiement :** confirmez que le PVC (et non le bucket `storage` non monté) a été préservé — le PVC représente l'intégralité de l'état durable de Komga dans la configuration par défaut, et il survit aux redémarrages de pods mais pas à la suppression du PVC.
- **Pod en attente / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quota, et confirmez que la Gateway / HTTPRoute dispose d'une adresse attribuée.
- **Scans de bibliothèque lents ou en échec :** vérifiez la présence d'erreurs de type OOM (Out Of Memory) dans les journaux ; augmentez `memory_limit` (et éventuellement `jvm_heap_max`) pour les bibliothèques très volumineuses.
- **Erreurs de tirage d'image (image pull) :** confirmez que l'image existe dans Artifact Registry (Cloud Build l'y construit, par-dessus `gotson/komga`) et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (notamment pourquoi `max_instance_count` doit rester à `1` et pourquoi `enable_redis` est désactivé de force pour ce module).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le PVC bloc contenant l'intégralité de l'état de Komga (base de données SQLite, index de recherche, paramètres) et le bucket Cloud Storage non monté. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, Artifact Registry) sont gérées séparément et ne sont pas supprimées ici. Étant donné que le PVC **constitue** l'index de la bibliothèque et la progression de la lecture, assurez-vous de disposer d'une sauvegarde ou d'un export important avant de procéder à la suppression.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie un StatefulSet avec un PVC bloc monté sur `/config` ; pas de base de données, pas de job d'initialisation |
| 2 — Accès et vérification | Manual | Connexion au cluster ; le test de santé réussit ; connexion avec le mot de passe de Secret Manager, puis ajout d'une bibliothèque |
| 3 — Exploitation | Manual | Inspection du StatefulSet/PVC, maintien des réplicas à 1, mise à jour de la version, gestion de la classe de stockage |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité optionnel |
| 5 — Dépannage | Manual | Diagnostic des problèmes de pod, de PVC/quota, de mémoire, de planification et de tirage d'image |
| 6 — Suppression | Automated | La suppression (corbeille) retire toutes les ressources du module, y compris le PVC contenant l'état complet de Komga |
