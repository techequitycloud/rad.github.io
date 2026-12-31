---
title: "Emby sur GKE Autopilot — Guide du lab"
description: "Lab pratique : déployez Emby sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Emby_GKE.md @ ce7fdd13 sha256:2111e07c1cfe -->

# Emby sur GKE Autopilot — Guide du lab {#emby-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Emby_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Emby est un serveur multimédia auto-hébergé permettant de diffuser vos propres films, séries, musiques et photos sur n'aucun appareil. La lecture de base est gratuite — aucune clé de licence ni compte emby.media n'est requis —, tandis qu'Emby Premiere (une formule payante distincte et optionnelle) restreint le transcodage matériel, les applications mobiles/TV complètes, les fonctionnalités DVR/TV en direct et la synchronisation hors ligne. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Emby sur GKE Autopilot** sur Google Cloud : déterminez le déploiement, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Emby. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Emby_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Vous connecter en tant qu'administrateur et ajouter une bibliothèque multimédia sur le PVC.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé pour vous par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 (day-2) — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à l'échelle et les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Emby (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id`, et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Emby_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot en tant que **StatefulSet** avec un **PersistentVolumeClaim** (PVC) de type block monté à `/config` (`stateful_pvc_enabled = true` résout automatiquement la charge de travail en un StatefulSet et définit `enable_gcs_storage_volume` à false). Le PVC contient la configuration d'Emby, les bases de données SQLite internes, les métadonnées, les plugins et le cache de transcodage. La plateforme build l'image de conteneur (`emby/embyserver`, épinglée à `4.10.0.15` lorsque `application_version = "latest"`). Emby ne nécessite **aucune base de données externe** — il utilise un stockage SQLite intégré sous `/config`, il n'y a donc pas d'instance Cloud SQL ni de job d'initialisation de base de données. Une passerelle (Gateway) publie le site en HTTPS. Les premiers déploiements prennent environ **8 à 15 minutes** (le build de l'image représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms avec des filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep emby | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution, que son PVC est lié et trouvez son adresse externe :

   ```bash
   kubectl get statefulset,pods,pvc,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

2. Confirmez que le service est actif. Contrairement à Jellyfin, Emby n'a **pas de point de terminaison de santé HTTP non authentifié confirmé et documenté** sur le port 8096 (`/health` renvoie une erreur 404 en direct) — les sondes de démarrage/de vivacité du module sont pour cette raison des vérifications TCP sur le port. Une preuve manuelle rapide que le serveur écoute et répond réellement :

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$URL/"   # expect 302 (redirect to /web)
   ```

3. Ouvrez `$URL` dans un navigateur. Emby sert son interface web à l'adresse `/web` (et à `/`). Vous voyez la page de connexion : l'administrateur `admin` existe déjà, et vous vous y connecterez lors de la tâche 3.

---

## Tâche 3 — Exemple guidé : se connecter et ajouter une bibliothèque multimédia [Manual] {#task-3--worked-example-sign-in-and-add-a-media-library-manual}

C'est le workflow fondamental d'Emby. Vous allez vous connecter, ajouter une bibliothèque multimédia hébergée sur le PVC persistant `/config` et confirmer que vous pouvez la parcourir.

1. **Se connecter.** Le module a déjà créé l'administrateur `admin`, de sorte que personne d'autre ne peut revendiquer le serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~emby AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Connectez-vous à `$URL` et changez le mot de passe dans vos paramètres utilisateur.

