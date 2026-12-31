---
title: "UrBackup sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer UrBackup sur GKE Autopilot dans votre propre projet Google Cloud (installation guidée, vérification, opérations, observabilité et nettoyage)."
---

# UrBackup sur GKE Autopilot — Guide de lab {#urbackup-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/UrBackup_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 45 à 60 minutes, la majeure partie consistant à attendre le build de l'image, le premier déploiement, les adresses du load-balancer et le certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

UrBackup est un système de sauvegarde réseau client/serveur open source : des agents clients UrBackup sur des machines Windows, Linux ou macOS envoient des sauvegardes de fichiers et d'images disque à un serveur UrBackup, qui les déduplique à l'aide de liens physiques (hardlinks) et propose une interface Web de gestion. Le module **UrBackup sur GKE Autopilot** déploie uniquement le **serveur** UrBackup. Il construit une image de surcouche légère avec Cloud Build (`FROM uroni/urbackup-server:<URBACKUP_VERSION>` ; `application_version = "latest"` est associé au tag `2.5.x`) dont la seule modification est un correctif apporté au point d'entrée d'origine afin que les données de sauvegarde des clients soient écrites dans `/var/urbackup/backups` au lieu du volume séparé `/backups` de l'image. Il s'exécute sous la forme d'un **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé avec un seul **disque persistant HDD de 200 GiB** (StorageClass `rad-hdd-rwo`) monté sur **`/var/urbackup`** — de sorte que la base de données SQLite du serveur *et* toutes les données de sauvegarde des clients résident sur ce même disque de blocs. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de proxy Cloud SQL, pas de NFS et pas de Redis.

Les clients UrBackup utilisent leur propre protocole sur plusieurs ports, ce que le Service à port unique du socle ne peut pas exprimer. Le module ajoute donc ses propres services Kubernetes `LoadBalancer` en plus de celui géré par le socle :

