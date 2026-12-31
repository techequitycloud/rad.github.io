---
title: "Uptime Kuma on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Uptime Kuma sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---
<!-- translated-from: docs/labs/UptimeKuma_GKE.md @ ce7fdd13 sha256:c234865c93e6 -->

# Uptime Kuma sur GKE Autopilot — Guide de lab {#uptime-kuma-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45 à 90 minutes

Uptime Kuma est un outil de surveillance de disponibilité auto-hébergé pour les sites Web, les API, les ports TCP et les enregistrements DNS, doté de pages de statut et de plus de 90 canaux de notification. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Uptime Kuma sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Uptime Kuma. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, trouver la charge de travail Uptime Kuma et vérifier qu'elle est saine.
- Expliquer pourquoi ce module ne possède aucune instance Cloud SQL et pourquoi tout l'état persistant réside sur un unique partage Filestore (NFS).
- Effectuer des opérations de jour 2 (day-2) — inspecter la charge de travail, comprendre pourquoi elle doit rester sur un réplica unique, mettre à jour la version et vérifier les données stockées sur NFS.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris la correction du mode journal SQLite sur NFS fournie par défaut avec ce module.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, la mise en réseau Filestore/NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les entrées de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **UptimeKuma (GKE)** dans la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/UptimeKuma_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme planifie la charge de travail sur le cluster GKE Autopilot, ne provisionne aucune instance Cloud SQL (`database_type = "NONE"`), crée un secret Secret Manager (le premier mot de passe administrateur) et n'exécute aucun job d'initialisation de base de données — Uptime Kuma stocke tout dans une base de données SQLite embarquée qu'il crée lui-même au premier démarrage. La plateforme monte un partage Filestore (NFS) sur le chemin de conteneur fixe `/app/data`. Comme `container_image_source = "custom"` (valeur par défaut), une étape Cloud Build commence par construire une image légère `FROM louislam/uptime-kuma` qui corrige le SQLite en dur `journal_mode` en remplaçant `WAL` par `DELETE` — le verrouillage en mémoire partagée du WAL n'est pas sûr sur le volume `/app/data` adossé à NFS que cette application utilise (voir la tâche 3.5), puis l'image construite est mise en miroir dans Artifact Registry (`enable_image_mirroring = true`). Comme il n'y a pas de base de données à provisionner, ce déploiement est dominé par l'étape Cloud Build, la planification des nœuds Autopilot et le montage NFS plutôt que par la création de Cloud SQL — attendez-vous à ce qu'il se termine sensiblement plus vite que les modules GKE adossés à une base de données, mais pas aussi vite qu'un module à image réellement pré-construite.

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep uptimekuma | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain. La sonde de démarrage (startup probe) et la sonde de vivacité (liveness probe) consistent toutes deux en un simple HTTP `GET /` sur le port `3001` — le port natif d'Uptime Kuma :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

   La sonde de démarrage est délibérément généreuse (délai initial de 30 s, période de 10 s, seuil d'échec de 30 — soit jusqu'à plusieurs minutes), ce qui couvre la création du schéma SQLite au premier démarrage sur un volume NFS vierge.

3. Lisez le mot de passe administrateur. À son démarrage, avant que le site ne soit public, le conteneur crée l'utilisateur `admin` avec un mot de passe généré. Les **Sorties** (Outputs) du déploiement indiquent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Vous pourrez ensuite le modifier dans Uptime Kuma.

