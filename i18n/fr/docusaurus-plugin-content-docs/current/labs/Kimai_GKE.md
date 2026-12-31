---
title: "Kimai sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Kimai sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Kimai_GKE.md @ ce7fdd13 sha256:fbb9b4892bb7 -->

# Kimai sur GKE Autopilot — Guide de lab {#kimai-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Kimai_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** 45–60 minutes

Kimai est une application gratuite et open-source de suivi du temps utilisée
par les indépendants et les agences pour le suivi des heures facturables, les
feuilles de temps et les rapports alimentant la facturation. Ce lab vous
guide à travers tout le cycle de vie opérationnel du module **Kimai sur GKE
Autopilot** sur Google Cloud : déploiement, accès et vérification,
exploitation au jour le jour, observation, diagnostic des problèmes courants et
suppression.

Ce lab se concentre sur l'exploitation du **module GKE et de la plateforme
Google Cloud**, et non sur les fonctionnalités du produit Kimai. Pour la liste
complète des services approvisionnés et de chaque paramètre de configuration
(organisés par groupe), consultez le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Kimai_GKE) — ce lab ne duplique volontairement pas ces détails afin de rester précis au fil du temps.

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le module depuis la plateforme RAD et localiser les ressources qu'il
  approvisionne.
- Vous connecter au cluster GKE et accéder à la charge de travail en cours
  d'exécution, puis vous connecter avec le compte administrateur initialisé.
- Effectuer des opérations de jour 2 — inspecter, mettre à l'échelle,
  mettre à jour et gérer les secrets et le stockage.
- Observer la charge de travail avec Cloud Logging et Cloud Monitoring.
- Diagnostiquer et résoudre les problèmes de déploiement et d'exécution les plus
  courants.
- Nettoyer et supprimer proprement le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas
  besoin de le déployer vous-même au préalable — la plateforme détecte
  automatiquement s'il existe déjà dans le projet cible et l'approvisionne avant ce
  module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tous les autres paramètres du Guide de configuration — y compris les paramètres de mise à l'échelle et de version des tâches de jour 2 — se modifient ensuite via **Update** (Mettre à jour) sur la page du déploiement après avoir coché **Enable advanced mode** (Activer le mode avancé), qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans
  le projet.

