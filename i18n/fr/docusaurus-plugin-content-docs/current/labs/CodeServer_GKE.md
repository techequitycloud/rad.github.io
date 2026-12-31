---
title: "code-server sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer code-server sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/CodeServer_GKE.md @ ce7fdd13 sha256:2203297d2b92 -->

# code-server sur GKE Autopilot — Guide de lab {#code-server-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

code-server est la version open source de Visual Studio Code par Coder, qui s'exécute sur un serveur distant et est accessible entièrement via le navigateur — un IDE complet avec la marketplace d'extensions, un terminal intégré et un espace de travail persistant. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **code-server sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit code-server. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, découvrir l'espace de noms (namespace) et confirmer que le pod est en cours d'exécution.
- Accéder à l'éditeur, récupérer le mot de passe généré depuis Secret Manager et vérifier le service.
- Effectuer des opérations de jour 2 (day-2) — inspecter la charge de travail, choisir entre le stockage d'espace de travail GCS FUSE et bloc PVC, et mettre à jour la version.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris l'interaction entre le chemin de la sonde (probe path) et le mot de passe.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de dimensionnement et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **code-server (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/CodeServer_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme construit une image de wrapper légère par-dessus `codercom/code-server` (mise en miroir dans Artifact Registry via Cloud Build) et planifie un pod unique sur le cluster GKE Autopilot (port 8080, 1 vCPU / 1 Go par défaut). Par défaut, l'espace de travail est un **StatefulSet avec un PVC bloc** monté à `/home/coder` (`stateful_pvc_enabled = true`) ; conservez-le, car l'installation d'une extension échoue sur l'alternative GCS FUSE. Un `PASSWORD` d'éditeur aléatoire est généré et stocké dans Secret Manager. Il n'y a **ni instance Cloud SQL ni Redis** — code-server n'a pas de base de données. Les premiers déploiements prennent généralement **10 à 20 minutes** (le build de l'image et la planification du pod dominent ; il n'y a pas de base de données à attendre).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep codeserver | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que le pod est Ready et vérifiez le type de Service — **le site est public par défaut**, via une Gateway avec HTTPS sur `<reserved-ip>.nip.io` ; le Service sous-jacent est `ClusterIP` :

   ```bash
   kubectl get pods,svc -n "$NS"
   kubectl get svc -n "$NS" -o jsonpath='{.items[0].spec.type}'; echo
   ```

   **Conservez `enable_password = true`** sur un site public : l'éditeur inclut un terminal. Pour un site interne, définissez `enable_custom_domain = false` et `service_type = "ClusterIP"` via **Update** sur la page des détails du déploiement, et utilisez `kubectl port-forward`.

2. **Vérifiez le chemin de la sonde de santé par rapport au paramètre de mot de passe avant de supposer qu'une boucle de redémarrage est due à autre chose.** Les sondes de démarrage/vivacité (startup/liveness) de la variante GKE utilisent par défaut `/health`, mais avec `enable_password = true` (la valeur par défaut du module), `/health` renvoie **401** et la sonde ne réussit jamais — le pod tourne en boucle de redémarrage alors même que l'application démarre correctement. Inspectez la disponibilité (readiness) et, si vous observez ce comportement, remplacez `startup_probe`/`liveness_probe` `path` par l'URL non authentifiée `/healthz` via **Update** :

   ```bash
   kubectl get pods -n "$NS" -o wide
   kubectl describe pod -n "$NS" <pod>       # look for probe-failure events (401/Unauthorized)
   ```

3. Pour une vérification rapide sans attendre l'ingress externe, faites un transfert de port (port-forward) directement vers le pod :

   ```bash
   kubectl port-forward -n "$NS" svc/"$(kubectl get svc -n "$NS" -o jsonpath='{.items[0].metadata.name}')" 8080:8080
   curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthz   # expect 200
   ```

4. Récupérez le mot de passe d'éditeur généré depuis Secret Manager (affiché comme sortie `codeserver_password_secret_id`), puis ouvrez l'éditeur dans un navigateur (via le tunnel de transfert de port, l'IP externe du LoadBalancer ou le domaine personnalisé) et connectez-vous :

   ```bash
   PW_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~codeserver AND name~password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

5. Vérifiez la persistance : créez un fichier ou installez une extension dans l'éditeur, puis confirmez qu'il atterrit dans le stockage de l'espace de travail — tout ce qui se trouve sous `/home/coder` (paramètres, raccourcis clavier, extensions, projets ouverts) se trouve sur le PVC bloc, sauf si vous avez désactivé cette option :

   ```bash
   # Block PVC (stateful_pvc_enabled = true, the default):
   kubectl get pvc -n "$NS"
   # Bucket (only with stateful_pvc_enabled = false):
   gcloud storage buckets list --project="$PROJECT" --filter="name~codeserver"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — un StatefulSet par défaut, ou un Deployment lorsque `stateful_pvc_enabled = false` :

   ```bash
   kubectl get deploy,statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"     # or: kubectl describe deploy -n "$NS"
   ```

2. **Ne procédez pas à un passage à l'échelle horizontale (scale out).** Le module épingle délibérément `min_instance_count = max_instance_count = 1` : les sessions de l'éditeur sont conservées en mémoire et le volume de l'espace de travail a un écrivain unique — un deuxième réplica fragmenterait les sessions et risquerait des écritures concurrentes sur `/home/coder`. Les modifications de ressources (`cpu_limit`, `memory_limit` pour les serveurs de langage lourds) s'effectuent via **Update** sur la page des détails du déploiement, et non par un `kubectl edit` manuel (une modification manuelle serait annulée lors du apply suivant).

3. **Conservez l'espace de travail par défaut sur PVC bloc.** `stateful_pvc_enabled = true` (la valeur par défaut) monte un PVC bloc par pod (`standard-rwo`, `20Gi` par défaut) — requis, car code-server installe des extensions en renommant un répertoire, ce que GCS FUSE ne peut pas faire —, sélectionne automatiquement `StatefulSet` et définit `stateful_fs_group = 3000` de sorte que le volume dispose des permissions d'écriture pour le groupe par le processus code-server (UID 1000 / GID 2000). Le changement de mode est une modification d'infrastructure à sens unique — prévoyez une copie de données si vous devez migrer un espace de travail existant entre les deux.

4. **Mettez à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et une mise à jour propagée (rolling update) remplace le pod. Il n'y a pas de migrations — code-server n'a pas de schéma. `latest` épingle `4.151.0` au moment du build ; épinglez une version spécifique en production.

5. **Gérez les secrets et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~codeserver"
   kubectl get jobs -n "$NS"          # no init/migration job; the last runs of the scheduled backup (…-files-export) appear here
   ```

6. **Il n'y a pas de session de base de données à ouvrir.** `database_type = "NONE"` — pas d'instance Cloud SQL, pas de job db-init, pas de mot de passe de base de données. Le seul état durable est le compartiment (bucket) ou le PVC de l'espace de travail.

7. **Sauvegardez l'espace de travail :**

   ```bash
   # GCS FUSE mode:
   WORKSPACE_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~codeserver" --format="value(name)" --limit=1)
   gcloud storage cp -r "gs://$WORKSPACE_BUCKET" "gs://<your-backup-bucket>/codeserver-$(date +%F)"

   # Block PVC mode — copy out of the running pod:
   kubectl cp "$NS"/"$(kubectl get pod -n "$NS" -o jsonpath='{.items[0].metadata.name}')":/home/coder ./codeserver-backup-$(date +%F)
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   (Utilisez `statefulset/<name>` au lieu de `deploy/<name>` lorsque `stateful_pvc_enabled =
   true`.) Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods (les serveurs de langage et les extensions sont les principaux consommateurs de mémoire) ainsi que le nombre de redémarrages. Le **test de disponibilité** (uptime check) du module est désactivé par défaut (`uptime_check_config.enabled = false`) et nécessite un point de terminaison accessible publiquement, ce que la Gateway par défaut fournit.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de code-server.

- **Pod non Ready / CrashLoopBackOff avec un échec de sonde :** vérifiez si `enable_password = true` alors que le chemin de la sonde est toujours la valeur par défaut `/health` — `/health` renvoie 401 avec un mot de passe et le pod ne devient jamais Ready bien que l'application ait démarré correctement. Remplacez le chemin de la sonde `path` par `/healthz` (Tâche 2, étape 2).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows probe/scheduling/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Éditeur inaccessible depuis votre machine :** le certificat de la Gateway peut prendre jusqu'à une heure après le premier déploiement. Avec `enable_custom_domain = false` et `ClusterIP`, seul `kubectl port-forward` y accède (Tâche 2, étape 1).
- **PVC bloqué à l'état Pending (mode PVC bloc) :** vérifiez si le quota `SSD_TOTAL_GB` est épuisé — la classe de stockage (StorageClass) par défaut `standard-rwo` utilise des SSD. Si le quota est restreint, envisagez `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) comme remplacement.
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS" <pvc-name>     # Events show the quota/provisioning error
  ```
- **Erreurs de permission sur l'espace de travail avec un PVC bloc :** confirmez que `stateful_fs_group` n'est pas à zéro (valeur par défaut `3000`) — une valeur `0` laisse `fsGroup` non défini et le PVC peut appartenir à root, bloquant les écritures depuis l'UID 1000 de code-server.
- **Connexion rejetée :** relisez le secret `PASSWORD` (Tâche 2, étape 4) — la valeur est injectée via SecretSync comme variable d'environnement `PASSWORD` du conteneur ; une nouvelle version de secret ne prend effet qu'au prochain redémarrage du pod.
- **État de l'espace de travail manquant / extensions perdues :** confirmez que le montage du compartiment GCS FUSE ou le PVC est réellement lié, et que vous vérifiez le mode de stockage qui est effectivement actif (`stateful_pvc_enabled` à true ou false).
- **Échec du build de l'image :** consultez l'historique de Cloud Build pour le journal du build en échec ; l'image est un wrapper léger par-dessus `codercom/code-server` mis en miroir dans Artifact Registry.
- **Erreurs de récupération d'image (image pull) sur le nœud :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Pièges de configuration* du Guide de configuration pour connaître les spécificités liées à certains paramètres (notamment la règle critique de conserver `enable_password = true` pour tout déploiement exposé publiquement, et de ne jamais supprimer le compartiment ou le PVC de l'espace de travail).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, le secret Secret Manager `PASSWORD`, le stockage de l'espace de travail (le compartiment GCS, ou le PVC bloc et son Persistent Disk sous-jacent) ainsi que les images Artifact Registry. Copiez d'abord votre espace de travail si vous souhaitez conserver votre travail. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module construit l'image et provisionne le pod GKE, le stockage de l'espace de travail (GCS FUSE ou PVC bloc) et le secret `PASSWORD` (pas de BD, pas de Redis) |
| 2 — Accéder et vérifier | Manual | Trouver l'adresse publique et comprendre l'interaction entre le chemin de la sonde et le mot de passe ; récupérer le mot de passe et se connecter ; vérifier la persistance de l'espace de travail |
| 3 — Exploiter | Manual | Inspecter la charge de travail, conserver un dimensionnement à instance unique, choisir entre GCS FUSE et PVC bloc, mettre à jour la version, sauvegarder l'espace de travail |
| 4 — Observer | Manual | Interroger Cloud Logging ; examiner les métriques de Cloud Monitoring ; comprendre quand le test de disponibilité existe |
| 5 — Dépanner | Manual | Diagnostiquer les problèmes de chemin de sonde, d'ingress, de quota de PVC, de permissions, de mot de passe, d'espace de travail et de build/pull |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module, y compris le stockage de l'espace de travail |
