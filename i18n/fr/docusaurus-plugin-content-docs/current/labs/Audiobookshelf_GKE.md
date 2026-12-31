---
title: "Audiobookshelf sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Audiobookshelf sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Audiobookshelf_GKE.md @ ce7fdd13 sha256:8b697d5dace7 -->

# Audiobookshelf sur GKE Autopilot — Guide de lab {#audiobookshelf-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Audiobookshelf_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Audiobookshelf est un serveur d'audiolivres et de podcasts auto-hébergé doté d'une interface web, d'applications mobiles et d'une synchronisation de la progression d'écoute par utilisateur. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Audiobookshelf sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation au jour le jour, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Audiobookshelf. Pour la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Audiobookshelf_GKE) — ce lab ne reproduit délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspection, mise à l'échelle (dans la limite d'un écrivain unique), mise à jour et gestion du volume de stockage par blocs.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 (day-2) — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automatisé] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Audiobookshelf (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Configurez uniquement ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Audiobookshelf_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Par défaut, une passerelle (Gateway) publie le site en HTTPS (`enable_custom_domain = true`). Définissez `enable_custom_domain = false` et `service_type = "ClusterIP"` uniquement si vous souhaitez qu'il reste confiné au cluster. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît, puis cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**) ; cela ouvre la page d'état du déploiement affichant les logs en temps réel.

2. La plateforme provisionne la charge de travail dans le cluster GKE Autopilot sous forme de **StatefulSet** avec une réclamation de volume persistant (**Persistent Volume Claim**) à blocs par pod montée sur `/data`, construit une image de conteneur légère (wrapper) (`FROM ghcr.io/advplyr/audiobookshelf`) dans Artifact Registry et réserve une IP externe statique. Il n'y a **pas de base de données Cloud SQL, pas de Redis et pas de job d'initialisation** — Audiobookshelf initialise lui-même sa base de données SQLite au premier démarrage directement sur le volume persistant. En l'absence de base de données à provisionner, les premiers déploiements prennent environ **15 à 25 minutes** (le build de l'image Cloud Build et le provisionnement de la PVC en constituent la majeure partie).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep audiobookshelf | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manuel] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez le pod et la PVC du StatefulSet :

   ```bash
   kubectl get pods,svc,statefulset,pvc -n "$NS"
   SERVICE=$(kubectl get svc -n "$NS" -o jsonpath='{.items[?(@.metadata.labels.application=="audiobookshelf")].metadata.name}')
   echo "Service: $SERVICE"
   ```

2. Confirmez que le service est sain. Le chemin de santé d'Audiobookshelf est `/healthcheck`, un point de terminaison non authentifié renvoyant 200 (la sonde de vivacité tolère jusqu'à 10 échecs avec une période de 10 secondes après un délai initial de 15 secondes — soit environ 115 secondes de tolérance au premier démarrage) :

   ```bash
   kubectl exec -n "$NS" statefulset/"$SERVICE" -- wget -qO- http://localhost:80/healthcheck
   # or, without exec:
   kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80 &
   curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthcheck   # expect 200
   ```

3. Trouvez l'adresse publique :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le service si vous ne souhaitez pas attendre.

4. Ouvrez `$URL` (ou votre propre domaine) dans un navigateur. Le module a déjà créé l'administrateur (l'utilisateur **root**) `admin`, de sorte que personne d'autre ne peut s'emparer du serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) et connectez-vous :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~audiobookshelf AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Les jetons d'API (API tokens) pour les applications mobiles ou l'automatisation se génèrent ultérieurement dans l'interface web.

