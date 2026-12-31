---
title: "OnlyOffice sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer OnlyOffice sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et nettoyage."
---

<!-- translated-from: docs/labs/OnlyOffice_GKE.md @ ce7fdd13 sha256:ce5d9999f0ae -->

# OnlyOffice sur GKE Autopilot — Guide de lab {#onlyoffice-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/OnlyOffice_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 à 2) environ 50 à 70 minutes, principalement consacrées à l'attente du build de l'image, du premier déploiement, du premier démarrage lent de Document Server et du certificat de la Gateway ; chaque lab thématique dure 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

ONLYOFFICE Document Server est le moteur open-source d'édition et de conversion qui alimente ONLYOFFICE
Docs : il restitue et permet la coédition de documents Word, Excel et PowerPoint dans le navigateur et convertit entre différents formats, pour le compte d'une **application hôte** (Nextcloud, Seafile, un système de gestion de documents ou votre propre code) qui détient les fichiers et les utilisateurs. Il ne comporte **aucun compte utilisateur ni interface d'administration propre** ; les intégrateurs communiquent avec lui via HTTP et signent chaque requête à l'aide d'un secret JWT partagé.

Le module **OnlyOffice sur GKE Autopilot** l'exécute sur le cluster GKE Autopilot partagé sous forme de **StatefulSet** (car `stateful_pvc_enabled = true`) servant du trafic HTTP sur le port **80** (le serveur nginx fourni avec l'image), doté d'un disque persistant de 20 GiB sur `/var/www/onlyoffice/Data`, du partage NFS partagé sur `/opt/onlyoffice/storage`, de Redis sur le serveur NFS partagé, et de Cloud SQL pour PostgreSQL 15 accessible via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1`. Il est publié par l'intermédiaire d'une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'une fine surcouche : les composants de Document Server proviennent de la configuration de l'application OnlyOffice partagée —

- une **image personnalisée** construite avec Cloud Build `FROM onlyoffice/documentserver:<tag>` (l'argument de build `ONLYOFFICE_VERSION` ; `application_version = "latest"` est épinglé à `8.3.3`), qui ajoute un script de démarrage et corrige l'attente de la base de données du lanceur du fournisseur (nécessaire sur le socket de Cloud Run ; sans effet ici) ;
- le script de démarrage (`cloud-entrypoint.sh`), qui mappe le paramètre `DB_PASSWORD` de la plateforme sur le paramètre `DB_PWD` de Document Server, et `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` sur `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASS`, pointe le stockage de fichiers de Document Server vers le partage NFS (`OO_STORAGE_DIR`), puis délègue au script `run-document-server.sh` propre à l'image — lequel crée le schéma de base de données au premier démarrage et lance nginx, les services de documents et de conversion ainsi qu'un RabbitMQ interne sous supervisord ;
- le job `db-init`, qui crée le rôle et la base de données PostgreSQL ;
- un secret généré, le **secret JWT** (`secret-<tenant><hash>-onlyoffice-jwt-secret`), avec `JWT_ENABLED=true`, `JWT_HEADER=Authorization`, `JWT_IN_BODY=true` et `WOPI_ENABLED=false` ;
- les sondes : HTTP `GET /healthcheck` pour le démarrage (délai de 90 s, jusqu'à 40 échecs espacés de 15 s) et de vivacité — et, le socle mettant en miroir la sonde de vivacité, pour la vérification de santé de la Gateway.

Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités d'édition d'ONLYOFFICE. Il s'agit de plusieurs labs en un : chacun déploie et vérifie un socle de référence, puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployer une configuration de référence avec les valeurs par défaut et la vérifier, y compris la récupération du secret JWT et l'exécution d'une requête signée. Tout le monde réalise cette partie.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables du formulaire de déploiement, numéroté selon le groupe (Lab 4 = Groupe 4). Après la configuration de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler.
- **Partie 3 — Exploiter, observer, dépanner, nettoyer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer OnlyOffice avec les valeurs par défaut, récupérer le secret JWT, effectuer une requête signée et identifier toutes les ressources créées | 50–70 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource pour l'attribution des coûts, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alertes/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer la relocalisation automatique des valeurs ayant l'apparence de secrets dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement de la base de données, de Redis et des chemins de la Gateway | 25 min | Non | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Découvrir ce que contient (et ne contient pas) le disque persistant du StatefulSet de référence, et prouver qu'une écriture survit au remplacement d'un pod | 30 min | Déjà inclus dans la référence (disque de 20 GiB) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau de nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/healthcheck` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés sans perdre `db-init`, un CronJob planifié et un service connexe joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prouver que le stockage de fichiers de Document Server sur NFS survit au remplacement d'un pod, et comprendre pourquoi NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis atteignent Document Server et les noms qu'il lit réellement, et pourquoi Redis ne peut pas être désactivé | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Identifier l'identité de la base de données de Document Server, y ajouter des alias de variables d'environnement et faire pivoter son mot de passe sans interrompre le service | 30–40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob de sauvegarde, exécuter une sauvegarde de la base de données et du disque à la demande, et observer ce qu'une restauration lit | 25 min | Faible (bucket de sauvegarde) | Aucun (la restauration nécessite votre propre dump) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Comprendre l'équilibreur de charge Gateway API et le certificat `nip.io` de la référence, déplacer Document Server vers votre propre domaine et contrôler son IP statique | 40 min | Non (déjà inclus dans la référence) | Propre domaine (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google devant Document Server avec IAP, et comprendre pourquoi cela bloque l'intégration de serveur à serveur | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les injections SQL et les XSS et applique une limitation de débit (rate-limiting), et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer ONLYOFFICE Document Server depuis la plateforme RAD, récupérer son secret JWT, prouver que les requêtes signées fonctionnent et que les requêtes non signées sont refusées, et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Prouver que le stockage des fichiers de Document Server réside sur le partage NFS et survit au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail (workload), le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS qui héberge également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de déployer cela vous-même au préalable — la plateforme détecte automatiquement si le service existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque de 20 Gio.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail, ainsi que l'URL d'un fichier `.docx` accessible publiquement pour le test de conversion de la Tâche 2.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="onlyoffice"         # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="sts/$SERVICE"                   # Document Server runs as a StatefulSet (the PVC is on by default)
export JWT_SECRET_NAME="secret-${PREFIX}-${APP}-jwt-secret"
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme réévalue le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sans risque ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce marquage affiche un avertissement avant toute modification, car celle-ci risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** en indiquant le nom des variables en erreur, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'URL d'accès (endpoint), ou un test écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (en vert) sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Une application réussie ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) utilise les valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Document Server (2 vCPU / 4 Gio) (`min_instance_count = 1`, `max_instance_count = 1` — le Lab 4 en explique la raison) ; un **StatefulSet** avec un disque `standard-rwo` de 20 Gio à `/var/www/onlyoffice/Data` ; un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy relié à l'instance PostgreSQL 15 partagée ; le partage NFS à `/opt/onlyoffice/storage`, qui sert également de stockage de fichiers pour Document Server ; Redis sur le serveur NFS ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; le secret JWT et le mot de passe de la base de données dans Secret Manager, synchronisés dans l'espace de noms ; ainsi qu'un bucket `gcs-<service>-backups` pour le CronJob de sauvegarde (`create_cloud_storage = false`, donc aucun bucket de données).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **OnlyOffice (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux (logs) en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'en est pas doté, puis construit l'image avec Cloud Build (`FROM onlyoffice/documentserver:8.3.3`), crée les secrets JWT et de base de données, l'espace de noms et les secrets Kubernetes synchronisés depuis Secret Manager, exécute le job `db-init` (rôle et base de données), puis crée le StatefulSet (dont le PVC est créé en même temps), son service et la Gateway. Au premier démarrage, Document Server crée son propre schéma ; la sonde de démarrage (startup probe) laisse environ 11 minutes pour cette opération. Un premier déploiement prend environ **30 à 45 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`2/2` — Document Server et le proxy Cloud SQL), un PVC de 20 Gio, un job `db-init` terminé, les CronJobs `…-files-export` (la sauvegarde planifiée) et `…-db-export` (suspendu), ainsi qu'une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire à partir de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Document Server est créé en tant que `ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21). `URL` est l'adresse que vous communiquez aux applications hôtes.

Paramètres du Groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **No** | ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **No** | Identifiant du tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé pour le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères du compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

Le Document Server ne possède pas de page de connexion ni d'administrateur à créer. Les étapes du premier démarrage sont :
confirmer qu'il est sain, récupérer le secret JWT que chaque appelant doit partager, et prouver qu'une
requête signée fonctionne tandis qu'une requête non signée est refusée.

1. **Santé (Health).** `/healthcheck` est le chemin des sondes de démarrage et de vivacité (liveness) ainsi que de la vérification de santé de la Gateway, qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"     # expect 200
   ```

   > Un certificat géré par Google et une Gateway tout juste créés peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthcheck`.

2. **Vérifier ce qui a été indiqué au Document Server** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in DB_TYPE DB_HOST DB_PORT DB_NAME DB_USER JWT_ENABLED JWT_HEADER WOPI_ENABLED REDIS_HOST REDIS_PORT NFS_SERVER_IP OO_STORAGE_DIR; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|JWT_SECRET)$"'
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint
   ```

   Attendu : `DB_TYPE=postgres` ; `DB_HOST=127.0.0.1` (le sidecar proxy) ; `DB_NAME` et `DB_USER`
   les noms préfixés par le locataire (tenant) créés par le socle (pas `onlyoffice`) ; `JWT_ENABLED=true`,
   `WOPI_ENABLED=false` ; `REDIS_HOST` égal à `NFS_SERVER_IP` ; `OO_STORAGE_DIR=/opt/onlyoffice/storage` ;
   et les deux noms de secrets présents. Le journal de démarrage (start-up log) affiche `Using external Redis at <ip>:6379`,
   et `…/App_Data/cache/files -> /opt/onlyoffice/storage (shared, durable)`. *`REDIS_SERVER_HOST` défini sur l'IP du serveur NFS a été observé dans le socle de référence du 10/09/2026.*

3. **Récupérer le secret JWT.** Chaque application hôte que vous connectez (Nextcloud, Seafile, la vôtre)
   doit être configurée avec cette valeur et avec `$URL` comme adresse du Document Server :

   ```bash
   export OO_JWT=$(gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT")
   echo "${#OO_JWT} characters"   # 48: the module generates it once and keeps it
   ```

4. **Prouver que le JWT est appliqué.** Demandez au Document Server de convertir un `.docx` public en PDF, d'abord
   sans jeton, puis signé avec le secret (HS256 sur `{"payload": <request>}`, envoyé dans l'en-tête
   `Authorization` que `JWT_HEADER` nomme) :

   ```bash
   export DOCX_URL="<a-public-docx-url>"
   export URL
   python3 - <<'PY'
   import base64, hashlib, hmac, json, os, time, urllib.request
   b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
   body = {"async": False, "filetype": "docx", "outputtype": "pdf",
           "key": "lab-%d" % int(time.time()), "title": "lab.docx", "url": os.environ["DOCX_URL"]}
   def call(headers):
       req = urllib.request.Request(os.environ["URL"] + "/ConvertService.ashx",
                                    data=json.dumps(body).encode(), method="POST",
                                    headers={"Content-Type": "application/json", "Accept": "application/json", **headers})
       return urllib.request.urlopen(req, timeout=120).read().decode()
   print("unsigned:", call({}))
   head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
   claims = b64(json.dumps({"payload": body}).encode())
   sig = b64(hmac.new(os.environ["OO_JWT"].encode(), (head + "." + claims).encode(), hashlib.sha256).digest())
   print("signed:  ", call({"Authorization": "Bearer " + head + "." + claims + "." + sig}))
   PY
   ```

   Attendu : l'appel non signé renvoie un objet d'erreur avec le code `-8` (jeton invalide) ; l'appel signé
   renvoie `endConvert: true` et un `fileUrl` pointant vers ce service. *Une requête
   non signée rejetée avec `Error -8`, et une conversion signée par JWT aboutissant sur le partage, ont
   été observées dans le socle de référence du 10/09/2026 ; la requête exacte
   utilisée à l'époque n'est pas enregistrée, ce script constitue donc l'API de conversion ONLYOFFICE documentée plutôt
   qu'un rejeu.* Téléchargez rapidement le PDF depuis `fileUrl` — voir la note `secretString` à la
   tâche 5.

5. **Voir ce que le socle de référence a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # the app and the proxy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /opt/onlyoffice/storage /var/www/onlyoffice/Data
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /opt/onlyoffice/storage
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Attendez-vous à un système de fichiers NFS sur `/opt/onlyoffice/storage` contenant `data/` et `forgotten/` une fois qu'une
   conversion a été exécutée, ainsi qu'à un disque bloc sur `/var/www/onlyoffice/Data` ; au bucket de sauvegardes ; et aux
   secrets JWT et de mot de passe de base de données. *Le partage contenant `data/conv_…` et `forgotten/` après une
   conversion signée, et le PVC ne contenant que 36 Ko de fichiers de clés WOPI, ont été observés dans le
   socle de référence du 10/09/2026.*

**Ne faites jamais pivoter le secret JWT à la légère.** Chaque application hôte connectée en détient une copie ; une nouvelle
valeur rompt chaque intégration tant que chaque hôte n'est pas mis à jour.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes d'imputation des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance doit être accordé. |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (par ex. &#123; environment = "dev", team = "support" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour en place** sur l'espace de noms, le StatefulSet, les objets de compte de service (Service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord dont le titre se termine par `GKE Dashboard`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/healthcheck" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent être des clés/valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. Le Document Server n'a pas d'utilisateurs propres ; les personnes autorisées à y accéder sont contrôlées par le secret JWT, IAP (Lab 20) et Cloud Armor (Lab 21), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"onlyoffice"` | **Non** | Identifiant interne de l'application. Doit être en minuscules. (par ex., 'onlyoffice') |
| `application_display_name` | `"ONLYOFFICE Document Server"` | Oui | Nom explicite de l'application. (par ex., 'ONLYOFFICE Document Server') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'application. (par ex., 'ONLYOFFICE Document Server sur GKE Autopilot') |
| `application_version` | `"latest"` | Oui | Tag d'image ONLYOFFICE Document Server. À incrémenter pour déclencher la construction d'une nouvelle image. 'latest' est épinglé à un tag correct au moment du build. (par ex., '8.3.3') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Document Server"   # shows up in the dashboard title
application_description  = "Document Server for the lab"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le tableau de bord est mis à jour en place et la description est enregistrée dans la
configuration de l'application ; aucune ressource de charge de travail n'est renommée. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Document Server"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version (version pin) :** définissez `application_version = "8.3.3"` — la même version amont à laquelle `latest`
  est épinglé, mais une chaîne de tag différente. Surveillez **Cloud Build → History** pour observer un nouveau build (l'argument de
  build est `ONLYOFFICE_VERSION`), puis confirmez le nouveau tag :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Toute autre
  valeur doit être un tag existant pour `onlyoffice/documentserver`, sinon le build échoue.
- **Un rebuild n'est pas un redéploiement.** Avec `application_version = "latest"`, un rebuild (par exemple
  après la modification du script de démarrage) pousse une nouvelle image sous le **même** tag, de sorte que le
  modèle de pod (pod template) ne change pas et que le pod en cours d'exécution n'est pas remplacé. L'enregistrement du 10/09/2026 a observé
  exactement ce comportement sur GKE. `imagePullPolicy: Always` n'aide qu'une fois qu'un pod redémarre : exécutez
  `kubectl rollout restart "$WL" -n "$NS"` après un tel rebuild, et vérifiez le journal de démarrage
  du nouveau pod.

