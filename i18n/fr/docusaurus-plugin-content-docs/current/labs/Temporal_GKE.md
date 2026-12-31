---
title: "Temporal on GKE Autopilot — Lab Guide"
description: "Hands-on lab: deploy Temporal on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Temporal_GKE.md @ ce7fdd13 sha256:1c01c236d559 -->

# Temporal on GKE Autopilot — Guide de lab {#temporal-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Temporal_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont la majeure partie passée à attendre le premier déploiement et la configuration du schéma ; chaque lab de fonctionnalité 10 à 30 minutes ; l'ensemble du lab de bout en bout environ 6 à 7 heures.

Temporal est une plateforme d'exécution durable open-source : vous écrivez des workflows sous forme de code ordinaire dans un SDK, et le serveur Temporal persiste chaque étape afin que les workflows survivent aux plantages, aux nouvelles tentatives et aux longues attentes. Vos propres **workers** exécutent le code ; le serveur stocke l'historique, planifie les tâches et répond aux SDK via **gRPC sur le port 7233**. Temporal n'a **pas d'authentification propre** : tout client qui atteint le port 7233 peut démarrer, signaler, interroger et terminer des workflows et lire leurs charges utiles, et l'interface Web n'a pas de connexion.

Le module **Temporal on GKE Autopilot** déploie l'image officielle tout-en-un `temporalio/auto-setup` (précompilée, mise en miroir dans Artifact Registry, `application_version = "1.25.0"` par défaut) en tant que **Deployment** à réplica unique qui exécute les services frontend, history, matching et worker dans un seul conteneur (`SERVICES = frontend,history,matching,worker`). Au premier démarrage, le script de configuration de l'image crée les schémas ; aucun job d'initialisation n'est utilisé. La persistance est assurée par **PostgreSQL sur l'instance Cloud SQL partagée Services_GCP**, mais pas via le chemin de base de données habituel du socle : le module définit le paramètre `database_type` du socle sur `NONE` et crée à la place un utilisateur de base de données, une base de données principale et une base de données `_visibility` lui-même (avec un mot de passe généré de 32 caractères stocké dans Secret Manager sous le nom `POSTGRES_PWD`). Le serveur se connecte **directement à l'adresse IP privée de l'instance sur le port 5432 avec TLS** — il n'y a pas de sidecar Cloud SQL Auth Proxy.