Définissez ces variables de shell une seule fois ; chaque tâche ci-dessous les réutilise :

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Tâche 1 — Déployer le module [Automated] {#task-1--deploy-the-module-automated}

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Kimai (GKE)** depuis la liste **Platform Modules** pour lancer la configuration, choisissez **Configuration Form** (Formulaire de configuration) sous *How would you like to configure this deployment?* (Comment souhaitez-vous configurer ce déploiement ?) (le formulaire s'ouvre sur l'**Assistant conversationnel** [Conversational Assistant] si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur), définissez `project_id` et examinez les paramètres. Ne configurez que ce dont vous avez besoin — le [Guide de configuration](https://docs.radmodules.dev/docs/modules/Kimai_GKE) documente chaque paramètre par groupe, avec ses valeurs par défaut. Les valeurs par défaut ne nécessitent aucun domaine personnel. Cliquez sur **Deploy Module** (Déployer le module), examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** (Confirmation de déploiement) lorsqu'elle apparaît et cliquez sur **Submit** (Soumettre) (si la boîte de dialogue ajoute ensuite une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm** [Confirmer]), ce qui ouvre la page d'état du déploiement avec des logs en temps réel.

2. La plateforme déploie la charge de travail dans le cluster GKE Autopilot,
   approvisionne une base de données Cloud SQL (MySQL 8.0) avec ses secrets Secret
   Manager (`APP_SECRET`, `ADMINPASS` et le mot de passe de la base de données), le
   bucket Cloud Storage `storage`, compile l'image wrapper
   personnalisée composant `DATABASE_URL` et exécute le job d'initialisation
   `db-init` (création de la base de données, de l'utilisateur et des
   privilèges). Les premiers déploiements prennent environ **15 à 25 minutes**
   (la création de Cloud SQL et le build de l'image constituent l'essentiel).

3. Connectez-vous au cluster et découvrez l'espace de noms à l'aide de filtres agnostiques :

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep kimai | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Tâche 2 — Accéder et vérifier [Manual] {#task-2--access--verify-manual}

1. Confirmez que la charge de travail s'exécute et trouvez son adresse :

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   Un nouveau certificat peut prendre jusqu'à une heure. D'ici là, `https` ne répond pas ; utilisez
   `kubectl port-forward` vers le Service si vous ne souhaitez pas attendre.

2. Confirmez que le service est sain — la page de connexion de Kimai renvoie **HTTP 200** :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/en/login"   # expect 200
   ```

3. Récupérez les identifiants administrateur initialisés depuis Secret Manager —
   le nom d'utilisateur est `admin` et le
   mot de passe est le secret généré automatiquement `ADMINPASS` :

   ```bash
   ADMINPASS_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMINPASS_SECRET" --project="$PROJECT"
   ```

4. Ouvrez `$URL` dans un navigateur (ou votre domaine personnalisé, si configuré) et connectez-vous avec `admin` et le mot de passe récupéré ci-dessus.

5. Créez un projet de test, une activité et une entrée de feuille de temps pour
   confirmer l'écriture et la lecture de bout en bout sur la base de données
   réelle : **Administration → Projects** (Projets, créez-en un),
   **Administration → Activities** (Activités, créez-en une), puis enregistrez
   une entrée de feuille de temps associée. C'est le signe le plus sûr que le
   pod écrit effectivement dans Cloud SQL via le sidecar Auth Proxy.

---

## Tâche 3 — Exploiter et maintenir en service (Jour 2) [Manual] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — Déploiement, pods et événements :

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Mettre à l'échelle** en modifiant les paramètres de nombre min/max d'instances et en cliquant sur **Update** (Mettre à jour) sur la page de détails du déploiement — le module gère la spécification de la charge de travail, la mise à l'échelle est donc une modification de configuration et non un `kubectl scale` manuel (une modification manuelle serait annulée lors du apply suivant). Conservez `max_instance_count = 1` à moins d'avoir vérifié le comportement de session de Kimai avec plusieurs pods.

3. **Mettre à jour la version de l'application** en modifiant `application_version` dans la plateforme RAD et en l'appliquant via **Update** ; une nouvelle image est compilée à partir de cette version et le pod est recréé.
   `kimai:install` s'exécute à nouveau en toute sécurité sur le schéma existant lors du premier démarrage du aucun conteneur — aucune étape de migration manuelle n'est nécessaire.

4. **Gérer les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~kimai"
   gcloud storage buckets list --project="$PROJECT" --filter="name~kimai"
   kubectl get jobs -n "$NS"          # db-init job
   ```

5. **Ouvrir une session de base de données** pour inspection ou maintenance :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. kimaidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^kimai" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Configurer un jeton d'API ou des utilisateurs supplémentaires.** Une fois
   connecté avec le compte administrateur, allez dans **Profile → API access**
   pour générer un jeton d'API pour les intégrations de suivi du temps, ou
   **Administration → Users** pour inviter des coéquipiers (l'auto-inscription
   est désactivée par défaut).

---

## Tâche 4 — Observer : Journaux et surveillance [Manual] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Filtre de l'explorateur de journaux :
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Surveillance (Monitoring)** — ouvrez les tableaux de bord GKE / Kubernetes et examinez l'utilisation du processeur et de la mémoire des pods, les nombres de redémarrages et les métriques de requêtes, ainsi que le tableau de bord de l'instance Cloud SQL. Le module peut approvisionner un **test de disponibilité** (uptime check) ; si activé, examinez Monitoring → Uptime checks et Alerting → Policies.

---

## Tâche 5 — Dépanner et déboguer [Manual] {#task-5--troubleshoot--debug-manual}

Techniques durables pour les modes de défaillance que vous êtes le plus susceptible de rencontrer. Il s'agit de diagnostics au niveau de la plateforme qui ne changent pas avec les versions de Kimai.

- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux. La sonde de vivacité (liveness probe) cible `GET /en/login` avec un seuil généreux de 20 réessais pour couvrir l'exécution de `kimai:install` au premier démarrage — un échec de connexion à Cloud SQL via le sidecar Auth Proxy (`127.0.0.1`) empêche réellement le pod de devenir Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous -c <service-name>
  kubectl exec -n "$NS" deploy/<service-name> -c <service-name> -- env | grep -E 'DB_IP|DATABASE_URL'
  ```
- **`enable_cloudsql_volume` a été désactivé par erreur.** Le point d'entrée du wrapper de ce module repose sur la présence du sidecar Cloud SQL Auth Proxy (`DB_IP` résout vers sa boucle locale `127.0.0.1`). Si `enable_cloudsql_volume` est défini sur `false` sur GKE, le pod n'a aucun chemin d'accès vers Cloud SQL. Confirmez que le conteneur sidecar existe :
  ```bash
  kubectl get pod -n "$NS" <pod> -o jsonpath='{.spec.containers[*].name}'
  ```
- **Hypothèse de port erronée.** Si vous comparez ce déploiement à de la documentation ou à une autre installation de Kimai qui suppose le port 80, notez que l'image de ce module écoute sur le port **8001** — confirmé par des tests locaux et un déploiement en direct.
- **Échec du job d'initialisation :** inspectez le job et les journaux de son pod :
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Déploiement bloqué lors d'une mise à jour :** vérifiez si une connexion à la base de données est bloquée ou si le transfert du sidecar Auth Proxy depuis l'ancien pod ne s'effectue pas correctement si le nouveau pod n'atteint pas l'état Ready rapidement.
- **Pod en attente (Pending) / pas d'adresse :** vérifiez les événements `kubectl describe pod` pour détecter des problèmes de ressources ou de quotas, et confirmez que la passerelle (Gateway) possède une adresse (`kubectl get gateway -n "$NS"`).
- **Erreurs de récupération d'image (Image pull errors) :** confirmez que l'image existe dans Artifact Registry et que le compte de service du nœud peut la récupérer.
- **Mot de passe administrateur oublié :** il n'est pas perdu — `ADMINPASS` est un secret Secret Manager persistant, réinjecté et réappliqué sur le compte `admin` à chaque démarrage du pod (de manière idempotente) :
  ```bash
  gcloud secrets versions access latest --secret="$ADMINPASS_SECRET" --project="$PROJECT"
  ```

Consultez la section *Configuration Pitfalls & Sensible Defaults* (Pièges de configuration et valeurs par défaut judicieuses) du Guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Supprimer (Tear down) [Automated] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Trash**, **Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, la base de données Cloud SQL, les secrets Secret Manager, les buckets GCS et les images Artifact Registry. Les ressources détenues par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le registre) sont gérées séparément et ne sont pas supprimées ici.

---

## Résumé {#summary}

| Tâche | Type | Résultat |
|---|---|---|
| 1 — Déployer | Automated | Le module déploie la charge de travail GKE, Cloud SQL (MySQL 8.0), les secrets, le bucket de stockage et exécute le job `db-init` |
| 2 — Accéder et vérifier | Manual | Connexion au cluster ; le test de santé renvoie 200 sur `/en/login` ; connexion en tant que `admin` avec le secret généré `ADMINPASS` ; création d'une entrée de feuille de temps de test |
| 3 — Exploiter | Manual | Inspection de la charge de travail, mise à l'échelle, mise à jour de version, gestion des secrets/stockage, accès à la base de données, configuration de l'API et des utilisateurs |
| 4 — Observer | Manual | Interrogation de Cloud Logging ; examen des métriques de Cloud Monitoring et du test de disponibilité |
| 5 — Dépanner | Manual | Diagnostic des problèmes de pod, de sidecar, de port et de base de données |
| 6 — Supprimer | Automated | La suppression (Delete / Trash) retire toutes les ressources du module |