#### Points de vigilance {#watch-out-for-1}

- Une augmentation de version reconstruit l'image (rebuild) — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le Document Server est un StatefulSet avec un seul réplica, de sorte qu'un déploiement progressif (rollout) arrête l'ancien pod avant que le
  nouveau ne démarre : attendez-vous à une interruption de plusieurs minutes (démarrage du Document Server) à chaque
  changement de version. Les éditeurs ouverts se reconnectent lorsqu'il est de nouveau en ligne.
- `application_name` nomme l'espace de noms, le StatefulSet, la base de données et les secrets ; le modifier
  remplace l'ensemble d'entre eux et rend orpheline l'URL configurée de chaque hôte.

#### Rétablir {#revert-1}

```hcl
application_display_name = "ONLYOFFICE Document Server"
application_description  = "ONLYOFFICE Document Server - collaborative online office document editing on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Maîtriser le nombre et la taille des réplicas, choisir entre mise à l'échelle horizontale (HPA) et verticale (VPA), et comprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Vous allez :** comprendre pourquoi le Document Server n'exécute qu'un seul réplica par défaut · activer des limites minimales et maximales plus élevées pour le HPA et observer l'apparition d'un deuxième réplica · augmenter le délai d'expiration de l'équilibreur de charge · modifier la taille du réplica et le voir être remplacé · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque réplica supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les demandes) et dispose de son propre disque de 20 GiB · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans interruption | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Réglez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des réplicas (VPA) pour l'ajustement automatique des demandes de CPU et de mémoire. |
| `container_image_source` | `"custom"` | Oui | Détermine l'origine de l'image de conteneur. 'prebuilt' (préconstruite) ou 'custom' (personnalisée). |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de pods. Conservez 1 : les utilisateurs d'un même document doivent se trouver dans le même pod. |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser l'image construite ou par défaut. |
| `container_port` | `80` | Oui | Port TCP sur lequel le serveur de documents ONLYOFFICE (nginx) écoute à l'intérieur du conteneur. Par défaut à 80. |
| `container_resources` | voir `variables.tf` | Oui | Limites et demandes de CPU/mémoire pour le conteneur OnlyOffice. |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pour la réponse d'un réplica backend. (par ex., 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP pour le backend du service Kubernetes. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry. Toujours vrai pour OnlyOffice (image Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy pour les connexions PostgreSQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du socket Unix Cloud SQL Auth Proxy. (par ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource de service Kubernetes. |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées à la ressource de service Kubernetes. |

**Notes sur le module.** Conservez `container_image_source = "custom"` : le build est ce qui ajoute le script de démarrage qui associe les paramètres de base de données et de Redis et déplace le stockage de fichiers sur NFS ; l'image standard démarrerait sans eux. Conservez `container_port = 80` (le nginx de l'image) et `enable_cloudsql_volume = true` (le sidecar proxy autour duquel le chemin de démarrage est conçu ; le chemin TCP sans lui n'a pas été testé sur ce module).

**Pourquoi un seul réplica.** L'édition communautaire conserve un document ouvert, ainsi que les utilisateurs qui s'y trouvent, dans la mémoire d'un seul réplica, et chaque réplica signe les liens de téléchargement avec son propre secret. Mesuré sur Cloud Run le 2026-12-27 : avec deux conteneurs en cours d'utilisation, l'ouverture du document s'est soldée par "Download failed" (Échec du téléchargement) (403) ; avec un seul, six navigateurs ont édité le même document et ont vu le texte des uns et des autres. Redis n'aide pas : cette édition ne l'utilise pas.

#### Étape 1 — Configurer {#step-1--configure-2}

Cette étape augmente volontairement les limites minimale et maximale pour illustrez le HPA en action. N'éditez pas de documents pendant que deux réplicas s'exécutent, et rétablissez la configuration ensuite.

```hcl
min_instance_count = 2          # HPA floor: a second pod (and a second PVC) starts
max_instance_count = 2          # HPA ceiling / cost cap — opt-in, the default is 1
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "4000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "8Gi"
  cpu_request  = "2000m"
  mem_request  = "4Gi"          # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le StatefulSet à 2 réplicas ; le deuxième réplica (`$SERVICE-1`) obtient son propre PVC et nécessite tout le temps de démarrage du Document Server. Environ 10 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 2  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA indique un minimum et un maximum de 2, et deux réplicas s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur autorisée) : les réplicas sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au stade du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found** (Aucune ressource trouvée).
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de sonde, sinon le déploiement ne devient jamais Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables à la création** sur un déploiement en cours d'exécution : apply vert, pas de différence, aucun changement.
- Sur Autopilot, vous payez pour les **demandes** (requests). Si vous laissez les demandes non définies, elles deviennent égales aux limites.
- `max_instance_count` multiplié par les connexions de base de données par réplica doit rester inférieur à `max_connections` de Cloud SQL.
- La réduction d'échelle laisse le PVC de `$SERVICE-1` derrière lui (les StatefulSets conservent leurs disques) ; supprimez-le pour cesser de payer : `kubectl delete pvc -n "$NS" <the-pvc-of-pod-1>` (listez-les avec `kubectl get pvc -n "$NS"`).

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA revient à un seul réplica.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au réplica en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du réplica.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans interruption | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques injectées dans le conteneur OnlyOffice. (par ex., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Oui | Références Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création ou la mise à jour d'un secret. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthcheck"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le réplica est redéployé (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / <the service URL>/healthcheck / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>/healthcheck
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un réplica qui est `2/2 Running` constitue en soi une preuve ici : un `secretKeyRef` résoluble empêche un réplica de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en l'espace d'environ 1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez le rejet par la synchronisation.
- **Le Document Server lit ses propres paramètres à partir de l'environnement** au démarrage (par exemple `JWT_ENABLED`, `WOPI_ENABLED`). En définir un ici remplace la valeur du module : définir `WOPI_ENABLED = "true"` devrait activer le point de terminaison de découverte WOPI, qui renvoie 404 dans la configuration de référence (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/hosting/discovery"`). *Lecture de code uniquement ; non exécuté sur un module.* Ne définissez jamais `JWT_ENABLED = "false"` sur un déploiement accessible.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du réplica échoue.
- `secret_rotation_period` ne fait tourner aucun secret — il planifie uniquement des notifications.
- `explicit_secret_values` est déclaré dans ce module mais n'est pas transmis : les valeurs que vous y placez ne sont pas créées (Annexe).
- Les valeurs mises en rotation parviennent au Secret Kubernetes en ~2 minutes mais n'atteignent le **réplica** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms (namespace) du Document Server avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que le Document Server joint toujours Cloud SQL, Redis et NFS, et que le chemin de la Gateway fonctionne toujours ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. (par exemple, « Deployment » ou « StatefulSet ») |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer le conteneur de force. (par exemple, 60) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre les pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par exemple, 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : « RollingUpdate » (zéro interruption, deux Pods se chevauchent brièvement) ou « Recreate » (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod ne change que si vous modifiez la période de grâce, ce qui
redémarre le Document Server (plusieurs minutes de démarrage). 5 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and a signed conversion (Task 2 Step 4) still succeeds —
# it needs the database, Redis and the NFS share all at once
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                       # 200
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --since=10m | grep -i -E "ECONNREFUSED|ETIMEDOUT|redis.*error" | head
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge
et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre le Document Server directement — la connexion doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/healthcheck`.
- **Le Document Server émet également des appels sortants.** Il télécharge chaque document depuis l'application hôte et
  y envoie le callback de sauvegarde par requête POST. Un hôte situé en dehors du cluster est joint via les règles
  d'egress pour Internet ; un hôte situé dans un autre espace de noms de ce cluster ne figure pas dans la liste d'autorisation,
  vérifiez donc les règles d'egress avant d'en connecter un. *Lecture de code uniquement.*
- Lisez les règles d'egress et notez que la règle Cloud SQL cible la vraie IP privée de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier déplace l'application
  (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux
  valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` est déclaré mais **non utilisé** par ce module (sa description l'indique),
  et la référence est de toute façon un StatefulSet, qui remplace son pod unique un par un.
- Maintenez `workload_type` à `null` (ou `"StatefulSet"`) : avec `stateful_pvc_enabled = true`,
  `"Deployment"` fait échouer le plan.
- `session_affinity = "ClientIP"` est activé par défaut ; laissez-le activé, car chaque pod du Document Server
  conserve son propre état d'édition (Lab 4).
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** voir ce que contient le disque persistant du StatefulSet de référence — et ce qu'il ne contient pas — et prouver qu'une écriture sur celui-ci survit au remplacement d'un pod.

**Vous allez :** lire le StatefulSet et son PVC · comparer le disque avec le partage NFS · écrire un marqueur, remplacer le pod, relire le marqueur · déplacer le disque vers la classe HDD, moins chère, pour les nouveaux pods.
**Durée :** 30 min · **Coût :** le disque de 20 GiB de la référence (déjà en cours d'exécution) ; aucun coût supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active les modèles de PVC dans la spécification du StatefulSet. Défini par défaut à TRUE : le Document Server est une application multimédia/de stockage de données dont les données persistantes (documents, caches, index SQLite sous le répertoire de données) doivent résider sur un PVC BLOCK — gcsfuse corrompt les index SQLite/multimédia. Définir cette valeur à true sélectionne automatiquement workload_type=StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. (par exemple, « 20Gi ») |
| `stateful_pvc_mount_path` | `"/var/www/onlyoffice/Data"` | **Non** | Chemin à l'intérieur du pod où le PVC de bloc par pod est monté. Défini sur le répertoire de données du Document Server. (par exemple, « /var/www/onlyoffice/Data ») |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass pour les PVC du StatefulSet. (par exemple, « standard-rwo ») |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes headless pour des entrées DNS stables. Utilise par défaut la logique intégrée au module lorsqu'il est à null. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création des pods dans le StatefulSet. Utilise « OrderedReady » par défaut lorsqu'il est à null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilise par défaut la logique intégrée au module lorsqu'il est à null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définir à 0 pour laisser non défini. |

**À quoi sert réellement le disque.** La référence est déjà un StatefulSet doté d'un disque de 20 GiB à
`/var/www/onlyoffice/Data`. La description de `stateful_pvc_enabled` le justifie par « documents,
caches, index SQLite » et la corruption par gcsfuse ; or, le Document Server n'utilise pas SQLite, et ses documents
ainsi que son cache de conversion vont sur le **partage NFS** (Lab 13), car le script de démarrage
déplace `storage.fs.folderPath` là-bas. *Dans l'enregistrement du 10-09-2026, le PVC ne contenait que 36 Ko de fichiers de clés WOPI,
que rien ne lit lorsque WOPI est désactivé.* Le disque est inoffensif, mais ce n'est pas là que résident vos données.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
stateful_pvc_storage_class = "rad-hdd-rwo"   # HDD for NEW PVCs: keeps SSD_TOTAL_GB quota free (not "standard": no snapshot, so no backup)
stateful_headless_service  = true          # stable per-pod DNS names
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour (Update)**. Un Service headless est créé ; le StatefulSet lui-même n'est pas remplacé. Le PVC
existant conserve sa classe (voir la section *Watch out for*). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; one PVC Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/www/onlyoffice/Data /opt/onlyoffice/storage   # block disk + NFS
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/www/onlyoffice/Data /opt/onlyoffice/storage

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/www/onlyoffice/Data/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s   # Document Server's slow start
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/www/onlyoffice/Data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                    # 200 again
```

Attendez-vous à ce que le disque à l'emplacement `/var/www/onlyoffice/Data` soit petit par rapport au partage une fois les conversions
effectuées, et à ce que le marqueur survive au remplacement du pod.

#### Pour aller plus loin {#explore-further-5}

- Augmentez `min_instance_count` et `max_instance_count` à 2 (Lab 4 ; le maximum par défaut est 1) : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est
  Ready (`OrderedReady`) et obtient son **propre** PVC, désormais sur `rad-hdd-rwo` — le stockage par pod n'est pas
  un stockage partagé ; le partage NFS (Lab 13) l'est.
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue en signalant le conflit.
- **Désactivation du disque (lecture de code uniquement).** `stateful_pvc_enabled = false` bascule la
  charge de travail vers un Deployment — détruisant le StatefulSet, avec une interruption pendant le
  redémarrage du Document Server — et laisse l'ancien PVC derrière lui. Compte tenu de ce que contient le disque, cela ne fait perdre
  rien d'utile, mais cette opération n'a pas été exécutée sur ce module.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert et ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; un passage à zéro **conserve** les PVC.
- Ne déplacez pas `stateful_pvc_mount_path` sur `/opt/onlyoffice/storage` : un chemin ne peut pas porter deux
  volumes, et le plan le refuse.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement été appliqué : réexécutez **Update** sans modification ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
stateful_pvc_storage_class = "standard-rwo"
stateful_headless_service  = null
```

Supprimez le marqueur si vous le souhaitez :
`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /var/www/onlyoffice/Data/lab7-marker.txt`.
Les PVC des pods dont vous avez réduit l'échelle ne sont pas supprimés avec eux — utilisez `kubectl get pvc -n "$NS"` et supprimez
ceux dont vous n'avez plus besoin.

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant aux déploiements normaux de passer sans encombre.

**Vous allez :** créer une ressource ResourceQuota avec une marge de sécurité · lire l'utilisation actuelle par rapport à ce quota · constater que le plan rejette une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des requêtes CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites CPU autorisées sur l'ensemble des pods de l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des requêtes de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par ex. « 4Gi »). |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées sur l'ensemble des pods (doit utiliser un suffixe binaire, par ex. « 8Gi »). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "8"       # Document Server alone requests 2 vCPU / 4 GiB; leave room for
quota_cpu_limits      = "12"      # the proxy sidecar, the db-init Job, the backup CronJob
quota_memory_requests = "16Gi"    # binary suffix: "16Gi", never "16"
quota_memory_limits   = "24Gi"
```

`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont déclarés dans ce module mais **ne sont pas
transmis** (Annexe) : les définir n'ajoute rien au quota, ils sont donc omis ici.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le ou les pods en cours d'exécution — l'application et le sidecar proxy — bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant que quoi que ce soit ne change.
- Réduire le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et augmenter `min_instance_count` à 2 : le deuxième pod StatefulSet est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`), de même que le serait tout job démarré par le module. C'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Group 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à servir pendant les perturbations volontaires telles que les mises à niveau des nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité simultanée des pods. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (par ex. « 1 », « 50% »). |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods équitablement entre les zones. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise « DoNotSchedule » pour whenUnsatisfiable. |

**Avant d'ajouter un deuxième réplica,** lisez *Why more than one pod needs care* dans le Lab 4 : deux
pods Document Server conservent chacun leur propre état d'édition et leur secret de signature. Suivez ce lab pour en comprendre
le fonctionnement, puis revenez à un seul réplica par la suite.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 2      # opt-in: the default is 1
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est créé (le module l'ignore tant que `max_instance_count` vaut 1), le modèle de pod intègre les contraintes de répartition (déploiement progressif), et le HPA passe à 2. ~5-10 minutes. La base est un StatefulSet, vous pourriez donc voir l'erreur « Missing Resource Identity » du fournisseur — relancez **Update**. Le deuxième pod nécessite tout le temps de démarrage de Document Server et obtient son propre PVC.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-7}

- Définir `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, donc un seul pod ne peut jamais être évincé volontairement.
- Définir `pdb_min_available = "2"` avec `max_instance_count = 2` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.
- `topology_spread_strict = true` avec deux réplicas se planifie généralement encore sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque drainage et mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1, ce qui est la valeur par défaut.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

Supprimez ensuite le PVC du deuxième pod (`kubectl get pvc -n "$NS"`).

---

### Lab 10 — Observabilité (Group 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand Document Server est démarré, vivant et prêt — et que la vérification de santé de la Gateway reproduit — et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** voir quelles variables de sonde sont dynamiques (live) · allonger la sonde de vivacité et la relire sur le pod et la politique de la Gateway · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes pour ONLYOFFICE Document Server. L'image est lourde (Postgres/Redis/RabbitMQ/nginx/convertisseurs regroupés sous supervisord) et met du temps à être prête, la tolérance au démarrage est donc généreuse. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes pour ONLYOFFICE Document Server. |

**Quels paramètres de sonde sont dynamiques (live).** Dans ce module, `startup_probe` et `liveness_probe` sont les paramètres
dynamiques : la configuration OnlyOffice les transmet au socle, qui construit la sonde
de démarrage du pod à partir du premier, et ses sondes de vivacité **et** de disponibilité (readiness)
à partir du second — tout en reproduisant la sonde de vivacité dans le champ `HealthCheckPolicy` de la Gateway,
de sorte qu'une seule variable pilote à la fois kubelet et l'équilibreur de charge. Les deux utilisent par défaut HTTP `GET /healthcheck` sur le port 80 ; la sonde de démarrage attend 90 secondes,
puis autorise 40 échecs espacés de 15 secondes (soit environ 11 minutes), car Document Server démarre
plusieurs services et crée son schéma lors du premier lancement. `health_check_config` et
`startup_probe_config` ne sont pas utilisés par ce module.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/healthcheck"   # must return a literal 200 for the Gateway
  initial_delay_seconds = 120
  timeout_seconds       = 10
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = {
  enabled        = true
  path           = "/healthcheck"
  check_interval = "60s"         # note the field name: check_interval
  timeout        = "10s"
}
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

**Update**. Le modèle de pod change (le StatefulSet remplace son pod, avec le temps de démarrage
de Document Server), la HealthCheckPolicy est mise à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~10–15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /healthcheck, timeoutSeconds 10, periodSeconds 60
# startup:            path /healthcheck, initialDelaySeconds 90, periodSeconds 15, failureThreshold 40
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /healthcheck

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /healthcheck   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-8}

- Modifier `health_check_config` et appliquer : les sondes du pod et la HealthCheckPolicy ne changent pas —
  ce qui confirme quelle variable est dynamique ici.
- Interrompre volontairement la sonde de vivacité (`path = "/nope"`) : kubelet redémarre le conteneur toutes les
  `failure_threshold × period_seconds`, `kubectl get pods` montre l'augmentation des redémarrages, et la
  Gateway commence à répondre par des 503 une fois que le backend est marqué comme non sain. Rétablissez rapidement ; chaque
  redémarrage coûte le temps de démarrage complet de Document Server.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'point de terminaison (endpoint) possède un hôte public stable : ici, la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est silencieusement ignoré.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Conservez la sonde sur `/healthcheck` ou un autre chemin qui renvoie un 200 littéral : un chemin qui
  effectue une redirection maintient kubelet satisfait mais fait échouer la vérification de santé de la Gateway.
- Ne réduisez pas la tolérance de la sonde de démarrage : lors d'un premier démarrage, ou après un changement de version,
  Document Server a besoin de plusieurs minutes avant que `/healthcheck` ne réponde, et un pod tué par sa sonde de démarrage n'y parvient jamais.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des Jobs de configuration uniques dans un ordre contrôlé sans perdre le ou la `db-init` du module, un CronJob planifié et un service associé que le pod de Document Server atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (avec un remplacement équivalent du ou de la `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un ou une `nginx` associé(e) et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est false ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant que le service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou d'assistance déployés aux côtés d'OnlyOffice. La suppression d'une entrée disposant d'un persistent_volume supprime ce disque ainsi que ses données. |

**Comment le job propre au module est remplacé.** Vos jobs s'exécutent aux côtés du ou de la `db-init` propre d'OnlyOffice ; les jobs sont fusionnés par nom. Seul un de vos jobs nommé `db-init` le remplace, et il doit alors effectuer le même travail, comme décrit ci-dessous. Un ou une `script_path` relatif(ve) est résolu(e) à partir du répertoire du socle (`modules/App_GKE`) : `scripts/db-init.sh` récupérerait le script générique du **socle**, et non celui d'OnlyOffice, utilisez donc le chemin indiqué.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../OnlyOffice_Common/scripts/db-init.sh"   # resolved from modules/App_GKE
    execute_on_apply = true
    cpu_limit        = "1000m"
    memory_limit     = "512Mi"
    timeout_seconds  = 600
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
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

**Mise à jour**. Nouveaux Jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif de l'application (elle gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'   # http://<SERVICE>-nginx:80
kubectl run lab-nginx-test -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w "%{http_code}\n" "http://${SERVICE}-nginx:80"
# 200
```

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son ou sa `args` pour que le Job soit recréé). Les deux Jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` pousse Terraform à attendre l'**achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs que vous répertoriez dans `initialization_jobs` s'exécutent **aux côtés** du ou de la `db-init` intégré(e). Un job portant le même nom **remplace** celui intégré, il doit donc effectuer le même travail.
- `job_active_deadline_seconds` est déclaré mais n'est pas transmis (Annexe) ; c'est le ou la `timeout_seconds` propre d'un Job qui le borne.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply inchangé laisse les Jobs terminés tranquilles.
- Les pods associés comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les Jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.
- L'URL injectée d'un service associé est interne au cluster. Document Server ne l'utilise que si vous configurez quelque chose en ce sens ; le module ne le fait pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []          # the module's own db-init comes back
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire la politique du cluster et du projet · confirmer que les pods associés sont couverts par la même politique de cluster · parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour un déploiement automatique depuis GitHub. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. |
| `github_token` | `""` | Yes | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration avancée des déclencheurs — branches, fichiers, etc. |
| `enable_cloud_deploy` | `false` | **No** | Fasse basculer la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse chaque image s'exécuter. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestation. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré dans ce module mais **n'est pas transmis** (Annexe) : le mode de politique correspond à ce qu'indique déjà la politique Binary Authorization du projet, et `ALWAYS_ALLOW` lorsque le socle le crée.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et ils comptent alors pour chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière compris.
- Sous Cloud Deploy, chaque étape dispose de son propre espace de noms, de sa base de données et de son Document Server ; chaque application hôte doit pointer vers l'étape qu'elle utilise. *Lecture de code uniquement.*

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les versions proviennent uniquement du pipeline.
- Sous Cloud Deploy, le service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Vérifier que le partage NFS est le stockage de fichiers de Document Server, prouver qu'une conversion qui y est écrite survit au remplacement d'un pod, et comprendre que la machine virtuelle NFS fournit également Redis.

**Vous allez :** lire le contenu du partage et la ligne du journal de démarrage qui pointe le stockage vers celui-ci · lancer une conversion, remplacer le pod, relire les fichiers · comparer `NFS_SERVER_IP` à `REDIS_HOST` · renommer le volume.
**Temps :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** la conversion signée de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) pour le stockage des pièces jointes d'OnlyOffice. |
| `nfs_mount_path` | `"/opt/onlyoffice/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/opt/onlyoffice/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée (inline). (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce que fait réellement chaque paramètre dans ce module.**

- `enable_nfs` monte le répertoire par application du serveur NFS partagé sur `nfs_mount_path` et **joue un rôle crucial à deux égards**. Le wrapper transmet ce même chemin au conteneur sous le nom `OO_STORAGE_DIR`, et le script de démarrage fait du dossier de travail de Document Server (`App_Data/cache/files`) un lien vers celui-ci — les conversions et le stockage `forgotten` y sont hébergés. De plus, avec `redis_host` vide, le serveur NFS est également le serveur Redis (Lab 15) ; une vérification au moment du plan refuse `enable_nfs = false` sauf si vous indiquez un `redis_host`. Sa description mentionne « Cloud Filestore » ; en pratique, il s'agit de la machine virtuelle NFS partagée que `Services_GCP` fournit.
- `nfs_mount_path` déplace le point de montage **et** le stockage de fichiers ensemble, car tous deux lisent la même variable. Les fichiers déjà présents sur le partage restent là où ils sont. Il n'y a aucune raison de le déplacer.
- `nfs_volume_name` nomme simplement le volume dans la spécification du pod (pod spec).

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_volume_name = "lab-nfs-vol"      # a visible, harmless change to the pod spec
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le StatefulSet remplace son pod (plusieurs minutes de démarrage pour Document Server). Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /opt/onlyoffice/storage   lab-nfs-vol   (and the PVC at /var/www/onlyoffice/Data)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /opt/onlyoffice/storage   # an NFS filesystem
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "cache/files"                # -> /opt/onlyoffice/storage (shared, durable)

# Persistence across a pod replacement: run the signed conversion from Task 2 Step 4 first
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'du -sh /opt/onlyoffice/storage; ls /opt/onlyoffice/storage /opt/onlyoffice/storage/data | head -20'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'du -sh /opt/onlyoffice/storage; ls -ln /opt/onlyoffice/storage/data | head -20'   # same conv_… entries, uid 105

# NFS also carries Redis
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Sur GKE, le partage est passé de 4,0 Ko à 184 Ko après une conversion signée, contenant `data/conv_…` et `forgotten/`, dans la référence de base du 10-09-2026 ; l'étape de remplacement et de relecture ci-dessus ne faisait pas partie de cet enregistrement.*

#### Pour aller plus loin {#explore-further-11}

- Définissez `enable_nfs = false` alors que `redis_host` est vide : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` identiques signifient que le NFS joue un rôle crucial.
- Comptez les entrées `forgotten/` au fil du temps : ce sont des documents dont la session d'édition s'est fermée sans que l'hôte ne les enregistre, et que l'hôte peut toujours récupérer.