| Service | Type | Ports | Objectif (d'après le code du module) |
|---|---|---|---|
| `<service>` (socle) | `ClusterIP` | 80/TCP → port du conteneur 55414 | Back-end de la Gateway (`https://<ip-with-dashes>.nip.io`) |
| `<service>-client-ports` | `LoadBalancer`, IP éphémère | 55413/TCP, 55414/TCP, 55415/TCP | Back-end FastCGI, interface Web HTTP simple, transfert client en mode Internet |
| `<service>-client-discovery` | `LoadBalancer`, IP éphémère | 35622/UDP, 35623/UDP | Découverte des clients sur le LAN |

Les ports TCP et UDP sont séparés car un équilibreur de charge L4 (load balancer) GCP ne peut pas mélanger les protocoles. Les éléments spécifiques à UrBackup (le Dockerfile de surcouche, l'environnement `PUID`/`PGID`/`TZ`, les sondes et les deux services supplémentaires) proviennent du module et de sa configuration d'application UrBackup partagée ; tout le reste (mise en réseau, jobs, sécurité et surveillance) provient du socle App_GKE. UrBackup possède **un secret** : le premier mot de passe de l'utilisateur `admin`, que le conteneur crée avant que le site ne soit public.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les propres politiques de sauvegarde d'UrBackup. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en vous connectant en tant qu'administrateur UrBackup et (éventuellement) en connectant un vrai client. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, sa durée et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → annuler. Deux groupes (base de données, SQL personnalisé) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les mécanismes de protection. Le lab 23 couvre les paramètres spécifiques à UrBackup (adresses destinées aux clients, `PUID`/`PGID`, fuseau horaire).
- **Partie 3 — Exploiter, observer, dépanner, nettoyer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer UrBackup avec les valeurs par défaut, identifier chaque ressource créée, y compris les deux équilibreurs de charge destinés aux clients, et se connecter en tant qu'administrateur | 45 à 60 min | Base de référence (disque HDD de 200 GiB, deux L4 LBs, une Gateway) | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis afficher le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod UrBackup, comprendre pourquoi il doit rester à un réplica, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et voir les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Verrouiller l'espace de noms avec une NetworkPolicy, comprendre l'impact sur les équilibreurs de charge destinés aux clients, et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Service mesh / multi-cluster nécessitent des fonctionnalités de plateforme (facultatif) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/var/urbackup` de la base de référence, et **prouver** que les données d'UrBackup survivent au remplacement d'un pod | 25 min | Non (disque de référence) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota, et voir quelles tailles de quota ce module vous permet de définir | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un UrBackup à réplica unique ne dispose d'aucun PodDisruptionBudget, et à quoi servent les paramètres de répartition par zone ici | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes TCP (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application contacte via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi UrBackup ne doit pas y conserver ses données | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Monter le bucket optionnel d'UrBackup avec GCS Fuse, y écrire en tant qu'utilisateur de l'application, et comprendre pourquoi les sauvegardes n'y vont jamais | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Vérifier que Redis est désactivé dans ce module, peu importe votre configuration | 5 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » d'UrBackup, et pourquoi les gardes au moment du plan qui la maintiennent normalement cohérente ne se déclenchent pas ici | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde de fichiers planifiée couvre ce site sans base de données, et comment protéger le disque `/var/urbackup` avec un instantané de votre choix | 15 min | Non | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés n'ont rien à exécuter sur UrBackup, et pourquoi le plan ne les refuse pas | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter la Gateway par défaut via laquelle l'interface Web est publiée, son certificat `nip.io` et sa vérification de santé, et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant la Gateway avec IAP — et constater que l'équilibreur de charge client le contourne toujours | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor à la Gateway et voir ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |
| [Lab 23](#lab-23--module-settings-group-23) | 23 | Fixer les adresses destinées aux clients à des IP statiques réservées, et définir le `PUID`/`PGID` et le fuseau horaire sous lesquels UrBackup s'exécute | 25 min | Oui (deux IP statiques régionales tant qu'elles sont réservées) | Aucune |

## Objectifs {#objectives}

À la fin de ce lab, vous serez capable de :

- Déployer UrBackup à partir de la plateforme RAD, de vous connecter en tant qu'administrateur et de localiser chaque ressource provisionnée dans le cluster et le projet, y compris les deux équilibreurs de charge destinés aux clients.
- Expliquer quelle adresse un client de sauvegarde utilise, quels ports il contacte, et pourquoi la base de données d'UrBackup et ses données de sauvegarde résident toutes deux sur un seul disque blocs.
- Prouver que les données d'UrBackup survivent au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a bien pris effet en consultant la charge de travail déployée, le Service, le bucket, le secret ou la stratégie.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer cela vous-même au préalable : la plateforme détecte automatiquement si le module existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**, un quota régional `DISKS_TOTAL_GB` pour un disque HDD de 200 GiB, et de la marge dans le quota `IN_USE_ADDRESSES` pour les deux équilibreurs de charge clients ainsi que l'adresse de la Gateway.
- **gcloud CLI** et **kubectl** installés, ainsi que le `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les droits IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, les adresses Compute Engine et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail. Facultatif, pour une vérification de bout en bout : **une machine sur laquelle vous pouvez installer le client UrBackup** (Windows, Linux ou macOS).

Définissez ces variables d'environnement une seule fois ; chaque tâche et chaque lab ci-dessous les réutilisent :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="urbackup"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # UrBackup runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Réexécutez le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. D'autres variables proviennent du déploiement en cours et sont définies dans la Tâche 1 : `HOST` et `URL` (le nom d'hôte HTTPS de la Gateway) ainsi que `CLIENT_IP` / `DISCOVERY_IP` (les deux équilibreurs de charge clients).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mises à jour sécurisées (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sécurisé peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non sécurisés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'1TP40 endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie (verte) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de référence (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod UrBackup (limites de 1 vCPU / 1 GiB, `cpu_limit` et `memory_limit`) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un **disque `rad-hdd-rwo` (HDD) de 200 GiB à `/var/urbackup`** ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis (`database_type = "NONE"`, `enable_nfs = false`, Redis désactivé en dur) ; le Service du socle en tant que `ClusterIP` ; les deux Services clients UrBackup (`-client-ports`, `-client-discovery`) sous forme de `LoadBalancer`s avec des IP externes éphémères ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un paramètre PodDisruptionBudget (ignoré avec un seul réplica, voir le Lab 9) ; ainsi que les buckets `gcs-<service>-storage` (le bucket optionnel d'UrBackup, **non monté**) et `gcs-<service>-backups`. Un secret Secret Manager contient le premier mot de passe administrateur.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **UrBackup (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`. Examinez `stateful_pvc_size` (Lab 7) : la valeur par défaut de 200 GiB doit pouvoir stocker les sauvegardes conservées de tous les clients, et pour un lab, vous souhaiterez peut-être la réduire — définissez-la **dès maintenant**, car la taille du disque d'un StatefulSet est figée lors de sa création. Conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation de déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image conteneur avec Cloud Build (`FROM uroni/urbackup-server:2.5.x` pour la valeur par défaut `latest`), crée l'espace de noms, les buckets et le secret du premier mot de passe administrateur, puis le StatefulSet (dont le PVC est créé en même temps), la Gateway et les deux Services clients. UrBackup crée sa base de données SQLite au premier démarrage ; aucun job d'installation n'est requis. Le module n'attend pas que les équilibreurs de charge clients obtiennent leurs adresses (`wait_for_load_balancer = false`), de sorte que l'application peut se terminer alors qu'ils affichent encore `<pending>`.

   > Sur un cluster flambant neuf, la première application peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement une seconde application compatible avec Kubernetes ; attendez-vous à deux phases d'application dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy -n "$NS"
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`1/1` — pas de conteneur d'accompagnement proxy), un PVC de 200Gi avec la StorageClass `rad-hdd-rwo`, trois Services (`$SERVICE` de type `ClusterIP`, `$SERVICE-client-ports` et `$SERVICE-client-discovery` de type `LoadBalancer`), ainsi qu'une Gateway `${PREFIX}-gateway`.

4. Recherchez les adresses. Les sorties (**Outputs**) du déploiement affichent `service_url` (le nom d'hôte de la Gateway) ; les équilibreurs de charge clients se lisent à partir de leurs Services :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export CLIENT_IP=$(kubectl get svc "$SERVICE-client-ports" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export DISCOVERY_IP=$(kubectl get svc "$SERVICE-client-discovery" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "$URL  clients=$CLIENT_IP  discovery=$DISCOVERY_IP"
   ```

   Si `CLIENT_IP` ou `DISCOVERY_IP` est vide, l'équilibreur de charge est toujours en cours de création (ou le projet a épuisé son quota d'adresses — vérifiez `kubectl describe svc` pour consulter les événements). En l'absence d'adresses épinglées (Lab 23), les deux IP sont éphémères : elles changent si le Service est recréé, et chaque client configuré avec l'ancienne adresse cesse de joindre le serveur.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisé comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(required)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet : réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par exemple prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères maximum des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** Les sondes d'UrBackup sont des vérifications **TCP** sur le port 55414 (le commentaire du module indique que la sémantique de santé HTTP d'UrBackup n'a pas été vérifiée, le choix TCP est donc plus prudent), et la vérification de santé de la Gateway les reflète. Un pod Ready prouve donc uniquement que le serveur web accepte les connexions. Lisez la sonde et vérifiez que l'interface web répond par les deux chemins :

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe}{"\n"}'   # tcpSocket port 55414
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                          # through the Gateway (HTTPS)
   curl -s -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"       # through the client load balancer (plain HTTP)
   ```

   Attendez-vous à un statut HTTP pour chacun (le module n'enregistre aucun code d'état mesuré, aucun n'est donc cité ici). *Non mesuré sur UrBackup : la base de référence du 12/08/2026 a été parquée avant toute lecture de point de terminaison.*

   > Un certificat géré par Google et une Gateway tout juste créés peuvent nécessiter **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde (observé sur UrBackup lors de nos tests), et le certificat jusqu'à une heure. Entre-temps, accédez au pod via un port-forward :
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis ouvrez `http://localhost:8080/`.

2. **Vérifiez ce qui a été indiqué à UrBackup et où il écrit :**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'for v in PUID PGID TZ DB_HOST REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/urbackup/backupfolder     # /var/urbackup/backups
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -ln /var/urbackup              # backups/ owned by uid/gid 1000
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/urbackup               # the 200G block disk
   ```

   Attendu : `PUID=1000`, `PGID=1000`, `TZ=Etc/UTC`, `REDIS_HOST` et `NFS_SERVER_IP` vides ;
   `backupfolder` nommant `/var/urbackup/backups` (écrit par le point d'entrée patché à chaque démarrage) ;
   et `/var/urbackup` sur son propre périphérique de bloc. Conformément à la note de couverture « pas de base de données » de Homepage_GKE, le socle peut encore injecter des variables `DB_*` vides ou de type espace réservé ; UrBackup les ignore.

3. **Connectez-vous en tant qu'administrateur.** À son démarrage, avant que le site ne soit public, le conteneur crée l'utilisateur `admin` avec un mot de passe généré. Les **Sorties** du déploiement affichent
   `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant qu'`admin` avec ce mot de passe. Vous pourrez ensuite le modifier dans UrBackup. L'équilibreur de charge client publie également l'interface web sur `http://$CLIENT_IP:55414` sans IAP ni Cloud Armor en amont (voir le Lab 20).

4. **(Optionnel) Connecter un client réel.** Installez le client UrBackup sur une machine de test et configurez-le en tant que *client Internet* pointant vers `$CLIENT_IP` (le port 55415 est le port de transfert en mode Internet exposé par ce module), en utilisant le nom de client et la clé que l'interface web du serveur vous fournit lorsque vous ajoutez un client Internet. Lancez une sauvegarde et vérifiez qu'elle apparaît sous **Backups**, puis assurez-vous qu'elle a bien atterri sur le disque :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/urbackup/backups
   ```

   La découverte LAN sur les ports 35622–35623/UDP s'appuie sur la diffusion (broadcast) au sein d'un réseau local ; sur Internet, utilisez le paramètre du client Internet. *Code uniquement : aucun aller-retour client n'a été enregistré sur ce module.*

5. **Découvrez ce que le socle a provisionné :**

   ```bash
   kubectl get svc -n "$NS" -o wide                                             # three Services, ports as in the Overview table
   kubectl get pvc -n "$NS" -o custom-columns=NAME:.metadata.name,SIZE:.spec.resources.requests.storage,CLASS:.spec.storageClassName
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud compute forwarding-rules list --project="$PROJECT" --format="table(name,IPAddress,IPProtocol,portRange)" | grep -E "TCP|UDP"
   ```

   Attendez-vous aux buckets `storage` et `backups` (aucun n'est monté), ainsi qu'à deux règles de transfert L4 pour les Services clients — une TCP, une UDP.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un StatefulSet et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant obtenir l'accès au projet Google Cloud, ainsi que les alertes et notifications de surveillance (ex. : ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (en plus des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le StatefulSet, les Services et les buckets. Rien n'est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non rejoué sur UrBackup.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'interface web est contrôlé par le propre compte administrateur d'UrBackup et, sur la Gateway uniquement, par l'IAP (Lab 20) — et non par cette liste.
- Les deux Services clients UrBackup portent les libellés communs du module (`application`, `tenant`, `module = urbackup-gke`, ainsi que votre `resource_labels`) issus du code propre du module ; vérifiez-les avec `kubectl get svc "$SERVICE-client-ports" -n "$NS" --show-labels`. *Code uniquement.*

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber le nom d'aucune ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est figé · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"urbackup"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. : "urbackup") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker du serveur UrBackup. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique (ex. '2.5.x') pour des déploiements reproductibles. (ex. : 'latest', '2.5.x') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement UrBackup. Alimente la description de la charge de travail GKE et la documentation de la plateforme. (ex. : 'Network backup server, block-PVC-backed') |
| `application_display_name` | `"UrBackup"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (ex. : "UrBackup") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "UrBackup (lab)"                    # shows up in the dashboard title
description              = "UrBackup lab deployment"           # passed into the application config as its description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de charge de travail. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "UrBackup (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Attendu : le titre du tableau de bord contient `UrBackup (lab)` ; la charge de travail est toujours `$SERVICE`. *Vérifié sur `App_GKE`, Groupe 3 ; non rejoué sur UrBackup.*

`description` (le nom de ce module pour le champ de description) est transmis à la configuration partagée d'UrBackup en tant qu'`description` de l'application ; il s'agit de documentation, et rien ne change dans le pod en cours d'exécution. La base de référence du 12/08/2026 a appliqué le Groupe 3.

#### Pour aller plus loin {#explore-further-1}

- **Mise à jour de version :** définissez `application_version` sur un tag exact de `uroni/urbackup-server`. Il est transmis au build du wrapper en tant qu'`URBACKUP_VERSION` (et non `APP_VERSION`, que le socle définit lui-même) ; `latest` est mappé sur `2.5.x`, de sorte qu'avec la valeur par défaut, vous n'obtenez jamais réellement le tag amont `latest`. Surveillez **Cloud Build → History** pour le build, puis confirmez la nouvelle image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Le pod est remplacé et UrBackup ouvre la base de données sur `/var/urbackup` avec la nouvelle version — effectuez d'abord un snapshot du disque (Lab 17).

#### Points de vigilance {#watch-out-for-1}

- Une mise à jour de version reconstruit l'image — elle teste Cloud Build autant que le module. Un tag qui n'existe pas fait échouer le build et la charge de travail conserve l'image précédente.
- UrBackup s'exécute en tant que StatefulSet à réplica unique, de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre. Les clients réessaient selon leur propre planification.
- Le build du wrapper échoue intentionnellement si le point d'entrée amont ne contient plus les deux lignes qu'il patche (vérifié par le Dockerfile `grep -q`) ; un nouveau tag amont peut par conséquent faire échouer le build plutôt que de rédiger silencieusement les sauvegardes hors du disque.

#### Rétablir {#revert-1}

```hcl
application_display_name = "UrBackup"
description              = "<the default shown in the settings table>"
application_version      = "latest"      # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod UrBackup, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution sont appliqués uniquement lors de la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · augmenter le délai d'attente du backend de la passerelle · modifier `cpu_limit`/`memory_limit` et voir le pod être remplacé · comprendre pourquoi un second réplica est exclu.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé selon sa taille jusqu'à ce que vous le réinitialisiez · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsqu'il est défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (ex. : false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Par défaut à 1 (PAS de scale-to-zero) — les clients réels d'UrBackup sont des PC distants qui se connectent selon LEUR PROPRE calendrier de sauvegarde (souvent sans surveillance, à des moments arbitraires), de sorte qu'un serveur mis à l'échelle à zéro manquerait silencieusement les enregistrements au lieu de renvoyer une page de démarrage à froid lente. Doit être inférieur ou égal à max_instance_count. (ex. : 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Plafonné à 1 en pratique — la base de données SQLite intégrée d'UrBackup et la déduplication basée sur des liens physiques (hardlinks) ne prennent pas en charge plusieurs instances de serveur simultanées sur les mêmes données. Doit être supérieur ou égal à min_instance_count. (ex. : 1) |
| `timeout_seconds` | `300` | Oui | Délai d'attente des requêtes en secondes (0-3600). Temps maximal qu'une requête peut prendre. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. UrBackup n'utilise pas Cloud SQL — cela doit rester à false sauf si vous exécutez un sidecar personnalisé aux côtés d'UrBackup. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image conteneur UrBackup dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (ex. : &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag d'image Cloud SQL Auth Proxy. Non applicable — UrBackup n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur UrBackup. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur UrBackup. (ex. : '512Mi', '1Gi') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600           # Gateway backend timeout — long web-UI requests (browsing a big backup)
cpu_limit       = "2000m"       # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le délai d'attente du backend est mis à jour sur la règle de la passerelle, et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (CPU `2` / `2Gi` ; Autopilot peut arrondir une taille à une valeur autorisée) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code (`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur UrBackup.* La ligne de base UrBackup du 2026-08-12 a appliqué le Groupe 4 mais n'a enregistré aucune lecture de ressources.

**Le dimensionnement d'UrBackup.** `cpu_limit` (par défaut `1000m`) et `memory_limit` (par défaut `1Gi`) sont les propres entrées de dimensionnement de ce module : la configuration partagée d'UrBackup les convertit en limites de conteneur et laisse les requêtes non définies, de sorte qu'Autopilot définit les requêtes égales aux limites. Les modifier remplace le pod ; une sauvegarde en cours est alors interrompue. L'objet générique `container_resources` est déclaré dans le Groupe 0 mais n'est pas transmis par ce module. Les sauvegardes d'images et les nombreux clients simultanés consomment plus de CPU et de mémoire que les valeurs par défaut ; dimensionnez en fonction de votre parc et mesurez avec `kubectl top pod -n "$NS"`.

**Un seul réplica.** `max_instance_count = 1` n'est pas un plafond de coût ici : la base de données SQLite d'UrBackup et la déduplication par liens physiques sur le même disque ne prennent pas en charge deux processus de serveur, et un disque `ReadWriteOnce` ne peut de toute façon être attaché qu'à un seul pod. `min_instance_count = 1` maintient le serveur en marche car les clients se connectent selon leur propre calendrier.

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur UrBackup.*
- `container_image_source` et `container_image` sont déclarés dans le Groupe 0 mais **ne sont pas transmis** : la configuration partagée d'UrBackup construit toujours l'image wrapper, ce qui est requis — sans son correctif de point d'entrée, les sauvegardes seraient écrites sur `/backups`, hors du disque persistant.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables lors de la création** sur un déploiement en cours : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- Le port du conteneur est fixé à 55414 par la configuration partagée d'UrBackup (la variable `container_port` est déclarée mais non transmise). Laissez `enable_cloudsql_volume = false` : il n'y a pas de base de données pour le proxy. `cloud_sql_proxy_version` n'a rien sur quoi agir.
- `max_instance_count` supérieur à 1 n'est bloqué par aucun contrôle au moment de la planification dans ce module. N'essayez pas : un second pod ne peut pas attacher le disque `ReadWriteOnce`.

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
cpu_limit       = "1000m"
memory_limit    = "1Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur UrBackup sous forme de paires clé-valeur. (ex. : &#123; URBACKUP_LOGLEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod `Running` constitue ici une preuve en soi : un `secretKeyRef` non résolvable empêche un pod de démarrer. UrBackup ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. Le seul secret de module d'UrBackup est `ADMIN_PASSWORD`, le premier mot de passe administrateur. Les variables d'environnement que vous ajoutez ici sont fusionnées après `PUID`/`PGID`/`TZ`, de sorte qu'une clé `PUID` ici remplace celle du Lab 23 `urbackup_puid`. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur UrBackup.* La ligne de base UrBackup du 2026-08-12 a appliqué le Groupe 5.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez la synchronisation le rejeter.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, la planification (plan) ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** isoler l'espace de noms d'UrBackup à l'aide d'une NetworkPolicy, observer l'impact sur les équilibreurs de charge destinés aux clients, et ajuster les délais d'arrêt et de déploiement.

**Vous allez :** activer la segmentation réseau ; vérifier que l'interface Web est toujours accessible via la passerelle (Gateway) ; inspecter l'équilibreur de charge client avant et après ; ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"ClusterIP"` | **Non** | Type de service Kubernetes pour le service géré par le socle (le conteneur unique container_port=55414 de l'interface Web uniquement). Par défaut à 'ClusterIP' — Urbackup_GKE provisionne son PROPRE service LoadBalancer multizième/multi-port dédié (urbackup.tf) couvrant l'interface Web ainsi que les trois ports supplémentaires du protocole de sauvegarde brut (55413, 55415, 35622-35623/udp) que le modèle standard à port unique de Cloud Run/App_GKE ne peut pas exprimer. Ce service constitue donc le seul point d'entrée externe dont les clients réels ont besoin, ce qui permet de laisser celui-ci en ClusterIP pour éviter de provisionner (et de payer) une deuxième adresse IP externe redondante. Un backend ClusterIP fonctionne toujours très bien comme backendRef Gateway API si enable_custom_domain est utilisé pour l'interface Web via un nom d'hôte convivial. À définir sur 'LoadBalancer' uniquement si vous souhaitez que l'interface Web soit accessible sur sa PROPRE adresse IP séparée en plus du service multi-port. (par ex., 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour UrBackup, et valeur par défaut automatique dès que stateful_pvc_enabled=true) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless). (par ex., 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant d'interrompre de force. Augmentez cette valeur pour permettre à UrBackup de terminer l'écriture des transferts de sauvegarde de clients en cours. Plage valide : 0–3600. (par ex., 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (par ex., false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (par ex., 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (par ex., 'urbackup-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. (par ex., 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (par ex., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (par ex., 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré (inline). |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire de pods GKE intégrée. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire de services GKE intégrée. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 120     # let an in-flight client transfer flush before SIGKILL
deployment_timeout               = 2400    # first boots and big images take time
```

Avant d'appliquer, vérifiez qu'un client peut joindre le serveur actuellement :

```bash
curl -s -m 10 -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), le pod UrBackup est donc remplacé (ses données restent sur le PVC). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The web UI still serves through the Gateway: its traffic arrives from Google's proxy ranges
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 120

# ...but the client load balancer is an L4 load balancer that keeps the caller's own IP
curl -s -m 10 -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"
```

La règle autorise le trafic au sein de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google (`35.191.0.0/16`, `130.211.0.0/22`, `35.235.240.0/20`), ainsi que depuis le DNS et les API Google. Elle possède une règle "depuis n'importe où" **uniquement pour le port du conteneur et uniquement lorsque le service du socle est un `LoadBalancer` ou un `NodePort`** (`App_GKE/network_policy.tf`, Règle 4). Le service du socle d'UrBackup est `ClusterIP`, et les ports clients résident sur les services propres du module ; par conséquent, **selon le code, chaque port de client de sauvegarde (55413, 55414, 55415/TCP et 35622–35623/UDP) est bloqué dès que la segmentation est activée**, tandis que le pod reste Ready et que l'interface Web continue de fonctionner via la passerelle (Gateway). Même avec `service_type = "LoadBalancer"`, seul le port 55414 serait autorisé. La dernière valeur `curl` ci-dessus correspond à la méthode pour le constater : comparez-la avec la mesure prise avant l'application. *Code uniquement : non mesuré sur un module.*
La politique elle-même, ainsi que le chemin de la passerelle qui y survit, sont *vérifiés sur `Odoo_GKE`, Groupe 6 ; non réexécutés sur UrBackup.* Le socle UrBackup du 2026-08-12 a appliqué le Groupe 6 avec `service_type = "LoadBalancer"` mais n'a pris aucune mesure de point de terminaison.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez de joindre UrBackup directement — la connexion doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- `service_type = "LoadBalancer"` attribue au service du socle sa propre adresse IP externe pour l'interface Web (port 80 → 55414) en plus de `$CLIENT_IP`. Le module la définit par défaut à `ClusterIP` intentionnellement : l'équilibreur de charge client publie déjà l'interface Web sur le port 55414, et une seconde adresse ne fait qu'consommer du quota. Vérifiez avec `kubectl get svc "$SERVICE" -n "$NS"`.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour les mises à jour (update-safe) : les modifier redéploie l'application (et recrée la passerelle ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez actuellement (`$CLUSTER`, `$NS`).
- **La segmentation réseau coupe l'accès aux clients de sauvegarde** (voir Vérifier). Si vous en avez besoin, placez plutôt les clients derrière Cloud Armor ou un équilibreur de charge interne ; la politique de ce module ne contient aucune règle pour les services clients.
- `deployment_strategy` s'applique uniquement à un Deployment. UrBackup est un StatefulSet, qui remplace son pod unique sur place (`stateful_update_strategy`, Lab 7) : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte. Sa description indique "Non référencé", mais ce module la transmet tout de même ; il n'y a simplement rien à traiter ici.
- `extra_service_ports` et `enable_multi_cluster_service` sont déclarés (Groupe 0) mais **ne sont pas transmis** par ce module. Les ports clients supplémentaires proviennent des deux services propres du module, et non de `extra_service_ports`.
- Activer `configure_service_mesh` sans Cloud Service Mesh sur le cluster fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/var/urbackup` déjà présents dans le socle, et prouver que la base de données et les données de sauvegarde d'UrBackup surviennent au remplacement d'un pod.

**Vous allez :** lire le StatefulSet, le PVC et le point de montage · écrire un marqueur dans le dossier de sauvegarde, supprimer le pod et le retrouver avec le compte administrateur toujours en place · ajouter un Service sans tête (headless).
**Durée :** 25 min · **Coût :** le socle paie déjà pour un disque HDD de 200 Gio (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** le mot de passe administrateur de la tâche 2.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Activer un Persistent Volume Claim / StatefulSet à la place du montage GCS FUSE par défaut. Défini par défaut à TRUE (et REQUIS en pratique) pour UrBackup : sa base de données SQLite serveur a besoin d'un stockage par blocs durable et à écriture unique — gcsfuse n'est pas sûr pour une base de données SQLite active. Les données de sauvegarde des clients sont ÉGALEMENT redirigées vers ce même chemin monté (voir stateful_pvc_mount_path) afin que les deux persistent ensemble sur le volume unique pris en charge par le mécanisme StatefulSet d'App_GKE. Lorsque cette option est activée sans workload_type explicite, elle se résout automatiquement en 'StatefulSet'. (par ex., true) |
| `stateful_pvc_size` | `"200Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet, pertinent uniquement si stateful_pvc_enabled = true. Ceci contient À LA FOIS la base de données du serveur UrBackup et l'arborescence complète des sauvegardes des clients — dimensionnez cela en prévision des besoins réels : l'espace doit pouvoir accueillir confortablement l'historique de sauvegarde conservé de chaque client enregistré (fichiers + sauvegardes d'image optionnelles) selon vos paramètres de rétention configurés, et pas seulement l'empreinte propre de l'application. La valeur par défaut de 200Gi est un point de départ pour une petite flotte pilote uniquement ; augmentez la taille (ou utilisez une approche dédiée basée sur Filestore/NFS en dehors de ce module) pour un grand nombre de clients en production. (par ex., '200Gi', '1000Gi') |
| `stateful_pvc_mount_path` | `"/var/urbackup"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur UrBackup où le PVC par pod est monté, pertinent uniquement si stateful_pvc_enabled = true. Doit être /var/urbackup — le répertoire de la base de données du serveur (son emplacement est fixé par l'utilisateur système de l'image de base, confirmé par rapport au script postinst de son paquet .deb). L'image personnalisée (UrBackup_Common/scripts/Dockerfile) corrige le point d'entrée amont afin que les données de sauvegarde des clients soient ÉGALEMENT stockées sous ce même chemin monté (dans un sous-dossier backups/), plutôt que dans le chemin séparé /backups que l'image de base utilise par défaut — vérifié en direct via un build+run docker local : le point d'entrée corrigé redirige correctement le stockage des sauvegardes et le serveur démarre sur une interface web fonctionnelle. (par ex., '/var/urbackup') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | Kubernetes StorageClass pour les PVC du StatefulSet, pertinent uniquement si stateful_pvc_enabled = true. Défini par défaut à 'rad-hdd-rwo' (HDD pd-standard ; une classe créée par le module, car un disque de la classe 'standard' propre à GKE ne peut pas prendre l'instantané dont la sauvegarde a besoin) — les données de sauvegarde sont écrites séquentiellement et lues rarement (principalement lors de la restauration), elles n'ont donc pas besoin d'IOPS SSD, et le HDD pioche dans le quota DISKS_TOTAL_GB, beaucoup plus grand, au lieu du quota SSD_TOTAL_GB restreint (environ 500 Go sur certains niveaux Qwiklabs) qu'un PVC de grande capacité de sauvegarde saturerait autrement. (par ex., 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (par ex., true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' convient étant donné qu'UrBackup n'exécute jamais qu'un seul réplica (max_instance_count est plafonné à 1). (par ex., 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (par ex., 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Laissé désactivé (0) par défaut pour UrBackup : le conteneur démarre en tant que root et son propre point d'entrée effectue déjà un chown conditionnel et idempotent de /var/urbackup (le PVC monté) vers les variables puid/pgid — un chown récursif fsGroup SUPPLÉMENTAIRE au niveau de Kubernetes sur un grand volume de sauvegarde comportant de nombreux fichiers risque de provoquer le même type de problème de démarrage lent documenté ailleurs dans ce catalogue pour un balayage récursif important des permissions (OpenEMR). Ne définissez une valeur non nulle que si vous avez une raison spécifique d'avoir besoin d'une écriture de groupe au-delà de ce que le point d'entrée fournit déjà. (par ex., 0) |

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire le socle. Ensuite, ajoutez éventuellement un Service sans tête et épinglez la classe de stockage pour tout disque futur :

```hcl
stateful_headless_service = true
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path` et `stateful_pvc_size` tels quels.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Un Service sans tête est ajouté ; le PVC existant reste inchangé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; one PVC Bound 200Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/urbackup                  # a real block device, ~200G
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /var/urbackup                     # backupfolder, backups/, the server's database files

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /var/urbackup/backups/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /var/urbackup/backups/lab7-marker.txt   # lab7-marker
```

Ouvrez ensuite à nouveau `$URL` : le mot de passe que vous utilisez pour `admin` permet toujours de se connecter et vos paramètres sont toujours là, ce qui montre que la propre base de données d'UrBackup a également survécu. *L'écriture, le redémarrage et la lecture sur un PVC de StatefulSet sont vérifiés sur `Odoo_GKE`, le groupe 7, et le Service sans tête sur `App_GKE`, le groupe 7 ; ils ne sont pas réexécutés sur UrBackup.*

**Pourquoi un seul disque par blocs.** UrBackup conserve sa base de données serveur (SQLite) sous `/var/urbackup` — le répertoire personnel de l'utilisateur `urbackup` dans l'image — et l'image amont écrit les sauvegardes des clients dans un volume `/backups` séparé. Le socle monte un PVC par pod, de sorte que l'image conteneur wrapper corrige le point d'entrée pour écrire `/var/urbackup/backups` dans `/var/urbackup/backupfolder` à chaque démarrage et pour appliquer un `chown` de ce sous-dossier à l'utilisateur `PUID`/`PGID`. Les deux atterrissent donc sur le même disque. GCS Fuse est évité à dessein (commentaires du module : pas de liens matériels pour la déduplication, verrouillage non sécurisé pour une base de données SQLite active), et le disque est un HDD (`rad-hdd-rwo`) parce que les sauvegardes sont écrites séquentiellement et lues rarement, et que le HDD puise dans le quota `DISKS_TOTAL_GB` plus important plutôt que dans le quota `SSD_TOTAL_GB`.

#### Pour aller plus loin {#explore-further-5}

- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu d'abandonner le disque en silence.
- Observez la croissance de l'utilisation du disque à mesure que les clients effectuent des sauvegardes : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /var/urbackup/backups`.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un UrBackup en cours d'exécution : le nouveau pod n'a pas de base de données ni d'emplacement durable où placer les sauvegardes. Une fois le PVC désactivé, `/var/urbackup` est local au conteneur et **chaque sauvegarde est perdue lors du prochain remplacement du pod**. L'ancien disque est conservé mais n'est plus monté.
- `stateful_pvc_size` correspond à la taille des **nouveaux** disques. Le formulaire permet une valeur plus grande par la suite, mais l'agrandissement du PVC existant n'est pas pris en charge par ce module ; vérifiez `kubectl get pvc` après toute modification. Dimensionnez-le pour l'historique conservé de chaque client avant le premier déploiement.
- De même, `stateful_pvc_storage_class` s'applique uniquement aux nouveaux disques.
- `stateful_fs_group` (par défaut `0`, non défini) s'applique uniquement lors de la création sur un StatefulSet et est laissé de côté à dessein : le point d'entrée effectue déjà un `chown` de `/var/urbackup` et `backups/`, et un changement récursif de fsGroup sur une grande arborescence de sauvegarde ralentirait chaque démarrage.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plus d'un réplica ou un déploiement progressif ; UrBackup n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement bien eu lieu : exécutez à nouveau **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service = null
```

Supprimez le marqueur : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /var/urbackup/backups/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de CPU, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, dimensionnés de sorte que les déploiements normaux tiennent toujours.

**Vous allez :** créer une ResourceQuota · lire l'utilisation en direct par rapport à celle-ci · constater que ce module vous permet uniquement d'activer le quota, pas de le dimensionner.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

C'est le seul paramètre de quota présent sur le formulaire. Les sept variables de dimensionnement (`quota_cpu_requests`,
`quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`, `quota_max_pods`,
`quota_max_services`, `quota_max_pvcs`) sont déclarées sur ce module dans le groupe 0, décrites comme
"Non référencées", et **non transmises** par `UrBackup_GKE/main.tf`. Le quota est donc toujours
créé avec les valeurs par défaut du socle : `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4 GiB,
`limits.memory` 8 GiB, 20 pods, 10 Services, 5 PVC.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Résultat attendu : `Hard` affiche les valeurs par défaut du socle listées ci-dessus ; `Used` affiche l'unique pod UrBackup
(1 vCPU / 1 Gio avec les valeurs par défaut, sans sidecar proxy), 3 Services et 1 PVC. Les valeurs par défaut laissent
la place pour un pod de remplacement. Si vous augmentez `cpu_limit` au-dessus de 2 vCPU ou `memory_limit` au-dessus de 4 Gio, le
quota n'a plus assez de place pour le pod plus un job, et vous ne pouvez pas l'augmenter
depuis ce module. *L'objet quota est vérifié sur `App_GKE`, groupe 8 ; non re-exécuté sur UrBackup. Le fait que les variables
de dimensionnement ne soient pas transmises se lit dans `UrBackup_GKE/main.tf` — code uniquement.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_cpu_requests = "1"` (groupe 0, si votre formulaire l'affiche) et faites un apply : `kubectl describe resourcequota app-quota -n "$NS"` affiche toujours `requests.cpu` 4. C'est la variable non transmise, mise en évidence.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, les CronJobs et les services supplémentaires (Lab 11), ainsi que **chaque Service** — UrBackup utilise déjà 3 des 10 autorisés.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un UrBackup à réplica unique.

**Vous allez :** constater qu'aucun PodDisruptionBudget n'existe pour un seul réplica · comprendre pourquoi les paramètres de répartition par zone ne font rien sur ce module · comprendre pourquoi un second réplica n'est pas une option de haute disponibilité ici.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (par ex., '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors de perturbations volontaires. |

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à modifier : conservez `enable_pod_disruption_budget = true` et `pdb_min_available = "1"`. Les
paramètres de répartition par zone (`enable_topology_spread`, `topology_spread_strict`) sont déclarés sur ce
module dans le groupe 0 mais **ne sont pas transmis** par `UrBackup_GKE/main.tf`, ils ne peuvent donc pas être activés
ici.

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucun apply nécessaire — ce lab lit l'état initial (baseline).

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty
```

L'omission du PDB à un seul réplica se lit dans le code (`App_GKE/pdb.tf`) — *code uniquement*. Le PDB et
les mécanismes de répartition sont quant à eux *vérifiés sur `App_GKE`,
groupe 9 ; non re-exécutés sur UrBackup.* Une perturbation volontaire (une mise à niveau de nœud) arrête donc le
pod UrBackup sans budget pour le maintenir ; les clients qui essaient de se connecter pendant l'interruption réessaient plus tard.

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal épingle le pod à la zone du disque ; même si les contraintes de répartition étaient
  transmises, elles ne pourraient pas le déplacer.

#### Rétablir {#revert-7}

Rien à rétablir.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui décident du moment où un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** lire les sondes TCP sur le pod en direct et la vérification de santé de la Gateway · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** la ressource `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness) Kubernetes (niveau socle ; la propre variable liveness_probe de UrBackup_Common, câblée en tant que sonde TCP, est celle qui s'applique réellement au conteneur de l'interface web). |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) Kubernetes (niveau socle ; la propre variable startup_probe de UrBackup_Common, câblée en tant que sonde TCP, est celle qui s'applique réellement au conteneur de l'interface web). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). Utilise une sonde TCP sur le port de l'interface web (55414) plutôt qu'un chemin HTTP — la sémantique de santé / de disponibilité (readiness) d'UrBackup n'a pas été vérifiée en direct pour ce module (voir la variable startup_probe de UrBackup_Common), le TCP est donc le choix conservateur. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness). TCP sur le port de l'interface web, pour la même raison que startup_probe. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes d'UrBackup proviennent de `startup_probe` et
`liveness_probe`, que la configuration partagée d'UrBackup transmet au socle.
`liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), et la sonde de santé
`HealthCheckPolicy` de la Gateway en est le miroir. `startup_probe_config` et `health_check_config` sont déclarées et
transmises, mais le socle ne les lit pas tant que la configuration de l'application fournit des
sondes ; les modifier applique donc une configuration valide (green) sans rien changer sur le pod. Les valeurs par défaut sont toutes deux des connexions **TCP**
vers le port 55414 (le `path = "/"` spécifié dans chacune est ignoré pour le TCP) :

- `startup_probe` — délai initial de 15 s, expiration (timeout) de 5 s, toutes les 10 s, 10 échecs autorisés (soit environ
  2 minutes après le délai).
- `liveness_probe` — délai initial de 30 s, expiration de 5 s, toutes les 30 s, 3 échecs.

Puisque la sonde de vivacité est en TCP, la vérification de santé de la Gateway l'est aussi, de sorte qu'un code 3xx ou 204 sur `/` ne
pourra jamais amener la Gateway à renvoyer un 503 — mais aucune des deux sondes ne vérifie qu'UrBackup répond correctement en HTTP.
Le commentaire propre au module indique que le comportement de santé HTTP d'UrBackup n'a pas été vérifié, ce qui explique le
choix du TCP.

Ajouter la surveillance :

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/"           # the web UI root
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

**Update**. Le modèle de pod est modifié (un rollout), un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: tcpSocket 55414, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            tcpSocket 55414, initialDelaySeconds 15, periodSeconds 10, failureThreshold 10
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique si le test réussit. Le test de
disponibilité est une requête HTTP, il dépend donc (contrairement aux sondes) du statut renvoyé par `/` ; le statut d'UrBackup
pour `/` n'a jamais été enregistré, lisez-le donc d'abord avec `curl -s -o /dev/null -w "%{http_code}\n" "$URL/"`
et attendez-vous à ce que le test échoue s'il ne s'agit pas d'un 2xx. *Le câblage des sondes, la politique de vérification de santé TCP, le test de disponibilité et la règle d'alerte sont vérifiés sur `App_GKE`, groupe 10 ; non re-exécutés sur UrBackup.*

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config.path` en `/nope` et faites un apply : les sondes du pod ne changent pas — relisez-les comme indiqué ci-dessus. C'est le champ inerte, mis en évidence.
- Basculez la sonde de vivacité en HTTP (`liveness_probe = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`) uniquement après avoir confirmé sur le pod que `/` renvoie un code littéral 200 : la vérification de santé de la Gateway passe alors en HTTP et nécessite exactement un 200. *Code uniquement sur UrBackup.*

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (sondé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé, ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer une vérification de santé de la Gateway en HTTP (laquelle requiert un 200 littéral). Cela n'importe que si vous basculez les sondes en HTTP.
- Les sondes et la vérification de la Gateway couvrent uniquement le port 55414. Rien ne surveille les ports clients (55413, 55415) ni les ports de découverte UDP ; une défaillance côté client sur ces ports ne se traduit pas par un pod non sain.

#### Rétablir {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objective :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (UrBackup n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. UrBackup ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour des tâches de chargement de données personnalisées ou de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer aux côtés d'UrBackup (par exemple, une tâche d'exportation/rapport hors caisson — les clients distants poussent leurs propres sauvegardes selon leur propre calendrier et n'ont pas besoin de job ici). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés d'UrBackup (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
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

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif de l'application (elle intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
NGINX_URL=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'); echo "$NGINX_URL"   # http://<SERVICE>-nginx:80
kubectl run lab11-curl -n "$NS" --rm -it --image=curlimages/curl:8.11.1 --restart=Never -- \
  curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"
# 200
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur UrBackup.* L'ajout de `additional_services` modifie le modèle de pod, le pod UrBackup est donc remplacé ; ses données restent sur le PVC. L'appel est effectué à partir d'un pod jetable `curl` car les outils de l'image UrBackup n'ont jamais été inventoriés.

#### Pour aller plus loin {#explore-further-8}

- Retirez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` fait en sorte que Terraform attende son **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- UrBackup n'a **pas de job d'initialisation par défaut** : il crée sa base de données SQLite au premier démarrage, et le conteneur crée l'administrateur avant que le serveur ne démarre. Les jobs s'exécutent dans leurs propres pods et **ne peuvent pas monter le disque UrBackup** — il est `ReadWriteOnce` et attaché au pod UrBackup — de sorte qu'un job nécessitant les sauvegardes (une exportation hors caisson, comme le suggère la description de `cron_jobs`) doit les récupérer via le réseau, et non lire le disque.
- UrBackup ignore `NGINX_URL` ; le service auxiliaire sert uniquement à démontrer l'URL injectée.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply inchangé ne touche pas aux jobs terminés.
- Les pods auxiliaires comptent dans le cadre d'un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objective :** Activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster et la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestation (attestations). Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **non transmis** par
`UrBackup_GKE/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique quel que soit votre paramétrage.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire prévient : non compatible avec les mises à jour). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur UrBackup.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster contrôle les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et comptent ensuite pour chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

UrBackup est déjà construit à partir d'un Dockerfile (le wrapper de la configuration UrBackup partagée, qui applique un correctif au point d'entrée amont), de sorte qu'un dépôt contenant ce Dockerfile suffit pour qu'un déclencheur le construise — conservez le correctif, sous peine d'interrompre l'enregistrement des sauvegardes sur le disque. Chaque build remplace le pod. Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image n'ayant pas été signée par chaque attestateur de la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS, prouver que les fichiers qui y sont écrits survivent au remplacement d'un pod, et comprendre pourquoi la base de données et les sauvegardes d'UrBackup ne doivent pas y être déplacées.

**Vous allez :** activer le NFS sur un nouveau chemin · écrire, redémarrer, lire · confirmer que les données propres d'UrBackup restent sur `/var/urbackup` · désactiver le NFS.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` est déclaré sur ce module mais non transmis par
`UrBackup_GKE/main.tf`, de sorte que le délai d'expiration du job défini par le socle s'applique quel que soit votre choix.)

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# UrBackup does not write here: the share holds only your marker; its data is still on /var/urbackup
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; cat /var/urbackup/backupfolder; du -sh /var/urbackup'
# NFS is not carrying Redis here: this module hard-wires enable_redis = false, so REDIS_HOST stays empty
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 — montage déplacé et test écriture–redémarrage–lecture validé ; non rejoué sur UrBackup.* Le NFS est désactivé par défaut pour UrBackup et rien dans le module n'écrit sur le partage.

#### Pour aller plus loin {#explore-further-10}

- Vérifiez que le partage et le disque sont des montages distincts : `kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /srv/shared /var/urbackup'`.

#### Points de vigilance {#watch-out-for-11}

- **Ne définissez pas `nfs_mount_path = "/var/urbackup"`** à "déplacer UrBackup vers NFS" : le PVC y est déjà monté et un conteneur ne peut pas monter deux volumes au même chemin, de plus la base de données SQLite d'UrBackup est un stockage basé sur des verrous qui se comporte mal sur NFS. Conservez la base de données et les sauvegardes sur le disque propre au pod (Lab 7).
- La description de `stateful_pvc_size` mentionne une "approche dédiée basée sur Filestore/NFS en dehors de ce module" pour les grands parcs ; rien dans ce module ne redirige les sauvegardes vers le partage.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Monter le bucket optionnel d'UrBackup dans le pod avec le pilote CSI GCS Fuse, y écrire, chiffrer les buckets avec une clé gérée par le client, et comprendre pourquoi les sauvegardes d'UrBackup ne vont jamais dans un bucket.

**Vous allez :** activer `enable_gcs_storage_volume` et trouver le bucket à `/mnt/urbackup-gcs` · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `enable_gcs_storage_volume` | `false` | **Non** | Monte le bucket de secours optionnel d'UrBackup en tant que volume GCS FUSE sur /mnt/urbackup-gcs. Ce n'est PAS l'emplacement de la base de données du serveur UrBackup ou des données de sauvegarde des clients (qui correspond au PVC de bloc stateful — voir stateful_pvc_enabled) ; laissez à false sauf si vous avez un besoin spécifique pour le bucket supplémentaire (par ex. des rapports exportés). |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de secours optionnel d'UrBackup (non montés par défaut — voir enable_gcs_storage_volume). |
| `gcs_volumes` | `[]` | **Non** | Montage de volume GCS FUSE via le pilote CSI. Les données persistantes réelles d'UrBackup (base de données du serveur + données de sauvegarde des clients) résident sur le PVC de bloc stateful, et NON sur un montage GCS FUSE — gcsfuse ne prend pas en charge les liens matériels (hardlinks) requis pour la déduplication d'UrBackup (au sein de l'arborescence des données de sauvegarde) et n'est pas sûr pour sa base de données SQLite en cours d'exécution. À n'utiliser que pour des volumes véritablement distincts et non primaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un registre Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur de 30 fixée par Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_gcs_storage_volume = true      # mounts gs://gcs-<SERVICE>-storage at /mnt/urbackup-gcs
manage_storage_kms_iam    = true      # CMEK on the module's buckets
```

`enable_gcs_storage_volume` est l'interrupteur propre à ce module. La configuration partagée d'UrBackup demande toujours un bucket, `gcs-<SERVICE>-storage` (créé chaque fois que `create_cloud_storage = true`), et ce paramètre ajoute un volume GCS Fuse nommé `storage` au chemin fixe `/mnt/urbackup-gcs`. Le module qualifie cet espace de « secours » (escape hatch) pour les fichiers supplémentaires tels que les rapports exportés. Ce n'est **pas** l'endroit où UrBackup conserve ses données.

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `manage_storage_kms_iam` n'est pas update-safe). Une clé KMS est éventuellement créée, et le pod est recréé avec le conteneur d'accompagnement (sidecar) Fuse ; le PVC est conservé. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" \
  --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
# a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /mnt/urbackup-gcs; echo hello-gcs > /mnt/urbackup-gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-storage/probe.txt"                                  # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. `kubectl exec` s'exécute en tant qu'utilisateur du conteneur (l'image démarre en root et son point d'entrée abaisse les privilèges du serveur UrBackup vers l'utilisateur `PUID`), de sorte qu'une écriture réussie en tant que root ne prouve pas que le processus UrBackup pourrait y écrire. *Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid 999) ; non rejoué sur UrBackup.*

**Pourquoi les sauvegardes ne vont jamais dans un bucket.** Les commentaires du module donnent deux raisons : GCS Fuse ne prend pas en charge les liens matériels sur lesquels repose la déduplication d'UrBackup, et sa sémantique de verrouillage de fichiers n'est pas sûre pour la base de données SQLite active d'UrBackup. Par conséquent, `/var/urbackup` reste sur le disque de blocs (Lab 7), et le module ne fournit aucun paramètre pour rediriger les sauvegardes vers `/mnt/urbackup-gcs`. **N'ajoutez pas d'entrée `gcs_volumes` à `/var/urbackup`** — un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC, et le plan refuse cette configuration.

#### Pour aller plus loin {#explore-further-11}

- Pour un montage sur lequel l'utilisateur UrBackup (uid `1000`) peut écrire, utilisez plutôt `gcs_volumes`, avec des options de propriété : `gcs_volumes = [{ name = "storage", mount_path = "/srv/gcs", readonly = false, mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"] }]`. Le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non-root. *Code uniquement sur UrBackup.*
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-storage/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- `storage_buckets` ajoute des buckets au-delà de `storage` ; il est vide par défaut ici. Le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé dans tous les cas.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**. Le bucket `storage` est également `force_destroy = true`.
- `mount_options` (sur `gcs_volumes`) remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification lors du plan).

#### Rétablir {#revert-12}

```hcl
enable_gcs_storage_volume = false
gcs_volumes               = []
manage_storage_kms_iam    = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** découvrir que Redis est désactivé dans ce module, peu importe vos réglages, et constater ce que `redis_auth` modifierait sur un module qui utilise Redis.

**Vous allez :** lire les variables `REDIS_*` dans l'environnement du pod · définir `redis_auth` et confirmer qu'aucune injection n'a lieu.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun. UrBackup n'utilise pas Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à UrBackup. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est renseigné, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que comme simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

`UrBackup_GKE/main.tf` transmet `enable_redis = false` au socle en tant que littéral. Les variables `enable_redis`, `redis_host` et `redis_port` sont déclarées dans le Groupe 0 et **ne sont pas transmises** ; seule `redis_auth` se trouve sur le formulaire et est transmise. Configurez-la pour constater qu'elle n'a aucun effet :

```hcl
redis_auth = "lab-redis-password"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS
# (nothing)
```

Le socle n'injecte `REDIS_URL`, ou `REDIS_AUTH` sous forme de secret, que lorsque Redis est activé (`App_GKE/main.tf`). Par conséquent, Redis étant désactivé par défaut, `redis_auth` ne change rien dans le pod. *Le commutateur `REDIS_URL` → `REDIS_AUTH` sur un module compatible Redis est vérifié sur `App_GKE`, Groupe 15 ; le résultat « rien n'est injecté » observé ici est déduit du code — un code propre à UrBackup.*

#### Points de vigilance {#watch-out-for-13}

- La description de `redis_auth` indique « Non applicable à UrBackup », ce qui est exact ; le reste de cette description explique le comportement du socle sur les modules qui utilisent effectivement Redis.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » d'UrBackup et la raison pour laquelle les gardes qui garantissent habituellement sa cohérence ne se déclenchent pas sur ce module.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, d'utilisateur ou de proxy · identifier les champs de ce groupe qui n'ont aucun effet sur UrBackup · comprendre pourquoi il est préférable de ne pas y toucher.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — UrBackup n'a pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données contient toujours la précédente, et l'ancienne version est détruite, ce qui exclut tout retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de la base (db-create) soit relancé manuellement (il est idempotent). Ce comportement DIFFÈRE de celui d'enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. À définir une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — UrBackup n'a pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — UrBackup n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — UrBackup n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes d'attente après un événement de rotation du mot de passe de la base de données. Non applicable — UrBackup n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — UrBackup n'a pas de base de données SQL. |
| `db_name` | `"urbackupdb"` | Oui | Non référencé — UrBackup n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"urbackupuser"` | Oui | Non référencé — UrBackup n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. UrBackup conserve sa propre base de données SQLite sur le disque `/var/urbackup` ; la configuration partagée d'UrBackup définit `database_type = "NONE"` et `enable_cloudsql_volume = false`, de sorte que le socle ne crée aucune base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe, aucun conteneur d'accompagnement (sidecar) proxy ni aucun job de base de données. Chaque champ de ce groupe est décrit comme « Non référencé » ou « Non applicable », et `db_name` / `db_user` (valeurs par défaut `urbackupdb` / `urbackupuser`) nomment une base de données qui n'est jamais créée.

Sur un module doté de `database_type = "NONE"`, le socle rejette `enable_auto_password_rotation`, `enable_cloudsql_volume` et `enable_custom_sql_scripts` dès la phase de plan. Ici, les gardes du plan de type « non NONE » du socle (`App_GKE/validation.tf`) testent la propre entrée `database_type` du socle, et `UrBackup_GKE/main.tf` **ne transmet pas** `database_type` (il s'agit ici d'une variable du Groupe 0). Par conséquent, cette entrée conserve la valeur par défaut du socle `"POSTGRES"` tandis que la configuration déployée est `"NONE"`. D'après le code, les gardes ne se déclenchent donc pas sur UrBackup : soumettre `enable_auto_password_rotation = true` ne serait pas rejeté au plan. Ce qui est alors créé n'est pas testé — conservez la valeur `false`. (`enable_cloudsql_volume = true` n'a aucun effet sur le pod dans un cas comme dans l'autre : le sidecar suit la configuration `false` de l'application.)

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun apply nécessaire — ce lab lit la référence (baseline).

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

Résultat attendu : un seul conteneur (`$APP`), aucune valeur `DB_*` pointant vers une véritable base de données, et aucun job `db-*`. Le compteur peut ne pas être à zéro : le socle peut tout de même injecter des variables `DB_*` vides ou de substitution pour une application « sans base de données », qu'UrBackup ignore. *La configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécuté le 2026-11-18) ; elle n'est pas réexécutée sur UrBackup. Le fait que les gardes ne se déclenchent pas ici est déduit du code — uniquement par analyse du code. La référence UrBackup du 2026-08-12 a appliqué le Groupe 16 sans enregistrer d'erreur.*

#### Points de vigilance {#watch-out-for-14}

- `database_type` est une variable du Groupe 0 sur ce module et n'est pas transmise ; la configuration partagée d'UrBackup fige le moteur à `"NONE"`, si bien que sa modification n'a aucun effet.
- `database_password_length` transporte l'avertissement du socle concernant la rupture de l'authentification sur une base de données active ; en l'absence de base de données ici, il n'y a rien à rompre.

#### Rétablir {#revert-14}

Rien à annuler.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque d'UrBackup sans base de données, et comment protéger le disque `/var/urbackup` — celui des sauvegardes de vos clients — avec un instantané personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · voir le rôle d'un import ici · prendre un instantané du disque `/var/urbackup`. **Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go et par mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées (ex. : '0 2 * * *' pour tous les jours à 2h du matin). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Activer l'import automatique d'une sauvegarde lors du déploiement. (ex. : false) |
| `backup_source` | `"gcs"` | Oui | Conserver sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegardes. `gdrive` est refusé lors du plan. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (ex. : 'tar') |
| `backup_file` | `"backup.tar"` | Oui | Nom du fichier de sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, sans URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'import. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** UrBackup ne disposant pas de base de données Cloud SQL, le socle ne crée aucun CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution prend un instantané du disque situé derrière `/var/urbackup` (`data-$SERVICE-0`) pendant qu'UrBackup tourne, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ; le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce moment-là (`nfs_files/`) et, pour chaque base de données SQLite, une copie qui a été ouverte et vérifiée (`sqlite_copies/`). L'archive contient l'intégralité du disque, sauvegardes de vos clients comprises, de sorte que chaque exécution écrit une archive aussi volumineuse que le contenu du disque ; avec `backup_schedule = ""`, il n'y a pas de sauvegarde planifiée. Les buckets du site sont copiés dans le même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : lorsqu'une nouvelle archive est terminée, il supprime ses archives dans `backups/` plus anciennes que ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec `deploy_application = false`, copiez l'archive (et le dossier `files/`) dans son bucket de sauvegardes, puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod bénéficie alors d'une première étape `files-import` qui s'exécute avant le démarrage d'UrBackup, n'écrase jamais de fichiers existants et effectue son travail une seule fois. Ne l'activez pas sur un site déjà en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque contenant déjà des fichiers, et le pod ne démarre pas. Elle lit exclusivement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu par celle-ci, et `backup_uri` est déclaré dans le formulaire de ce module mais n'est jamais transmis au socle.

Le disque de ce module utilise par défaut la classe de stockage `rad-hdd-rwo` : un disque dur (`pd-standard`) d'une classe créée par le socle, car un disque de la classe propre à GKE `standard` ne permet pas de réaliser d'instantané. Un site créé avant ce changement conserve son disque `standard`, et son job de sauvegarde échoue avec un message se terminant par "THIS SITE HAS NO BACKUP" ; consultez le [guide du module](../modules/UrBackup_GKE.md). La sauvegarde par instantané d'un nouveau disque `rad-hdd-rwo` a été exécutée sur Radicale, et non sur UrBackup ; observez la première exécution planifiée : `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Extrait du code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ; non exécuté sur UrBackup.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour (Update).** Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection d'UrBackup.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de sauvegardes ; ce qui suit constitue une seconde copie au moment de votre choix. Ce serveur *est* la sauvegarde de vos clients, perdre son disque revient donc à perdre l'historique de chaque client. Prenez un instantané du disque qui héberge `/var/urbackup` — base de données et sauvegardes confondues :

```bash
PVC=$(kubectl get pvc -n "$NS" -o jsonpath='{.items[0].metadata.name}')
PV=$(kubectl get pvc "$PVC" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "urbackup-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

Un instantané d'un UrBackup en cours d'exécution est cohérent au niveau des crashs (crash-consistent), mais pas au niveau de l'application ; pour obtenir une copie propre, réalisez-le lorsqu'aucune sauvegarde de client n'est en cours, ou mettez d'abord le StatefulSet à l'échelle (scale) 0 puis remettez-le à 1 ensuite. Un instantané d'un disque de 200 Gio rempli de sauvegardes est facturé en fonction des données qu'il contient. *Code uniquement.* Les options d'UrBackup permettant de copier ses sauvegardes ailleurs relèvent des fonctionnalités du produit, pas de ce module, et n'ont pas été testées.

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, de même que les archives planifiées : copiez au préalable celles que vous souhaitez conserver dans un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** comprendre pourquoi le plan ne les refuse pas sur ce module, et pourquoi ils ne font toujours rien.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à UrBackup (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à UrBackup. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à UrBackup. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à UrBackup. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. UrBackup n'a pas de base de données SQL, il n'y a donc rien sur quoi exécuter des scripts. Sur un module "sans base de données", le socle refuse `enable_custom_sql_scripts = true` lors du plan, mais ici, les gardes du plan "not NONE" du socle (`App_GKE/validation.tf`) testent la propre entrée `database_type` du socle, et `UrBackup_GKE/main.tf` ne transmet **pas** `database_type` (c'est ici une variable du Groupe 0), de sorte que cette entrée reste à la valeur par défaut du socle `"POSTGRES"` tandis que la configuration déployée est `"NONE"`. D'après le code, les gardes ne se déclenchent donc pas sur UrBackup. Le Job des scripts lui-même n'est créé que lorsque le socle trouve un serveur SQL pour l'application, ce qu'une application "sans base de données" ne possède pas — par conséquent, d'après le code, l'activer s'appliquerait en vert sans rien exécuter.

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun apply nécessaire. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -i sql || echo "no SQL jobs"
```

*L'absence de Jobs pour une application "sans base de données" est vérifiée sur Homepage_GKE (exécution représentative du 18/11/2026) ; configurer `enable_custom_sql_scripts` sur un tel module relève uniquement du code — cela ne s'exécute sur aucun module.*

#### Rétablir {#revert-16}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre la passerelle Gateway API et le load balancer global par le biais desquels l'interface web d'UrBackup est publiée par défaut (son certificat `nip.io`, sa sonde de santé et son IP statique), la déplacer vers votre propre domaine et la séparer des load balancers clients.

**Vous allez :** relire la configuration de la passerelle Gateway déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité TCP d'UrBackup · ajouter votre propre domaine · apprendre ce que le renommage de l'IP statique déplace ou non.
**Temps :** 40 min (l'émission du certificat représente la majeure partie du temps) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise lorsque enable_nfs est défini sur true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'interface web de l'application, servis via la Gateway API sur le service ClusterIP géré par le socle (ex. : ['urbackup.example.com']). N'affecte pas les ports bruts du protocole de sauvegarde, que les clients réels atteignent via la propre IP du service dédié multi-port, indépendamment de ce paramètre. |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour le chemin FACULTATIF Gateway/domaine personnalisé sur le service géré par le socle (uniquement pertinent si enable_custom_domain est utilisé). Ne s'applique pas au service dédié multi-port du client de sauvegarde dans urbackup.tf — voir urbackup_static_ip_address pour épingler celui-là à la place. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour un générer un automatiquement. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est défini sur true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

Le socle a déjà activé la passerelle Gateway (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un certificat Certificate Manager pour votre domaine est ajouté à la carte de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et naviguez vers le nouvel hôte une fois que le DNS est résolu. Le module ne fournit aucun paramètre d'URL publique à UrBackup, l'interface web sert donc l'hôte que vous utilisez. Les clients de sauvegarde **n'utilisent pas** cet hôte : ils se connectent à `$CLIENT_IP` (Lab 23), car la Gateway achemine uniquement le HTTPS vers le port de l'interface web.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors the liveness probe (TCP on the serving port)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement entre 10 et 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Le fait qu'une Gateway UrBackup mette 5 à 15 minutes à se propager après l'enregistrement de `PROGRAMMED: True` a été constaté dans nos tests surnis.io` certificate, custom domains and static-IP renaming are verified on `App_GKE`, groupe 19 ; non réexécuté sur UrBackup.*

#### Pour aller plus loin {#explore-further-12}

- **Il existe une deuxième porte, par conception.** `kubectl get svc -n "$NS"` indique que le service du socle est `ClusterIP`, mais `$SERVICE-client-ports` publie l'interface web sur `http://$CLIENT_IP:55414` (HTTP en clair) ainsi que sur les ports 55413 et 55415. Ce service est créé par ce module en dehors du socle, il n'est donc pas protégé par la Gateway, son certificat, l'IAP (Lab 20) ou Cloud Armor (Lab 21).
- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés. Le service du socle étant `ClusterIP`, aucun load balancer du socle ne le remplace ; l'interface web n'est alors accessible que sur `$CLIENT_IP:55414`. Réactivez-la ensuite. *Code uniquement sur UrBackup.*
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` ré-adresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- `reserve_static_ip` et `static_ip_name` s'appliquent uniquement à l'adresse de la **Gateway**. Les load balancers clients ont leurs propres adresses épinglées facultatives (`urbackup_static_ip_address`, `urbackup_discovery_static_ip_address`, Lab 23) ; renommer l'IP de la Gateway ne modifie pas `$CLIENT_IP`.
- `network_tags` est décrit comme nécessaire pour NFS ; selon le test du groupe socle, cela ne change rien sur les nœuds.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le retour arrière ré-adresse à nouveau la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer l'IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (la valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment de l'apply de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit défini sur true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail des utilisateurs autorisés à accéder via l'IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via l'IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour l'IAP. Requis lorsque enable_iap est true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour l'IAP. Requis lorsque enable_iap est true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → Écran de consentement OAuth** : configurez-le (tapez *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Identifiants → Créer des identifiants → ID client OAuth**, sélectionnez le type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

(`iap_support_email` est déclaré sur ce module mais n'est pas transmis, et le socle ne l'exige plus.) Essayez d'abord **sans** l'ID client / secret : l'apply échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (la propre vérification de ce module dans `UrBackup_GKE/validation.tf`). Renseignez-les ensuite et faites un **Update**. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion d'UrBackup — l'IAP est une deuxième porte, et non un remplacement des comptes UrBackup. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé de l'IAP.

Vérifiez maintenant l'autre porte :

```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://${CLIENT_IP}:55414/"   # NOT a redirect to Google sign-in
```

D'après le code, le load balancer client sert toujours l'interface web sans l'IAP, car l'IAP est rattaché uniquement au backend de la Gateway. **L'IAP sur ce module n'empêche pas un inconnu d'atteindre l'interface UrBackup** ; seul le compte administrateur d'UrBackup le fait. *Les vérifications au moment de l'apply sont validées sur `App_GKE` (groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (groupe 20) ; non réexécuté sur UrBackup. Le contournement du load balancer client relève uniquement du code.*

#### Pour aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec l'IAP activé : l'apply échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Le service `-client-ports` d'UrBackup publie l'interface web sur le port 55414 vers Internet de toute façon (voir ci-dessus). De toute façon, les clients de sauvegarde ne pourraient pas passer une connexion IAP, c'est pourquoi leurs ports sont en dehors de celle-ci.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.
- `iap_support_email` est déclaré mais n'est pas transmis par ce module ; laissez-le vide.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes SQLi/XSS renvoyer une erreur 403 · constater que les équilibreurs de charge clients ne sont pas couverts · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une politique de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit défini sur true ou que service_type soit réglé sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin autorisées pour l'accès privilégié (ex. : ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN via GCPBackendPolicy (ex. : false). |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne permet pas une mise à jour sécurisée). La politique est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# "normal" is whatever UrBackup answers on / — anything but 403 means the WAF let it through

# The client load balancer is not behind the WAF
curl -s -o /dev/null -w "client-lb xss: %{http_code}\n" "http://${CLIENT_IP}:55414/?q=%3Cscript%3Ealert(1)%3C/script%3E"
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — 403 XSS/SQLi après ~7 min ; non retesté sur UrBackup.* La dernière sonde atteint directement UrBackup : la politique est associée au service backend de la Gateway, et les Services clients L4 du module n'ont aucune politique de sécurité — *code uniquement*. De même, `admin_ip_ranges` ne restreint pas qui peut atteindre `$CLIENT_IP`.

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) comme `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. L'équilibreur de charge `-client-ports` et les équilibreurs de charge `-client-discovery` d'UrBackup ne sont pas protégés (Lab 19 *Pour aller plus loin*).
- La mise en cache CDN devant l'interface web d'UrBackup peut servir la réponse d'un utilisateur à un autre si la réponse peut être mise en cache ; laissez le CDN désactivé à moins d'avoir vérifié les en-têtes de cache.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

# wait a few minutes for platform activity (Secret Manager / KMS reads) to be logged
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non retesté sur UrBackup.* Le seul secret d'UrBackup est le mot de passe administrateur initial, la plupart des entrées d'accès aux données proviennent donc de l'utilisation propre de Secret Manager et de KMS par la plateforme.

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Journaux d'audit** (IAM & Admin → Audit Logs), observez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer immédiatement les téléchargements d'images et les lectures de Secret Manager. VPC-SC régit l'accès aux API Google ; il ne restreint pas les équilibreurs de charge clients.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

### Lab 23 — Paramètres du module (Groupe 23) {#lab-23--module-settings-group-23}

> **Objectif :** Donner aux clients de sauvegarde des adresses stables en épinglant les deux équilibreurs de charge des clients sur des adresses IP statiques réservées, et définir l'utilisateur, le groupe et le fuseau horaire avec lesquels UrBackup s'exécute.

**Vous allez :** réserver deux adresses régionales et y épingler les Services clients · relire les adresses · modifier le fuseau horaire et le constater dans le pod.
**Durée :** 25 min · **Coût :** deux IP externes statiques régionales (facturées tant qu'elles sont réservées) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-21}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `urbackup_puid` | `1000` | Oui | ID utilisateur transmis à la variable puid d'UrBackup_Common — l'uid vers lequel l'image de base applique un chown sur /var/urbackup (le PVC monté). |
| `urbackup_pgid` | `1000` | Oui | ID de groupe transmis à la variable pgid d'UrBackup_Common. |
| `urbackup_timezone` | `"Etc/UTC"` | Yes | Nom de fuseau horaire IANA transmis à la variable timezone d'UrBackup_Common (par ex. 'America/New_York'). Affecte la manière dont UrBackup horodate les sauvegardes et évalue les fenêtres de sauvegarde planifiées. |
| `urbackup_static_ip_address` | `""` | Yes | Adresse IP externe statique pré-réservée facultative (par ex. depuis `gcloud compute addresses create`) à épingler sur le Service client de sauvegarde multi-port personnalisé, afin que les clients réels configurent une adresse stable qui ne change jamais lors des redémarrages de pods ou des nouveaux apply. Laissez vide pour une IP éphémère attribuée par GCP (la valeur par défaut) — provisionner automatiquement une réservation ici consommerait silencieusement le quota d'IP statiques de ce projet, qui peut descendre jusqu'à 8 adresses globales sur certains projets restreints (par ex. Qwiklabs). Si vous définissez ce paramètre, réservez d'abord l'adresse vous-même et transmettez sa valeur ici ; ce module ne crée pas la réservation pour vous. (par ex., '34.123.45.67') |
| `urbackup_discovery_static_ip_address` | `""` | Yes | Adresse IP externe statique pré-réservée facultative pour le Service de découverte LAN UDP SÉPARÉ (35622-35623/udp). Un unique équilibreur de charge L4 GCP ne peut pas mélanger des ports TCP et UDP sur une seule règle de transmission, la découverte LAN constitue donc un Service distinct des ports TCP de urbackup_static_ip_address et nécessite sa propre adresse épinglée facultative. Laissez vide pour une IP éphémère attribuée par GCP. |

Ces cinq paramètres sont propres à ce module et s'appliquent directement à son code : les trois paramètres d'identité `urbackup_*`
deviennent `PUID`, `PGID` et `TZ` dans le conteneur (les variables documentées
de l'image de base ; son point d'entrée ajuste l'utilisateur `urbackup` à cet uid/gid et applique `chown` à `/var/urbackup`
et `/var/urbackup/backups` lorsqu'ils ne sont pas inscriptibles), et les deux paramètres d'adresse deviennent
`load_balancer_ip` sur les Services `-client-ports` (TCP) et `-client-discovery` (UDP) dans
`UrBackup_GKE/urbackup.tf`. Le module **ne réserve pas** ces adresses — les laisser vides
donne des IP éphémères, qui changent chaque fois qu'un Service est recréé, et chaque client configuré
avec l'ancienne adresse cesse alors de se connecter.

#### Étape 1 — Configurer {#step-1--configure-20}

Réservez deux adresses externes **régionales** dans la région du cluster (un équilibreur de charge L4 ne peut pas
utiliser d'adresse globale) :

```bash
gcloud compute addresses create urbackup-lab-clients urbackup-lab-discovery \
  --region="$REGION" --project="$PROJECT"
gcloud compute addresses list --project="$PROJECT" --filter="name~urbackup-lab" --format="table(name,address,status)"
```

Ensuite, dans **Update** :

```hcl
urbackup_static_ip_address           = "<address of urbackup-lab-clients>"
urbackup_discovery_static_ip_address = "<address of urbackup-lab-discovery>"
urbackup_timezone                    = "Europe/London"     # any IANA name
```

Laissez `urbackup_puid` / `urbackup_pgid` à `1000` sauf si vous attachez des données écrites par
un autre uid.

#### Étape 2 — Appliquer {#step-2--apply-20}

**Update**. Les deux Services sont mis à jour avec les IP d'équilibreur de charge demandées (GKE peut recréer
leurs règles de transmission), et le pod est remplacé pour le nouveau `TZ` (les données restent sur le PVC).
~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-21}

```bash
kubectl get svc "$SERVICE-client-ports" "$SERVICE-client-discovery" -n "$NS" \
  -o custom-columns=NAME:.metadata.name,REQUESTED:.spec.loadBalancerIP,ACTUAL:.status.loadBalancer.ingress[0].ip
gcloud compute addresses list --project="$PROJECT" --filter="name~urbackup-lab" --format="table(name,address,status)"   # IN_USE
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo TZ=$TZ PUID=$PUID PGID=$PGID; date'
export CLIENT_IP=$(kubectl get svc "$SERVICE-client-ports" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

Attendu : `ACTUAL` est égal à `REQUESTED` pour les deux Services, les deux adresses `IN_USE`, `TZ=Europe/London`
et `date` dans cette zone. Reconfigurez tout client connecté vers la nouvelle `$CLIENT_IP`. *Code uniquement :
ces paramètres n'existent que sur UrBackup et n'ont pas été exercés dans la version de référence du 2026-08-12. La transmission des variables d'environnement est vérifiée sur `App_GKE`, Groupe 5.*

#### Explorer plus en détail {#explore-further-16}

- Vérifiez que le Service UDP possède uniquement des ports UDP et le Service TCP uniquement des ports TCP :
  `kubectl get svc -n "$NS" -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{range .spec.ports[*]}{.port}/{.protocol} {end}{"\n"}{end}'`.
  Un unique Service les mélangeant reste bloqué (`LoadBalancerMixedProtocolNotSupported`), c'est pourquoi
  le module en utilise deux.

#### Points de vigilance {#watch-out-for-20}

- Modification de `urbackup_puid`/`urbackup_pgid` sur un déploiement en cours d'exécution : le point d'entrée applique uniquement `chown` à
  `/var/urbackup` et `backups/` lorsque le nouvel utilisateur ne peut pas les écrire, et non de manière récursive, de sorte que
  les fichiers de base de données et de sauvegarde existants conservent l'ancien propriétaire. *À lire depuis le Dockerfile — code uniquement.*
- L'adresse doit se trouver dans la région du cluster et ne pas être déjà utilisée, sinon le Service reste
  `<pending>` avec un événement d'erreur (`kubectl describe svc`).
- Les adresses épinglées survivent au déploiement : supprimez-les vous-même après la Tâche 6.
- Le port 55413 (le backend FastCGI d'UrBackup) est publié sur Internet sur le Service TCP en même
  temps que l'interface web. Le module l'expose intentionnellement ; restreignez qui peut atteindre `$CLIENT_IP` au
  niveau réseau si vos clients n'en ont pas besoin.

#### Revenir en arrière {#revert-21}

```hcl
urbackup_static_ip_address           = ""
urbackup_discovery_static_ip_address = ""
urbackup_timezone                    = "Etc/UTC"
```

Les Services reprennent des IP éphémères (nouvelles adresses). Libérez ensuite les réservations :
`gcloud compute addresses delete urbackup-lab-clients urbackup-lab-discovery --region="$REGION" --project="$PROJECT" --quiet`.

---

## Tâche 3 — Exploiter et maintenir en fonctionnement (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, Services, budget de perturbation et volume :

   ```bash
   kubectl get sts,pods,svc,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Mettre à l'échelle** — pour UrBackup, ne le faites pas : conservez `min_instance_count = max_instance_count = 1`. Un processus
   serveur gère la base de données SQLite et l'arborescence de sauvegarde avec liens physiques (hardlinks), et le disque est
   `ReadWriteOnce` (Lab 4). Ne le mettez pas non plus à zéro : les clients se connectent selon leur propre calendrier
   et un serveur arrêté les rate silencieusement. Pour libérer de la capacité de cluster sur un projet de lab, supprimez le
   déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la
   page des détails du déploiement ; l'image wrapper est reconstruite avec Cloud Build et le StatefulSet
   remplace son pod (courte interruption ; les données restent sur `/var/urbackup`). Effectuez d'abord un instantané du disque
   (Lab 17).

4. **Surveiller le disque** — le chiffre de Jour 2 le plus important pour un serveur de sauvegarde :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /var/urbackup; du -sh /var/urbackup/backups'
   ```

   `stateful_pvc_size` définit la taille des **nouveaux** disques uniquement (Lab 7). Lorsque le disque se remplit,
   réduisez la rétention dans les paramètres d'UrBackup, ou prévoyez un disque plus grand avant de déployer.

5. **Maintenir les adresses des clients stables.** Lisez `$CLIENT_IP` et `$DISCOVERY_IP` après chaque
   mise à jour ; si elles ont changé et que vous ne les avez pas épinglées (Lab 23), chaque client doit être reconfiguré.

6. **Redémarrer le pod** si nécessaire :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux (Logs)** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="urbackup"` (le `application_name`) pour l'application uniquement, ou
   `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE
   Application - GKE Dashboard**, et examinez **Alerting → Policies** et **Uptime checks**
   (Lab 10). La page **Kubernetes Engine → Workloads** affiche l'utilisation du processeur, de la mémoire et les comptes de redémarrage.
   Ajoutez l'utilisation du disque à votre routine (Task 3) ; les alertes par défaut couvrent uniquement le processeur et la mémoire.

3. **Activité des clients** — le signal le plus direct qu'UrBackup fait son travail est sa propre interface web :
   la page d'état liste chaque client et sa dernière sauvegarde. Le fait que le pod soit Ready prouve seulement que le port
   55414 accepte les connexions (Lab 10).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'échec observés lors du test du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à UrBackup.

- **L'apply a réussi mais il n'y a aucune charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Le socle **fait désormais échouer le plan** (*fails the plan*) avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" "$SERVICE-0"
  kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --previous
  ```

  `reason: Error` avec `exitCode 137` indique un **kill par une sonde** (*probe kill*), et non une saturation de la mémoire (qui renvoie `OOMKilled`).
- **L'interface web indique que le dossier de sauvegarde est inaccessible (*Permission denied (code: 13)*) :** le répertoire `backups/` n'appartient pas à l'utilisateur `PUID`/`PGID`. L'image actuelle `chown` applique les droits au démarrage (correctif consigné dans nos tests) ; vérifiez avec `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -ln /var/urbackup`, et consultez le lab 23 si vous avez modifié `urbackup_puid`/`urbackup_pgid`.
- **Les clients ne peuvent pas se connecter :** vérifiez `kubectl get svc -n "$NS" -o wide` — les ports TCP sont sur `$SERVICE-client-ports`, les ports de découverte UDP sur `$SERVICE-client-discovery`. Un `EXTERNAL-IP` de `<pending>` correspond à un quota d'adresses (`IN_USE_ADDRESSES`) ou à une adresse épinglée dans la mauvaise région (`kubectl describe svc`). Si la segmentation réseau est activée (lab 6), le NetworkPolicy bloque le trafic des clients. Les clients distants doivent utiliser le mode client Internet sur le port 55415 ; la découverte sur le réseau local (LAN) ne traverse pas Internet.
- **`namespaces "…" not found` lors d'un déploiement initial pour un Service client :** une ancienne condition de course (*race condition*) résolue par `depends_on = [module.app_gke]` sur les deux Services ; relancez **Update**.
- **Votre mot de passe ou vos paramètres ont disparu :** le pod a démarré sans l'ancien `/var/urbackup` — le PVC a été désactivé, réorienté ou remplacé (lab 7). Vérifiez `kubectl get pvc -n "$NS"` et le chemin de montage avant toute chose.
- **Pod ou PVC en attente (*Pending*) :** les événements `kubectl describe` indiquent la raison — `exceeded quota` (lab 8), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou un PVC `Pending` car le quota régional `DISKS_TOTAL_GB` ne permet pas d'accueillir un disque de 200 Gio (réduisez `stateful_pvc_size` avant le premier déploiement, ou demandez une augmentation de quota).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat ; en attendant, accédez à l'interface web sur `http://$CLIENT_IP:55414` ou via un port-forward. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Attention à* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, les variables du groupe 0 que ce module déclare mais ne transmet pas (`quota_*`, `enable_topology_spread`, `extra_service_ports`, `container_resources`, `enable_redis`, `database_type`), `cloud_armor_policy_name`, ainsi que les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** à l'identique.
- **Le build de l'image a échoué :** consultez **Cloud Build → History**. Le script de contournement `RUN` échoue délibérément si un nouveau tag amont ne contient plus les lignes de point d'entrée qu'il patche ; épinglez `application_version` à un tag qui compile. La charge de travail conserve son image précédente.

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

> **Avant la suppression :** l'historique des sauvegardes de chaque client réside sur le disque d'UrBackup. La suppression du déploiement supprime l'espace de noms et, avec lui, ce disque. Effectuez-en un instantané au préalable si vous avez besoin des données (lab 17).

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cette action supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes (ainsi que le disque `/var/urbackup`), les deux équilibreurs de charge clients, les buckets GCS, les jobs Kubernetes, la passerelle et son IP statique, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — à supprimer vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez désactivé le PVC avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 12 | Trousse de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Instantanés de disque pris sur `/var/urbackup` | `gcloud compute snapshots list --filter="name~urbackup-lab"`, puis `gcloud compute snapshots delete` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 23 | Adresses réservées `urbackup-lab-clients`, `urbackup-lab-discovery` | `gcloud compute addresses delete urbackup-lab-clients urbackup-lab-discovery --region="$REGION" --project="$PROJECT"` |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, vérifiez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud compute forwarding-rules list --project="$PROJECT" --format="value(name,IPAddress)"   # no rules for the client IPs
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à UrBackup pour les tâches 3 à 6 {#urbackup-specific-notes-for-tasks-36}

- **`/var/urbackup` est le déploiement.** La base de données du serveur et les sauvegardes de chaque client résident sur l'unique PVC. Ne désactivez jamais le PVC et ne modifiez jamais son chemin de montage sur un serveur UrBackup en cours d'exécution (lab 7), et effectuez-en un instantané avant les mises à niveau et avant la suppression (lab 17).
- **Trois Services, deux adresses clientes.** Le Service du socle est `ClusterIP` derrière la passerelle ; les clients utilisent `$SERVICE-client-ports` (55413, 55414, 55415/TCP) et `$SERVICE-client-discovery` (35622–35623/UDP). Épinglez ces deux adresses pour un usage réel (lab 23).
- **L'interface web est publique sur l'adresse cliente.** `http://$CLIENT_IP:55414` n'est pas protégé par IAP ou Cloud Armor (labs 20–21). Utilisez un mot de passe administrateur robuste.
- **Un seul secret.** `admin_password_secret` nomme le premier mot de passe généré de `admin`.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans UrBackup.
- **Un seul réplica** (lab 4). **Pas de NFS, de Redis ou de Cloud SQL** — et la segmentation réseau isole les clients (lab 6).
- **Santé.** Les sondes et la vérification de santé de la passerelle utilisent TCP sur le port 55414 ; elles attestent que le port est ouvert, et non que les sauvegardes fonctionnent. Utilisez la page d'état d'UrBackup.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « UrBackup GKE : Déployer un serveur de sauvegarde réseau UrBackup sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifiez les noms des modules dont dépend ce module, dans l'ordre dans lequel ils doivent être déployés. (par exemple, ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation du déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le parcours de déploiement automatisé : la machine virtuelle NFS+Redis gratuite de Compute Engine (create_network_filesystem) est ce que reçoit chaque déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifiez les services du module. |
| `credit_cost` | `75` | **Non** | Spécifiez le coût du module. (par exemple, 50) |
| `require_credit_purchases` | `false` | **Non** | Définissez sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définissez sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (par exemple, "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter lors des appels aux API Google Cloud à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"UrBackup on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour compiler l'image à partir des sources. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `55414` | Oui | Port TCP sur lequel écoute le conteneur UrBackup. Pour UrBackup, il s'agit toujours du port 55414 (le port direct de l'interface Web HTTP, défini via UrBackup_Common — la cible unique container_port/Gateway gérée par le socle ; les trois autres ports de protocole sont exposés par le Service multi-port dédié dans urbackup.tf) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur UrBackup. Lorsqu'elles sont définies, elles remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — UrBackup n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de demandes de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites de CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de demandes de mémoire pour l'espace de noms (par exemple, '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (par exemple, '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — UrBackup n'a pas de base de données SQL ; database_type est fixé à NONE par UrBackup_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — UrBackup n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. Non référencé — UrBackup n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"urbackupdb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — UrBackup n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"urbackupuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — UrBackup n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — UrBackup n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — UrBackup n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute Kubernetes TopologySpreadConstraints. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment de sauvegardes. Le modifier ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se suspendre jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins à la durée d'exécution propre du job augmentée d'une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service rendu auparavant par ce module. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle du cluster intégré `/28`. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a sonimportance : le cluster se réduit à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même schéma inerte que job_execution_wait_timeout. |

<!-- translated-from: docs/labs/UrBackup_GKE.md @ ce7fdd13 sha256:4c672a340dbd -->

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers des personnes et étiqueter chaque ressource pour l'attribution des coûts, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le pod UrBackup, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets converties automatiquement en un Secret Kubernetes |
| Lab 6 — Configuration du backend GKE | Verrouiller l'espace de noms avec une NetworkPolicy, voir ce que cela implique pour les équilibreurs de charge orientés client, et ajuster les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Lire le disque `/var/urbackup` et le StatefulSet déjà présents dans le socle, et **prouver** que les données d'UrBackup survivent au remplacement d'un pod |
| Lab 8 — Quota de ressources | Plafonner la consommation de l'espace de noms avec un ResourceQuota et découvrir les tailles de quota que ce module permet de définir |
| Lab 9 — Fiabilité | Comprendre pourquoi un UrBackup à réplica unique ne dispose d'aucun PodDisruptionBudget et à quoi servent ici les paramètres de répartition par zone |
| Lab 10 — Observabilité | Lire les sondes TCP (qui pilotent également la vérification de santé de la Gateway) et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe joint par l'application via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi UrBackup ne doit pas y conserver ses données |
| Lab 14 — Cloud Storage | Monter le seau (bucket) optionnel d'UrBackup avec GCS Fuse, y écrire en tant qu'utilisateur de l'application et comprendre pourquoi les sauvegardes n'y vont jamais |
| Lab 15 — Cache Redis | Constater que Redis est désactivé dans ce module, quels que soient vos réglages |
| Lab 16 — Backend de base de données | Comprendre la configuration « sans base de données » d'UrBackup et la raison pour laquelle les gardes de phase de plan (plan-time), qui garantissent habituellement sa cohérence, ne se déclenchent pas ici |
| Lab 17 — Sauvegarde et maintenance | Voir comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et comment protéger le disque `/var/urbackup` avec un snapshot de votre propre cru |
| Lab 18 — Scripts SQL personnalisés | Comprendre pourquoi les scripts SQL personnalisés n'ont rien sur quoi s'exécuter avec UrBackup, et pourquoi le plan ne les refuse pas |
| Lab 19 — Accès et mise en réseau | Relire la configuration de la Gateway par le biais de laquelle l'interface web est publiée par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant la Gateway avec IAP — et constater que l'équilibreur de charge client contourne toujours cette protection |
| Lab 21 — Cloud Armor et CDN | Attacher un WAF Cloud Armor à la Gateway et voir ce que fait (et ne fait pas) `enable_cdn` |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
| Lab 23 — Paramètres du module | Fixer les adresses orientées client sur des IP statiques réservées et définir les paramètres `PUID`/`PGID` ainsi que le fuseau horaire d'exécution d'UrBackup |