2. **Ajouter une bibliothèque multimédia.** Depuis l'interface web, allez dans le menu utilisateur → **Dashboard** → **Libraries** → **Add Media Library** :
   - **Content type** — choisissez ce que contient le dossier, par ex. **Movies**, **Shows**, **Music** ou **Photos**.
   - **Display name** — donnez un nom à la bibliothèque (par ex. `Movies`).
   - **Folders** — cliquez sur le bouton **+** et pointez Emby vers un chemin *situé sous le volume persistant*, par ex. `/config/media/movies`. Tout ce qui se trouve sous `/config` réside sur le PVC block et survit aux redémarrages de pods, aux replanifications et aux redéploiements ; un chemin situé en dehors de `/config` réside sur le disque éphémère du pod et est perdu lorsque le pod est recyclé. Créez le dossier et y déposez un fichier d'exemple au préalable s'il n'existe pas (voir la remarque ci-dessous concernant le transfert de médias sur le volume).
   - Acceptez les valeurs par défaut de téléchargement des métadonnées et cliquez sur **Ok**, puis de nouveau sur **Ok** pour enregistrer la bibliothèque.

3. **Analyser et récupérer les métadonnées.** Emby analyse automatiquement la nouvelle bibliothèque ; vous pouvez forcer une analyse depuis **Dashboard → Libraries → Scan All Libraries** (ou via le menu à trois points de la bibliothèque → **Scan Library**). Il met en correspondance chaque fichier avec des fournisseurs en ligne et télécharge les titres, les illustrations et les descriptions dans la langue de métadonnées que vous avez choisie.

4. **Parcourir et confirmer la lecture.** Retournez à l'écran d'accueil d'Emby — votre nouvelle bibliothèque apparaît avec son affiche. Ouvrez-la, sélectionnez un élément et appuyez sur **Play**. Pour une démonstration fluide, privilégiez les médias que le client peut **lire directement** (un codec/conteneur pris en charge nativement par le navigateur) : le transcodage à la volée est gourmand en CPU et il n'y a pas de GPU sur Autopilot, de sorte qu'un transcodage de fichier volumineux peut saccader à moins d'avoir dimensionné le CPU à la hausse. Le transcodage accéléré par matériel nécessite en outre Emby Premiere.

> **Transfert de médias sur le volume `/config` :** le PVC est un disque block monté uniquement à l'intérieur du pod, copiez donc les fichiers directement via le pod. Diffusez un fichier local directement dans le chemin de bibliothèque référencé ci-dessus :
> ```bash
> POD=$(kubectl get pods -n "$NS" -o jsonpath='{.items[0].metadata.name}')
> kubectl exec -n "$NS" "$POD" -- mkdir -p /config/media/movies
> kubectl cp ./my-movie.mp4 "$NS/$POD:/config/media/movies/my-movie.mp4"
> ```
> Le stockage block est parfaitement adapté à une bibliothèque multimédia réelle ainsi qu'au cache de transcodage. Pour une collection multimédia **volumineuse**, envisagez de lui associer un serveur **NFS** (`enable_nfs`) plutôt que d'agrandir le PVC block — le stockage NFS partagé est dimensionné pour les médias volumineux tandis que le PVC conserve le stockage SQLite et le cache, sensibles à la latence, en local.

---

## Tâche 4 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-4--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — StatefulSet, pod et PVC :

   ```bash
   kubectl get statefulset,pods,pvc -n "$NS"
   kubectl describe statefulset -n "$NS"
   ```

2. **Mise à l'échelle — conserver un réplica unique.** Emby est une application monoposte avec état : ses bases de données SQLite et son cache de transcodage résident sur un unique PVC `/config` et ne sont pas conçus pour des écritures concurrentes. Le module utilise par défaut un seul réplica (`min_instance_count = 1`, `max_instance_count = 1`) précisément pour cette raison — **conservez `max_instance_count = 1`**. Si la lecture nécessite plus de marge, augmentez la puissance *verticalement* (augmentez `cpu_limit` au-delà de la valeur par défaut `1000m` et `memory_limit` au-delà de `1Gi` pour le transcodage en direct), pas horizontalement. Appliquez les modifications en modifiant les paramètres et en cliquant sur **Update** — le module gère la spécification de la charge de travail, de sorte qu'un `kubectl scale` manuel serait annulé lors du prochain apply.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est buildée et le pod du StatefulSet est remplacé. Comme l'état réside sur le PVC `/config` (qui est conservé lors du remplacement du pod), le nouveau pod récupère vos bibliothèques et vos paramètres.