#### Points de vigilance {#watch-out-for-11}

- **Un montage sur le partage ne prouve pas qu'il est utilisé.** Avant un correctif récent, ce module montait le même partage et n'y écrivait rien. La ligne du journal de démarrage et une séquence écriture-redémarrage-lecture constituent la preuve.
- Ne supprimez jamais sous `data/` ou `forgotten/` lorsque des éditeurs sont ouverts.
- `job_active_deadline_seconds` se trouve à côté de ces paramètres dans d'autres modules ; ici, il est déclaré mais n'est pas transmis (Annexe).

#### Rétablir {#revert-11}

```hcl
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire des données et les chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec le versionnement activé · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. Valeur par défaut à FALSE sur GKE : la persistance de Document Server réside sur un PVC de type bloc (stateful_pvc_enabled=true) monté sur le répertoire de données — gcsfuse corromprait les index SQLite/média et dupliquerait le point de montage des données. Ne définissez cette valeur sur true que si vous avez également besoin d'un bucket GCS standard. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse montés via CSI dans le conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry. REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 jours de Services_GCP. |

**Dans ce module**, rien n'est monté depuis Cloud Storage et aucun bucket de données n'existe : `create_cloud_storage` a pour valeur par défaut `false`. La raison invoquée dans sa description (index SQLite et média sur le PVC) est copiée d'un autre type d'application — les fichiers de Document Server se trouvent sur le partage NFS (Lab 13) — mais la conclusion demeure : Document Server n'a pas besoin de bucket. Ce lab en ajoute un pour illustrer le mécanisme. Identifiez d'abord l'utilisateur sous lequel s'exécutent les processus de Document Server (`ds`) afin que le montage puisse être configuré en écriture pour lui :

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id ds      # note the uid and gid
```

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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by Document Server's ds user (the ids from `id ds` above)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<ds-uid>", "gid=<ds-gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse (en plus du démarrage de Document Server). Environ 10 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode : le montage appartiendra alors à root, et un processus non root tel que `ds` obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (`kubectl exec` s'exécute en tant qu'utilisateur par défaut de l'image, testez donc le cas `ds` avec `su` si l'image le permet.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée entraîne la suppression du bucket **ainsi que de son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur une Foundation Services_GCP, dont le registre partagé gère sa propre politique.
- Le chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # the default list
create_cloud_storage   = false     # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir exactement ce que le module indique à Document Server concernant Redis, comment le script de démarrage le renomme et que cette édition ne l'utilise pas.

