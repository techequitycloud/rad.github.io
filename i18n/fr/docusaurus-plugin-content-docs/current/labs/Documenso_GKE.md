---
title: "Documenso sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Documenso sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Documenso_GKE.md @ ce7fdd13 sha256:d8d64a29ec4e -->

# Documenso sur GKE Autopilot — Guide de lab {#documenso-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Documenso est une alternative open-source à DocuSign — une application Next.js + Prisma pour l'envoi, la signature et la gestion de documents par signature électronique. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Documenso on GKE Autopilot** sur Google Cloud : le déployer, y accéder et le vérifier, l'exploiter au quotidien, l'observer, diagnostiquer les problèmes courants et le supprimer.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Documenso. Pour obtenir la liste complète des services provisionnés et de chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE, accéder à la charge de travail en cours d'exécution et vous connecter en tant qu'administrateur.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Documenso (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Documenso_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (PostgreSQL 15) avec ses secrets Secret Manager (`NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, le mot de passe du premier administrateur et le mot de passe de la base de données), un bucket Cloud Storage `data`, un montage NFS, une passerelle (Gateway) avec une IP statique réservée, construit l'image de conteneur personnalisée et exécute deux jobs à exécution unique : `db-init` (crée la base de données et son utilisateur) et `documenso-first-admin` (crée les tables et le premier administrateur). Les documents sont conservés dans la base de données ; un bucket `uploads` doté de sa propre clé d'accès n'est créé que lorsque vous définissez `enable_s3_storage = true`. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie du temps).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep documenso | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accès et vérification [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse externe. Documenso active par défaut `enable_custom_domain = true`, une passerelle (Gateway) avec une IP statique réservée est donc provisionnée automatiquement ; si `application_domains` est laissé vide, un nom d'hôte `nip.io` basé sur cette IP est utilisé :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Avec les paramètres par défaut, le site est accessible via une passerelle (Gateway) gérée par Google avec un certificat géré par Google. L'obtention et l'activation du certificat prennent généralement de 10 à 60 minutes ; jusque-là, HTTPS ne répond pas. Si vous définissez `application_domains`, utilisez votre propre domaine comme `URL`.

2. Confirmez que le service répond. La passerelle (Gateway) vérifie le pod sur `/api/health` ; la sonde de démarrage (startup probe) est un test HTTP `GET /` avec une marge généreuse d'environ 10 minutes :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"   # expect 200
   ```

3. Ouvrez `$URL` dans un navigateur. L'inscription est fermée. Connectez-vous en tant qu'administrateur créé par le module : l'adresse est `admin_email` (`admin@example.com` sauf si vous l'avez modifiée) et le mot de passe se trouve dans le secret nommé par la sortie `admin_password_secret` :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~documenso-admin-password" --format="value(name)" | head -1)"
   ```

   Un site qui disposait déjà d'un compte lors de sa mise à jour conserve ses propres comptes.

   Pour permettre aux utilisateurs de s'inscrire eux-mêmes, définissez `registration_open = true` via **Update**.

4. Définissez `webapp_url` sur le domaine ou l'IP stable via **Update**. Tant qu'il n'est pas défini explicitement, le point d'entrée redérive `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL` à partir de la variable `GKE_SERVICE_URL` injectée par la plateforme à chaque démarrage.

5. **Certificat de signature.** En l'absence de certificat fourni, l'application génère automatiquement un certificat `.p12` jetable au démarrage afin que la signature de documents fonctionne de bout en bout pour les tests — mais la signature n'est pas reconnue par les lecteurs de PDF. Pour tout usage allant au-delà de ce lab, fournissez un vrai certificat (voir la Tâche 3, étape 5).

---

## Tâche 3 — Exploitation et maintien en conditions opérationnelles (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et stockage :

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre minimal/maximal d'instances et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle constitue donc une modification de configuration, et non une action manuelle `kubectl scale` (une modification manuelle serait annulée lors du prochain apply). Documenso utilise par défaut `min_instance_count = 0` et `max_instance_count = 3` ; l'autoscaler conserve au moins un pod même avec un minimum de 0. L'affinité de session (`ClientIP`) est activée par défaut pour acheminer un client vers le même pod.

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est construite (depuis `docker.io/documenso/documenso:${DOCUMENSO_VERSION}`) et les pods sont recréés : avec le paramètre par défaut `enable_nfs = true`, l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Les migrations Prisma s'exécutent automatiquement dans le job `documenso-first-admin` et au démarrage du conteneur — il n'y a pas de job de migration séparé à exécuter.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~documenso"
   kubectl get jobs -n "$NS"          # db-init, documenso-first-admin (removed a day after they finish)
   ```

5. **Configurer un certificat de signature de production** (recommandé avant une utilisation réelle) : définissez `secret_environment_variables` pour mapper `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS` (une clé `.p12` encodée en base64) et `NEXT_PRIVATE_SIGNING_PASSPHRASE` à des secrets dans Secret Manager, puis appliquez la modification via **Update**. Ne régénérez jamais `NEXT_PRIVATE_ENCRYPTION_KEY` sur place par la suite — il déchiffre les données déjà stockées dans Postgres ; effectuez la rotation uniquement via l'emplacement de clé secondaire (secondary-key slot).

6. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. documensodemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^documenso" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observation : journalisation et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module peut provisionner un **test de disponibilité** (uptime check) lorsqu'il est activé ; examinez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépannage et débogage [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance les plus fréquents. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Documenso.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de démarrage (startup probe) est un test HTTP `GET /` avec une marge d'environ 10 minutes (le démarrage à froid et les premières migrations Prisma s'imputent sur ce délai) ; la sonde de vivacité (liveness probe) est un test HTTP `GET /` avec un délai initial de 60 s, un premier démarrage lent mais sain peut donc ressembler à un redémarrage si le budget est dépassé.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL est `RUNNABLE`, que le secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms, et que les jobs `db-init` et `documenso-first-admin` sont terminés. `enable_cloudsql_volume` active par défaut `true` sur ce module (le sidecar cloud-sql-proxy), ce que la logique de connexion du point d'entrée attend — laissez-le activé. Le point d'entrée construit l'adresse de la base de données au démarrage et journalise chaque étape :
  ```bash
  kubectl logs -n "$NS" deploy/<service-name> -c documenso | grep -E 'DATABASE_URL|WEBAPP_URL|Database|certificate'
  ```
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name> --all-containers
  ```
- **Pod en attente (Pending) / pas d'adresse externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) dispose d'une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls & Sensible Defaults* du Guide de configuration pour connaître les pièges spécifiques (notamment l'interdiction de faire pivoter `NEXT_PRIVATE_ENCRYPTION_KEY` sur place).

---

## Tâche 6 — Suppression [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » simplement le déploiement). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes et son espace de noms, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources gérées par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (PostgreSQL 15), les secrets, un bucket de stockage, un montage NFS, une IP statique / passerelle (Gateway), et exécute l'initialisation de la base de données ainsi que le job qui crée l'administrateur |
| 2 — Accès et vérification | Manual | Connexion au cluster ; le service répond ; connexion en tant qu'administrateur ; remarque concernant le certificat auto-signé |
| 3 — Exploitation | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, configuration d'un certificat de signature de production, accès à la base de données |
| 4 — Observation | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité (optionnel) |
| 5 — Dépannage | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de planification et de récupération d'image |
| 6 — Suppression | Automated | Delete (corbeille) supprime toutes les ressources du module |
