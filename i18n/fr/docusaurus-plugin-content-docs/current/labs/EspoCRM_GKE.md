---
title: "EspoCRM sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez EspoCRM sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/EspoCRM_GKE.md @ ce7fdd13 sha256:73c38aa42ee7 -->

# EspoCRM sur GKE Autopilot — Guide de lab {#espocrm-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/EspoCRM_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

EspoCRM est une plateforme de gestion de la relation client (CRM) open source, sous licence GPLv3,
développée en PHP et Apache. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du
module **EspoCRM sur GKE Autopilot** sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le, diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les
fonctionnalités du produit EspoCRM (contacts, prospects, opportunités, workflows). Pour la liste complète
des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/EspoCRM_GKE) — ce
lab ne duplique volontairement pas ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, découvrir l'espace de noms (namespace) et accéder à la charge de travail en cours d'exécution.
- Récupérer les identifiants administrateur générés automatiquement et vérifier que la charge de travail est saine et
  connectée à sa base de données.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets, le stockage NFS
  et la base de données.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL,
  le stockage NFS Filestore, Artifact Registry et les comptes de service partagés dont ce module
  dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme
  détecte automatiquement s'il existe déjà dans le projet cible et le provisionne
  avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **EspoCRM (GKE)** dans
   la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez
   les paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/EspoCRM_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement
   avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une
   base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager
   (`ESPOCRM_ADMIN_PASSWORD` et le mot de passe de la base de données), un bucket Cloud
   Storage `espocrm-data`, un volume NFS Filestore partagé monté sur `/var/www/html/data` pour
   les téléversements (uploads, `enable_nfs = true` par défaut), compile l'image conteneur et exécute un
   job d'initialisation de la base de données unique. Le pod accède à Cloud SQL via un
   sidecar Auth Proxy colocalisé sur l'interface de boucle locale (loopback, `enable_cloudsql_volume = true` par
   défaut). L'installateur EspoCRM en amont exécute ensuite sa propre étape d'installation/migration
   automatiquement au premier démarrage du pod. Les premiers déploiements prennent environ **20 à 35 minutes**
   (la création de Cloud SQL et de Filestore représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep espocrm | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. Jusque-là, `https` ne répond pas ; utilisez
   `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que la charge de travail sert sa page de connexion (l'endpoint de santé d'EspoCRM est l'écran
   de connexion non authentifié à `/`, `200` une fois l'étape d'installation/migration
   terminée) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # expect 200
   ```

   Lors d'un premier démarrage lent, les sondes de démarrage (startup, TCP, délai initial de 30 s) et de vivacité (liveness, `HTTP GET
   /`, délai initial de 300 s) correspondent à celles de la variante Cloud Run — les pods peuvent osciller
   brièvement pendant que l'étape d'installation/migration se termine ; patientez quelques minutes avant de
   lancer un dépannage.

3. Récupérez le mot de passe administrateur généré automatiquement depuis Secret Manager — l'installateur
   d'EspoCRM crée l'utilisateur `admin` avec ce mot de passe au premier démarrage :

   ```bash
   gcloud secrets versions access latest \
     --secret="secret-<resource_prefix>-espocrm-admin-password" --project="$PROJECT"
   ```

4. Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec le mot de passe
   récupéré. Modifiez immédiatement le mot de passe sous **Administration → Users** — la
   valeur générée automatiquement ne sert que pour le **premier** install ; la perdre par la suite nécessite une
   réinitialisation au niveau de la base de données.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et autoscaler horizontal :

   ```bash
   kubectl get deploy,pods,hpa -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres du nombre d'instances min/max et en cliquant sur **Update** sur la
   page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, et non une modification manuelle de `kubectl scale` (une modification manuelle serait
   annulée lors du prochain apply). `max_instance_count` a pour valeur par défaut `1` ; l'affinité de session
   (`ClientIP`) est activée par défaut pour conserver les requêtes d'un client sur le même
   pod une fois que vous dépassez un réplica. La charge de travail s'appuyant sur NFS, le
   socle utilise la stratégie de mise à jour `Recreate` afin que deux pods n'écrivent jamais sur le même
   volume NFS pendant un déploiement progressif (rollout).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme
   RAD et en l'appliquant via **Update** ; une nouvelle image est compilée et les pods sont
   recréés.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~espocrm"
   gcloud filestore instances list --project="$PROJECT"   # backs /var/www/html/data uploads
   kubectl get jobs -n "$NS"          # db-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. espocrmdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^espocrm" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Activer Redis (facultatif)** pour décharger le cache d'objets d'EspoCRM de MySQL : définissez
   `enable_redis = true` et appliquez via **Update** ; laissez `redis_host` vide pour réutiliser
   l'adresse IP du serveur NFS comme endpoint Redis.

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer). Le conteneur affiche ses valeurs résolues
   `ESPOCRM_DATABASE_*` et `ESPOCRM_SITE_URL` au démarrage du pod, ce qui est un moyen rapide de
   confirmer l'hôte de la base de données et l'URL du site en cours d'utilisation :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur (CPU) et
   de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner
   un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et
   Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics
au niveau de la plateforme qui ne changent pas selon les versions d'EspoCRM.

- **Pod Not Ready / oscillation au premier démarrage :** la sonde de démarrage (startup probe) est de type TCP (délai initial de 30 s,
  période de 15 s, 20 échecs) et la sonde de vivacité (liveness probe) est `HTTP GET /` (délai initial de 300 s,
  période de 60 s, 3 échecs). Lors d'un premier démarrage lent (étape d'installation/migration),
  les pods peuvent osciller avant qu'EspoCRM n'ait fini de s'initialiser ; augmentez le délai initial / le seuil d'échec
  via `startup_probe` / `liveness_probe` si le problème
  persiste.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE` et que le
  job `db-init` s'est terminé. Le pod accède à MySQL via le sidecar Auth Proxy sur
  `127.0.0.1:3306` (`enable_cloudsql_volume = true`) — ne surchargez pas `DB_HOST`.
- **Échec du job d'initialisation :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Fichiers téléversés (uploads) manquants après un redémarrage :** confirmez que `enable_nfs = true` et l'instance Filestore
  sont sains — sans NFS, les pièces jointes résident sur le disque éphémère du pod et sont
  perdues lors d'un redémarrage ou d'un replanification.
- **Mise en service bloquée lors d'une mise à jour :** une charge de travail EspoCRM reposant sur NFS utilise `Recreate`, et non
  `RollingUpdate` — un pod de surcapacité (surge) entraînerait sinon un interblocage (deadlock) sur le volume NFS partagé et
  la base de données. Si vous voyez le message « Waiting for rollout to finish: old replicas are pending
  termination », confirmez que la stratégie n'a pas été modifiée.
- **Pod en attente / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter d'éventuels problèmes de ressources
  ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse
  (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service
  du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques aux paramètres
(notamment l'immutabilité de `application_database_name` /
`application_database_user` après le premier déploiement et le caractère unique du
mot de passe administrateur généré automatiquement).

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la corbeille
(**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement
est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus
le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même
boîte de dialogue de suppression) — cela supprime le déploiement des registres de RAD
**sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action
supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, la base de données
Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry.
Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé,
l'instance NFS Filestore, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), les secrets, le bucket de stockage + le montage NFS, et exécute l'init de la BDD |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; la page de connexion renvoie 200 ; récupération du mot de passe admin généré et connexion |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/NFS, accès BDD, Redis optionnel |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'init, de déploiement progressif, de planification et de récupération d'image |
| 6 — Supprimer | Automated | Delete (Corbeille) supprime toutes les ressources du module |