Une seconde charge de travail, l'**interface Web Temporal** (`temporalio/ui:2.34.0`, port 8080), est déployée en tant que `<service>-ui` et configurée pour atteindre le frontend à l'adresse `<service>:7233` au sein de l'espace de noms. Le Service frontend et le Service de l'interface sont tous deux **`ClusterIP`** : par défaut, aucun élément de ce déploiement n'est accessible depuis l'extérieur du cluster. Vous ouvrez l'interface avec `kubectl port-forward`, et les workers atteignent le frontend à l'intérieur du cluster ou, si vous le souhaitez, via un équilibreur de charge interne (VPC uniquement). Le module refuse lors du plan de publier Temporal publiquement sans IAP (lab 19). Tout le reste — espace de noms, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab consiste à exploiter le **module GKE et la plateforme Google Cloud**, et non à écrire des workflows. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la : les pods du serveur et de l'interface, les bases de données et l'interface atteignant le frontend. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Sur ce module, le groupe 5 contient les variables d'environnement et les secrets, le groupe 15 contient la base de données de Temporal et les paramètres de visibilité, le groupe 16 la configuration de la base de données du socle, le groupe 18 le SQL personnalisé et le groupe 20 l'IAP. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Plusieurs groupes sont délibérément inerts sur Temporal (base de données du socle, NFS, sondes) ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploitation, observation, dépannage, suppression (tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

---

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Temporal avec les valeurs par défaut, ouvrir l'interface Web via un port-forward et trouver chaque ressource créée, y compris ses deux bases de données | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des libellés d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs sans toucher aux noms des ressources, et comprendre ce qu'implique un changement de version de Temporal | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le serveur tout-en-un via les champs actifs ici, et comprendre pourquoi il reste sur un seul réplica | 20 min | Oui (un pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Transmettre des paramètres supplémentaires au serveur et un secret Secret Manager, et voir quelles variables intégrées vous ne devez pas surcharger | 20 min | Négligeable (un secret) | Aucune |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Ajuster les paramètres de Service et de déploiement, et voir pourquoi la segmentation réseau isole Temporal de sa base de données | 25 min | Non | Aucune |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Comprendre pourquoi Temporal n'a pas besoin de disque par pod, et ce qu'ajouteraient les paramètres de StatefulSet | 10 min | Non | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour le serveur, l'interface et un déploiement | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un réplica unique ne bénéficie pas de PodDisruptionBudget, et ce qu'ajoutent les paramètres de répartition | 15 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes TCP fixes, comprendre pourquoi les champs de sonde du formulaire sont inerts et ajouter une alerte personnalisée | 20 min | Non | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Fixer la version de l'interface Web, exécuter des jobs ordonnés et un CronJob, et ajouter un conteneur complémentaire à côté de l'interface | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; lire le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Constater que les paramètres NFS n'ont rien à stocker pour Temporal | 5 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket et le monter dans le pod avec GCS Fuse, et voir ce que Temporal en fait | 25 min | Faible (bucket) | Aucune |
| [Lab 15](#lab-15--database-backend-group-15) | 15 | Relire les propres bases de données de Temporal, l'utilisateur et le nombre de shards d'historique, et apprendre quels champs ne peuvent jamais changer | 20 min | Non | Elasticsearch optionnel |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Comprendre pourquoi la rotation du socle et les champs d'alias de variables d'environnement n'ont aucun effet sur Temporal | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde du socle n'a rien à traiter ici, et comment sauvegarder les bases de données de Temporal | 15 min | Non | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Voir le plan refuser les scripts SQL personnalisés sur un module dont la base de données du socle est `NONE` | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Choisir la manière dont les travailleurs atteignent le frontend — au sein du cluster ou via un équilibreur de charge interne — et voir le plan refuser une adresse publique | 30 min | Faible (ELB interne) | Aucune |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Découvrir comment placer le frontend derrière une Gateway avec IAP, la seule option publique autorisée par le module | 15 min (lecture) | Oui si appliqué | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Comprendre pourquoi Cloud Armor et le CDN nécessitent IAP sur ce module, et ce qu'ils protègeraient | 10 min | Oui si appliqué | **IAP (lab 20)** |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

---

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Temporal depuis la plateforme RAD, ouvrir son interface Web (Web UI) via un transfert de port (port-forward) et localiser chaque ressource provisionnée dans le cluster, dans Cloud SQL et dans le projet.
- Expliquer comment le serveur accède à PostgreSQL (IP privée directe avec TLS, sans proxy) et comment l'interface Web (UI) accède au frontal (frontend) (`<service>:7233` à l'intérieur de l'espace de noms).
- Exposer le frontal aux workers en toute sécurité — dans le cluster ou via un équilibreur de charge interne — et reconnaître les configurations que le module refuse.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a priseffet en consultant la charge de travail (workload), le job ou la stratégie déployés.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

---

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, l'instance Cloud SQL PostgreSQL, l'Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le projet cible existe déjà et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) (ou équivalent) sur le projet, afin de pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque paramètre des labs de fonctionnalités ci-dessous — est modifié ultérieurement à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail. L'outil CLI `temporal` sur votre poste de travail est optionnel (Tâche 2).

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="temporal"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / frontend Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d — also the DB user and DB name
export WL="deploy/$SERVICE"                # the Temporal server runs as a Deployment
export UI="$SERVICE-ui"                    # the Web UI Deployment and Service
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"

# Two helpers used below:
# podenv    - the environment the Temporal container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Réexécutez le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Si plusieurs instances Cloud SQL existent, définissez `INSTANCE` sur celle de Services_GCP PostgreSQL.

---

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable en cours d'exécution ou non (Update-safe).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marqueur affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est réglé sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils sont tout de même documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérification par la lecture de la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'URL d'accès, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod de serveur Temporal (limites de 2 vCPU / 4 Gio) et exactement un réplica (`min_instance_count = max_instance_count = 1`, de sorte que le HPA reste à 1 pod) ; un **Deployment** avec la stratégie **RollingUpdate** ; un Service `ClusterIP` `$SERVICE` sur le port **7233**, annoncé en HTTP/2 cleartext (`container_protocol = "h2c"`) ; des sondes TCP de démarrage (startup) et de vivacité (liveness) sur le port 7233 ; l'interface Web en tant que second Deployment et Service `ClusterIP` `<service>-ui` sur le port 8080 ; sur l'instance Cloud SQL partagée, un utilisateur `<prefix>` et deux bases de données, `<prefix>` et `<prefix>_visibility` ; le mot de passe de la base de données dans Secret Manager et dans un Secret Kubernetes ; pas de Gateway, pas d'adresse IP externe, pas de NFS, pas de Redis, pas de proxy sidecar et pas de job d'initialisation ; ainsi qu'un bucket de sauvegardes `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Temporal (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'Assistant conversationnel si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis crée l'utilisateur de base de données, les deux bases de données et le secret de mot de passe, met en miroir les deux images dans Artifact Registry (il n'y a pas de build), et crée l'espace de noms, la synchronisation des secrets, le serveur et l'interface Web. Lors de son premier démarrage, le serveur exécute sa configuration de schéma sur les deux bases de données avant de commencer à desservir les requêtes ; la sonde de démarrage (startup probe) autorise 5 minutes pour cela. Un premier déploiement prend environ **15 à 30 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE`, `PREFIX` et `UI` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   ```

   Attendez-vous à trouver deux Deployments, `$SERVICE` et `$UI`, chacun doté d'un pod `1/1` ; deux Services `ClusterIP` (`$SERVICE` sur 7233, `$UI` sur 8080) ; un HPA configuré de 1 à 1 pod, aucun PodDisruptionBudget (un seul réplica), aucun job ou CronJob, et aucune Gateway.

4. Il n'y a pas d'adresse publique. Les sorties (**Outputs**) du déploiement affichent un `service_url` qui correspond au nom interne au cluster ; les workers du cluster utilisent `$SERVICE.$NS.svc.cluster.local:7233`. Le Lab 19 présente l'option d'équilibreur de charge interne (internal load balancer) pour les workers situés en dehors du cluster.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. : 'my-project-123') |
| `region` | `"us-central1"` | **Non** | La région GCP pour le déploiement des ressources. Laissez vide pour une auto-découverte à partir de Services_GCP. (ex. : 'us-central1') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (ex. prod, dev, t1) — la limite est fixée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Server health.** Les sondes sont TCP sur le port 7233 — il n'y a pas de point de terminaison de santé HTTP sur le frontend. Un pod `1/1 Ready` avec 0 redémarrage signifie que la sonde de démarrage (startup) a réussi, ce qui ne se produit qu'une fois que la configuration du schéma est terminée et que le frontend écoute :

   ```bash
   kubectl get pods -n "$NS" -o wide
   kubectl logs -n "$NS" "$WL" --tail=200 | grep -i -E "schema|error" | tail -20
   ```

   *L'enregistrement du 2026-08-12 a observé `1/1 Running` avec 0 redémarrage.*

2. **Vérifiez comment le serveur accède à PostgreSQL :**

   ```bash
   podenv | grep -E "^(DB|DB_PORT|POSTGRES_SEEDS|POSTGRES_USER|POSTGRES_PWD|DBNAME|VISIBILITY_DBNAME|NUM_HISTORY_SHARDS|SERVICES|SQL_TLS_ENABLED|PGSSLMODE)="
   # DB=postgres12  DB_PORT=5432  POSTGRES_SEEDS=<the Cloud SQL private IP>
   # POSTGRES_USER=<PREFIX>  DBNAME=<PREFIX>  VISIBILITY_DBNAME=<PREFIX>_visibility
   # POSTGRES_PWD=<PREFIX>-secrets ... (a secretKeyRef: the value is in a Kubernetes Secret)
   # NUM_HISTORY_SHARDS=4  SERVICES=frontend,history,matching,worker  SQL_TLS_ENABLED=true  PGSSLMODE=require
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="value(ipAddresses[].ipAddress)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
   ```

   `POSTGRES_SEEDS` correspond à l'IP privée de l'instance, et les bases de données ainsi que l'utilisateur existent. Une variable basée sur un secret possède un champ `.value` **vide** dans la spécification du pod — lisez `valueFrom` avant d'en déduire qu'il est absent.

3. **Ouvrez l'interface Web (Web UI)** et prouvez qu'elle atteint le frontend :

   ```bash
   kubectl port-forward -n "$NS" svc/"$UI" 8080:8080
   # in a second terminal:
   curl -s http://localhost:8080/api/v1/namespaces | python3 -m json.tool | head -30
   ```

   L'API renvoie les espaces de noms (namespaces) Temporal enregistrés au format JSON (le script de configuration enregistre un espace de noms `default`). Cette unique requête transite par UI → frontend gRPC sur `$SERVICE:7233` → Cloud SQL, ce qui prouve que toute la chaîne fonctionne. Ouvrez ensuite `http://localhost:8080` dans un navigateur. *La campagne de solutions du 2026-07-30 a vérifié Temporal exactement de cette manière ; l'enregistrement du 2026-08-12 a vu l'UI répondre par un code 200 sur le port 8080.* L'UI ne comporte pas d'authentification : quiconque peut faire un transfert de port (port-forward) vers l'espace de noms peut lire les charges utiles (payloads) des workflows et les terminer.

4. **Optionnel — dialoguer avec le frontend à l'aide de la CLI `temporal`.** Avec la CLI installée localement :

   ```bash
   kubectl port-forward -n "$NS" svc/"$SERVICE" 7233:7233
   # in a second terminal:
   temporal operator namespace list --address localhost:7233
   ```

   *Non exercé dans les enregistrements réutilisés.* Il s'agit de la même adresse qu'utilise un worker SDK ; à l'intérieur du cluster, il s'agit de `$SERVICE.$NS.svc.cluster.local:7233`.

5. **Découvrez ce que le socle a provisionné :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   # secret-<PREFIX>-temporal-temporal-db-password
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-<SERVICE>-backups
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[*].name}{"\n"}'          # one container: no proxy sidecar
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance sera accordé. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur de libellés appliquées à toutes les ressources créées par ce module. |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux libellés présents sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

Les bases de données Cloud SQL et l'utilisateur sont créés par les ressources propres de ce module, qui ne prennent pas de libellés ; le **secret du mot de passe** de la base de données comporte bien `resource_labels`.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.

#### Points de vigilance {#watch-out-for}

- Les libellés doivent être des clés/valeurs en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. Il n'accorde aucun droit dans Temporal, qui n'a pas d'utilisateurs.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et comprendre ce qu'implique le changement de version de Temporal.

**You will:** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · lire l'impact d'un changement de `application_version` sur le schéma.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le paramètre `support_users` du Lab 2 permet d'afficher le tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"temporal"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de ressources et les libellés. Doit être en minuscules, commencer par une lettre et ne pas contenir d'espaces (par ex. 'temporal'). |
| `application_display_name` | `"Temporal"` | Oui | Nom convivial (lisible par l'homme) de l'application. |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"1.25.0"` | Oui | [Temporal] Tag d'image du serveur et des outils d'administration (admin-tools). Détermine la version du serveur Temporal et de l'outil de migration de schéma. Épinglez (pin) une version spécifique ; les migrations de schéma doivent être exécutées avant la mise à niveau (par ex. '1.25.0'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Temporal"                    # shows up in the dashboard title
application_description  = "Lab Temporal server"             # documentation only
```

`application_name` nomme l'espace de noms, le Deployment, les Services et le secret du mot de passe.
Modifier cette valeur sur un déploiement en cours d'exécution crée un second Temporal à côté du premier — et, étant donné que l'utilisateur de la base de données et les noms des bases de données sont dérivés du préfixe **tenant** plutôt que du nom du service, le nouveau déploiement essaierait de créer les **mêmes** utilisateur et bases de données que l'ancien (voir le Lab 15).

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Temporal"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Changement de version :** `application_version` sélectionne le tag `temporalio/auto-setup`. Un nouveau tag est mis en miroir (sans build) et le pod est remplacé ; au démarrage, le script de configuration met les deux schémas à jour vers la nouvelle version avant que le serveur ne commence à desservir le trafic. Lisez d'abord les notes de version de Temporal : les mises à niveau sont prises en charge une version mineure à la fois, et un schéma mis à jour ne peut pas être rétrogradé. Sauvegardez d'abord les deux bases de données (Lab 17). *Code présent uniquement sur Temporal.*

#### Points de vigilance {#watch-out-for-1}

- La description indique que le tag s'applique à l'image *"Server and admin-tools image"*. Seule l'image du serveur (`temporalio/auto-setup`) l'utilise ; aucune image d'outils d'administration n'est déployée. L'UI possède son propre champ de version (Lab 11).
- Le fichier `config/deploy.tfvars` inclus dans le module définit `application_version = "latest"`. Évitez cela sur tout ce que vous conservez : `latest` peut faire progresser le schéma lors de n'importe quelle nouvelle mise en miroir.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Temporal"
application_description  = "<the value you had>"
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le serveur Temporal tout-en-un via les champs actifs de ce module et comprendre pourquoi il reste à un seul réplica.

**Vous allez :** redimensionner le serveur avec `cpu_limit`/`memory_limit` · comprendre pourquoi `container_resources` n'est pas le champ à utiliser · comprendre `container_protocol` · voir pourquoi le serveur reste à un seul réplica.
**Durée :** 20 min · **Coût :** un pod plus grand est facturé pour ses requêtes plus élevées · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner l'infrastructure (bases de données Cloud SQL, secrets, espace de noms) sans déployer les pods du serveur Temporal. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical (VPA) pour le déploiement du serveur Temporal. |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine l'origine de l'image de conteneur. Temporal utilise toujours 'prebuilt'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods du serveur Temporal. Tous les services Temporal s'exécutent dans un unique pod tout-en-un. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods du serveur Temporal. (par ex. 1) |
| `container_image` | `""` | Oui | URI d'image personnalisé. Laissez vide pour utiliser l'image officielle Temporal tout-en-un (temporalio/auto-setup). |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. (par ex. 300) |
| `container_protocol` | `"h2c"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Le gRPC de Temporal utilise généralement h2c (HTTP/2 en clair). (par ex. 'h2c') |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du serveur Temporal depuis Docker Hub vers Artifact Registry avant le déploiement. Recommandé — permet l'attestation Binary Authorization et évite les limites de taux de Docker Hub. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Non utilisé pour Temporal — Cloud SQL est accessible via une IP privée sans le sidecar proxy. |
| `service_annotations` | voir `variables.tf` | Oui | Annotations sur le Service Kubernetes. La valeur par défaut rend un LoadBalancer INTERNAL : une adresse RFC1918 accessible depuis le VPC (travailleurs sur GKE, ou sur Cloud Run via Direct VPC egress) et jamais depuis Internet. Temporal ne disposant pas de sa part d'authentification, un LoadBalancer public est refusé lors du plan. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | [Temporal] Limite de CPU pour le conteneur du serveur Temporal tout-en-un. Les quatre services Temporal partagent cette allocation. (par ex. '2000m') |
| `memory_limit` | `"4Gi"` | Oui | [Temporal] Limite de mémoire pour le conteneur du serveur Temporal tout-en-un. Les quatre services Temporal partagent cette allocation. (par ex. '4Gi') |

**Quels champs de dimensionnement sont actifs.** `cpu_limit` et `memory_limit` (par défaut 2 vCPU / 4 Gio, partagés par les quatre services Temporal dans le même conteneur) sont transmis à la configuration de Temporal et atteignent le pod. Le champ masqué `container_resources` (Annexe) n'est pas transmis par ce module. Une modification de taille entraîne le remplacement du pod.

**`container_protocol = "h2c"`** définit le port du Service frontend comme étant du HTTP/2 en clair (`appProtocol: kubernetes.io/h2c`). Cela n'importe que pour un équilibreur de charge Google placé devant le Service (la Gateway du Lab 20) ; les clients gRPC à l'intérieur du cluster se connectent directement au port 7233 dans les deux cas. Ne définissez pas `http1` si vous prévoyez d'utiliser la Gateway — gRPC requiert HTTP/2.

**Pourquoi un seul réplica.** Les quatre services Temporal s'exécutent dans un seul conteneur, et le script d'installation s'exécute à chaque démarrage. Le passage à l'échelle de l'image tout-en-un à plus d'un réplica n'a jamais été testé ici ; les clusters Temporal de production exécutent les services sous forme de déploiements distincts, ce que ce module ne fournit pas. Conservez `min_instance_count = max_instance_count = 1`. Sur GKE, il n'y a pas de mise à l'échelle à zéro (scale-to-zero), les minuteurs et les workflows planifiés continuent donc de s'exécuter.

**`container_image_source`** est `prebuilt` et `container_build_config` n'a rien à compiler — le module ne fournit aucun Dockerfile. `cloudsql_volume_mount_path` est inerte : il n'y a pas de proxy.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit    = "2000m"
memory_limit = "6Gi"          # the pod is replaced with this size (see Verify)
timeout_seconds = 600         # only used by a Gateway (Lab 20)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le pod est remplacé par la nouvelle taille. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.ports[0].port}{"  "}{.spec.ports[0].appProtocol}{"\n"}'   # 7233  kubernetes.io/h2c
```

Attendu : le Deployment indique la taille que vous avez définie (CPU `2` / `6Gi` ; Autopilot peut arrondir une taille à une valeur autorisée), et le pod est remplacé par celle-ci. Les bases de données conservent l'ensemble de l'état. *Lecture effectuée depuis le code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne le pod en le recréant — lisez sa recommandation via `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur Temporal.*

#### Points de vigilance {#watch-out-for-2}

- **Autopilot facture les requêtes**, et en l'absence de requêtes définies, elles sont égales aux limites : 2 vCPU / 4 Gio représentent un pod conséquent. Sur un petit projet de lab, le pod de l'UI est resté `Pending` pour le CPU jusqu'à ce que d'autres applications soient réduites (enregistrement du 2026-07-30).
- `service_annotations` (l'annotation de l'équilibreur de charge interne, Lab 19) et `service_labels` ne s'appliquent qu'à la création sur le Service.

#### Rétablir {#revert-2}

```hcl
memory_limit    = "4Gi"
timeout_seconds = 300
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des paramètres supplémentaires et un secret Secret Manager au serveur Temporal, et apprendre quelles variables intégrées ne doivent pas être surchargées.

**Vous allez :** ajouter une variable d'environnement simple et une référence Secret Manager · observer le déplacement d'une valeur nommée par jeton vers un Secret Kubernetes · lire la liste des variables déjà définies par le module.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement supplémentaires fusionnées dans le conteneur du serveur Temporal. Surchargez les valeurs par défaut (DB, POSTGRES_SEEDS, SERVICES, etc.) avec précaution. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex. '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |

**Ce que le module configure déjà.** La base de données et la topologie du serveur proviennent de variables d'environnement définies par le module : `DB`, `DB_PORT`, `POSTGRES_SEEDS`, `POSTGRES_USER`, `POSTGRES_PWD`, `DBNAME`, `VISIBILITY_DBNAME`, `NUM_HISTORY_SHARDS`, `SERVICES`, ainsi que les paramètres TLS `PGSSLMODE`, `SQL_TLS_ENABLED`, `SQL_TLS_DISABLE_HOST_VERIFICATION`, `POSTGRES_TLS_ENABLED` et `POSTGRES_TLS_DISABLE_HOST_VERIFICATION`. Les paramètres TLS permettent au serveur et à son script d'installation de se connecter à une instance Cloud SQL qui n'accepte que les connexions chiffrées. Ne surchargez l'une d'elles que si vous savez exactement pourquoi ; supprimer le TLS, par exemple, laissera le pod en attente indéfinie de la base de données.

#### Étape 1 — Configurer {#step-1--configure-3}

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_MODE      = "demo"                    # plain value
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Les secrets sont mis à jour et le pod du serveur est remplacé (courte interruption pour les workers). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
podenv | grep -E "^LAB_"
# LAB_MODE       demo
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)
```

#### Points de vigilance {#watch-out-for-3}

- Ces variables atteignent uniquement le **serveur**, et non l'interface Web (Web UI). Les paramètres de l'UI appartiennent à sa propre définition, que le module configure.
- `secret_rotation_period` planifie uniquement les notifications. Le mot de passe de la base de données possède son propre secret, qu'aucun mécanisme ne fait pivoter (Lab 16).

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** ajuster les paramètres du Service, du rollout et de l'arrêt, et comprendre pourquoi la segmentation réseau coupe Temporal de sa base de données.

**Vous allez :** modifier le délai de grâce d'arrêt et le délai d'expiration du rollout · découvrir le rôle de `service_type` et `workload_type` ici · comprendre pourquoi `enable_network_segmentation` doit rester désactivé.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active les Multi-Cluster Services (MCS) en créant un ServiceExport. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. |
| `service_type` | `"ClusterIP"` | **No** | Type de Service Kubernetes. Utilisez 'ClusterIP' pour les workers SDK internes au cluster. Utilisez 'LoadBalancer' pour exposer le frontend gRPC en externe. (ex. : 'ClusterIP', 'LoadBalancer') |
| `workload_type` | `null` | **No** | Type de charge de travail. Le serveur Temporal est sans état — utilisez 'Deployment'. StatefulSet n'est nécessaire que si vous attachez un PVC. |
| `termination_grace_period_seconds` | `30` | Yes | Nombre de secondes pendant lesquelles Kubernetes attend après un signal SIGTERM avant de terminer de force le pod du serveur Temporal. (ex. : 30) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entrant et sortant. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE. Laissez vide pour une découverte automatique depuis Services_GCP. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | `primary`, `round-robin` ou `explicit` (nécessite `gke_cluster_name` ; vérification au plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour Temporal. Laissez vide pour une génération automatique. (ex. : 'temporal'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Yes | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que le rollout du Deployment du serveur Temporal se termine. (ex. : 600) |
| `prereq_subnet_cidr_override` | `""` | **No** | Surcharge de sous-réseau VPC intégrée (inline). Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Surcharge de plage de pods du cluster intégrée (inline). Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Surcharge de plage de services du cluster intégrée (inline). Intégré (inline) uniquement ; les trois surcharges doivent être définies ensemble (vérification au plan). |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez vide pour une inférence : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**`service_type`** a pour valeur par défaut `ClusterIP` ; le lab 19 aborde l'option interne `LoadBalancer`.
**`workload_type`** a pour valeur par défaut `null`, que le socle résout en `Deployment`.
`deployment_strategy` est transmis au socle bien que sa description indique *"Non
référencé"* ; si laissé à `null`, le socle déduit `RollingUpdate`, de sorte que lors d'une mise à jour, un nouveau pod de serveur démarre sa configuration pendant que l'ancien sert toujours. *Non testé avec deux pods qui se chevauchent.*

**Pourquoi la segmentation réseau casse Temporal.** `enable_network_segmentation = true` crée une NetworkPolicy de refus par défaut dont les règles de trafic sortant autorisent DNS, HTTPS (443), le serveur de métadonnées, les ports du **proxy** Cloud SQL (la boucle locale et 3307), NFS et Redis. Temporal se connecte à Cloud SQL **directement sur le port 5432**, ce qu'aucune de ces règles n'autorise (`App_GKE/network_policy.tf`). Le serveur perdrait sa base de données au prochain démarrage de pod, tandis que l'UI continuerait à communiquer avec elle à l'intérieur de l'espace de noms. *Lu dans le code ; non exercé lors d'un test.* Laissez-le désactivé ; isolez plutôt Temporal avec la valeur par défaut `ClusterIP`. (La description du champ IAP recommande une politique réseau pour Temporal ; sur ce module, ce conseil ne fonctionne pas.)

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
termination_grace_period_seconds = 60       # let in-flight tasks finish on shutdown
deployment_timeout               = 2400     # first starts run the schema set-up
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le pod du serveur est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"  "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # RollingUpdate  60
kubectl get networkpolicy -n "$NS"                                   # No resources found
```

#### Pour aller plus loin {#explore-further-3}

- `session_affinity = "ClientIP"` épingle chaque client à un seul pod ; avec un seul réplica, cela ne change rien.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour (update-safe) : les modifier redéploie l'application. Si vous décidez de les épinglez, épinglez-les aux valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `configure_service_mesh` et `enable_multi_cluster_service` nécessitent un maillage ou une flotte ; aucun des deux n'est utilisé ici.

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** comprendre pourquoi Temporal n'a pas besoin de disque par pod, et ce qu'ajouteraient les paramètres du StatefulSet.

**Vous allez :** confirmer que le serveur ne conserve aucun état sur son propre système de fichiers · découvrir ce qu'un PVC monterait.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PVC dans le StatefulSet. Non requis pour Temporal — l'état du serveur réside dans Cloud SQL. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour le PVC du StatefulSet. |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin de montage pour le volume PVC du StatefulSet. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes pour le PVC. 'standard-rwo' est la valeur par défaut de GKE Autopilot. |
| `stateful_headless_service` | `null` | **No** | Crée un Service Kubernetes sans tête (headless) pour des entrées DNS de pod stables. |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre de création/suppression des pods dans le StatefulSet. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour du StatefulSet. |

**Ce qui s'applique ici.** Temporal conserve tout son état dans ses deux bases de données PostgreSQL. Un StatefulSet avec un PVC (`workload_type = "StatefulSet"`, `stateful_pvc_enabled = true`) monterait un disque vide sur `stateful_pvc_mount_path` (`/data`), où Temporal n'écrit rien.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-5}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `Homepage_GKE` (exécuté de référence du 18-11-2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.kind}{"  "}{.spec.template.spec.volumes}{"\n"}'
kubectl get pvc -n "$NS"                                     # No resources found
```

#### Points de vigilance {#watch-out-for-5}

- `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` provoque l'échec du plan.
- Un PVC est facturé jusqu'à sa suppression, même après la disparition du StatefulSet.

#### Rétablir {#revert-5}

Rien à annuler.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner les totaux de CPU, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, dimensionnés pour le serveur, l'UI et un rollout.

**Vous allez :** créer un ResourceQuota avec de la marge · consulter l'utilisation en direct par rapport à celui-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Crée un ResourceQuota Kubernetes dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Yes | Requêtes CPU totales autorisées dans l'espace de noms. |
| `quota_cpu_limits` | `""` | Yes | Limites CPU totales autorisées dans l'espace de noms. |
| `quota_memory_requests` | `""` | Yes | Requêtes de mémoire totales autorisées dans l'espace de noms. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '4096Mi'). |
| `quota_memory_limits` | `""` | Yes | Limites de mémoire totales autorisées dans l'espace de noms. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '4096Mi'). |
| `quota_max_pods` | `"20"` | Yes | Nombre maximal de pods (inclut les pods Job et CronJob). |
| `quota_max_services` | `"10"` | Yes | Nombre maximal de Services. |
| `quota_max_pvcs` | `"5"` | Yes | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota sur le nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est défini sur true. (ex. : '5') |

Ce module intègre également les limites de nombre d'objets dans le formulaire (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`).

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # server (2) + UI + room for a RollingUpdate surge of the server
quota_cpu_limits      = "8"
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"
quota_memory_limits   = "16Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
```

Attendu : `Used` affiche les pods du serveur et de l'UI, bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-4}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant que quoi que ce soit ne change.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris l'UI et d'éventuels Jobs. Un quota dimensionné exactement pour les pods en cours d'exécution bloque le rollout suivant du serveur, car le nouveau pod démarre avant que l'ancien ne s'arrête.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** voir ce qui maintient un serveur Temporal à réplica unique disponible malgré des interruptions volontaires, et ce qu'apportent les paramètres de répartition.

**Vous allez :** confirmer qu'il n'y a pas de PodDisruptionBudget avec un seul réplica · ajouter des contraintes de répartition de topologie et les lire sur la spécification du pod.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget Kubernetes. Recommandé pour les déploiements Temporal en production. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal de pods disponibles pendant les interruptions (par ex., '1'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints à la spécification du pod. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la répartition de topologie. |

**What applies here.** Le socle crée un PodDisruptionBudget uniquement lorsque
`max_instance_count` est supérieur à 1 (`App_GKE/pdb.tf`), et le serveur reste à un seul réplica (Lab 4),
de sorte que `enable_pod_disruption_budget` et `pdb_min_available` n'ont aucun effet. Une mise à niveau de nœud
évince le pod et le Deployment le redémarre sur les mêmes bases de données ; les workflows reprennent
là où ils s'étaient arrêtés et les workers réessayent leurs connexions. `enable_topology_spread` et
`topology_spread_strict` ajoutent des contraintes au modèle de pod, mais avec un seul pod, il n'y a rien
à répartir.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod intègre les contraintes, le pod du serveur est donc remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`* (Groupe 9), qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
```

#### Points de vigilance {#watch-out-for-7}

- Augmenter le nombre de réplicas pour obtenir un PDB n'est pas pris en charge sur cette image tout-en-un (Lab 4).

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** lire les sondes qui déterminent quand le serveur est démarré et en vie, comprendre pourquoi les champs de sonde du formulaire ne les modifient pas et ajouter une surveillance basée sur des métriques.

**Vous allez :** lire les sondes TCP sur le pod en cours d'exécution · constater que `health_check_config` et `startup_probe_config` sont sans effet ici · ajouter une règle d'alerte personnalisée · comprendre pourquoi le test de disponibilité n'a rien à vérifier.
**Temps :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez qu'une personne soit notifiée par l'alerte.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité. Le composant Temporal Frontend expose du gRPC sur le port 7233 — les sondes TCP sont recommandées de préférence à HTTP. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage. Temporal a besoin de temps pour effectuer les vérifications de schéma au démarrage. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. |
| `alert_policies` | `[]` | Yes | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**The probes are fixed in the Temporal configuration.** `temporal.tf` définit la sonde de démarrage
(TCP 7233, délai initial de 30 s, 10 tentatives espacées de 30 s — 5 minutes pour la première configuration du schéma)
et la sonde de vivacité (TCP 7233, délai de 60 s, toutes les 60 s, 3 échecs) directement, et le
socle lit ses sondes à partir de cette configuration. **`health_check_config` et
`startup_probe_config` sont transmis au socle mais ne sont jamais utilisés** — les modifier ne change
rien. TCP est le bon choix : le frontend utilise gRPC, une sonde HTTP échouerait donc.

**The uptime check** sonde une URL publique. Avec les valeurs par défaut, il n'y en a aucune (pas de Gateway, pas
d'adresse IP externe), de sorte que `uptime_check_config` ne crée rien. Surveillez plutôt Temporal via l'alerte ci-dessous
et à travers les journaux (logs).

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Une règle d'alerte est créée ; le pod n'est pas remplacé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}'
# tcpSocket port 7233 on both; periodSeconds 30 / 60
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Pour aller plus loin {#explore-further-5}

- Modifiez `health_check_config.period_seconds` et appliquez : la sonde active conserve `periodSeconds: 60`.
  C'est le comportement sans effet décrit par ce lab.
- L'interface utilisateur dispose de sa propre sonde de démarrage HTTP sur `/` (définie par le module) ; lisez-la avec
  `kubectl get deploy "$UI" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}'`.