**Vous allez :** lire les variables Redis injectées et les noms que Document Server lit réellement · pointer explicitement `redis_host` vers le serveur · voir la vérification au moment du plan (plan-time).
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (la machine virtuelle NFS partagée héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Transmet l'adresse Redis au conteneur. L'édition communautaire n'utilise pas Redis. |
| `redis_host` | `""` | Oui | Nom d'hôte ou IP du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS. |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., « 6379 ») |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle (Foundation) injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Comment Redis atteint Document Server.** Le socle injecte `REDIS_HOST` (l'IP du serveur NFS
lorsque `redis_host` est vide), `REDIS_PORT`, et soit `REDIS_URL`, soit — une fois que `redis_auth` est défini —
`REDIS_AUTH` en tant que secret. Document Server ne lit aucun de ces noms : le script de démarrage copie
`REDIS_HOST`, `REDIS_PORT` et `REDIS_AUTH` vers `REDIS_SERVER_HOST`, `REDIS_SERVER_PORT` et
`REDIS_SERVER_PASS` avant le démarrage du lanceur, de sorte que `REDIS_URL` n'est pas utilisé ici. L'édition
communautaire ne les utilise **donc pas** : elle conserve son état en mémoire. Une vérification au moment du plan refuse un
`redis_host` vide alors que `enable_redis` est activé, sauf si `enable_nfs` est activé pour en fournir un.