4. **Gérer les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~emby"
   kubectl get pvc -n "$NS"          # the /config block volume that holds all state
   ```

   L'état qui importe est le PVC `/config` — les bases de données SQLite ainsi que les métadonnées, les plugins et les paramètres utilisateur. Le mot de passe administrateur généré est le secret se terminant par `-emby-admin-password`. Si vous avez activé la clé d'API optionnelle (`enable_api_key = true`), sa valeur de 32 caractères est stockée dans Secret Manager sous le nom `secret-<prefix>-<app>-api-key` et injectée en tant que `EMBY_API_KEY` ; notez que les propres clés d'API de l'application Emby sont créées séparément dans **Dashboard → API Keys**.

---

## Tâche 5 — Observer : journalisation et surveillance [Manual] {#task-5--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" statefulset/"$(kubectl get statefulset -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du CPU et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Surveillez le CPU pendant la lecture — une saturation soutenue signifie généralement qu'un client déclenche un transcodage et que vous devez augmenter `cpu_limit` ou orienter les clients vers la lecture directe. Le module peut provisionner un **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 6 — Dépanner et déboguer [Manual] {#task-6--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus susceptibles d'être rencontrés. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Emby.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité est une vérification **TCP** sur le port 8096 — elle réussit dès que l'écouteur d'Emby se lie, de sorte qu'un pod échouant à cette sonde signifie presque toujours que le conteneur n'a jamais atteint ce point (problème de build/point d'entrée ou échec de montage du PVC), et non un problème de santé au niveau de l'application.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **PVC Pending / pod bloqué en planification :** confirmez que le PersistentVolumeClaim est lié et qu'Autopilot a pu provisionner le disque :
  ```bash
  kubectl get pvc -n "$NS"
  kubectl describe pvc -n "$NS" <pvc>
  ```
- **Bibliothèques ou paramètres disparus après un redéploiement :** confirmez que le chemin média que vous avez référencé se trouve sous `/config` (le point de montage du PVC). Un chemin situé en dehors de `/config` est éphémère et est perdu à chaque recyclage de pod.
- **Saccades ou expirations de délai lors de la lecture :** il s'agit presque toujours d'un transcodage sous une limite de 1 vCPU. Privilégiez les médias en lecture directe, ou augmentez `cpu_limit`/`memory_limit`. Le transcodage matériel nécessite Emby Premiere et n'est de toute façon pas disponible sur Autopilot.
- **Pod en attente / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de tirage d'image (image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment conserver `max_instance_count = 1` et dimensionner le CPU pour le transcodage).

---

## Tâche 7 — Supprimer [Automated] {#task-7--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le **PersistentVolumeClaim** `/config` (**y compris vos bases de données SQLite, vos métadonnées et tous les médias que vous y avez copiés**), les secrets Secret Manager et les images Artifact Registry. Si vous souhaitez conserver votre bibliothèque, copiez d'abord les médias hors du PVC (tâche 3). Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre, les comptes de service partagés) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie le StatefulSet avec un PVC block `/config` et build l'image (pas de base de données externe) |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; `/` renvoie une redirection 302 vers l'interface web à l'adresse de la passerelle |
| 3 — Exemple guidé | Manual | Connexion en tant qu'administrateur, ajout d'une bibliothèque multimédia sur le PVC `/config`, analyse et navigation |
| 4 — Exploiter | Manual | Inspection du StatefulSet/PVC, maintien d'un réplica unique, dimensionnement du CPU, mise à jour de la version, gestion des secrets/stockage |
| 5 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 6 — Dépanner | Manual | Diagnostic des problèmes de pod, de PVC, de persistance, de transcodage, de planification et de téléchargement d'image |
| 7 — Supprimer | Automated | La suppression (Trash) supprime toutes les ressources du module, y compris le PVC `/config` |
