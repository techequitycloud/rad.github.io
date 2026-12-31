---
title: "GoToSocial sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez GoToSocial sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/GoToSocial_GKE.md @ 2ea88681 sha256:8eae36b8d652 -->

# GoToSocial sur GKE Autopilot — Guide de lab {#gotosocial-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

GoToSocial est un serveur ActivityPub/Fediverse léger et auto-hébergé — une petite alternative à Mastodon, écrite sous la forme d'un unique binaire Go statique. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **GoToSocial sur GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier (notamment en confirmant — ou, si nécessaire, en terminant manuellement — la création de son premier compte administrateur), l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit GoToSocial. Pour obtenir la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et confirmer (ou terminer manuellement) la création du premier compte administrateur de GoToSocial.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants, y compris la création d'un compte administrateur bloquée ou partiellement en échec.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir le code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'attribuer le rôle de **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — sont modifiés ultérieurement à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; toutes les tâches ci-dessous les réutilisent :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **GoToSocial (GKE)** dans la liste **Platform Modules**, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, et définissez **`host`** sur votre vrai domaine si vous en avez un (cette valeur est intégrée dans chaque URI ActivityPub au moment de la création et est **immutable** une fois que de vrais comptes/publications existent — laissez-le vide pour ce lab : le site utilise alors sa propre adresse). Examinez les autres paramètres — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15, créée avec le tri (collation) obligatoire `C`) avec ses secrets Secret Manager (`SUPERUSER_PASSWORD`, une paire de clés HMAC pour le stockage d'objets compatible S3 et le mot de passe de la base de données), un compartiment (bucket) Cloud Storage `storage`, une passerelle (Gateway) avec une IP statique réservée, et exécute le job d'initialisation `db-init` (plus un job `admin-create` pour le premier administrateur — voir la tâche 2). Les premiers déploiements prennent environ **15 à 25 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) avec des filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep gotosocial | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Recherchez l'adresse (une adresse IP statique est réservée par défaut) :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'une heure. D'ici là, `https` ne répond pas ; utilisez `kubectl port-forward` vers le service si vous ne souhaitez pas attendre.

2. **Vérifiez que le service est opérationnel — mais vous devez envoyer un en-tête `User-Agent`, sinon GoToSocial rejettera la requête.** Les points de terminaison de santé (health endpoints) de GoToSocial (`/readyz`, `/livez`) sont réels et non authentifiés, mais ils rejettent délibérément toute requête ne comportant pas un `User-Agent` avec une réponse `418 I'm a teapot` — il s'agit d'une mesure anti-aspirateur (anti-scraper) et non d'un bug :

   ```bash
   curl -s "$URL/readyz"                        # 418 — no User-Agent sent
   curl -A "gotosocial-lab-check/1.0" -s -o /dev/null -w "%{http_code}\n" "$URL/readyz"   # expect 200
   ```

3. **Vérifiez que le premier administrateur a bien été créé.** Le job `admin-create` attend que le serveur réponde, crée le compte et le vérifie. Le déploiement se solde par une erreur en cas d'échec, il s'agit donc uniquement d'une consultation :

   ```bash
   kubectl logs -n "$NS" job/$(kubectl get jobs -n "$NS" -o name | grep admin-create | head -1 | cut -d/ -f2) --all-containers | grep admin-create
   ```

   La dernière ligne indique `Checked: admin is a confirmed administrator. Done.`

4. **Récupérez le paramètre `SUPERUSER_PASSWORD` généré depuis Secret Manager :**

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~superuser-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