4. Ajoutez un premier moniteur (par exemple, une vérification HTTPS sur un site vous appartenant) et vérifiez qu'il passe au vert.

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et PVC adossé à NFS :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Ne procédez pas à une mise à l'échelle au-delà d'un seul réplica.** `min_instance_count` et `max_instance_count` ont tous deux `1` comme valeur par défaut et doivent le rester — la base de données SQLite embarquée d'Uptime Kuma ne prend en charge qu'un seul écrivain, et chaque pod partagerait sinon le même fichier de base de données monté sur NFS. Contrairement aux modules qui effectuent une mise à l'échelle via une file d'attente adossée à Redis, il n'existe aucune méthode prise en charge pour exécuter plusieurs réplicas d'Uptime Kuma sur le même volume de données.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update**. Ce module étant adossé à NFS, le module socle (Foundation) définit la stratégie de mise à jour du Déploiement sur `Recreate` plutôt que sur la valeur par défaut `RollingUpdate` — le pod en cours d'exécution est entièrement arrêté avant que le remplaçant ne démarre, plutôt que de créer un deuxième pod en surcapacité (surge) qui écrirait simultanément dans le même fichier SQLite. Attendez-vous à une brève coupure de la surveillance pendant la mise à jour, et non à un remplacement progressif (rolling update) transparent.

4. **Secrets et jobs d'initialisation** — le module crée un secret, correspondant au premier mot de passe administrateur, et aucun job d'initialisation :

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~uptimekuma"   # the first administrator password
   kubectl get jobs -n "$NS"                                             # expect none by default
   ```

5. **Vérifiez que l'état persistant réside sur Filestore (NFS) et non sur un disque éphémère**, puis effectuez-en une sauvegarde :

   ```bash
   gcloud filestore instances list --project="$PROJECT"
   kubectl exec -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" -- ls -la /app/data
   ```

   Exportez une sauvegarde depuis l'interface d'Uptime Kuma (Paramètres (Settings) → Sauvegarde (Backup)) périodiquement, en plus de toute politique de capture instantanée (snapshot) Filestore.

   **SQLite sur NFS — corrigé par le build personnalisé du module.** Uptime Kuma définit inconditionnellement `PRAGMA journal_mode = WAL` à chaque démarrage (codé en dur dans `server/database.js`, non configurable via une variable d'environnement). Le mode WAL repose sur un verrouillage de plage d'octets en mémoire partagée entre le fichier de base de données et son fichier auxiliaire `-wal`, ce que NFS ne prend pas en charge de manière fiable — cette association produisait auparavant des erreurs `SQLITE_CORRUPT` observées **même lorsque le montage Filestore/NFS lui-même était correctement configuré**. Ce module applique désormais par défaut `container_image_source = "custom"` (voir la tâche 1.2), ce qui construit une image légère `FROM louislam/uptime-kuma` modifiant le code source de la directive PRAGMA pour passer en mode `DELETE` — DELETE nécessite uniquement un verrouillage standard de fichier entier, que NFS gère correctement. Ne remplacez pas `container_image_source` par `"prebuilt"` : cela ignorerait le patch et réexposerait le risque de corruption WAL/NFS. L'étape d'export/sauvegarde de l'interface ci-dessus reste une bonne pratique pour la reprise après sinistre, mais ne compense plus un risque de corruption connu en fonctionnement normal.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux : `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods ainsi que le nombre de redémarrages (un pod qui redémarre constitue le signal le plus rapide indiquant des lacunes dans la couverture de surveillance). Le module peut éventuellement provisionner un **test de disponibilité** (uptime check) Cloud Monitoring ciblant le propre point de terminaison `GET /` d'Uptime Kuma (`uptime_check_config.enabled = false` par défaut) — un signal de l'extérieur vers l'intérieur garantissant que votre propre système de surveillance est opérationnel. Ceci est distinct des moniteurs que vous configurez au sein de l'interface d'Uptime Kuma.

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas selon les versions d'Uptime Kuma.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité est un HTTP `GET /` sur le port `3001` ; une charge de travail qui n'ouvre jamais ce port échouera à l'état Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Pod en attente (Pending) / Montage NFS impossible :** confirmez que l'instance Filestore est `READY` et que le PVC est `Bound` avant de supposer qu'il s'agit d'un bug applicatif :
  ```bash
  gcloud filestore instances list --project="$PROJECT"
  kubectl get pvc -n "$NS"
  kubectl describe pod -n "$NS" <pod>          # look for mount errors in Events
  ```
