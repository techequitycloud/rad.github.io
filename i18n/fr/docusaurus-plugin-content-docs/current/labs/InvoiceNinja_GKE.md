---
title: "InvoiceNinja sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez InvoiceNinja sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/InvoiceNinja_GKE.md @ ce7fdd13 sha256:f605e8cef873 -->

# InvoiceNinja sur GKE Autopilot — Guide de lab {#invoiceninja-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–90 minutes

Invoice Ninja est une plateforme open source de facturation et de gestion pour administrer les clients,
créer des factures, suivre les dépenses et accepter les paiements. Ce lab vous fait
parcourir l'ensemble du cycle de vie opérationnel du module **Invoice Ninja sur GKE Autopilot**
sur Google Cloud : déployez-le, accédez-y et vérifiez-le, exploitez-le au quotidien, observez-le,
diagnostiquez les problèmes courants et supprimez-le.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur
les fonctionnalités du produit Invoice Ninja. Pour la liste complète des services provisionnés et de chaque
paramètre de configuration (organisés par groupe), consultez le
[Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_GKE) — ce
lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et le provisionne avant ce module si ce n'est
  pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Invoice Ninja (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les
   paramètres. Ne configurez que ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/InvoiceNinja_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les journaux en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une
   base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un bucket GCS pour
   le stockage de documents (monté via GCS Fuse), compile l'image conteneur et exécute trois
   jobs d'initialisation uniques dans l'ordre : `db-init`, `artisan-migrate` (le schéma) et
   `admin-create` (l'administrateur). Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL domine).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep invoiceninja | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse externe :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}" "$URL"
   # expect 200 or 302 (redirect to the login page)
   ```

   Le site est publié via une Gateway dotée d'une adresse HTTPS sur `nip.io` ; son Service n'a pas
   d'adresse IP externe propre. La Gateway peut prendre 5 à 15 minutes après le déploiement pour répondre, et son
   certificat jusqu'à une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80`
   et `http://localhost:8080/health`.

2. **Connectez-vous.** Ouvrez `$URL` dans un navigateur. Il n'y a pas d'assistant de configuration ni d'inscription ouverte :
   le job `admin-create` crée l'administrateur lors du déploiement. L'e-mail est le
   paramètre `invoiceninja_admin_email` (valeur par défaut `admin@example.com`) ; le mot de passe se trouve dans le secret
   `secret-<tenant><hash>-invoiceninja-admin-password` :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~invoiceninja-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   > Remarque : Le module crée également la clé de chiffrement de l'application (`APP_KEY`) et un secret
   > se terminant par `-update-secret`. Vous pouvez inspecter `APP_KEY` si nécessaire :
   >
   > ```bash
   > APP_KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
   >   --filter="name~invoiceninja-app-key" --format="value(name)" --limit=1)
   > gcloud secrets versions access latest --secret="$APP_KEY_SECRET" --project="$PROJECT"
   > ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal
   et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** sur la page des détails du déploiement —
   le module gère la spécification de la charge de travail, de sorte que la mise à l'échelle est une modification de configuration et non une action
   manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page des détails du déploiement ; une nouvelle image est construite, l'ancien pod s'arrête et un nouveau démarre (le site utilise un stockage NFS partagé), attendez-vous donc à une brève interruption.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~invoiceninja"
   kubectl get jobs -n "$NS"          # db-init, artisan-migrate, admin-create
   ```

5. **Ouvrir une session de base de données** pour l'inspection ou la maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. invoiceninjademo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^invoiceninja" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^invoiceninja" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journalisation et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation
   du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module provisionne également un
   **test de disponibilité** (lorsqu'il est activé) ; consultez Monitoring → Uptime checks et
   Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas avec les versions d'Invoice Ninja.

- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Invoice Ninja utilise
  des sondes HTTP sur `/health` ciblant le port 80 (nginx+PHP-FPM) ; un démarrage lent de PHP-FPM ou un
  secret `APP_KEY` manquant provoque souvent l'échec de la sonde de démarrage (startup probe).
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données s'est matérialisé dans l'espace de noms et que les trois jobs
  d'initialisation se sont terminés avec succès.
- **Échec d'un job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour des problèmes de ressources
   ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la Gateway possède une
   adresse et est `PROGRAMMED`.
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques
liés aux paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail
et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, le bucket de documents GCS et
les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE,
la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automatisé | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), les secrets, le bucket GCS, et exécute l'initialisation de la base de données, la migration et la création de l'administrateur |
| 2 — Accéder et vérifier | Manuel | Connexion au cluster ; le service répond ; connexion en tant qu'administrateur généré |
| 3 — Exploiter | Manuel | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/jobs, accès à la base de données |
| 4 — Observer | Manuel | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manuel | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Supprimer | Automatisé | Delete (Corbeille) supprime toutes les ressources du module |