#### Points de vigilance {#watch-out-for-8}

- Si un premier démarrage prend plus de 5 minutes (instance Cloud SQL lente, nombreux shards), la
  sonde de démarrage supprime le pod en plein milieu de la configuration et le démarrage suivant reprend. Aucun champ de formulaire ne permet de
  prolonger ce délai.
- Les clés non déclarées sur l'objet `alert_policies` sont ignorées sans erreur.

#### Rétablir {#revert-8}

```hcl
alert_policies = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** contrôler l'interface web (Web UI) ajoutée par le module, exécuter des jobs ponctuels dans l'ordre ainsi qu'un CronJob planifié, et ajouter un service compagnon à côté de l'interface utilisateur.

**Vous allez :** épingler la version de l'interface utilisateur · ajouter une chaîne ordonnée de jobs (Temporal n'en propose aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un compagnon `nginx` et constater que l'interface utilisateur est conservée.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Les jobs Kubernetes s'exécutent avant le serveur Temporal. Il n'y a pas de job d'initialisation de schéma intégré — tout ce dont le serveur a besoin avant de démarrer doit être fourni ici. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `deploy_temporal_ui` | `true` | Yes | Déploie la Web UI Temporal (temporalio/ui) aux côtés du serveur. L'image du serveur avec configuration automatique n'inclut PAS l'interface utilisateur. Celle-ci ne comporte pas de système de connexion et peut lire les charges utiles des workflows et les interrompre ; elle est donc interne au cluster (ClusterIP) : ouvrez-la avec kubectl -n &lt;namespace> port-forward svc/&lt;service>-ui 8080:8080. |
| `temporal_ui_version` | `"2.34.0"` | Yes | Tag d'image pour la Web UI Temporal (temporalio/ui). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. Fusionnés avec la Web UI Temporal déployée automatiquement (contrôlée par deploy_temporal_ui). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

**The Web UI is a module-supplied sibling.** `main.tf` transmet au socle
`concat(<the UI>, var.additional_services)`, de sorte que tout ce que vous ajoutez est annexé et l'interface utilisateur est conservée
pendant que `deploy_temporal_ui = true`. Le socle nomme le Deployment et le Service de chaque compagnon
`<SERVICE>-<name>` — d'où `$UI` = `<SERVICE>-ui`. L'interface utilisateur se voit attribuer
`TEMPORAL_ADDRESS = <SERVICE>:7233` (le Service frontend dans le même espace de noms) et est `ClusterIP` car le module
la marque comme interne. Choisissez un `name` autre que `ui` pour vos propres compagnons.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
temporal_ui_version = "2.34.0"        # the default; set another temporalio/ui tag to change it
initialization_jobs = [
  {                                   # Temporal has no default job, so nothing needs restating
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. De nouveaux jobs, un CronJob, un Deployment et un Service pour `nginx`, ainsi qu'un déploiement progressif (rollout) du serveur (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`* pour les jobs et CronJobs, et sur `N8N_AI` (exécuté de manière représentative le 2026-11-18) pour un compagnon fourni par le module maintenu aux côtés de ceux ajoutés par l'utilisateur ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $UI, $SERVICE-nginx
kubectl get deploy "$UI" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …temporalio/ui…:2.34.0
kubectl get deploy "$UI" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep TEMPORAL_ADDRESS
```

#### Pour aller plus loin {#explore-further-6}

- `deploy_temporal_ui = false` supprime le Deployment et le Service de l'interface utilisateur ; le serveur n'est pas affecté.
- Un job est l'endroit tout indiqué pour enregistrer un espace de noms Temporal destiné à vos workers à l'aide de l'outil CLI `temporal`
  en ciblant `$SERVICE:7233`. *Code uniquement.*

#### Points de vigilance {#watch-out-for-9}

- Les init jobs s'exécutent en même temps que le serveur ; sur GKE, ils ne bloquent pas le Deployment. Un job qui
  appelle le frontend doit effectuer des nouvelles tentatives jusqu'à ce que le serveur ait achevé son premier démarrage.
- L'interface utilisateur ne possède pas de système de connexion, et `TEMPORAL_CSRF_COOKIE_INSECURE = true` lui permet de fonctionner en HTTP standard
  via un transfert de port (port-forward). Ne donnez jamais d'adresse externe au compagnon de l'interface utilisateur.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []           # the UI stays: the module adds it itself
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer lautorisation binaire (Binary Authorization) pour cette application, observer son comportement, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization en mode `ALWAYS_ALLOW` et relire la stratégie du cluster et du projet · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur (trigger) Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour Cloud Build. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub pour Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application Cloud Build GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée du déclencheur (Advanced Trigger Config). |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline managé Google Cloud Deploy. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la stratégie par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la stratégie du projet exige des attestation (attestations). Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` est un champ masqué que ce module déclare mais ne transmet jamais au
socle (Annexe), de sorte que le mode est toujours la valeur par défaut du socle, à savoir `ALWAYS_ALLOW`.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non modifiable sans recréation). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La stratégie du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
kubectl get pods -n "$NS"                                      # server and UI still Running
```

**Cela ne bloque rien en soi.** Avec la stratégie par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la stratégie du projet exige des attestations et que le cluster vérifie les images ; ces deux éléments sont configurés dans `Services_GCP`. Ensuite, le serveur, l'interface utilisateur et tous les autres pods sont soumis à la même politique.

Le déclencheur de CI/CD construit une image à partir du Dockerfile de **votre** dépôt. Temporal est déployé à partir d'une image amont pré-construite et ce module n'embarque aucun Dockerfile, le pipeline n'a donc de sens que si vous maintenez votre propre image de serveur.

#### Présentation de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`. L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison et un espace de noms (namespace) par étape.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail du projet.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan (plan time).
- Sous Cloud Deploy, le module refuse tout Service `LoadBalancer` (`validation.tf`), car les manifestes d'étape génèrent leur propre Service.
- Les noms des bases de données sont définis par ce module, et non par le socle, de sorte que rien ne garantit à chaque étape de Cloud Deploy ses propres bases de données : chaque étape s'exécuterait sur les deux mêmes. *Lu dans le code ; non testé.*

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Group 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** constater que les paramètres NFS n'ont rien à stocker pour Temporal.