5. Modifiez le mot de passe généré dans l'interface web. Pour limiter l'accès à la page de connexion, placez IAP devant la passerelle (`enable_iap`).

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pod et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS" "$SERVICE"
   ```

2. **Mettre à l'échelle — ne le faites pas.** `min_instance_count` et `max_instance_count` sont tous deux épinglés à `1` par conception : Audiobookshelf dessert une bibliothèque SQLite partagée unique à partir d'un volume à blocs à écrivain unique, et un second pod écrivant sur la même PVC risque de corrompre la base de données et l'index des médias. Augmenter `max_instance_count` via **Update** est la seule façon de modifier cela, et ce n'est **pas pris en charge** par l'application.

3. **Mettre à jour la version de l'application** en modifiant le paramètre `application_version` via **Update** sur la page de détails du déploiement ; Cloud Build produit une nouvelle image (utilisant l'argument de build ARG spécifique à l'application `AUDIOBOOKSHELF_VERSION`) et la mise à jour par roulement (rolling update) du StatefulSet (`OrderedReady`) remplace le pod unique. Notez que `latest` résout vers une version épinglée (`2.39.0` au moment de la rédaction) — épinglez un tag explicite pour contrôler les mises à niveau de manière délibérée.

4. **Gérer le volume persistant et les jobs :**

   ```bash
   kubectl get pvc -n "$NS"
   kubectl describe pvc -n "$NS" -l app="$SERVICE"
   gcloud compute disks list --project="$PROJECT" --filter="name~audiobookshelf"
   kubectl get jobs -n "$NS"          # your own jobs, and the last runs of the scheduled backup ("$SERVICE"-files-export)
   gcloud secrets list --project="$PROJECT" --filter="name~audiobookshelf"   # the administrator's password
   ```

5. **Sauvegarder l'état** à la demande en copiant le volume monté (le module prend également en charge une sauvegarde planifiée via `backup_schedule`) :

   ```bash
   kubectl exec -n "$NS" statefulset/"$SERVICE" -- tar czf - -C /data . \
     > "audiobookshelf-data-$(date +%F).tar.gz"
   ```

---

## Tâche 4 — Observer : Logging et Monitoring [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de logs (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/"$SERVICE" --tail=50
   ```

   Filtre de l'explorateur de logs :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (les scans de bibliothèque provoquent les pics à surveiller), le nombre de redémarrages et l'utilisation des PVC. Le module peut provisionner un **test de disponibilité** (uptime check, désactivé par défaut, chemin `/healthcheck`) lorsque le point de terminaison est joignable publiquement — consultez Monitoring → Uptime checks et Alerting → Policies après l'avoir activé.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Audiobookshelf.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs. La sonde de démarrage cible `/healthcheck` ; un problème de montage avec la PVC ou un fichier SQLite corrompu empêchera le pod de passer à l'état Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pod bloqué `Pending` avec un événement lié à la PVC :** vérifiez l'épuisement du quota de la classe de stockage (storage-class) ou des SSD régionaux — les PVC à blocs GKE utilisent par défaut la StorageClass `standard-rwo` adossée aux SSD, qui consomme le quota (souvent restrictif) `SSD_TOTAL_GB`, et la mise à l'échelle d'une application stateful à zéro ne libère **pas** sa PVC.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # look for "Quota 'SSD_TOTAL_GB' exceeded"
  kubectl get pvc -n "$NS"
  ```
  Si vous rencontrez ce problème, redéployez (ou mettez à jour, lorsque cela est pris en charge) avec `-var stateful_pvc_storage_class=rad-hdd-rwo` (HDD `pd-standard`) — la charge de travail SQLite/médias d'Audiobookshelf n'a pas besoin de IOPS de SSD. Récupérer un quota SSD déjà consommé nécessite de supprimer la PVC, et pas seulement de mettre à l'échelle à zéro.
- **Absence de joignabilité externe :** confirmez que la passerelle possède une adresse et que son certificat est actif (un nouveau certificat peut prendre jusqu'à une heure) :
  ```bash
  kubectl get svc,gateway -n "$NS"
  kubectl describe managedcertificate -n "$NS"
  ```
- **Corruption de la base de données ou de l'index des médias :** presque toujours causée par plus d'un écrivain sur `/data`. Confirmez `max_instance_count = 1` et qu'aucun `kubectl scale` manuel n'a été appliqué (une mise à l'échelle manuelle est annulée lors du prochain apply, mais peut causer des dégâts entre-temps).
- **Erreurs de pull d'image :** confirmez que l'image existe dans Artifact Registry (Cloud Build encapsule `ghcr.io/advplyr/audiobookshelf` dans votre registre) et que le compte de service du nœud peut la récupérer :
  ```bash
  gcloud builds list --project="$PROJECT" --limit=5
  gcloud artifacts docker images list "$REGION-docker.pkg.dev/$PROJECT/<repo>/audiobookshelf" --project="$PROJECT"
  ```

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (y compris le choix de la Storageclass pour le quota SSD et la raison pour laquelle `max_instance_count` doit rester à `1`).

---

## Tâche 6 — Supprimer [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — le StatefulSet Kubernetes et l'espace de noms, la réclamation de volume persistant à blocs (et son Persistent Disk sous-jacent — la base de données SQLite et toutes les métadonnées de la bibliothèque), l'IP statique réservée et les images Artifact Registry. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre partagé) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie un StatefulSet à pod unique doté d'une PVC à blocs sur `/data`, construit l'image et réserve une IP statique — pas de base de données ; le seul secret est le mot de passe de l'administrateur |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; `/healthcheck` renvoie 200 ; connexion en tant que `admin` avec le mot de passe provenant de Secret Manager |
| 3 — Exploiter | Manuel | Inspection du StatefulSet/PVC, maintien des réplicas à 1 (SQLite à écrivain unique), mise à jour de la version, sauvegarde de `/data` |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de PVC/quota SSD, d'ingress et de pull d'image |
| 6 — Supprimer | Automatisé | La suppression (Trash) supprime toutes les ressources du module, y compris la PVC et le disque |