#### Étape 1 — Configurer {#step-1--configure-13}

Lisez d'abord les valeurs actuelles (Étape 3), puis pointez explicitement `redis_host` vers le même serveur, afin
qu'aucun changement fonctionnel ne se produise :

```hcl
enable_redis = true
redis_host   = "<the NFS_SERVER_IP value from Step 3>"
redis_port   = "6379"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. L'environnement du modèle de pod change, de sorte que le StatefulSet remplace son pod
(temps de démarrage de Document Server). ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep -E "REDIS|NFS_SERVER_IP"
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "external Redis"     # Using external Redis at <ip>:6379
```

Attendu avant et après : `REDIS_HOST` égal à `NFS_SERVER_IP`, `REDIS_PORT = 6379`, et la
ligne de démarrage nommant la même adresse. *`REDIS_SERVER_HOST` égal à l'IP du serveur NFS a
été observé dans la référence de base du 10/09/2026.*

#### Pour aller plus loin {#explore-further-13}

- Soumettre `enable_redis = false` : le plan est accepté, les variables Redis disparaissent et l'éditeur
  fonctionne comme avant.
- Soumettre `redis_host = ""` avec `enable_nfs = false` : le plan échoue, car il n'y a pas d'hôte
  de repli.
- **`redis_auth` (code uniquement).** Son activation injecte `REDIS_AUTH` en tant que secret et le script de démarrage
  le transmet en tant que `REDIS_SERVER_PASS`. Le Redis partagé hébergé sur NFS n'est pas configuré avec
  ce mot de passe par ce module, ne le définissez donc que pour un Redis externe qui en requiert un.

#### Points de vigilance {#watch-out-for-13}

- `redis_port` et `redis_auth` décrivent le serveur ; ils ne le modifient pas. Les configurer de manière erronée
  génère un Document Server qui ne peut pas joindre Redis alors que le déploiement réussit — prouvez le changement
  avec la conversion signée de la Tâche 2.
- Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant vers l'hôte
  Redis configuré ; un hôte en dehors de celui-ci est inaccessible.