**Vous allez :** confirmer qu'aucun volume NFS n'est monté · lire ce que son activation ajouterait.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). Non requis pour Temporal. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` a pour valeur par défaut `false`. Son activation monte l'export NFS de Services_GCP
à l'emplacement `nfs_mount_path` (`/mnt/nfs`), où Temporal n'écrit rien, et bascule la
stratégie de mise à jour inférée sur `Recreate`. Redis, hébergé conjointement par le serveur NFS, est désactivé de force par
ce module (`enable_redis = false` dans `main.tf`). Laissez le NFS désactivé.

#### Étape 1 — Configurer {#step-1--configure-11}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-11}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `Homepage_GKE` (exécuté de manière représentative le 18/11/2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[?(@.nfs)].name}{"\n"}'   # empty
podenv | grep -E "^(NFS_SERVER_IP|REDIS_HOST)=" || echo "no NFS or Redis variables"
```

#### Rétablir {#revert-11}

Rien à rétablir.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application et le monter dans le pod du serveur avec GCS Fuse, puis observer ce que Temporal fait — et ne fait pas — avec celui-ci.

**Vous allez :** créer un bucket · le monter à `/srv/gcs` · écrire un fichier depuis le pod et le retrouver dans le bucket.
**Durée :** 25 min · **Coût :** faible (stockage de bucket) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. Non requis pour Temporal. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés CMEK KMS pour le chiffrement du stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK pour Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs les plus récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Si défini sur true, supprime automatiquement d'Artifact Registry les images de conteneurs sans étiquette (untagged).  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt sur la valeur de Services_GCP, à savoir 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées d'Artifact Registry. Définir sur 0 pour désactiver la suppression basée sur l'âge. (par ex. 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt sur la valeur de Services_GCP, à savoir 30. |