5. Connectez-vous avec le nom d'utilisateur par défaut `admin` (ou celui défini par `superuser_username`) et le mot de passe récupéré, à l'aide de n'importe quel client compatible ActivityPub/GoToSocial, ou vérifiez directement l'API client :

   ```bash
   curl -A "gotosocial-lab-check/1.0" -s "$URL/api/v1/instance" | head -c 500
   ```

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** — déploiement, pods et jobs :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettez à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page de détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). GoToSocial utilise par défaut `min_instance_count = 0` (mise à l'échelle à zéro) et `max_instance_count = 1` — **n'augmentez pas `max_instance_count`** : le cache en mémoire (in-process) de GoToSocial ne dispose d'aucune synchronisation inter-instances, et la version amont (upstream) ne prend pas en charge plusieurs instances sur la même base de données ou le même stockage.

3. **Mettez à jour la version de l'application** en modifiant le paramètre de version sur la plateforme RAD et en l'appliquant via **Update** ; un nouveau téléchargement d'image (pull) et une mise à jour glissante (rolling update) remplacent le pod. Les migrations de schéma s'exécutent automatiquement au démarrage — il n'y a pas de job de migration séparé à lancer.

4. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~gotosocial"
   kubectl get jobs -n "$NS"          # db-init, admin-create jobs
   ```

5. **Ouvrez une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. gotosocialdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gotosocial" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Vérifiez que le stockage d'objets est utilisé** (les médias, avatars et pièces jointes vont directement vers GCS via le client S3 natif de GoToSocial, et non via un montage de système de fichiers) :

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/"
   ```

---

## Tâche 4 — Observation : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes. Le module peut provisionner un **test de disponibilité (uptime check)** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies. Notez que si vous l'activez, un test de disponibilité `/` simple (et non `/readyz`/`/livez`) évite le risque de faux positif lié au filtre User-Agent, à moins que le vérificateur n'envoie un `User-Agent`.

---

## Tâche 5 — Dépannage et correction [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de GoToSocial.

- **Les vérifications de santé / curl renvoient `418 I'm a teapot` :** c'est le comportement attendu — GoToSocial rejette toute requête sans en-tête `User-Agent` en tant que mesure anti-aspirateur (anti-scraper), même sur ses points de terminaison "non authentifiés" `/readyz`/`/livez`. Transmettez toujours `curl -A "<some-agent>" ...`. Ce n'est *pas* le signe que le pod est en mauvaise santé.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Les sondes de démarrage et de vivacité sont toutes deux des sondes **TCP** sur le port 8080 (pas HTTP), de sorte qu'un pod "Ready" peut tout de même renvoyer une erreur sur les requêtes si Postgres ou GCS ne sont pas joignables — vérifiez les journaux de l'application, et pas seulement l'état du pod.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`error opening storage backend: ... Access Denied` :** lors d'un *premier déploiement à neuf*, il peut s'agir d'une anomalie ponctuelle de propagation IAM (l'attribution de `roles/storage.objectAdmin` au compte de service de stockage peut prendre 1 à 2 minutes pour se propager) — le cycle de redémarrage et de nouvelle tentative du pod se résout de lui-même en quelques minutes. Si le problème persiste, vérifiez l'attribution :
  ```bash
  BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
  gcloud storage buckets get-iam-policy "gs://$BUCKET"
  ```
- **Le déploiement s'est terminé avec une erreur mentionnant `admin-create` :** le site est en ligne, mais il n'a pas d'administrateur. L'erreur affiche les dernières lignes du job ou la commande permettant de trouver son journal. Une fois la cause résolue, redéployez (une mise à jour sans modification) ; le job est relancé.
- **Personne ne peut se connecter sur un site provenant d'une version antérieure, et `admin-create` indique que le nom est déjà utilisé :** le compte a été partiellement créé, car le job et le serveur ont modifié la base de données au même moment. Mettez le site à jour une fois : `db-init` supprime le compte partiellement créé et `admin-create` le recrée.
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms via le pilote Secret Store CSI, et que le job `db-init` s'est terminé avec la base de données affichant le tri `C` :
  ```sql
  SELECT datname, datcollate, datctype FROM pg_database WHERE datname = 'gotosocial';
  ```
  `enable_cloudsql_volume` utilise par défaut `true` sur ce module (le conteneur d'accompagnement (sidecar) cloud-sql-proxy) — laissez-le activé ; GoToSocial se connecte via sa boucle locale `127.0.0.1` (`GTS_DB_TLS_MODE = "disable"` est correct ici, contrairement à Cloud Run).
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`) (`reserve_static_ip = true` est le paramètre par défaut et recommandé — consultez le Guide de configuration pour connaître la course critique (race condition) DNS interne qu'il évite).
- **Erreurs de téléchargement d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la télécharger.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques aux paramètres (notamment `max_instance_count` qui constitue une limite architecturale absolue, l'immutabilité de `host` et la procédure de vérification du premier administrateur).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, le compartiment (bucket) GCS `storage`, l'adresse IP statique réservée et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15, tri `C`), les secrets, le compartiment `storage`, l'IP statique, et exécute `db-init` (+ tentative optimale `admin-create`) |
| 2 — Accès et vérification | Manual | Confirmer l'état de santé avec un en-tête `User-Agent` ; vérifier `admin-create` ; récupérer `SUPERUSER_PASSWORD` |
| 3 — Exploitation | Manual | Inspecter la charge de travail, mettre à l'échelle (jamais au-dessus de `max_instance_count = 1`), mettre à jour la version, gérer les secrets/le stockage, accès à la base de données |
| 4 — Observation | Manual | Interroger Cloud Logging ; examiner les métriques Cloud Monitoring et le test de disponibilité |
| 5 — Dépannage | Manual | Diagnostiquer la particularité 418/User-Agent, la propagation IAM du stockage, un échec de `admin-create`, la base de données, le placement (scheduling) et les problèmes de téléchargement d'image |
| 6 — Suppression | Automated | Delete (Corbeille) supprime toutes les ressources du module |