#### Rétablir {#revert-13}

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver l'identité de la base de données de Document Server, l'exposer sous des noms de variables d'environnement supplémentaires, installer une extension et faire pivoter son mot de passe sans interrompre le service.

**Vous allez :** lire le nom de la base de données, l'utilisateur et l'hôte depuis le pod · installer `pg_trgm` · ajouter les alias `OO_DB_*` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Temps :** 30–40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Moteur de base de données Cloud SQL. OnlyOffice requiert PostgreSQL 15+. (par ex., « POSTGRES_15 ») |
| `application_database_name` | `"onlyoffice"` | Oui | Nom de la base de données PostgreSQL pour OnlyOffice. (par ex., « onlyoffice ») REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"onlyoffice"` | Oui | Utilisateur PostgreSQL pour OnlyOffice. (par ex., « onlyoffice ») REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de la base de données généré aléatoirement. Plage valide : 16-64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job de création de base de données soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation d'extensions PostgreSQL après le provisionnement. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Non utilisé par OnlyOffice (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL. Non utilisé par OnlyOffice. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (par ex., 90) |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |

**Ce qui nomme réellement la base de données.** Le socle crée la base de données et l'utilisateur sous des noms
dérivés du nom du service (`$SERVICE`, les tirets deviennent des underscores) et les injecte sous les
noms `DB_NAME` et `DB_USER`, avec `DB_HOST=127.0.0.1` (le conteneur d'accompagnement proxy) ; le job `db-init` et
Document Server les lisent tous les deux, et le script de démarrage copie `DB_PASSWORD` vers le `DB_PWD`
attendu par Document Server. `application_database_name` et `application_database_user` ne changent
rien, comme l'indiquent leurs descriptions. `database_type` doit rester une version de PostgreSQL — une vérification au
moment du plan refuse toute autre valeur. Document Server crée son propre schéma et ne nécessite aucune extension ; la
configuration OnlyOffice n'en installe aucune, de sorte que `pg_trgm` ci-dessous n'est qu'une démonstration. Les variables
d'alias ne sont pas non plus nécessaires pour Document Server ; elles illustrent le mécanisme.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]     # harmless; Document Server does not use it
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "OO_DB_HOST_ALIAS"
db_port_env_var_name           = "OO_DB_PORT_ALIAS"
db_user_env_var_name           = "OO_DB_USER_ALIAS"
db_password_env_var_name       = "OO_DB_PASSWORD_ALIAS"
db_name_env_var_name           = "OO_DB_NAME_ALIAS"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc
`<service>-pw-rot-trigger`, et remplace le pod Document Server avec les variables d'environnement d'alias (son temps de
démarrage complet). 10–20 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# The database identity, and the aliases equal to it
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$OO_DB_HOST_ALIAS $DB_PORT=$OO_DB_PORT_ALIAS $DB_NAME=$OO_DB_NAME_ALIAS $DB_USER=$OO_DB_USER_ALIAS"'
# The extensions job ran
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2) --all-containers | tail -5
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Attendez-vous à ce que `DB_HOST=127.0.0.1`, `DB_NAME` et `DB_USER` soient égaux au nom du service avec des underscores,
que chaque alias soit égal à sa variable standard, et qu'un job d'extensions se soit terminé.

Exécutez maintenant une rotation de bout en bout (`DB_SECRET` est défini dans les **Prérequis**) :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Document Server so it reads the new password, then check it works end to end
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthcheck"                          # 200
```

Répétez ensuite la conversion signée de l'Étape 4 de la Tâche 2, qui nécessite la base de données. Le script de
démarrage copie le mot de passe dans `DB_PWD` à chaque démarrage, de sorte qu'après le redémarrage, Document Server
se connecte avec le mot de passe pivoté.

#### Pour aller plus loin {#explore-further-14}

- Lisez le résumé de démarrage après le redémarrage :
  `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint` — il indique le nom de l'hôte,
  le port et le nom de la base de données qui lui ont été attribués (jamais le mot de passe).
- Soumettez `database_type = "MYSQL_8_0"` et lisez l'erreur du plan : OnlyOffice prend en charge
  PostgreSQL uniquement.

#### Points de vigilance {#watch-out-for-14}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois que l'ancien
  mot de passe est désactivé, les nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à ce qu'il redémarre.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base de données échouent jusqu'à ce que les jobs de base de données soient réexécutés (`db-init` réinitialise le mot de passe
  du rôle). La rotation (ci-dessus) est la méthode prise en charge pour modifier le mot de passe.
- **Ne modifiez pas `database_type`** sur un déploiement en cours d'exécution, même entre des versions de PostgreSQL :
  le schéma créé par Document Server réside dans la base de données actuelle.
- `database_type = "NONE"` nécessiterait également `enable_cloudsql_volume = false` (une règle au moment du plan),
  et Document Server ne peut pas s'exécuter sans PostgreSQL.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (l'extension installée reste dans
la base de données — sans danger), `enable_auto_password_rotation = false` (le job et le déclencheur sont
supprimés ; le mot de passe actuel reste valide), les cinq `db_*_env_var_name` remis à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier la sauvegarde, effectuer une sauvegarde de la base de données et du disque à la demande, et comprendre ce que ce module vous permet de restaurer.

**Vous allez :** modifier le planning et la durée de rétention du CronJob de sauvegarde · lancer une sauvegarde immédiate et retrouver les deux archives dans le compartiment (bucket) de sauvegarde · voir quels fichiers une restauration lit réellement.
**Durée :** 25 min · **Coût :** faible (stockage du compartiment de sauvegarde) · **Prérequis / configuration externe :** aucun pour la sauvegarde ; une restauration nécessite un dump PostgreSQL que vous transférez vous-même.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron des sauvegardes automatiques de la base de données (ex. '0 2 * * *'). |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde (ex. 7). |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données unique lors du déploiement. |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'import lit uniquement le compartiment des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier de sauvegarde à restaurer, dans le compartiment de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit lui-même l'URI. Transférez le fichier dans ce compartiment avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true (ex. 'backup.sql', '2024-01-15-dump.sql.gz'). |

**Ce qu'il est utile de sauvegarder ici.** La base de données de Document Server contient l'état des sessions d'édition, et non vos documents : les documents résident dans l'application hôte, et Document Server ne conserve que les copies de travail, son cache de conversion et le magasin `forgotten` sur le partage NFS. Il reste utile de faire des sauvegardes, mais il ne s'agit pas d'une sauvegarde des documents eux-mêmes.

**Une sauvegarde va par paire.** Un CronJob, `$SERVICE-files-export`, s'exécute selon le planning. Il sauvegarde d'abord la base de données et le partage NFS (`backups/backup-TIME.tar.gz`), puis prend un instantané (snapshot) du disque sous `/var/www/onlyoffice/Data` et l'archive sous le même nom (`disk-backups/backup-TIME.tar.gz`). Le CronJob `$SERVICE-db-export` est conservé mais suspendu ; un job créé manuellement à partir de celui-ci ne sauvegarde pas le disque. Le [guide App_GKE](../modules/App_GKE.md), groupe 17, le décrit.

**Il n'y a pas d'exemple de dump.** Le socle (foundation) prépare un `backup.sql` dans le compartiment de sauvegardes uniquement lorsque le répertoire de scripts de l'application en contient un, et la configuration de OnlyOffice n'en fournit aucun — `enable_backup_import = true` n'a donc rien à lire tant que vous ne transférez pas un dump.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Planning et export de base de données vérifiés sur `Odoo_GKE`*, avant que le disque ne fasse partie de la sauvegarde. La sauvegarde de la base de données et du disque en tant que paire a été éprouvée en direct sur `Vaultwarden_GKE` (environ 2,5 minutes ; le pod de l'application n'a pas été redémarré) ; non exécuté sur OnlyOffice.

```bash
kubectl get cronjob -n "$NS"          # …-files-export on the schedule; …-db-export with SUSPEND True
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/" "gs://gcs-$SERVICE-backups/disk-backups/"
# the same backup-TIME.tar.gz in both folders
```

#### Pour aller plus loin {#explore-further-15}

- Téléchargez l'archive de base de données que vous venez de créer (`gcloud storage cp gs://gcs-$SERVICE-backups/backups/<file> .`) et examinez son contenu : c'est ce que vous resteriez avec `backup_file = "backups/<file>"`, ainsi que l'archive du disque portant le même nom.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.
- **Restauration via le module (lue dans le code du socle ; non exécutée sur ce module).**
  Une restauration s'effectue sur un nouveau site : déployez-le avec `deploy_application = false`, copiez `backups/backup-TIME.tar.gz` et `disk-backups/backup-TIME.tar.gz` dans son compartiment de sauvegardes, puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true`, `backup_format = "auto"` et `backup_file = "backups/backup-TIME.tar.gz"`. Le job `$SERVICE-db-import` restaure la base de données ; la première étape du pod `files-import` restaure le disque à partir de l'archive portant le même nom. Si cette archive est manquante, le pod ne démarre pas et l'étape l'indique. Un dump que vous transférez vous-même ne comporte pas d'archive de disque : un objet vide `disk-backups/<name>.none` (le nom du dump jusqu'à son premier point) permet délibérément à l'étape de se poursuivre sans le disque. Définissez `enable_backup_import = false` lors de la prochaine mise à jour.

#### Points de vigilance {#watch-out-for-15}