Temporal n'écrit rien dans un bucket — son état réside dans PostgreSQL — et `create_cloud_storage`
a pour valeur par défaut `false`. Le bucket de sauvegardes `gcs-<service>-backups` existe quoi qu'il arrive. Ce lab illustre
le mécanisme ; un bucket n'est utile à Temporal que si vous ajoutez vos propres outils (par exemple un
job d'archivage ou d'export) qui y écrivent.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
}]
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (avertissement : `create_cloud_storage` et `storage_buckets` ne sont pas modifiables sans recréation). Un bucket est créé et le pod du serveur est recréé avec le conteneur d'accompagnement (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -- sh -c 'id; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

Si l'écriture échoue avec `Permission denied`, le serveur ne s'exécute pas en tant que root : ajoutez les options `uid=`/`gid=`
correspondant à l'utilisateur affiché par `id`. *L'utilisateur du serveur n'a pas été enregistré dans les
enregistrements réutilisés.*

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` n'est **pas** modifiable sans recréation et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé applique sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes          = []
storage_buckets      = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage = false
```

### Lab 15 — Backend de base de données (Groupe 15) {#lab-15--database-backend-group-15}

> **Objectif :** consulter les bases de données, l'utilisateur et le nombre de shards d'historique utilisés par Temporal, découvrir quels champs ne peuvent jamais être modifiés et voir ce dont la visibilité Elasticsearch a besoin.

**Vous allez :** lister les deux bases de données et l'utilisateur sur l'instance partagée · lire le nombre de shards depuis le pod · découvrir la règle de nommage et sa limite · parcourir l'activation de la visibilité Elasticsearch.
**Temps :** 20 min · **Coût :** aucun (Elasticsearch, si vous l'ajoutez, fait l'objet de son propre déploiement) · **Prérequis / configuration externe :** aucun ; un point de terminaison Elasticsearch 7 ou 8 accessible depuis le cluster pour la partie optionnelle.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_database_name` | `"none"` | Oui | Non utilisé pour Temporal — les bases de données sont gérées par Temporal_Common. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le vrai nom de la base de données à partir du seul NOM DE SERVICE (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"none"` | Oui | Non utilisé pour Temporal — l'utilisateur de la base de données est géré par Temporal_Common. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent le vrai utilisateur à partir du seul NOM DE SERVICE (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Non utilisé pour Temporal — la génération du mot de passe est gérée par Temporal_Common. AVERTISSEMENT : modifier ceci sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Non utilisé pour Temporal. |
| `postgres_extensions` | `[]` | Oui | Non utilisé pour Temporal. |
| `enable_mysql_plugins` | `false` | Oui | Non utilisé pour Temporal. |
| `mysql_plugins` | `[]` | Oui | Non utilisé pour Temporal. |
| `sql_instance_name` | `""` | **Non** | [Temporal] Nom d'une instance Cloud SQL PostgreSQL existante. Lorsqu'il est défini, contourne la découverte automatique par libellé et cible cette instance spécifique indépendamment des libellés. Laissez vide pour découvrir automatiquement l'instance gérée par Services_GCP (nécessite le libellé managed-by=services-gcp sur l'instance Cloud SQL). Définissez ceci explicitement si la découverte automatique échoue ou si l'instance n'a pas été créée par Services_GCP. (par ex. 'cloud-sql-postgres-c6d78a6f') |
| `temporal_database_name` | `""` | **Non** | [Temporal] Nom de la base de données de persistance principale de Temporal. Laissez vide pour générer automatiquement à partir du préfixe de ressource du déploiement (recommandé — évite les collisions lorsque plusieurs déploiements Temporal partagent une instance Cloud SQL). À définir explicitement uniquement lors du ciblage d'une base de données préexistante. (par ex. 'apptemporaldemo1a2b3c4d') |
| `temporal_visibility_database_name` | `""` | **Non** | [Temporal] Nom de la base de données de visibilité de Temporal. Laissez vide pour générer automatiquement sous la forme &lt;resource_prefix>_visibility. À définir explicitement uniquement lors du ciblage d'une base de données préexistante. (par ex. 'apptemporaldemo1a2b3c4d_visibility') |
| `temporal_db_user` | `""` | **Non** | [Temporal] Nom d'utilisateur PostgreSQL pour les connexions au serveur Temporal. Laissez vide pour générer automatiquement à partir du préfixe de ressource du déploiement (suit la norme de nommage app&lt;name>&lt;tenant>&lt;id>). À définir explicitement uniquement lors de l'utilisation d'un utilisateur préexistant. (par ex. 'apptemporaldemo1a2b3c4d') |
| `num_history_shards` | `4` | **Non** | [Temporal] Nombre de shards d'historique. Doit être une puissance de deux et ne peut pas être modifié après le déploiement. Détermine le degré de parallélisme pour le traitement du service d'historique. Utilisez 4 pour la démo/le dev ; 512 ou plus pour la production. (par ex. 4, 512) |
| `enable_elasticsearch` | `false` | Oui | [Temporal] Active Elasticsearch en tant que magasin de visibilité avancé, débloquant la recherche textuelle dans les workflows et les attributs de recherche personnalisés. Lorsqu'il est faux, Temporal utilise la base de données de visibilité PostgreSQL (visibilité standard). Nécessite un cluster Elasticsearch 7.x ou 8.x accessible — utilisez Elasticsearch_GKE ou définissez elasticsearch_url sur un point de terminaison externe. |
| `elasticsearch_url` | `""` | Oui | [Temporal] Point de terminaison HTTP du cluster Elasticsearch utilisé pour la visibilité avancée. Requis lorsque enable_elasticsearch est vrai. Accepte une URL complète ou un couple host:port nu — les deux formats produits par Elasticsearch_GKE sont pris en charge. (par ex. 'http://10.0.0.5:9200' ou '10.0.0.5:9200') |
| `elasticsearch_version` | `"v7"` | Oui | [Temporal] Chaîne de version majeure d'Elasticsearch transmise au serveur Temporal. Doit correspondre au cluster auquel vous vous connectez. Utilisez 'v7' pour Elasticsearch 7.x ou 'v8' pour Elasticsearch 8.x. Utilisé uniquement lorsque enable_elasticsearch est vrai. (par ex. 'v7') |
| `elasticsearch_index_visibility` | `"temporal_visibility_v1"` | Oui | [Temporal] Nom de l'index Elasticsearch pour le magasin de visibilité avancé. Temporal crée automatiquement cet index au premier démarrage lorsque enable_elasticsearch est vrai. (par ex. 'temporal_visibility_v1') |

