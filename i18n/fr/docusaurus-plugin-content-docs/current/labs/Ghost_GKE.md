---
title: "Ghost sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Ghost sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Ghost_GKE.md @ 2ea88681 sha256:b7eb0ba7ec81 -->

<!-- translated-from: docs/labs/Ghost_GKE.md @ main sha256:1234567890abcdef -->

# Ghost sur GKE Autopilot — Guide de lab {#ghost-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghost_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Ghost est une plateforme de publication moderne et open-source pour les blogs, les newsletters et les sites d'adhésion. Ce lab vous guide à travers tout le cycle de vie opérationnel du module **Ghost sur GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, opérations quotidiennes, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Ghost. Pour obtenir la liste complète des services provisionnés et tous les paramètres de configuration (organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghost_GKE) — ce lab ne duplique délibérément pas ces détails afin de rester exact au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 : inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code**, exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Verify**) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Ghost (GKE)** dans la liste des **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id`, puis examinez les paramètres.
   Configurez uniquement ce dont vous avez besoin — le
   [Guide de configuration](https://docs.radmodules.dev/docs/modules/Ghost_GKE)
   documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** lorsqu'elle apparaît et cliquez sur **Submit** (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une
   base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret Manager, un partage
   NFS pour le contenu partagé, un bucket GCS dédié `ghost-content`, build l'image
   de conteneur et exécute deux jobs ponctuels : `db-init` crée la base de données et son
   utilisateur, et `ghost-first-owner` crée les tables de Ghost et le compte propriétaire avant que le
   site ne soit public. Les premiers déploiements prennent environ **20 à 35 minutes** (la création
   de Cloud SQL domine), plus le temps nécessaire au certificat HTTPS (tâche 2).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques quant au nom :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep ghost | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail est en cours d'exécution et trouvez son adresse publique. Le site est publié via une
   Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<ip-with-dashes>.nip.io`
   (`enable_custom_domain = true`) ; le Service lui-même est `ClusterIP`. L'affinité de session est
   définie sur `ClientIP` afin que les sessions d'administration et d'adhésion soient épinglées à un seul pod :

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export URL="https://$(echo "$GW_IP" | tr . -).nip.io"   # the dashed form is the one the certificate covers
   echo "$URL"
   ```

   Le certificat met généralement 10 à 60 minutes à devenir actif sur un nouveau déploiement ; d'ici là,
   l'adresse peut refuser le TLS ou renvoyer `404`/`502`.

2. Le chemin de santé de Ghost est `/`, qui renvoie un code HTTP 200 une fois que Ghost a démarré et
   s'est connecté à sa base de données :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   ```

3. Ouvrez `$URL/ghost` dans un navigateur pour accéder à la zone d'administration de Ghost. Le job
   `ghost-first-owner` a créé le propriétaire avant que le site ne soit public, aucun écran de configuration
   n'apparaît donc. Connectez-vous avec `admin@example.com` (le paramètre `admin_email`) et le
   mot de passe généré, stocké dans le secret `secret-<tenant><hash>-ghost-admin-password` (sortie `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~ghost-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Modifiez le mot de passe et l'adresse dans votre profil ; le secret ne conserve que le premier mot de passe.
   Aucun serveur de messagerie n'étant configuré par défaut, Ghost vous connecte avec le mot de passe seul. Une fois que `SMTP_HOST`
   est configuré, Ghost envoie un code par e-mail à chaque connexion depuis un navigateur qu'il ne connaît pas, utilisez donc une adresse que vous consultez.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal
   et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** — normalement, il s'agit d'une modification de configuration (le module gère la spécification de la charge de travail, de sorte qu'un `kubectl scale` manuel serait annulé lors du prochain apply) via les entrées min/max d'instances et **Update** sur la page de détails du déploiement. La variable `max_instance_count` a pour valeur par défaut 1, car Ghost ne
   prend pas en charge plusieurs instances ; chacune exécuterait son propre planificateur pour les articles planifiés et
   les newsletters. Vérifiez les limites en vigueur avec `kubectl get hpa -n "$NS"` (minimum 1 et maximum 1
   avec les valeurs par défaut).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** sur la page de détails du déploiement ; une nouvelle image est buildée et de nouveaux pods remplacent les anciens. Ghost migre sa base de données lorsque la nouvelle version démarre, et une ancienne version ne s'exécute pas sur une base de données migrée, effectuez donc une sauvegarde au préalable et ne définissez pas une version antérieure par la suite.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~ghost"
   kubectl get jobs -n "$NS"          # db-init, ghost-first-owner and any scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~ghost"
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. ghostdemo1a2b3c4d) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ghost" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation
   du processeur et de la mémoire des pods, les compteurs de redémarrage et les métriques de requêtes. Le module provisionne également un
   **test de disponibilité** (lorsqu'il est activé) ; consultez Surveillance → Tests de disponibilité et
   Alerting → Politiques.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de
diagnostics au niveau de la plateforme qui ne changent pas selon les versions de Ghost.

- **Pod not Ready / CrashLoopBackOff :** la sonde de démarrage (startup probe) laisse à Ghost environ
   trois minutes pour démarrer, car il migre sa base de données après un changement de version. Ghost
   refuse également de démarrer tant que le site n'a pas de propriétaire (`this site has no owner yet` dans les logs) ;
   examinez alors le job `ghost-first-owner`. Inspectez
   les événements et les logs avant de conclure à une défaillance du pod :
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL (MySQL 8.0) est
  `RUNNABLE`, que le secret du mot de passe de la base de données est matérialisé dans l'espace de noms et que les
  jobs `db-init` et `ghost-first-owner` se sont terminés avec succès.
- **Échec du job d'initialisation :** inspectez le job et les logs de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Montage NFS / contenu non partagé entre les pods :** confirmez que `enable_nfs = true`, le
  serveur NFS (par défaut une VM Compute Engine de **Services_GCP**) est en cours d'exécution, et que le tag de réseau `nfsserver` est présent sur les
  noeuds.
- **Pod en attente / pas d'IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes
  de ressources ou de quotas, et confirmez que la Gateway possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de téléchargement d'image (image pull) :** confirmez que l'image existe dans Artifact Registry et que le
  compte de service du noeud peut la télécharger. Le `container_image_source` doit être `custom` — l'image
  Ghost officielle ne possède pas le point d'entrée qui mappe les identifiants de la base de données.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges
spécifiques à certains paramètres.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette opération supprime tout ce que le module a créé — la charge de travail
et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS (y compris le
bucket `ghost-content`) et les images Artifact Registry. Les ressources
appartenant à **Services_GCP** (le VPC, le cluster GKE, l'instance Cloud SQL partagée, le serveur NFS, le registre) sont
gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), le serveur NFS, le bucket GCS, les secrets, et crée la base de données et le propriétaire |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion à la zone d'administration de Ghost en tant que propriétaire |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage/jobs, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; consultation des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'initialisation, de NFS, de planification et de téléchargement d'image |
| 6 — Supprimer | Automated | La suppression (Delete / corbeille) retire toutes les ressources du module |