- Ne définissez pas `enable_backup_import = true` sur ce site en cours d'exécution : la première étape du pod `files-import` ne décompresse jamais par-dessus un disque contenant des fichiers, ou ne trouve aucune archive de disque, et le pod ne démarre pas. Restaurez sur un nouveau site.
- `backup_file` est un chemin à l'intérieur du compartiment de sauvegardes, et non une URI `gs://`. `backup_source = "gdrive"` fait échouer le plan sur GKE.
- Supprimez votre job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application lors du déploiement.

**Vous allez :** préparer deux scripts dont l'ordre d'exécution importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre d'exécution.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un compartiment GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce compartiment.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés depuis un compartiment GCS. |
| `custom_sql_scripts_bucket` | `""` | Oui | Compartiment GCS contenant les scripts SQL personnalisés. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le compartiment GCS. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-16}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01`. Ils utilisent leur propre table et ne touchent pas aux tables de Document Server :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution de rôles IAM sur le compartiment et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `Odoo_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez un script quelconque pour que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent dans quels cas le compte root est nécessaire.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Ne modifiez pas les tables propres de Document Server de cette manière : il crée et gère lui-même ce schéma lors du premier démarrage.
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait que le job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le compartiment préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge Gateway API qui publie Document Server dans le socle, le déplacer sur votre propre domaine et contrôler son IP statique.

**Vous allez :** lire la passerelle (Gateway), le certificat et la sonde de santé (readiness) du socle · placer Document Server sur votre propre domaine · constater que `network_tags` ne change rien · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** aucun au-delà de l'équilibreur de charge global et de l'IP du socle · **Prérequis / configuration externe :** un domaine et la capacité de créer un enregistrement DNS `A`.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress. |
| `reserve_static_ip` | `true` | Oui | Provisionne une IP externe statique globale pour l'équilibreur de charge. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

**Dans ce module, la Gateway est déjà active.** `enable_custom_domain = true` et
`reserve_static_ip = true` correspondent aux valeurs par défaut, de sorte que la Tâche 1 vous a déjà fourni une Gateway, une IP globale et un certificat géré par Google pour `<a-b-c-d>.nip.io`. `network_tags` (valeur par défaut `["nfsserver"]`) n'est
appliqué à rien : le montage NFS fonctionne sans lui. Sa valeur par défaut est présente pour respecter les
conventions de la plateforme, et non parce que Document Server en a besoin.

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true
application_domains  = ["docs.<your-domain>"]   # your own host instead of nip.io
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (attention : `application_domains` n'est pas update-safe). Un certificat pour votre domaine est
ajouté à la carte de certificats et le nom d'hôte est ajouté au HTTPRoute ; l'IP ne change pas. Environ 10
minutes. Créez ensuite un enregistrement `A` pour `docs.<your-domain>` pointant vers l'IP de la Gateway ; le
certificat reste `PROVISIONING` tant que la résolution n'est pas effective.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
echo "$GW_IP"                                   # the IP your A record must point at

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # your domain: PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthcheck

# Once the certificate is ACTIVE:
curl -s -o /dev/null -w "%{http_code}\n" "https://docs.<your-domain>/healthcheck"   # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'       # the service URL the module injected
```

Un nouveau certificat met généralement 10 à 60 minutes à s'activer après la résolution DNS. Ne diagnostiquez pas le module
pendant cette période. Reconfigurez ensuite chaque application hôte pour utiliser la nouvelle adresse.

#### Pour aller plus loin {#explore-further-17}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. `NodePort` n'est pas converti et ses port de nœud (node ports) ne sont pas placés derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat, et chaque application hôte doit être reconfigurée. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise, NFS est toujours monté).
- **Désactivation de la Gateway (lecture de code uniquement).** `enable_custom_domain = false` supprime la
  Gateway et le certificat et expose Document Server sur un L4 LoadBalancer régional en
  HTTP simple. Les applications hôtes servies en HTTPS refusent généralement de charger un éditeur depuis une adresse HTTP, veillez donc à laisser la Gateway active.

#### Points de vigilance {#watch-out-for-17}

- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également le nom mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.
- La suppression d'une Gateway ne libère pas son adresse `*-gateway-ip` ; elle reste réservée au titre du quota
  jusqu'à ce que vous la supprimiez.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Le certificat de domaine personnalisé est supprimé ; l'hôte `nip.io` continue de fonctionner. Supprimez l'enregistrement DNS
que vous avez créé et pointez à nouveau les applications hôtes vers `$URL`.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant quiconque n'accède à Document Server — et comprendre pourquoi cela perturbe la plupart des intégrations hôtes.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** modique · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (elle l'est, dans le socle) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles temporels de plan de l'étape 2 s'exécutent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour l'authentification d'identité Google. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés à accéder via IAP. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth pour IAP. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

**Qui doit atteindre Document Server.** Deux types d'appelants l'utilisent : le **navigateur** des utilisateurs, qui charge
l'éditeur et maintient une connexion ouverte pendant l'édition, et le **serveur de l'application hôte**, qui
appelle les API de conversion et de commande et reçoit les rappels de sauvegarde de Document Server. IAP autorise
les navigateurs connectés ; un serveur hôte appelant l'API ne dispose pas de session Google et se voit refuser l'accès. Par conséquent, lorsque IAP est activé, l'intégration côté serveur cesse de fonctionner à moins que l'hôte ne puisse présenter une identité IAP. *Lecture de code et flux documenté d'ONLYOFFICE ; non testé sur un module.* Utilisez ce lab pour apprendre à maîtriser IAP, et préférez la liste d'autorisation de Cloud Armor (Lab 21) pour restreindre l'accès à un Document Server de production.

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet est dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the baseline)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec le message *« When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication. »* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et exécutez **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/healthcheck"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/healthcheck` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, la page répond. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé d'IAP. Réexécutez la conversion signée de la Tâche 2 : elle échoue désormais au niveau d'IAP avant d'atteindre Document Server — c'est le problème d'intégration décrit ci-dessus.

#### Pour aller plus loin {#explore-further-18}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *« Cloud CDN and IAP cannot be enabled together. »*

#### Points de vigilance {#watch-out-for-18}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte qu'il n'y a pas de deuxième adresse (voir Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, ce qui expose également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

Le passage de `curl` à `https://$HOST/healthcheck` renvoie à nouveau le code 200, et la conversion signée fonctionne. Supprimez le client OAuth dans la Console si vous n'en avez plus l'utilité.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service de backend de la passerelle · observer les sondes d'injection SQL et XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend GKE Ingress. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre instance `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas modifiable sans recréation). La passerelle existe déjà dans la base de référence, seule la règle est donc créée et associée. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/healthcheck"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/healthcheck?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/healthcheck?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Répétez ensuite la conversion signée de la tâche 2, étape 4. *Non mesuré sur ce module* : si une règle de WAF préconfigurée signale une demande de document, l'édition échouera derrière la règle tandis que `/healthcheck` reste au vert — consultez les journaux de la règle avant de modifier quoi que ce soit.

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthcheck"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses basculent vers `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) comme `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF. L'ajout des adresses de sortie de votre application hôte de la même manière dispense ses appels de serveur à serveur du WAF et de la limite de débit.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est toujours associée.
- Armor ne protège que la passerelle. Une adresse IP L4 externe restante sur le service (Lab 19 *Explore further*) n'est pas protégée.
- Le blocage basé sur le débit compte le **serveur de l'application hôte** comme n'importe quel client : un hôte occupé qui convertit de nombreux documents peut le déclencher. Mettez les adresses de l'hôte sur liste blanche dans `admin_ip_ranges`.
- Le CDN ne met en cache que les réponses statiques pouvant l'être (les scripts de l'éditeur) ; le trafic d'édition et de conversion est dynamique et passe au travers.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; la passerelle reste en place, car `enable_custom_domain = true` la conserve.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur d'Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur Vrai, les violations VPC-SC sont consignées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP. |

#### Étape 1 — Configurer {#step-1--configure-19}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-19}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT" >/dev/null   # generate a secret read
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM & Admin → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut perturber simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.
- `admin_ip_ranges` est également la liste blanche de Cloud Armor (Lab 21) ; le supprimer lors du retour arrière (revert) ci-dessous efface les deux.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

## Task 3 — Opérer et maintenir en condition opérationnelle (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, réplicas (pods), autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, `min_instance_count = 0` ne met donc pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est compilée et le StatefulSet remplace son réplica — attendez-vous à plusieurs minutes d'interruption pour Document Server pendant son démarrage. Une recompilation avec un tag inchangé ne remplace **pas** le réplica (Lab 3) ; redémarrez-le vous-même (étape 4).