**Quels champs sont actifs.** Les champs de base de données du socle situés en haut de ce tableau
(`application_database_name`, `application_database_user`, `database_password_length`,
extensions et plugins) ne font rien : on indique au socle `database_type = "NONE"`. Les
champs `[Temporal]` proviennent de ce module et sont actifs :

- **`sql_instance_name`** — vide signifie que l'instance PostgreSQL de Services_GCP est découverte par ses
  libellés ; définissez-le pour utiliser une instance spécifique.
- **`temporal_database_name`, `temporal_visibility_database_name`, `temporal_db_user`** — vide
  signifie qu'ils sont déduits du préfixe **tenant** : l'utilisateur et la base de données principale `<prefix>`, la base de données de
  visibilité `<prefix>_visibility` (par exemple `demo1a2b3c4d`). Les descriptions indiquent que
  cela « suit la norme de nommage app-name-tenant-id » et évite les collisions entre les déploiements
  Temporal ; cela ne fait ni l'un ni l'autre lorsque deux déploiements Temporal partagent un tenant. Le nom de l'application
  ne fait pas partie des noms déduits, de sorte qu'un second Temporal dans le même tenant (un autre
  `application_name`) essaierait de créer le même utilisateur et les mêmes bases de données. Donnez à un second déploiement
  son propre tenant, ou définissez explicitement les trois noms. *Lu à partir du code ; non exercé.*
- **`num_history_shards`** (par défaut 4, une puissance de deux) est écrit dans les métadonnées du cluster lors
  du premier démarrage et **ne peut pas être modifié par la suite**. 4 convient à un lab ; les installations en production
  choisissent 512 ou plus dès le départ.
- **`enable_elasticsearch`** et les trois champs `elasticsearch_*` basculent le magasin de visibilité
  (recherche de workflows) de la base de données de visibilité PostgreSQL vers Elasticsearch.

Le mot de passe (32 caractères, lettres et chiffres) est généré par ce module, stocké sous forme de
`secret-<prefix>-<application_name>-temporal-db-password`, et injecté en tant que `POSTGRES_PWD`.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier pour la relecture. Pour la partie Elasticsearch optionnelle, avec un point de terminaison que
vous exécutez déjà (par exemple le `Elasticsearch_GKE` du catalogue exposé en interne) :

```hcl
enable_elasticsearch           = true
elasticsearch_url              = "http://<es-internal-ip>:9200"   # required: see Watch out for
elasticsearch_version          = "v7"                             # v7 or v8, matching your cluster
elasticsearch_index_visibility = "temporal_visibility_v1"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun pour la relecture. Avec Elasticsearch : **Update** ; le pod du serveur redémarre avec `ENABLE_ES`,
`ES_SEEDS`, `ES_PORT`, `ES_VERSION` et `ES_VIS_INDEX`. ~5 minutes. *Code uniquement — aucun enregistrement
n'a activé Elasticsearch.*

#### Étape 3 — Vérifier {#step-3--verify-13}

*Observé sur Temporal dans l'enregistrement GKE du 2026-08-12 (un pod `1/1` sur Cloud SQL) et la campagne de solutions du 2026-07-30 (UI → frontend → Cloud SQL) ; les commandes ci-dessous lisent les mêmes objets.*

```bash
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
# <PREFIX> and <PREFIX>_visibility
podenv | grep -E "^(NUM_HISTORY_SHARDS|DBNAME|VISIBILITY_DBNAME|POSTGRES_USER|ENABLE_ES|ES_SEEDS)="
gcloud secrets versions access latest --secret="secret-${PREFIX}-${APP}-temporal-db-password" --project="$PROJECT" | wc -c   # 32
```

#### Pour aller plus loin {#explore-further-7}

- Explorez l'intérieur avec Cloud SQL Studio dans la console, en vous connectant en tant que `<PREFIX>` avec le
  mot de passe ci-dessus, et listez les tables de `<PREFIX>` (par exemple `executions`, `history_node`) —
  *code uniquement ; les noms de tables proviennent du schéma de Temporal*.

#### Points de vigilance {#watch-out-for-12}

- **`num_history_shards`, les noms des bases de données et l'utilisateur ne sont pas update-safe.** Les modifier
  pointe Temporal vers un nouveau magasin vide — chaque workflow en cours d'exécution et tout l'historique restent dans
  les anciennes bases de données.
- **`enable_elasticsearch = true` avec un `elasticsearch_url` vide est accepté au moment du plan.** Le
  format de l'URL n'est validé que lorsqu'elle n'est pas vide, le serveur démarre donc avec un
  `ES_SEEDS` vide et est censé échouer. *Code uniquement.*
- Le basculement du magasin de visibilité ne copie pas les enregistrements de visibilité existants ; les workflows démarrés
  avant le basculement peuvent ne pas être recherchables.

#### Rétablir {#revert-13}

```hcl
enable_elasticsearch = false
elasticsearch_url    = ""
```

---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** comprendre pourquoi les champs de rotation des mots de passe et d'alias de variables d'environnement du socle n'ont aucun effet sur Temporal.

**Vous allez :** confirmer qu'aucune tâche (job) de rotation et aucune variable d'alias n'existent · découvrir comment faire pivoter manuellement le mot de passe de la base de données de Temporal.
**Temps :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique des secrets. Ne s'applique pas lorsque database_type est défini sur NONE. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après une rotation de mot de passe avant de redémarrer les pods. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La rotation et les alias `db_*_env_var_name` agissent sur la base de données gérée par le socle ; or, le socle est configuré sur `database_type = "NONE"`, il n'y en a donc pas. Les paramètres de base de données de Temporal arrivent sous les noms propres de Temporal (`POSTGRES_SEEDS`, `POSTGRES_USER`, `POSTGRES_PWD`, `DBNAME` — Tâche 2), il n'a donc besoin d'aucun alias. `enable_auto_password_rotation` ne crée rien, et le mot de passe de Temporal — géré par le propre `random_password` de ce module — n'est jamais soumis à rotation. Traitez le mot de passe généré comme fixe.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Homepage_GKE` (exécuté de référence le 2026-11-18)* pour le parcours du socle sans base de données ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjobs,jobs -n "$NS"                     # no rotation job
podenv | grep -E "^DB_(HOST|NAME|USER|PASSWORD)=" || echo "no foundation DB_ variables"
```

#### Points de vigilance {#watch-out-for-13}

- Faire pivoter le mot de passe manuellement implique de le modifier sur l'utilisateur Cloud SQL **et** dans les deux secrets lus par le serveur, puis de redémarrer le pod ; le module réappliquerait sa propre valeur lors du prochain apply. Considérez le mot de passe généré comme figé.

#### Rétablir {#revert-14}

Rien à annuler.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde du socle n'a aucune action ici, et comment protéger les deux bases de données de Temporal.

**Vous allez :** confirmer qu'aucun CronJob de sauvegarde n'existe · découvrir le rôle des champs d'import ici · effectuer une sauvegarde Cloud SQL à la demande.
**Temps :** 15 min · **Coût :** faible (stockage de sauvegarde) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planning cron de sauvegarde. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'importation de base de données unique. Non applicable pour Temporal. |
| `backup_source` | `"gcs"` | Yes | Source de l'import de sauvegarde. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le compartiment (bucket) de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce compartiment avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

L'export de base de données du socle agit sur la base qu'il gère ; avec `database_type = "NONE"`, il n'y en a pas, aucun CronJob `db-export` n'est donc créé, peu importe la valeur de `backup_schedule`. Un site sans base de données obtient une sauvegarde de fichiers (`files-export`) lorsqu'il dispose de son propre disque, d'un disque partagé ou de son propre compartiment (bucket) ; Temporal ne possède aucun des trois, il n'y a donc aucun job de sauvegarde du tout, et `backup_retention_days` n'a aucune action (il s'agit de l'âge après lequel un job de sauvegarde supprime ses propres archives, et non d'une règle de cycle de vie de compartiment). `enable_backup_import = true` est refusé au moment du plan (*plan time*) :
*"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore into."* Le compartiment de sauvegardes `gcs-$SERVICE-backups` est tout de même créé. *Lu depuis le code du socle (`App_GKE/files_backup.tf`, `validation.tf`) ; non exécuté sur Temporal.*

Les bases de données de Temporal résident sur l'instance partagée Services_GCP, elles sont donc couvertes par **les sauvegardes automatisées de cette instance**, et peuvent être exportées individuellement.

#### Étape 1 — Configurer {#step-1--configure-15}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-15}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Les jobs manquants sont lus depuis le code du socle ; les commandes Cloud SQL sont standard et n'ont pas été exécutées pour ce guide.*

```bash
kubectl get cronjobs -n "$NS"                                     # no …-db-export, no …-files-export
gcloud sql backups list --instance="$INSTANCE" --project="$PROJECT" --limit=5
gcloud sql export sql "$INSTANCE" "gs://gcs-$SERVICE-backups/temporal-$(date +%Y%m%d).sql.gz" \
  --database="$PREFIX" --project="$PROJECT"
gcloud sql export sql "$INSTANCE" "gs://gcs-$SERVICE-backups/temporal-visibility-$(date +%Y%m%d).sql.gz" \
  --database="${PREFIX}_visibility" --project="$PROJECT"