- **"database is corrupted" / SQLITE_CORRUPT dans les journaux :** consultez la remarque de la tâche 3.5 ci-dessus. Le build personnalisé de ce module modifie déjà le mode journal de SQLite de `WAL` à `DELETE`, commencez donc par confirmer que `container_image_source = "custom"` a bien été appliqué — vérifiez `gcloud builds list --project="$PROJECT"` pour le build et `kubectl exec -n "$NS" deploy/<name> -- grep journal_mode
  /app/server/database.js` pour confirmer que l'image déployée possède `DELETE` et non `WAL`. S'il indique `"prebuilt"` dans `deploy.tfvars` ou si le grep affiche toujours `WAL`, c'est la cause racine — corrigez `container_image_source` et redéployez. Si le correctif est confirmé appliqué et que la corruption se produit toujours, restaurez à partir de la sauvegarde Uptime Kuma la plus récente, ou supprimez le fichier SQLite sous `/app/data` et laissez Uptime Kuma recréer son schéma au prochain démarrage (l'historique des moniteurs est perdu depuis la dernière sauvegarde).
- **Les moniteurs affichent des trous dans l'historique :** confirmez que le pod n'a pas redémarré (nombre de redémarrages `kubectl get pods -n "$NS"`) et qu'un seul réplica s'exécute — `max_instance_count` au-delà de `1` présente un risque de conflit de verrouillage sur le fichier SQLite partagé, ce qui peut se manifester par des trous ou des corruptions.
- **Aucune adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image / image obsolète :** ce module construit une image personnalisée via Cloud Build (`container_image_source = "custom"`, la valeur par défaut) et la pousse vers Artifact Registry — confirmez que le build a réussi (`gcloud builds list --project="$PROJECT"`), que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer. Si le build ne s'exécute jamais, vérifiez `deploy.tfvars` pour y trouver une substitution `container_image_source` vers `"prebuilt"` — cela ignore silencieusement le build et déploie l'image amont non modifiée (voir la tâche 3.5).
- **La mise à jour semble causer une interruption :** comportement attendu — consultez la remarque sur la stratégie `Recreate` à la tâche 3.3. Il s'agit d'un compromis délibéré pour éviter que deux pods n'écrivent dans le fichier SQLite en même temps, et non d'un déploiement bloqué.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres (y compris pourquoi `enable_nfs`, `nfs_mount_path` et `max_instance_count` sont marqués comme présentant un risque Critique/Élevé).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes, l'espace de noms, ainsi que le partage NFS Filestore (y compris la base de données SQLite avec tous les moniteurs et l'historique — exportez une sauvegarde au préalable si vous souhaitez les conserver). Il n'y a pas d'instance Cloud SQL, de secret Secret Manager ou de bucket GCS à nettoyer par défaut. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, la mise en réseau Filestore partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE avec un montage NFS Filestore à `/app/data` et construit/met en miroir une image personnalisée modifiée pour un SQLite sûr sur NFS — pas de Cloud SQL ni de job d'initialisation |
| 2 — Accès et vérification | Manual | Connexion au cluster ; la vérification de santé réussit ; connexion en tant que `admin` avec le mot de passe généré |
| 3 — Exploitation | Manual | Inspection de la charge de travail, maintien du nombre de réplicas à 1, mise à jour de la version (stratégie Recreate), vérification et sauvegarde de l'état SQLite adossé à NFS |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des redémarrages de pods et du processeur/mémoire ; surveillance optionnelle du moniteur |
| 5 — Dépannage | Manual | Diagnostic du pod, du montage NFS, de la corruption SQLite sur NFS, de la planification et des problèmes de récupération d'image |
| 6 — Suppression | Automated | La suppression (Delete / Corbeille) retire toutes les ressources du module |
