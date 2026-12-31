---
title: "Mautic sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Mautic sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Mautic_GKE.md @ 2ea88681 sha256:c46e4555da25 -->

# Mautic sur GKE Autopilot — Guide de lab {#mautic-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Mautic_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** 45 à 90 minutes

Mautic est une plateforme d'automatisation du marketing open source pour les campagnes d'e-mailing, la gestion des contacts, les pages de destination et le scoring de prospects. Ce lab vous guide à travers l'ensemble du cycle de vie opérationnel du module **Mautic on GKE Autopilot** sur Google Cloud : déploiement, accès et vérification, exploitation quotidienne, observation, diagnostic des problèmes courants et suppression.

Le lab se concentre sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités du produit Mautic. Pour la liste complète des services provisionnés et chaque paramètre de configuration (organisé par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mautic_GKE) — ce lab évite délibérément de dupliquer ces détails afin de rester précis dans le temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il provisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours d'exécution.
- Effectuer des opérations de jour 2 (day-2) — inspecter, mettre à l'échelle, mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus courants.
- Supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible en dispose déjà et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et `gcloud auth application-default login` effectués.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Get verification code** [Obtenir le code de vérification], d'exécuter les commandes indiquées en tant que propriétaire du projet, puis de cliquer sur **Verify** [Vérifier]) et d'attribuer le rôle **Propriétaire** (Owner) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 (day-2) — se modifient ensuite à l'aide du bouton **Update** (Mettre à jour) sur la page du déploiement après avoir coché la case **Enable advanced mode** (Activer le mode avancé), qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Mautic (GKE)** dans la liste des **Platform Modules** (Modules de la plateforme) pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ? - le formulaire s'ouvre sur l'**assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur), définissez `project_id` et examinez les paramètres.
   Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Mautic_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement avec les logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot, provisionne une base de données Cloud SQL (MySQL 8.4) avec ses secrets Secret Manager, un stockage NFS/Redis optionnel, construit l'image de conteneur et exécute le job unique `mautic-install`, qui crée le schéma Mautic et l'utilisateur administrateur. Les premiers déploiements prennent environ **20 à 35 minutes** (la création de Cloud SQL représente la majeure partie de ce temps).

3. Connectez-vous au cluster et découvrez l'espace de noms (namespace) à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep mautic | head -1 | cut -d/ -f2)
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
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"   # expect 200
   ```

   Le site est publié via une passerelle (Gateway) avec une adresse HTTPS sur `nip.io` ; son service n'a pas d'adresse IP externe propre. La passerelle peut prendre 5 à 15 minutes après le déploiement pour répondre, et son certificat jusqu'à une heure. En attendant, utilisez `kubectl port-forward -n "$NS" svc/<service-name> 8080:80` et `http://localhost:8080/healthz`.

2. Lisez le mot de passe administrateur dans le secret `secret-<tenant><hash>-mautic-admin-password` et connectez-vous sur `${URL}/s/login`. Le nom d'utilisateur est `admin`, sauf si vous avez défini `mautic_admin_username` lors du déploiement :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~mautic-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — déploiement, pods et (si activé) l'autoscaler horizontal et les volumes persistants :

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres d'instances min/max et en cliquant sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module possède la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant).

3. **Mettre à jour la version de l'application** en modifiant le paramètre de version via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est construite, l'ancien pod s'arrête et un nouveau démarre (le site utilise un stockage NFS partagé), prévoyez donc une courte interruption.

4. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~mautic"
   kubectl get jobs -n "$NS"          # mautic-install and any scheduled jobs
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. mauticdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mautic" --limit=1)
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

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, le nombre de redémarrages et les métriques de requêtes. Le module provisionne également un **test de disponibilité** (uptime check, lorsqu'il est activé) ; consultez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Mautic.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. Notez que Mautic exécute des migrations de base de données au premier démarrage — prévoyez un délai supplémentaire avant de déclarer une défaillance.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Erreurs de connexion à la base de données :** confirmez que l'instance Cloud SQL (MySQL 8.4) est `RUNNABLE`, que le matériel secret du mot de passe de la base de données a bien été matérialisé dans l'espace de noms (namespace) et que le job d'installation s'est terminé.
- **Échec du job d'installation (`mautic-install`) :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Pod en attente (Pending) / pas d'adresse IP externe :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez avec `kubectl get gateway -n "$NS"` que la passerelle (Gateway) dispose d'une adresse et est `PROGRAMMED`.
- **Erreurs de récupération d'image (Image pull) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms (namespace) Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, la base de données Cloud SQL partagée, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.4), les secrets et exécute le job d'installation |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé réussit ; connexion au panneau d'administration |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de la version, gestion des secrets/stockage, accès à la base de données |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de base de données, de job d'installation, de planification et de récupération d'image |
| 6 — Supprimer | Automated | La suppression (corbeille / Delete) retire toutes les ressources du module |