```

L'export nécessite que le compte de service de l'instance Cloud SQL dispose d'un accès en écriture sur le compartiment ; accordez `roles/storage.objectAdmin` sur le compartiment à ce compte si l'export signale une erreur de permission.

#### Points de vigilance {#watch-out-for-14}

- Une restauration au niveau de l'instance rétablit **toutes** les bases de données de l'instance partagée, et pas seulement celle de Temporal. Restaurez plutôt une seule base de données à partir d'un export.
- Le compartiment de sauvegardes est supprimé avec le déploiement ; conservez les exports importants ailleurs.

#### Rétablir {#revert-15}

Rien à annuler.

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** voir le plan refuser les scripts SQL personnalisés sur un module dont la base de données du socle est `NONE`.

**Vous allez :** activer la fonctionnalité et lire l'erreur au moment du plan · apprendre à exécuter du SQL sur les bases de données de Temporal à la place.
**Temps :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Non utilisé pour Temporal. |
| `custom_sql_scripts_bucket` | `""` | Yes | Non utilisé pour Temporal. |
| `custom_sql_scripts_path` | `""` | Yes | Non utilisé pour Temporal. |
| `custom_sql_scripts_use_root` | `false` | Yes | Non utilisé pour Temporal. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket"
custom_sql_scripts_path   = "sql/"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* (`App_GKE/validation.tf`). Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Code uniquement* — la protection est lue à partir de `App_GKE/validation.tf`.

Pour exécuter du SQL sur les bases de données de Temporal, utilisez Cloud SQL Studio en tant qu'utilisateur `<PREFIX>`. Ne modifiez pas les tables de Temporal à la main ; son schéma est géré par son propre outil d'installation.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** choisir la manière dont les workers accèdent au frontend Temporal — à l'intérieur du cluster ou via un équilibreur de charge interne — et observer le refus d'un point de terminaison public par le plan.

**Vous allez :** lire l'adresse interne au cluster · basculer le frontend vers un `LoadBalancer` interne et lire son IP privée · voir le plan refuser un `LoadBalancer` public et une Gateway sans IAP.
**Temps :** 30 min · **Coût :** un petit équilibreur de charge interne tant qu'il existe · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `false` | **No** | Crée une Gateway publique (nip.io ou vos domaines) devant le frontend Temporal. Temporal ne disposant d'aucune authentification propre, cela est refusé au moment du plan sauf si enable_iap = true. Désactivé par défaut : les workers atteignent le frontend à l'intérieur du cluster ou via un LoadBalancer interne (service_type = LoadBalancer conserve l'annotation Internal). |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `false` | Yes | Provisionne une adresse IP externe statique globale. Utile uniquement lorsque service_type est LoadBalancer. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

**Les trois modes d'accès.**

1. **Dans le cluster (par défaut).** Les workers s'exécutant dans le même cluster GKE se connectent à `$SERVICE.$NS.svc.cluster.local:7233`. Rien ne sort du cluster.
2. **Équilibreur de charge interne.** `service_type = "LoadBalancer"` conserve le `service_annotations` par défaut (`networking.gke.io/load-balancer-type = Internal`), de sorte que le frontend obtient une adresse RFC 1918 sur le VPC. Les workers situés ailleurs sur le VPC — y compris les services Cloud Run dotés d'un accès VPC direct (Direct VPC egress) — peuvent l'atteindre ; l'Internet ne le peut pas.
3. **Une Gateway avec IAP** (Lab 20) — la seule option publique, et refusée sans IAP.

`validation.tf` applique cette règle : une Gateway (provenant de `enable_custom_domain`, `enable_cdn` ou `enable_cloud_armor`) nécessite `enable_iap = true`, et en l'absence de Gateway, un `LoadBalancer` doit obligatoirement porter l'annotation Internal.

**`reserve_static_ip`.** Sa description indique qu'elle est *"uniquement utile lorsque service_type est LoadBalancer"*. L'adresse qu'elle réserve est externe, ce qu'un équilibreur de charge interne ne peut pas utiliser — conservez-la à `false` avec l'option interne. **`network_tags`** (valeur par défaut `["nfsserver"]`) est transmis au socle et ne modifie rien sur les nœuds Autopilot.

#### Étape 1 — Configurer {#step-1--configure-17}

Observez d'abord la protection : définissez `service_type = "LoadBalancer"` **et** `service_annotations = {}`, puis faites un **Update** — le plan échoue : *"A LoadBalancer Service without the networking.gke.io/load-balancer-type = Internal annotation (or any LoadBalancer under enable_cloud_deploy) puts Temporal's unauthenticated frontend on the internet. …"* Appliquez ensuite la configuration prise en charge :

```hcl
service_type = "LoadBalancer"          # keep the default Internal annotation
# service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }   (the default)
reserve_static_ip = false
```

#### Étape 2 — Appliquer {#step-2--apply-17}

Le formulaire avertit : `service_type` n'est pas update-safe. Le Service du frontend est recréé en tant qu'`LoadBalancer` interne. Comptez environ 5 minutes, plus quelques minutes pour l'adresse.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`* pour le Service ; les protections de Temporal ont été testées par plan lors de leur ajout (2026-11-18), et l'équilibreur de charge interne n'a pas été appliqué sur Temporal.

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE LoadBalancer, EXTERNAL-IP 10.x.x.x (private), PORT 7233
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
```

Depuis une machine virtuelle ou un pod du même VPC, `temporal operator namespace list --address <that-ip>:7233` doit répondre. *Code uniquement.*

#### Pour aller plus loin {#explore-further-8}

- Essayez `enable_custom_domain = true` avec `enable_iap = false` : le plan échoue — *"Temporal has no authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone run and terminate workflows. …"*

#### Points de vigilance {#watch-out-for-15}

- N'importe quel élément du VPC peut désormais accéder à un serveur Temporal non authentifié. Considérez le VPC comme la limite de confiance, ou utilisez le mTLS propre à Temporal (non configuré par ce module).
- L'interface Web (Web UI) reste `ClusterIP` ; ce paramètre n'affecte que le frontend.
- Sous Cloud Deploy, tout `LoadBalancer` est refusé (Lab 12).
- Chaque équilibreur de charge interne utilise une règle de transfert ; les projets soumis à des quotas stricts de règles de transfert peuvent les épuiser lors de campagnes d'envergure.

#### Rétablir {#revert-17}

```hcl
service_type = "ClusterIP"
```

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** comprendre la seule option publique autorisée par le module — une Gateway devant le frontend avec IAP — et ce qu'elle permet ou non.

**Vous allez :** lire la configuration · voir ce que l'IAP protégerait · comprendre pourquoi cela ne publie pas l'interface Web (Web UI).
**Temps :** 15 min (lecture) · **Cost** : un load balancer global, une IP globale et un certificat si appliqué · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement).

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP). Non recommandé pour Temporal gRPC — préférez une network policy. |
| `iap_authorized_users` | `[]` | Oui | Liste blanche des utilisateurs IAP. |
| `iap_authorized_groups` | `[]` | Oui | Liste blanche des groupes IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour l'IAP. |
| `iap_support_email` | `""` | Oui | Adresse e-mail du support pour l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

**Ce que cela ferait.** Avec `enable_iap = true` et `enable_custom_domain = true`, la validation
passe et le module socle crée une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `nip.io`
(ou votre `application_domains`), acheminant le trafic HTTPS vers le Service du frontend via HTTP/2
(`container_protocol = "h2c"`), avec l'IAP sur le backend. Les appelants doivent alors présenter une identité
Google acceptée par l'IAP. Les workers du SDK gRPC devraient joindre un jeton d'identité émis par l'IAP à
chaque appel, ce que les SDK Temporal ne font pas d'eux-mêmes. La sonde de santé (health check) de la Gateway suivrait
la sonde TCP fixe.

**Ce que cela ne fait pas.** La Gateway achemine uniquement vers le frontend. L'interface Web (Web UI) reste `ClusterIP` ;
l'IAP ne la publie pas.

La description du champ indique que l'IAP est *"Non recommandé pour Temporal gRPC — préférez une network policy"*.
Sur ce module, la validation fait de l'IAP le **seul** moyen de disposer d'une Gateway, et la network
policy coupe Temporal de sa base de données (Lab 6). Préférez le load balancer interne (Lab 19).

#### Step 1 — Configure (only if you have the OAuth client) {#step-1--configure-only-if-you-have-the-oauth-client}

```hcl
enable_custom_domain    = true
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour**. ~10 minutes, plus jusqu'à une heure pour le certificat. *Code uniquement sur Temporal :
l'enregistrement du 12-08-2026 indiquait que son groupe IAP nécessitait une configuration externe.*

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`* (Groupe 20) pour l'IAP sur une Gateway ; jamais appliqué sur Temporal.

```bash
kubectl get gateway,httproute,gcpbackendpolicy -n "$NS"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.iap}{"\n"}'   # enabled: true
```

#### Points de vigilance {#watch-out-for-16}

- Le rôle d'accès IAP est accordé au niveau du **projet**.
- Un certificat pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-18}

```hcl
enable_custom_domain    = false
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** comprendre pourquoi Cloud Armor et le CDN nécessitent l'IAP sur ce module, et ce qu'ils protègeraient.

**Vous allez :** voir le plan refuser Cloud Armor sans IAP · lire ce que la règle ajouterait par-dessus le Lab 20.
**Temps :** 10 min · **Coût :** une règle Cloud Armor si appliquée · **Prérequis / configuration externe :** IAP comme dans le Lab 20 pour appliquer quoi que ce soit.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR administrateur autorisées pour l'accès privilégié. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN. Non applicable pour Temporal gRPC. |

`enable_cloud_armor` et `enable_cdn` activent tous deux la Gateway, donc sur ce module, les deux sont
refusés sauf si `enable_iap = true` (la protection du Lab 19). Une fois l'IAP en place, Cloud Armor associerait
la `<SERVICE>-waf-policy` du module (règles OWASP, interdiction basée sur le débit et règle d'autorisation pour
`admin_ip_ranges`) au backend de la Gateway. Le CDN n'a aucun sens pour une API gRPC.

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true      # with enable_iap = false: refused at plan time
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour**. Le plan échoue avec l'erreur "Gateway-needs-IAP" du Lab 19. Rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Code uniquement* — la protection est `validation.tf` dans ce module, testée par plan lors de son ajout
(18-11-2026). Cloud Armor lui-même est *vérifié sur `App_GKE`*.

#### Points de vigilance {#watch-out-for-17}

- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement associée.
- Les règles OWASP inspectent le contenu des requêtes HTTP ; sur du trafic gRPC, elles risquent de bloquer des charges utiles légitimes. *Non testé.*

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
enable_cdn         = false
```

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données (data-access) et les relire · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-20}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secret; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé le VPC-SC, le journal d'application (apply log) contient un avertissement lorsque le périmètre est ignoré, et les sorties (outputs) de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images et les lectures de Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workloads** — le serveur et l'UI :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Ne procédez pas au scale-out du serveur.** `max_instance_count` reste à 1 (Lab 4). Pour modifier sa taille, éditez
   `cpu_limit`/`memory_limit` et cliquez sur **Update** (Mettre à jour) ; le pod est remplacé.

3. **Mettez à niveau Temporal** en modifiant `application_version` d'une version mineure à la fois, après
   avoir exporté les deux bases de données (Lab 17). Le pod est remplacé et le script d'installation migre les
   schémas au démarrage.

4. **Connectez les workers** à `$SERVICE.$NS.svc.cluster.local:7233` depuis l'intérieur du cluster, ou à l'adresse
   de l'équilibreur de charge interne (Lab 19) depuis le VPC. Enregistrez un espace de noms Temporal pour eux
   (le script d'installation crée `default`).

5. **Ouvrez une session de base de données** pour inspection :

   ```bash
   gcloud secrets versions access latest --secret="secret-${PREFIX}-${APP}-temporal-db-password" --project="$PROJECT"
   echo "Instance $INSTANCE, database and user $PREFIX"
   ```

   Connectez-vous dans la console avec ces éléments : Cloud SQL → l'instance → Cloud SQL Studio. La base de données n'a
   pas d'adresse publique, donc `gcloud sql connect` ne peut pas l'atteindre.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — le serveur consigne des lignes JSON pour les quatre services dans un flux unique :

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50
   kubectl logs -n "$NS" deploy/"$UI" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (Logs Explorer) (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard** et **Alerting → Policies**. **Cloud SQL → your instance → Monitoring** affiche les connexions et la charge du serveur. Il n'y a pas de test de disponibilité (uptime check) (Lab 10).

3. **Vue propre à Temporal** — l'interface Web (Task 2, étape 3) affiche les workflows, les files d'attente de tâches (task queues) et l'historique.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance enregistrés pour ce module.

- **Redémarrages de pod lors du premier démarrage.** La sonde de démarrage (startup probe) accorde 5 minutes pour la configuration
  du schéma. Lisez les journaux pour les étapes de configuration et toute erreur de base de données :
  `kubectl logs -n "$NS" "$WL" --previous | tail -50`.
- **Le serveur attend la base de données indéfiniment.** Le script d'installation interroge PostgreSQL jusqu'à ce qu'il
  réponde. Vérifiez que `POSTGRES_SEEDS` correspond à l'IP privée de l'instance, que `PGSSLMODE=require` et
  les variables `*_TLS_*` sont toujours définies (Lab 5), et que `enable_network_segmentation` est désactivé
  (Lab 6).
- **`password authentication failed`.** Comparez l'utilisateur Cloud SQL `<PREFIX>` avec le secret
  (Lab 16) ; un mot de passe modifié manuellement d'un côté ou de l'autre rompt la connexion.
- **L'UI se charge mais affiche une erreur de connexion.** L'UI atteint `$SERVICE:7233` ; confirmez que le pod
  du serveur est Ready (Prêt) et lisez `TEMPORAL_ADDRESS` de l'UI (Lab 11).
- **Pods en attente (Pending) (`Insufficient cpu`).** Le serveur à 2 vCPU et l'UI ont besoin d'espace sur Autopilot ; sur un
  petit projet, l'UI a attendu que d'autres applications soient réduites (enregistrement du 30/07/2026).
- **Le plan refuse un changement mentionnant "unauthenticated frontend".** C'est la protection propre au
  module (Lab 19) : utilisez `ClusterIP`, un `LoadBalancer` interne ou une passerelle avec IAP.
- **Un paramètre a été "appliqué" mais rien n'a changé :** `health_check_config`/`startup_probe_config` (les
  sondes sont fixes), `container_resources` (non transmis), les champs de base de données du socle,
  `network_tags`, `cloud_armor_policy_name`, les paramètres de rétention du registre et les clés d'objet mal orthographiées (supprimées silencieusement).
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non un problème de mémoire saturée (qui signale `OOMKilled`).
- **Échec de la mise en miroir des images :** examinez **Cloud Build → History** ; la charge de travail conserve son image précédente.

Consultez la section *Configuration Pitfalls* du guide de configuration pour les pièges spécifiques aux paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : les charges de travail du serveur et de l'UI, l'espace de noms, les **deux bases de données Temporal et leur utilisateur sur l'instance Cloud SQL partagée** (tout l'historique des workflows), le secret du mot de passe, le bucket de sauvegardes, les jobs Kubernetes, tout équilibreur de charge interne et les objets de surveillance. L'instance Cloud SQL elle-même et le reste de **Services_GCP** sont gérés séparément et ne sont pas supprimés. **Exportez d'abord les bases de données** si vous avez besoin de l'historique (Lab 17).

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms |
| Lab 17 | Exports copiés en dehors du bucket de sauvegardes | Supprimez-les là où vous les avez mis |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; stratégie de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                                    # NotFound
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"                # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | Oui | Description lisible par l'homme de ce déploiement de module. Affichée dans l'interface de la plateforme. |
| `module_documentation` | voir `variables.tf` | Oui | URL renvoyant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Répertorie les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP en miroir 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Services GCP et Kubernetes utilisés par ce module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Lorsqu'il est faux, seuls les utilisateurs répertoriés dans shared_users peuvent le voir et le déployer. |
| `require_services_gcp_module` | `true` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Exige que le module Services_GCP soit déployé avant ce module. Lorsque défini sur vrai (true), le déploiement échoue au moment de la simulation (plan) avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur ; utilisé pour les liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP depuis des scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform n'a pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `container_port` | `7233` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Non utilisé directement — le port gRPC du frontend Temporal (7233) est codé en dur comme le port du service. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour le verrouillage. Utilisé uniquement lorsque enable_binary_authorization est vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `container_build_config` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_resources` | voir `variables.tf` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Limites plus `cpu_request`, `mem_request` optionnels (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Les requêtes utilisent les limites par défaut. |
| `database_type` | `"POSTGRES"` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Modifier le moteur par la suite pointe l'application vers une autre base de données vide. |
| `enable_cloudsql_volume` | `true` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `enable_redis` | `false` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai d'attente externe du build. Définissez-le au moins sur la durée d'exécution propre au job plus une marge. |
| `network_name` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `redis_auth` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit par conséquent le construire lui-même avec le mot de passe intégré. |
| `redis_host` | `""` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la machine virtuelle NFS Services_GCP). |
| `redis_port` | `"6379"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Port ; validé en tant que nombre au moment du plan. |
| `sql_instance_base_name` | `"app-sql"` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Nom de base pour une instance intégrée (autonome uniquement). |
| `extra_service_ports` | `[]` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut à une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | **Non transmis par ce wrapper — la valeur par défaut du socle s'applique.** Budget temporel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant que le moindre travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la propre valeur par défaut d'App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers les destinataires et apposez des labels d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes générées |
| Lab 3 — Identité d'application | Renommez ce que voient les opérateurs sans toucher aux noms de ressources, et comprenez ce qu'implique un changement de version de Temporal |
| Lab 4 — Exécution et mise à l'échelle | Dimensionnez le serveur tout-en-un via les champs actifs ici, et comprenez pourquoi il reste à un seul réplica |
| Lab 5 — Variables d'environnement et secrets | Transmettez au serveur des paramètres supplémentaires et un secret Secret Manager, et identifiez les variables intégrées qu'il ne faut pas surcharger |
| Lab 6 — Configuration du backend GKE | Ajustez les paramètres du Service et du déploiement, et comprenez pourquoi la segmentation réseau isole Temporal de sa base de données |
| Lab 7 — StatefulSet / PVC | Comprenez pourquoi Temporal n'a pas besoin de disque par pod, et ce qu'apporteraient les paramètres du StatefulSet |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec un ResourceQuota dimensionné pour le serveur, l'interface utilisateur et un déploiement |
| Lab 9 — Fiabilité | Comprenez pourquoi un réplica unique n'a pas de PodDisruptionBudget, et ce qu'apportent les paramètres de répartition |
| Lab 10 — Observabilité | Lisez les sondes TCP fixes, comprenez pourquoi les champs de sonde du formulaire sont inactifs, et ajoutez une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Fixez la version de l'interface Web, exécutez des jobs ordonnés et un CronJob, et ajoutez un composant adjacent à l'interface utilisateur |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; étudiez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Constatez que les paramètres NFS n'ont rien à stocker pour Temporal |
| Lab 14 — Cloud Storage | Provisionnez un bucket et montez-le dans le pod avec GCS Fuse, et observez ce que Temporal en fait |
| Lab 15 — Backend de base de données | Consultez les bases de données propres à Temporal, son utilisateur et le nombre de shards d'historique, et apprenez quels champs ne peuvent jamais changer |
| Lab 16 — Configuration de la base de données | Comprenez pourquoi les champs de rotation et d'alias d'environnement du socle n'ont aucun effet sur Temporal |
| Lab 17 — Sauvegarde et maintenance | Comprenez pourquoi la sauvegarde du socle n'a aucune action ici, et comment sauvegarder les bases de données de Temporal |
| Lab 18 — Scripts SQL personnalisés | Observez le plan refuser les scripts SQL personnalisés sur un module dont la base de données du socle est `NONE` |
| Lab 19 — Accès et réseau | Choisissez la méthode par laquelle les workers rejoignent le frontend — au sein du cluster ou via un équilibreur de charge interne — et voyez le plan refuser une option publique |
| Lab 20 — Identity-Aware Proxy | Découvrez la mise en place du frontend derrière une Gateway avec IAP, la seule option publique autorisée par le module |
| Lab 21 — Cloud Armor et CDN | Comprenez pourquoi Cloud Armor et le CDN nécessitent IAP sur ce module, et ce qu'ils protègeraient |
| Lab 22 — VPC Service Controls et journaux d'audit | Activez les journaux d'audit du projet ; étudiez un périmètre VPC Service Controls en mode simulation (dry-run) |