4. **Redémarrer les réplicas** pour prendre en compte des secrets pivotés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
   ```

   Le démarrage de Document Server prend plusieurs minutes, d'où le délai d'attente prolongé.

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$PREFIX"
   kubectl get jobs,cronjobs -n "$NS"                       # db-init, files-export, db-export (suspended), your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition. Faites-le d'abord pour `db-create`, puis de même pour `db-init`, ce qui réinitialise également le mot de passe du rôle :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc par l'intermédiaire de l'application : une conversion signée (tâche 2, étape 4) ne réussit que si Document Server peut utiliser sa base de données. Pour une session SQL, utilisez **Cloud SQL Studio** dans la console (base de données et utilisateur `$SERVICE` avec des tirets bas (_), mot de passe issu de `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`).

8. **Connecter une application hôte.** Indiquez-lui `$URL` (ou votre propre domaine du Lab 19) comme adresse de Document Server et le secret JWT de la tâche 2. L'hôte doit également être joignable **depuis** le cluster, car Document Server y télécharge les documents et y publie le callback de sauvegarde (Lab 6).

---

## Task 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start-up summary, nginx and service logs
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="onlyoffice"` (le `application_name`) pour Document Server uniquement, ou `severity>=ERROR` pour les échecs. Chaque démarrage commence par le résumé `[cloud-entrypoint]` — le moyen le plus rapide de vérifier ce qui a été attribué à un réplica.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez le tableau de bord GKE du module sous **Monitoring → Dashboards** (portant le nom d'affichage du Lab 3), et consultez **Alerting → Policies** (utilisation processeur et mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par réplica.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état de santé des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques pérennes, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de réplicas).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures traitaient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica non prêt (Not Ready) / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique un **arrêt par une sonde** (probe kill), et non un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du réplica (tâche 2, étape 1, via un port-forward).
- **Erreurs de base de données dans le journal de Document Server :** confirmez que le sidecar du proxy Cloud SQL est en cours d'exécution (`kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. La segmentation réseau étant activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez le réplica (Lab 16). Si un job personnel se nomme `db-init`, il a remplacé le job intégré (Lab 11).
- **Réplica lent à devenir prêt après chaque redémarrage :** comportement attendu — Document Server démarre plusieurs services et la sonde de démarrage (startup probe) autorise environ 11 minutes. Ne réduisez pas ce délai (Lab 10).
- **La conversion ou l'éditeur renvoie l'erreur `-8` :** le jeton JWT de la requête est absent ou signé avec un secret différent. Comparez le secret configuré sur l'hôte avec la valeur de la tâche 2, et vérifiez `JWT_HEADER` (`Authorization`) des deux côtés.
- **Un lien de téléchargement provenant de Document Server renvoie 403 un peu plus tard :** les liens sont signés avec `storage.fs.secretString`, que Document Server régénère **à chaque démarrage**. Par conséquent, un lien émis avant le redémarrage d'un réplica — ou par un réplica différent — est rejeté. Le document lui-même se trouve sur le partage ; l'hôte demande à nouveau la conversion.
- **Fichiers disparus après un redémarrage :** consultez le journal de démarrage pour y trouver `cache/files ->
  /opt/onlyoffice/storage`. `OO_STORAGE_DIR unset/not writable` signifie que le stockage se trouve sur le disque éphémère du réplica (Lab 13).
- **Erreurs Redis dans le journal :** confirmez que `REDIS_HOST` et `NFS_SERVER_IP` concordent et que la VM NFS est en cours d'exécution (Lab 15).
- **Une image recompilée ne s'exécute pas :** une recompilation avec un tag inchangé ne remplace pas le réplica ; `kubectl rollout restart "$WL" -n "$NS"` (Lab 3).
- **Échec ou absence d'exécution du job d'initialisation :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement.
- **Réplica en attente (Pending) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD indique souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Absence d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica — la vérification de santé de la Gateway nécessite un code `200` littéral, tandis que kubelet accepte les redirections. Un statut `gcloud compute backend-services get-health` affichant `EMPTY` n'est d'aucune utilité ; fiez-vous à la réponse HTTP renvoyée par l'équilibreur de charge.
- **Un paramètre « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `health_check_config`/`startup_probe_config`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), les variables que ce wrapper ne transmet pas (Annexe) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **Échec de la mise à jour du StatefulSet avec l'erreur « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la seconde tentative a abouti dans les deux cas.
- **Échec de la compilation ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le réplica s'exécute en tant que compte de service Kubernetes (SA) lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA l'autorisation `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (dans la même boîte de dialogue **Delete** (supprimer)) : cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » le déploiement). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager (y compris le secret JWT), les buckets GCS,
les jobs Kubernetes, la Gateway et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici. Les fichiers écrits par Document Server sur le partage NFS se trouvent dans le répertoire de l'application
sur le serveur NFS partagé. Toute application hôte pointant encore vers ce Document Server
ne peut plus ouvrir de documents.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 4 / Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) des pods que vous avez supprimés par mise à l'échelle, ou le PVC de base si les PVC du StatefulSet lui survivent | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** (Sécurité > Gestion des clés) si nécessaire |
| Lab 18 | Votre bucket SQL préparé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la Gateway est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** | Décrit l'objectif du module. |
| `module_documentation` | voir `variables.tf` | **No** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **No** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la VM NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **No** | Spécifie les services du module. |
| `credit_cost` | `300` | **No** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **No** | Impose une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **No** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **No** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **No** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour permettre un déploiement autonome avec des ressources de prérequis intégrées. |
| `shared_users` | `[]` | **No** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. |
| `technical_support_users` | `[]` | **No** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Yes | Dockerfile/Context pour les builds personnalisés. Non référencé — contrôlé par le module Common. |
| `resource_creator_identity` | voir `variables.tf` | Yes | Adresse e-mail du compte de service utilisé pour créer les ressources. |
| `impersonation_service_account` | `""` | Yes | Compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP à partir de scripts shell. |
| `network_name` | `""` | Yes | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Stratégie pour choisir le cluster cible. Non référencé dans ce module. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes dans l'espace de noms. Non référencé dans ce module. |
| `quota_max_pvcs` | `""` | Yes | Nombre maximal de PVC dans l'espace de noms. Non référencé dans ce module. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante. Laissez vide pour une découverte automatique. Non référencé dans ce module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée. Non référencé dans ce module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR pour le sous-réseau GKE intégré. Non référencé dans ce module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour Binary Authorization. Non référencé dans ce module. |
| `backup_uri` | `""` | **No** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Modifier ceci ne change rien ; il est conservé pour que les configurations existantes puissent toujours être analysées. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes. Non référencé dans ce module. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire des scripts. Dérivé de module.onlyoffice_app.path et transmis au module socle. |
| `ingress_settings` | `"all"` | Yes | Paramètres d'entrée. Non référencé — l'entrée GKE est gérée par enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Paramètre de sortie VPC. Non référencé dans les modules GKE. |
| `display_name` | `"ONLYOFFICE Document Server"` | Yes | Nom d'affichage lisible par l'homme. Non référencé dans ce module GKE. |
| `description` | voir `variables.tf` | Yes | Description de l'application. Non référencé dans ce module GKE. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag de l'image du sidecar proxy (mise en miroir dans Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Yes | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply. Ignoré lorsque enable_cloud_deploy est à false. (par exemple, 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Yes | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** | Remplacement du sous-réseau VPC intégré. Intégré uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Remplacement de la plage de pods du cluster intégré. Intégré uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Remplacement de la plage de services du cluster intégré. Intégré uniquement ; les trois remplacements doivent être définis ensemble (vérification au moment du plan). |
| `service_port` | `80` | Yes | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `extra_service_ports` | `[]` | Yes | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le Service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **No** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget temporel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB (et non du démarrage du pod). Sur Autopilot, cette distinction a de l'importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant que tout travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, donc la valeur par défaut d'App_GKE s'applique — le même modèle inerte que job_execution_wait_timeout. |

**Ce que ce wrapper transmet réellement.** Outre les métadonnées du module, il transmet
`resource_creator_identity`, `impersonation_service_account` et les valeurs de câblage de plateforme dont le
socle a besoin. `requires_services`, `require_services_gcp_module`, `shared_users` et
`technical_support_users` sont lus par la plateforme, et non par Terraform. **Ces variables sont
déclarées mais non utilisées** : `container_build_config`, `network_name`, `gke_cluster_selection_mode`,
`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`, `sql_instance_name`,
`sql_instance_base_name`, `prereq_gke_subnet_cidr`, `binauthz_evaluation_mode`, `backup_uri`,
`explicit_secret_values`, `scripts_dir` (le wrapper calcule les siennes), `ingress_settings`,
`vpc_egress_setting`, `display_name`, `description`, `cloud_sql_proxy_version`,
`gateway_backend_stage`, `job_execution_wait_timeout`, les CIDR `prereq_*_override`,
`service_port`, `extra_service_ports` et `job_active_deadline_seconds` — le socle utilise ses
propres valeurs par défaut pour ceux-ci. Le nom d'affichage et la description qui parviennent effectivement au déploiement sont ceux du
Groupe 3 `application_display_name` et `application_description`.

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les personnes concernées et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer la relocalisation automatique des valeurs ressemblant à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement des chemins vers la base de données, Redis et le Gateway |
| Lab 7 — StatefulSet / PVC | Voir ce que le disque persistant du StatefulSet de base contient (et ne contient pas), et prouver qu'une écriture survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau de nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Ajuster les sondes `/healthcheck` (qui pilotent également la vérification de santé du Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés sans perdre `db-init`, un CronJob planifié, et un service compagnon joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Prouver que le stockage de fichiers de Document Server sur NFS survit au remplacement d'un pod, et comprendre pourquoi NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Voir quelles variables Redis parviennent à Document Server et les noms qu'il lit réellement, et pourquoi Redis ne peut pas être désactivé |
| Lab 16 — Database Backend | Trouver l'identité de la base de données de Document Server, y ajouter des alias de variables d'environnement et faire pivoter son mot de passe sans interrompre le service |
| Lab 17 — Backup & Maintenance | Planifier le CronJob de sauvegarde, exécuter une sauvegarde de la base de données et du disque à la demande, et voir ce qu'une restauration lit |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Comprendre l'équilibreur de charge Gateway API du socle et le certificat `nip.io`, déplacer Document Server sur votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant Document Server avec IAP, et voir pourquoi cela bloque l'intégration de serveur à serveur |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et applique la limitation du taux de requêtes, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
