---
title: "PocketBase sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer PocketBase sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/PocketBase_GKE.md @ ce7fdd13 sha256:ec8cd92ff604 -->

# PocketBase sur GKE Autopilot — Guide de lab {#pocketbase-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/PocketBase_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1–2) environ 30 à 45 minutes, dont une grande partie passée à attendre le build de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 heures.

PocketBase est un backend open-source regroupé dans un seul binaire Go : une base de données SQLite intégrée, une API REST et temps réel, une authentification utilisateur intégrée, un stockage de fichiers et un tableau de bord d'administration. Le module **PocketBase on GKE Autopilot** exécute l'image `ghcr.io/muchobien/pocketbase`, qui démarre `pocketbase serve` sur le **port 8090** avec son répertoire de données situé à **`/pb_data`**. Le module construit une image de surcouche légère avec Cloud Build (`FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>` ; l'image `application_version = "latest"` par défaut est convertie en tag épinglé `0.22.21`) et l'exécute sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, avec un disque persistant (PVC) de 20 Gio monté sur `/pb_data` — là où PocketBase conserve sa base de données SQLite, ses fichiers importés et ses paramètres. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de sidecar de proxy Cloud SQL et pas de job d'initialisation. Son unique secret Secret Manager contient le premier mot de passe généré de l'administrateur `admin@example.com`, que le conteneur crée avant que le site ne soit public ; chaque identifiant d'API est émis et stocké par PocketBase au sein de sa propre base de données. L'application est publiée via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. C'est une surcouche légère : les éléments spécifiques à PocketBase (le Dockerfile de la surcouche, le port, le chemin des données, les sondes sur `/api/health` et un bucket `gcs-<service>-storage`) proviennent de la configuration de l'application PocketBase partagée, et tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les collections et règles de PocketBase. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1–2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, ce qui inclut la connexion en tant qu'administrateur PocketBase. Tout le monde fait cela.
- **Part 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après le baseline, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configure → apply → verify → explore → revert (configurer → appliquer → vérifier → explorer → revenir en arrière). Deux groupes (database, custom SQL) n'ont aucune action à réaliser car il n'y a pas de base de données Cloud SQL ; leurs labs expliquent pourquoi et présentent les protections.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer PocketBase avec les valeurs par défaut, se connecter en tant qu'administrateur et retrouver chaque ressource qu'il a créée | 30–45 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod PocketBase, comprendre pourquoi il doit rester à un seul réplica et découvrir quels paramètres de runtime ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Restreindre l'espace de noms avec une NetworkPolicy, prouver que PocketBase dessert toujours le trafic via la Gateway et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh nécessite ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/pb_data` déjà présent dans le baseline, et **prouver** que les données de PocketBase survit au remplacement d'un pod | 25 min | Non (le disque du baseline) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota et constater que seul l'interrupteur marche/arrêt est câblé sur ce module | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un PocketBase à réplica unique ne dispose d'aucun PodDisruptionBudget, et pourquoi un second réplica n'est pas un secours | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi le SQLite de PocketBase ne doit jamais y résider | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire des données et les chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constatez que Redis est désactivé par programmation dans ce wrapper et que PocketBase n'en a aucun usage | 10 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans Cloud SQL » de PocketBase et pourquoi les protections de base de données du socle ne se déclenchent pas sur ce module | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et comment protéger `/pb_data` avec un instantané personnel | 15 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont acceptés mais sans effet sur PocketBase, qui ne possède pas de base de données Cloud SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API par lequel PocketBase est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer PocketBase depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource provisionnée dans le cluster et le projet.
- Prouver que la base de données SQLite de PocketBase réside sur son disque persistant et survit au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir la
  tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque `standard-rwo` de 20 GiB (ou définir `stateful_pvc_storage_class = "rad-hdd-rwo"` avant le premier déploiement pour utiliser un disque dur (HDD), comme lors du run de baseline).
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="pocketbase"         # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # PocketBase runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert tout en ne changeant rien (ils sont signalés dans la section *Attention à* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod PocketBase (limites de 1 vCPU / 1 GiB) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` sont laissés `null`) avec un disque `standard-rwo` de 20 GiB à `/pb_data` et le port de pod `fsGroup` 3000 ; pas de base de données Cloud SQL, pas de proxy Cloud SQL, pas de NFS ni de Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; une Gateway avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi que deux buckets, `gcs-<service>-storage` (ajouté par la configuration de PocketBase) et `gcs-<service>-backups` (celui du socle). Le PVC étant actif, la configuration de PocketBase ne monte **pas** le bucket `storage` sur `/pb_data` (ce qui constituerait un second montage sur le même chemin), de sorte que le bucket existe mais qu'aucune écriture n'y est effectuée.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **PocketBase (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Vérifiez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclut pas, puis compile l'image du wrapper avec Cloud Build (`FROM ghcr.io/muchobien/pocketbase:0.22.21`), crée l'espace de noms, les buckets et le secret contenant le premier mot de passe administrateur, puis le StatefulSet (dont le PVC est créé en même temps) et la Gateway. PocketBase crée lui-même son schéma SQLite au premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un réplica `$SERVICE-0` (`1/1` — sans proxy sidecar), un PVC
   `data-$SERVICE-0` de 20 Gi, un HPA, aucun job de base de données, le CronJob `$SERVICE-files-export` (Lab
   17) et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service PocketBase est créé en tant
   que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, afin que rien ne puisse contourner l'IAP
   (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé (Health).** `/api/health` est le chemin des sondes de démarrage, de vivacité et de la vérification de santé (health check) de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s "${URL}/api/health"; echo                                            # 200, body contains "API is healthy."
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                           # 404 — by design, there is no home page
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/_/"         # 307 to the admin UI
   ```

   *Tous les trois codes d'état ont été enregistrés dans la référence de base (baseline) du 2026-08-12 ; l'enregistrement n'indique pas s'ils ont été lus via la Gateway ou le Service.*
   Un `404` sur `/` n'est pas une anomalie : ne pointez jamais une sonde ou un test de disponibilité sur `/`.

   > Un certificat et une Gateway flambant neufs gérés par Google peuvent prendre **5 à 15 minutes** après la fin du
   > déploiement avant que le protocole HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8090:80` dans un
   > terminal (le Service écoute sur le port par défaut 80 du socle et cible le port
   > 8090 du conteneur), puis `curl -s http://localhost:8090/api/health` dans un autre.

2. **Vérifiez ce qui a été transmis à PocketBase.** La configuration de PocketBase ne définit aucun environnement
   propre ; par conséquent, hormis les variables de plateforme du socle, il ne devrait y avoir rien de spécifique à l'application :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in REDIS_HOST NFS_SERVER_IP DB_HOST DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done'
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].args}{"\n"}'
   ```

   Attendu : chaque variable est vide (pas de base de données, pas de Redis, pas de NFS). Le conteneur exécute la propre commande
   par défaut de l'image (`serve --http=0.0.0.0:8090`, avec le répertoire de données situé à `/pb_data`,
   conformément au commentaire de code du module) — le module ne définit ni `command` ni `args`. *Code uniquement : cette vérification ne faisait pas
   partie de l'enregistrement du test.*

3. **Connectez-vous en tant qu'administrateur.** Au démarrage, avant que le site ne soit public, le conteneur crée
   l'administrateur `admin@example.com` avec un mot de passe généré. Les **Sorties (Outputs)**
   du déploiement affichent `admin_password_secret`, le nom du secret Secret Manager qui le contient :

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Ouvrez `$URL/_/` dans un navigateur et connectez-vous avec ce mot de passe. Vous pourrez ensuite modifier l'adresse e-mail
   et le mot de passe. Créez une collection pour confirmer que les écritures fonctionnent. Si vous épinglez la version 0.23 ou
   ultérieure avec `application_version`, PocketBase n'utilise pas ce mot de passe : il affiche un lien secret
   pour le premier administrateur dans les logs du conteneur
   (`kubectl logs -n "$NS" "$SERVICE-0" -c "$APP"`).

4. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the PocketBase container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /pb_data              # the 20G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -la /pb_data             # data.db, logs.db, storage/ once the app has started
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendez-vous à `/pb_data` sur un périphérique de bloc (et non `fuse` ni `nfs`), aux deux buckets de la tâche 1
   (rien ne les monte) et à un secret PocketBase, à savoir le mot de passe du premier administrateur. *Le pod unique `1/1` avec zéro redémarrage a été
   enregistré dans la référence de base du 2026-08-12 ; les relevés de `df`/`ls` et des buckets ne l'ont pas été, considérez donc
   les noms de fichiers ci-dessus comme des éléments à rechercher plutôt que comme une sortie mesurée.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils atterrissent sur un espace de noms, un StatefulSet et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le StatefulSet, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés sont présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/health" >/dev/null; done`) pour observer les mouvements des panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur le build wrapper de ce module.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où s'affiche le nom d'affichage.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"pocketbase"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. : "pocketbase") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker PocketBase. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (ex. : 'latest', 'v1.9.0') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objet du déploiement PocketBase. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (ex. : 'Backend PocketBase pour votre application') |
| `application_display_name` | `"PocketBase"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (ex. : "PocketBase") |

**Quel champ de description est actif.** Sur ce module, le champ du Groupe 3 est `description`. Il est
transmis à la configuration de PocketBase, qui le transmet au socle en tant que description de l'application
(`App_GKE/modules.tf` lit d'abord le paramètre `description` de la configuration). Le champ nommé de manière similaire
`application_description` est un champ masqué du Groupe 0 que `PocketBase_GKE/main.tf` ne
transmet jamais, il n'a donc aucun effet (voir l'Annexe). Cette revue n'a pas retracé la description jusqu'à un
champ lisible sur un objet déployé, l'étape de vérification ci-dessous ne contrôle donc que le nom d'affichage.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "PocketBase (lab)"                  # shows up in the dashboard title
description              = "PocketBase lab deployment"         # handed to the foundation as the app description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "PocketBase (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Attendu : le titre du tableau de bord contient `PocketBase (lab)` ; la charge de travail est toujours `$SERVICE`. *Vérifié sur `App_GKE` ; non réexécuté sur PocketBase.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag exact de `ghcr.io/muchobien/pocketbase`
  (par exemple, un tag ultérieur `0.22.x`). Il est transmis au build wrapper en tant que `POCKETBASE_VERSION` (et non
  `APP_VERSION`, que le socle définit lui-même et forcerait à `latest`) ; le module transforme
  la valeur par défaut `latest` en la version épinglée `0.22.21`. Surveillez **Cloud Build → History** pour le build,
  puis confirmez la nouvelle image :
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Le pod est
  remplacé et PocketBase applique toutes les migrations en attente sur la base de données SQLite sur `/pb_data` lors de
  son démarrage — effectuez d'abord un snapshot du disque (Lab 17) ; il n'est pas possible de revenir à l'ancien tag avec une
  base de données migrée. *Code uniquement sur PocketBase.*

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste autant Cloud Build que le module. Un tag qui n'existe pas fait échouer le build et la charge de travail conserve l'image précédente.
- Une mise à niveau majeure de PocketBase (par exemple vers `0.23` ou ultérieure) a modifié le modèle d'administration et le flux de premier démarrage en amont ; lisez les notes de version avant de franchir le pas. Non testé sur ce module.
- PocketBase s'exécute sous forme de StatefulSet à réplica unique, ce qui fait qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête et libère le disque avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "PocketBase"
description              = "PocketBase — open-source backend in a single file (embedded SQLite, REST API, auth, file storage, admin UI)"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod PocketBase, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · allonger le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · comprendre pourquoi un second réplica diviserait les données de PocketBase.
**Temps :** 20 min · **Coût :** le pod plus grand est facturé pour sa taille jusqu'à ce que vous remettiez la configuration initiale · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, l'HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods à maintenir en permanence. Pour PocketBase, définissez au moins 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour PocketBase sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente (timeout) de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. PocketBase n'utilise pas Cloud SQL — cela doit rester faux (false) sauf si vous exécutez un sidecar personnalisé aux côtés de PocketBase. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur PocketBase dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations (pulls) dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag d'image Cloud SQL Auth Proxy. Non applicable — PocketBase n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Yes | Limite de CPU allouée au conteneur PocketBase. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Limite de mémoire allouée au conteneur PocketBase. PocketBase est un unique binaire Go léger ; 512Mi conviennent pour la plupart des charges de travail. (par ex., '1Gi', '4Gi') |

**Pourquoi un seul réplica.** Chaque réplica de StatefulSet obtient sa **propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …) et par conséquent sa propre base de données SQLite. Un second pod constituerait un second
PocketBase vide avec son propre administrateur, et la Gateway enverrait les utilisateurs vers l'un ou l'autre. Conservez
`min_instance_count = max_instance_count = 1`.

**Quels champs de taille sont dynamiques (live).** Sur ce module, le pod est dimensionné par `cpu_limit` et `memory_limit`
(valeurs par défaut `1000m` / `1Gi`) : le wrapper les transmet à la configuration de PocketBase, ce qui les convertit
en limites du conteneur. `container_resources` est déclaré (Groupe 0) mais **n'est pas** transmis
par `PocketBase_GKE/main.tf`, il n'a donc aucun effet ici. `enable_cloudsql_volume` est transféré,
mais le socle prend la décision concernant le proxy à partir de la configuration de PocketBase (toujours `false`), donc
définir ce paramètre sur `true` n'ajoute pas de proxy et ne fait pas échouer le plan sur ce module. *Lu à partir du code
(`PocketBase_GKE/main.tf`, `PocketBase_Common/main.tf`, `App_GKE/modules.tf`) — code uniquement.*

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600           # LB backend timeout — long uploads and realtime connections
cpu_limit       = "2000m"       # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration (timeout) du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (`2` CPU / `2Gi` ; Autopilot peut arrondir une taille
à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code
(`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur PocketBase.* Le HPA de la ligne de base a été enregistré dans la ligne de base du 2026-08-12.

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un
  VPA qui redimensionne le pod en le recréant — lisez sa recommandation avec
  `kubectl get vpa -n "$NS"` avant de vous y fier. *Code uniquement sur PocketBase.*
- Les descriptions de variables indiquent que 512Mi conviennent à PocketBase ; la valeur par défaut est `1Gi`. Mesurez
  avec `kubectl top pod -n "$NS"` avant de la réduire.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes** (requests). La configuration de PocketBase laisse les requêtes non définies, de sorte qu'elles sont égales aux limites.
- `container_port` reste 8090 : le champ `container_port` du Groupe 0 n'est pas transféré sur ce module, et la configuration de PocketBase fixe le port.
- Augmenter `max_instance_count` au-dessus de 1 est le seul changement d'exécution qui divise silencieusement vos données (voir ci-dessus).

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
cpu_limit       = "1000m"
memory_limit    = "1Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques pour le conteneur PocketBase sous forme de paires clé-valeur. (par ex., &#123; TZ = "UTC" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom d'une variable d'environnement au nom d'un secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/health"   # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `Running` constitue lui-même une preuve ici : un élément `secretKeyRef` indéchiffrable empêche un pod de démarrer. PocketBase ignore les variables `LAB_*` ; elles démontrent seulement la livraison. PocketBase lui-même n'a pas de secret propre dans Secret Manager (sa configuration génère une table de correspondances `secret_ids` vide), de sorte que le secret de ce lab est le seul que l'espace de noms synchronise, et `secret_rotation_period` n'a aucun secret de module à planifier. Les paramètres réels de PocketBase — SMTP, fournisseurs OAuth2, stockage S3 pour les fichiers et les sauvegardes — sont saisis dans l'interface d'administration et stockés dans sa base de données SQLite, et non dans des variables d'environnement. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur PocketBase.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** isoler l'espace de noms PocketBase avec une NetworkPolicy et ajuster le timing d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau ; prouver que PocketBase dessert toujours les requêtes via la Gateway ; ajuster le délai de grâce et le délai d'attente du déploiement.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services (service mesh) nécessite Cloud Service Mesh — optionnel et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de service Kubernetes. PocketBase est un backend-as-a-service public doté d'un tableau de bord d'administration et d'une API REST (ce n'est pas une charge de travail de base de données brute) — utilisez 'LoadBalancer' pour un accès externe, 'ClusterIP' pour un accès exclusivement interne, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false et laissez enable_cdn et enable_cloud_armor désactivés. (par ex. 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour PocketBase) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état (stateless) avec un stockage basé sur GCS. (par ex. 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Secondes pendant lesquelles Kubernetes patiente après SIGTERM avant une interruption forcée. Augmentez cette valeur pour permettre à PocketBase d'écrire les données en cours. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (par ex. 'pocketbase-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifierait est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet, la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau principal du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 90      # let in-flight writes finish (default 60)
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), donc le pod PocketBase est remplacé (ses données restent sur le PVC). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# PocketBase still serves through the Gateway; SQLite is in-process, so the policy has
# nothing inside the pod to block
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"                         # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 90
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du balanceur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis. PocketBase n'utilise aucun des trois derniers. Ses propres appels sortants — un serveur SMTP pour les e-mails de vérification et de réinitialisation de mot de passe, des fournisseurs OAuth2, un stockage compatible S3 pour les fichiers ou les sauvegardes — nécessitent une règle de trafic sortant (egress) que la politique ne possède peut-être pas ; envoyez un e-mail de test depuis l'interface d'administration après l'avoir activée. *Code uniquement pour ce cas.* *Vérifié sur `Odoo_GKE`, Groupe 6 ; le compte rendu de test (12-08-2026) indique également que le Groupe 6 réussit sur PocketBase, sans détail.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre PocketBase directement — cela devrait expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/health`.
- Lisez les règles de trafic sortant (egress) ; la règle Cloud SQL est présente bien que PocketBase n'ait pas de base de données.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` s'applique uniquement à un Deployment. PocketBase est un StatefulSet, qui remplace son pod unique sur place (`stateful_update_strategy`, Lab 7) : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte. La description du champ indique qu'il n'est « pas référencé » ; depuis la correction à l'échelle du catalogue après la version de référence, `PocketBase_GKE/main.tf` le transmet bien — c'est le StatefulSet, et non le wrapper, qui le rend non pertinent ici.
- Activer `configure_service_mesh` sans Cloud Service Mesh en arrière-plan fait échouer l'apply.
  `enable_multi_cluster_service` est un champ masqué que ce wrapper ne transmet pas.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/pb_data` que la version de référence possède déjà, et prouver que les données de PocketBase surviennent à un remplacement de pod.

**Vous allez :** lire le StatefulSet, le PVC et le montage associé · écrire un marqueur et créer une collection PocketBase, supprimer le pod et retrouver les deux · déplacer les futurs disques vers du HDD.
**Durée :** 25 min · **Coût :** la version de référence paie déjà pour un disque de 20 Go (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Active un Persistent Volume Claim (PVC de type bloc) pour le StatefulSet. FORTEMENT recommandé pour PocketBase : sa base de données SQLite intégrée située dans /pb_data nécessite un stockage par blocs persistant (SQLite sur GCS FUSE n'est pas fiable pour le verrouillage). Lorsqu'il est défini sur true sans workload_type explicite, il se résout automatiquement en 'StatefulSet'. (par ex. true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir la base de données SQLite de PocketBase ainsi que les fichiers importés et la marge nécessaire. (par ex. '10Gi', '20Gi') |
| `stateful_pvc_mount_path` | `"/pb_data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur PocketBase où le PVC par pod est monté. Doit correspondre au répertoire de données de PocketBase. (par ex. '/pb_data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Yes | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages de PocketBase sécurisés. (par ex. 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. PocketBase s'exécute en tant qu'UID 1000 / GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm de PocketBase) garantit que le PVC est inscriptible par le groupe. Définissez-le sur 0 pour laisser fsGroup non défini. (par ex. 3000) |

**Il s'agit du stockage de PocketBase.** `stateful_pvc_enabled = true` avec `workload_type` laissé `null`
fait de la charge de travail un StatefulSet doté d'un disque de 20 Go sur `/pb_data`, et PocketBase y conserve sa base de données
SQLite, ses fichiers importés et ses paramètres. Lorsque le PVC est activé, le wrapper indique à la
configuration de PocketBase de ne pas monter le bucket `gcs-<service>-storage` au même chemin
(`enable_gcs_storage_volume = !stateful_pvc_enabled` dans `PocketBase_GKE/main.tf`), de sorte qu'il n'y ait
qu'un seul propriétaire pour `/pb_data`. C'est la structure idéale pour SQLite : elle nécessite le verrouillage
de plage d'octets qu'offre un véritable périphérique de blocs, ce que ni GCS Fuse ni NFS ne fournissent de manière fiable.

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire la configuration de base. Ensuite, vous pouvez éventuellement ajouter un Service sans tête (headless) et fixer la classe de stockage pour tout disque futur :

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path` et `stateful_pvc_size` tels quels.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour** (le formulaire avertit : `stateful_headless_service` n'est pas sécurisé pour les mises à jour). Un Service sans tête (headless) est
ajouté ; le PVC existant reste inchangé (pas de diff de plan pour sa classe). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /pb_data   # a real block device, ~20G
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /pb_data/lab7-marker.txt'
# ...and in the admin UI ($URL/_/), create a collection called "lab7" and add one record
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /pb_data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"                     # 200
curl -s "$URL/api/collections/lab7/records" | head -c 300; echo                  # your record, if the collection's list rule allows it
```

Connectez-vous ensuite à nouveau à `/_/` : l'administrateur et la collection `lab7` sont toujours là. *Le
compte rendu de test (12-08-2026) indique que le Groupe 7 réussit avec le PVC sur disque HDD, mais il ne décrit pas de cycle écriture–redémarrage–lecture sur PocketBase ; la persistance n'est donc pas mesurée ici sur ce module. Le cycle
écriture–redémarrage–lecture, le Service sans tête et la classe de stockage sont vérifiés sur `App_GKE`
(Groupe 7).*

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` avec `enable_nfs = true` : le plan échoue —
  *"A container cannot mount two volumes at one path."*
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu de
  supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Ne configurez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un
  PocketBase en cours d'exécution. Sans le PVC, la configuration de PocketBase monte à la
  place le seau `gcs-<service>-storage` sur `/pb_data`, de sorte que PocketBase démarre à l'**état
  vide** — une nouvelle installation avec un nouveau `admin@example.com` — sur GCS Fuse, qui ne
  fournit pas le verrouillage de fichiers sur lequel SQLite s'appuie. L'ancien disque est
  conservé mais n'est plus monté.
- `stateful_pvc_size` est la taille des **nouveaux** disques. Le formulaire permet une valeur plus grande par la suite, mais
  l'agrandissement du PVC existant n'est pas pris en charge par ce module ; vérifiez `kubectl get pvc` après toute
  modification.
- `stateful_fs_group` (par défaut `3000`) est appliqué au niveau du pod et, tout comme les
  ressources du conteneur, ignoré lors des mises à jour ultérieures (`App_GKE/statefulset.tf` ignore le contexte de
  sécurité du pod) : le modifier ultérieurement applique un apply vert et ne change rien.
  Sa description indique que PocketBase s'exécute en tant qu'UID 1000 / GID 2000 et cite une
  valeur par défaut de chart Helm ; cette revue n'a pas vérifié l'utilisateur de l'image —
  vérifiez avec `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id`.
- La classe par défaut `standard-rwo` est basée sur SSD et le quota régional `SSD_TOTAL_GB`
  est faible sur les projets de lab ; la mise à l'échelle à zéro **conserve** le PVC. Le run
  de référence a utilisé `standard` (HDD), ce qui suffit pour SQLite.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plus d'un
  réplica ou un déploiement progressif ; PocketBase en exécute un seul.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /pb_data/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeur, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, et découvrir les tailles de quota que ce module vous permet de définir.

**Vous allez :** créer un ResourceQuota · lire l'utilisation en direct associée · voir que les tailles de quota proviennent du socle et non du formulaire.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** nulle.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |

**Seul le commutateur est actif.** `enable_resource_quota` est transmis au socle, mais les
tailles de quota (`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`,
`quota_memory_limits`, `quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) sont déclarées dans
le Groupe 0 et **ne sont pas** relayées par `PocketBase_GKE/main.tf`. Le quota est donc créé avec
les propres valeurs par défaut du socle — `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4Gi,
`limits.memory` 8Gi, 20 pods (provenant de `App_GKE/variables.tf`) — peu importe ce que vous définissez.
Celles-ci permettent d'accueillir confortablement un pod PocketBase de 1 vCPU / 1 Gio ainsi qu'un
remplaçant et quelques jobs.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour** (le formulaire avertit : non sécurisé pour les mises à jour). Un seul objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Résultat attendu : `Used` affiche le pod PocketBase en cours d'exécution (il n'y a pas de proxy sidecar) sous `Hard`, et les
valeurs `Hard` correspondent aux valeurs par défaut du socle ci-dessus. *Le ResourceQuota lui-même est vérifié sur
`App_GKE`, Groupe 8 ; l'enregistrement de test rapporte que
le Groupe 8 réussit sur PocketBase mais ne lit pas les valeurs.* Le fait que les tailles soient inertes ici se déduit du code — *le code uniquement*.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_cpu_requests = "1"` (affichez les champs masqués si votre formulaire le permet) et appliquez : la
  valeur `Hard` du quota ne bouge pas. C'est le champ non transmis, démontré ici.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les init jobs, les CronJobs et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour le régime permanent — ici, vous ne pouvez pas le dimensionner du tout, alors vérifiez que les valeurs par défaut conviennent toujours avant d'ajouter des services frères.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un PocketBase à réplica unique.

**Vous allez :** voir qu'aucun PodDisruptionBudget n'existe pour un seul réplica · comprendre pourquoi un second réplica n'est pas une option de haute disponibilité ici · voir que les champs de répartition par zone ne sont pas câblés sur ce module.
**Temps :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** nulle.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires (par ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un objet Kubernetes PodDisruptionBudget pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Pourquoi la recette habituelle ne s'applique pas.** La fiabilité sur GKE implique normalement deux réplicas ou plus
et un PodDisruptionBudget qui permet à l'un d'eux d'être évincé. Un second réplica PocketBase obtient son propre PVC
et sa propre base de données SQLite vide (Lab 4), il ne s'agit donc pas d'une solution de secours. Avec `max_instance_count = 1`,
le socle **omet le PDB** même si `enable_pod_disruption_budget = true`, car un budget sur
un seul pod interdirait toute éviction (bloquant les mises à niveau des nœuds) ou ne protégerait rien.
PocketBase subit par conséquent une courte interruption lorsque Autopilot draine son nœud ; le pod de
remplacement est planifié dans la zone de son disque et monte le même PVC.

Les champs de répartition topologique (`enable_topology_spread`, `topology_spread_strict`) sont déclarés sur
ce module dans le Groupe 0 et **ne sont pas** relayés par `PocketBase_GKE/main.tf`, ils n'ont donc aucun effet ici
(voir l'annexe).

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à modifier. Lisez l'état actuel à l'étape 3.

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucun apply n'est nécessaire.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty
```

*L'omission du PDB à réplica unique se déduit du code (`App_GKE/pdb.tf`) — le code uniquement. La création
du PDB avec plus d'un réplica est vérifiée sur `App_GKE`,
Groupe 9 ; elle n'est pas réexécutée sur PocketBase.*

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal épingle le pod à la zone du disque ; rien dans ce groupe ne peut le déplacer.

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Kubernetes. Utilise /health (l'endpoint de vivacité dédié de PocketBase). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Kubernetes. PocketBase expose /health. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup). PocketBase expose /health une fois entièrement prêt à servir des requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration de la sonde de vivacité. Utilise /health (endpoint de vivacité dédié de PocketBase). Ne changez pas en /health — PocketBase se déclare non-prêt (not-ready) lors du chargement de grandes collections, ce qui provoquerait des redémarrages de pods intempestifs. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes de PocketBase proviennent de `startup_probe` et
`liveness_probe`, que le wrapper transmet à la configuration de PocketBase, laquelle les transmet
au socle. `liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), et la
`HealthCheckPolicy` de la Gateway la met en miroir. `startup_probe_config` et `health_check_config` sont
également transférés, mais le socle récupère les sondes à partir de la configuration de l'application
(`App_GKE/modules.tf`), de sorte que leur modification applique un changement vert sans rien modifier sur le pod. Les
valeurs par défaut :

- `startup_probe` — **HTTP** `GET /api/health`, délai initial de 15 s, timeout de 5 s, toutes les 10 s,
  10 échecs autorisés (environ 2 minutes).
- `liveness_probe` — **HTTP** `GET /api/health`, délai initial de 30 s, timeout de 5 s, toutes les 30 s,
  3 échecs. `/api/health` est public et sans authentification, et renvoie un littéral 200, ce qui correspond
  aux besoins du test de disponibilité de la Gateway.

Les descriptions des quatre champs de sonde indiquent `/health`, et celle de vivacité indique "Do not change
to /health" tout en décrivant `/health` — **les valeurs par défaut sont `/api/health`**, et c'est le chemin
qu'il faut conserver (voir *Attention à*).

Ajoutez la surveillance :

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 10              # a visible change on the pod
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 12
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"  # a literal 200; "/" answers 404 on PocketBase
  check_interval = "60s"          # note the field name: check_interval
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

**Mise à jour**. Les modifications du template de pod (le StatefulSet remplace son pod ; les données restent sur le PVC), un test de disponibilité et une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /api/health, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /api/health, initialDelaySeconds 10, periodSeconds 10, failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) montre le test réussi depuis plusieurs régions. *Le fait que la sonde pointait vers `/api/health` et que le test de disponibilité dérivé de la Gateway était correct est consigné dans la référence 2026-08-12 ; les modifications de sonde, le test de disponibilité et la règle d'alerte sont vérifiés sur `App_GKE` (Groupe 10) ; non réexécuté sur PocketBase.*

#### Pour aller plus loin {#explore-further-7}

- Remplacez `health_check_config.path` par `/nope` et lancez un apply : les sondes du pod ne changent pas — relisez-les comme décrit ci-dessus. Il s'agit du champ inerte, ainsi démontré.
- Provoquer volontairement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : PocketBase renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre l'augmentation des redémarrages. Rétablir rapidement.

#### Points de vigilance {#watch-out-for-8}

- **Ne suivez pas les descriptions pour définir une sonde sur `/health`.** Ce chemin n'est pas l'endpoint
  de santé de PocketBase (`/api/health` l'est) ; une sonde qui ne renvoie pas 200 redémarre le pod et fait échouer
  le test de disponibilité de la Gateway. De même, n'utilisez jamais `/` (404 par conception) ou `/_/` (307) : kubelet
  accepte une redirection, mais le test de disponibilité de la Gateway nécessite un littéral 200.
- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 10
}
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (PocketBase n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service jumeau `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. PocketBase ne requiert aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est définie par défaut à false ici ; par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, et non après la réussite de ce dernier — les deux pods s'exécutent alors en concurrence. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y terminent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Oui | Liste de CronJobs à déployer aux côtés de PocketBase (par exemple, pour des instantanés de collections ou des tâches de maintenance). |
| `additional_services` | `[]` | **Non** | Liste de services Kubernetes supplémentaires à déployer aux côtés de PocketBase (par exemple, sidecars, services d'assistance). La suppression d'une entrée disposant d'un persistent_volume supprime ce disque ainsi que ses données. |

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'wget -q -S -O /dev/null "$NGINX_URL" 2>&1 | head -1'
# HTTP/1.1 200 OK
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur PocketBase.* L'ajout de `additional_services` modifie le template de pod, ce qui entraîne le remplacement du pod PocketBase ; ses données restent sur le PVC.

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- PocketBase n'a **pas de job d'initialisation par défaut** (sa configuration n'en injecte aucun), il n'y a donc rien à reformuler. Les jobs s'exécutent dans leurs propres pods et ne peuvent pas ouvrir le fichier SQLite sur `/pb_data` — le disque est `ReadWriteOnce` et déjà monté par le pod PocketBase —, de sorte qu'un Job d'initialisation (seed) doit utiliser l'API HTTP de PocketBase à la place.
- PocketBase ignore `NGINX_URL` ; le service jumeau sert uniquement à démontrer l'URL injectée. L'appel `wget` suppose que l'image intègre un binaire `wget` de style BusyBox — *non vérifié sur cette image* ; s'il est absent, exécutez plutôt la requête depuis un pod jetable `curlimages/curl`.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **non transféré** par
`PocketBase_GKE/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique quel que soit votre choix.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur PocketBase.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

PocketBase est déjà construit à partir d'un Dockerfile (le wrapper `FROM ghcr.io/muchobien/pocketbase` en deux lignes de la configuration de PocketBase), si bien qu'un dépôt contenant ce Dockerfile suffit pour qu'un déclencheur le compile ; chaque build remplace le pod, et une nouvelle version de PocketBase migre la base de données SQLite sur `/pb_data`. Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers qui y sont écrits survivent à un remplacement de pod, et comprendre pourquoi la base de données SQLite de PocketBase doit en être exclue.

**Vous allez :** activer NFS sur son chemin par défaut · écrire, redémarrer, lire · confirmer que les propres données de PocketBase restent sur `/pb_data` · désactiver à nouveau NFS.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** un serveur NFS Services_GCP dans le projet (voir ci-dessous).

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le réplica GKE (pod) en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**D'où vient le serveur.** Ce module met par défaut `enable_nfs = false` et `enable_redis =
false`, de sorte que la plateforme ne demande pas à Services_GCP sa VM partagée NFS+Redis sur le compte de PocketBase. Avec `enable_nfs = true`, le socle découvre un serveur NFS Services_GCP existant. Si Services_GCP est présent dans le projet **sans** serveur NFS, le plan échoue avec le message suivant : *"This application needs a network file system, but none exists in this project. Update Services_GCP with create_network_filesystem = true, then deploy again."* — l'application ne crée délibérément pas le sien. C'est uniquement dans un projet totalement dépourvu de réseau Services_GCP que le socle crée une VM NFS intégrée (nommée d'après `nfs_instance_base_name`, par défaut `app-nfs`, sauf si `nfs_instance_name` en nomme une existante). Vérifiez d'abord : `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`. *Lecture depuis `App_GKE/validation.tf` et `App_GKE/prerequisites.tf` — code sur PocketBase uniquement.*

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"          # the default; a path PocketBase does not use
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (le formulaire prévient : `enable_nfs` n'est pas sécurisé pour les mises à jour). Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /pb_data   <the PVC volume>
# /mnt/nfs   lab-nfs-vol
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs /pb_data   # NFS (server:/share/<SERVICE>) and the block disk

# Persistence across a pod replacement
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker

# PocketBase does not write here: the share holds only your marker; its data is still on /pb_data
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -A /mnt/nfs; ls /pb_data'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, Groupe 13 — montage déplacé et cycle écriture–redémarrage–lecture prouvé ; non rejoué sur PocketBase.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `enable_redis = true` (un champ masqué du Groupe 0) et lisez les variables d'environnement du pod : rien ne change, car `PocketBase_GKE/main.tf` intègre en dur `enable_redis = false` dans le socle (Lab 15).

#### Points de vigilance {#watch-out-for-11}

- **Ne pointez jamais `nfs_mount_path` vers `/pb_data`.** SQLite repose sur un verrouillage par plage d'octets et en mémoire partagée que NFS ne fournit pas de manière fiable ; une base de données sur NFS peut se corrompre en cas d'accès concurrents. Si le PVC est activé, le plan refuse de toute façon le double montage (Lab 7).
- Montez le partage là où l'application **écrit réellement** si vous l'utilisez pour des données applicatives — un montage sur un chemin inutilisé donne un partage sain et vide. Seul un cycle écriture–redémarrage–lecture prouve quelque chose.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage PocketBase. |
| `gcs_volumes` | `[]` | **Non** | Montage de volumes GCS FUSE via le pilote CSI. Le bucket de stockage PocketBase est automatiquement ajouté ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) et une clé de chiffrement de stockage KMS CMEK. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage. Cette valeur n'a donc aucun effet dans ce cas — vérifié en conditions réelles : définir 7 jours laisse la politique du dépôt à la valeur de 30 jours de Services_GCP. |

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
  # writable by the user that writes to it — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Avant d'appliquer, lisez l'utilisateur sous lequel l'écriture de test s'exécutera et remplacez `<uid>` / `<gid>` par ses valeurs : `kubectl exec -n "$NS" "$WL" -c "$APP" -- id`. Non vérifié pour cette image.

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid 999) ; non rejoué sur PocketBase.*

`storage_buckets` a une liste vide par défaut sur ce module, donc l'entrée `assets` est la seule que vous ajoutez. Le propre bucket `storage` de la configuration PocketBase est ajouté séparément et est conservé (démonté tant que le PVC est actif — Tâche 1). PocketBase ne lit jamais `/srv/gcs` : **ne montez pas de bucket sur `/pb_data`** — SQLite a besoin du disque bloc, et GCS Fuse ne fournit aucun verrouillage de fichier. Le plan refuse de toute façon un volume GCS sur le chemin du PVC.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Le montage appartiendra alors à root et un processus non-root obtiendra généralement `Permission denied` — le pilote GKE Fuse ne configure pas par défaut un propriétaire inscriptible pour les utilisateurs non-root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).
- Vos entrées `gcs_volumes` sont ajoutées à celles du module, mises en correspondance par `name` (`App_GKE/modules.tf`). Avec le PVC activé (par défaut), le module n'en a aucune. Avec `stateful_pvc_enabled = false`, il monte `storage` sur `/pb_data`, n'utilisez donc pas ce nom : avec un autre chemin, PocketBase démarrerait sur le disque temporaire du pod.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []                             # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Découvrir exactement quels paramètres Redis ce module expose, et pourquoi aucun d'eux n'atteint PocketBase.

**Vous allez :** lire l'unique champ du Groupe 15 · constater que le commutateur Redis est désactivé en dur dans le wrapper.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à PocketBase. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Rien à injecter.** PocketBase n'a pas de client Redis — son cache et son état temps réel sont gérés au sein du processus. `enable_redis`, `redis_host` et `redis_port` sont des champs masqués du Groupe 0, et `PocketBase_GKE/main.tf` transmet `enable_redis = false` au socle en tant que constante, si bien qu'aucune variable `REDIS_*` n'est jamais injectée, peu importe ce que vous configurez. `redis_auth` est transmis, mais le socle ne le lit que lorsque Redis est activé.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
redis_auth = "lab-redis-password"     # forwarded, but Redis is off
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Ne prévoyez aucun changement sur le pod.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS'   # 0
```

*Le fait que les variables Redis ne soient injectées que lorsque Redis est activé est vérifié sur `App_GKE`, Groupe 15 ; le fait que le commutateur soit une constante ici se lit dans `PocketBase_GKE/main.tf` — code uniquement.*

#### Points de vigilance {#watch-out-for-13}

- `redis_auth` est marqué comme sensible et stocké dans l'état du déploiement bien que rien ne l'utilise. Laissez-le vide.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans Cloud SQL » de PocketBase et constater que, sur ce module, les vérifications de base de données du socle ne se déclenchent pas — les champs sont simplement ignorés.

**Vous allez :** confirmer qu'il n'y a ni base de données, ni utilisateur, ni proxy Cloud SQL · comprendre quels champs de ce groupe n'ont aucun effet sur PocketBase · comprendre pourquoi l'activation d'une base de données est acceptée ici sans aucun effet.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — PocketBase n'a pas de base de données SQL. Transmis à foundation pour des raisons de compatibilité (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS casse l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et que l'ancienne version est détruite, ce qui empêche tout retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Yes | Activer les plugins MySQL. Non référencé — PocketBase n'a pas de base de données SQL. (ex. false) |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non référencé — PocketBase n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Yes | Activer la rotation automatique du mot de passe de la base de données. Non applicable — PocketBase n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Yes | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — PocketBase n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Yes | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — PocketBase n'a pas de base de données SQL. |
| `db_name` | `"pocketbasedb"` | Yes | Non référencé — PocketBase n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"pocketbaseuser"` | Yes | Non référencé — PocketBase n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** PocketBase conserve ses données dans un fichier SQLite intégré sur `/pb_data` ; la configuration de PocketBase fixe `database_type = "NONE"`. Ainsi, le socle ne trouve aucune instance Cloud SQL pour cette application (la découverte recherche un moteur `NONE` et ne trouve rien), et ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de données. Par conséquent, chaque champ de ce groupe n'a aucun effet sur PocketBase :

- `db_name` et `db_user` (valeurs par défaut `pocketbasedb` / `pocketbaseuser`) sont des champs propres au module que `PocketBase_GKE/main.tf` transmet sous la forme `application_database_name` / `application_database_user` ; en l'absence de base de données, ils ne nomment rien.
- `database_password_length` est transmis, mais aucun mot de passe n'est généré en l'absence de base de données.
- `enable_mysql_plugins`, `mysql_plugins`, `enable_auto_password_rotation` et `rotation_propagation_delay_sec` n'ont aucune base de données sur laquelle agir ; les alias `db_*_env_var_name` n'ont aucun lien avec l'alias.

**Les garde-fous ne se déclenchent pas sur ce module.** Le socle refuse certains de ces choix au moment du plan lorsque son entrée `database_type` est réglée sur `"NONE"` (`App_GKE/validation.tf`). `PocketBase_GKE/main.tf` ne transmet pas `database_type` au socle, de sorte que cette entrée conserve la valeur par défaut du socle `"POSTGRES"` tandis que le moteur effectif (issu de la configuration de PocketBase) est `NONE`. Résultat : `enable_auto_password_rotation = true` (et, dans d'autres groupes, `enable_cloudsql_volume` et `enable_custom_sql_scripts`) sont **acceptés** lors du plan puis restent sans effet, car chaque job qu'ils créeraient nécessite également une instance Cloud SQL découverte. *Lecture du code — code uniquement ; non exécuté sur un module.* Sur un module qui transmet `database_type` (par exemple Budibase_GKE), les mêmes choix provoquent l'échec du plan. `enable_backup_import` ne fait pas partie de ceux-là : pour un site sans base de données, il restaure la sauvegarde des fichiers (Lab 17).

#### Étape 1 — Configurer {#step-1--configure-14}

Lisez l'état à l'étape 3 ; aucune modification n'est nécessaire. Si vous souhaitez observer le comportement accepté mais inerte, soumettez :

```hcl
enable_auto_password_rotation = true     # accepted here; nothing to rotate
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Attendez-vous à un plan sans modification Kubernetes ni Cloud SQL. *Code uniquement — le résultat n'a pas été mesuré sur PocketBase.*

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /pb_data                                        # the SQLite files
```

*Vérifié sur Homepage_GKE (exécution représentative du 18/11/2026) pour la configuration GKE sans base de données : aucun proxy, aucun job et aucune base de données. Cette exécution a également révélé que le socle injecte toujours des variables `DB_*` vides ou fictives, ne soyez donc pas surpris de les voir dans les variables d'environnement du pod. La version de référence de PocketBase (12/08/2026) indiquait le Groupe 16 comme non applicable et un pod `1/1` sans proxy.*

#### Points de vigilance {#watch-out-for-14}

- **N'essayez pas de migrer PocketBase vers Cloud SQL.** PocketBase utilise exclusivement SQLite ; aucun paramètre ne le dirige vers Postgres ou MySQL, et `database_type` est un champ masqué que le wrapper ne transmet même pas.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque de PocketBase sans base de données, et comment protéger `/pb_data` avec un instantané (snapshot) personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · voir le rôle d'une importation ici · créer un instantané (snapshot) du disque `/pb_data`. **Temps :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Planification Cron pour les sauvegardes automatisées (par ex. '0 2 * * *' pour une exécution quotidienne à 2 h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Yes | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, et non une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est défini sur true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** PocketBase ne possède pas de base de données Cloud SQL, le socle ne crée donc pas de CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution prend un instantané du disque situé derrière `/pb_data` (`data-$SERVICE-0`) pendant que PocketBase tourne, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ; le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce moment précis (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Les buckets du site sont copiés dans le même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie de bucket : une fois qu'une nouvelle archive est terminée, il supprime ses archives dans `backups/` plus anciennes que ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive sur un **nouveau** site : déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (et le dossier `files/`) dans son bucket de sauvegardes,
puis mettez à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod exécute alors une première étape `files-import` avant
le démarrage de PocketBase, qui ne décompacte jamais par-dessus des fichiers existants et n'effectue son travail qu'une seule fois. Ne l'activez pas pour un site
en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque qui contient déjà des fichiers, et le pod
ne démarre pas. Elle lit uniquement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est
pas lu par elle, et `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle.

*Lu à partir du code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le
décrit) ; non exécuté sur PocketBase.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de PocketBase.** Deux couches supplémentaires en plus de la sauvegarde planifiée ci-dessus :

1. **Sauvegardes propres à PocketBase.** L'interface d'administration (`/_/` → Settings → Backups) peut créer un fichier zip de
   `pb_data` et le stocker sur le même disque ou, si vous le configurez, dans un stockage compatible S3.
   *Comportement propre au produit PocketBase, non testé ici.* Une sauvegarde conservée uniquement sur `/pb_data` est perdue avec
   le disque.
2. **Prendre un instantané du disque** qui contient `/pb_data` — base de données, fichiers importés et paramètres ensemble :

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "pocketbase-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   Un instantané d'une base de données SQLite en cours d'exécution est cohérent en cas de crash, mais pas cohérent au niveau de l'application ; pour une copie
   propre, mettez d'abord le StatefulSet à l'échelle 0, puis à 1 ensuite. *Code uniquement.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les archives planifiées avec lui : copiez d'abord celles que vous souhaitez conserver vers un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données Cloud SQL, et que sur ce module, la fonctionnalité est acceptée tout en ne faisant rien silencieusement.

**Vous allez :** soumettre la fonctionnalité et confirmer qu'aucun Job n'est créé.
**Durée :** 5 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à PocketBase (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à PocketBase. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à PocketBase. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à PocketBase. (ex. : false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. PocketBase n'en a pas — son fichier SQLite
se trouve à l'intérieur du pod, sur `/pb_data`. Sur la plupart des modules sans base de données, le plan refuse
`enable_custom_sql_scripts = true` ; ici, la garde ne peut pas se déclencher, car `PocketBase_GKE/main.tf`
ne transmet pas `database_type` (Lab 16), et le Job n'est jamais créé car aucune instance Cloud SQL
n'est découverte.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Attendez-vous à ce que le plan soit accepté sans Job. `custom_sql_scripts_use_root` est lu uniquement
par ce Job. *Code uniquement — non mesuré sur PocketBase.*

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS"                                                # no custom-sql job
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"               # 200 — PocketBase unaffected
```

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global Gateway API par lequel PocketBase est publié par défaut — son certificat `nip.io`, sa sonde de santé et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la passerelle Gateway déjà créée par la configuration de base · voir sa sonde de santé refléter la sonde de vivacité de PocketBase · ajouter votre propre domaine · apprendre l'effet du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement `A` DNS si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via Kubernetes Gateway API avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['pocketbase.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la passerelle Gateway ; l'IP de la passerelle ne change pas. Après l'apply, créez un enregistrement `A` pour le
domaine pointant vers l'IP de la passerelle (`$GW_IP`) et naviguez sur le nouvel hôte une fois que le DNS est résolu. PocketBase
sert l'hôte que vous utilisez. Le module stocke l'adresse du site comme son URL d'application (Application URL) à chaque
démarrage, et conserve celle que vous avez saisie. Les liens dans les e-mails qu'il envoie (vérification, réinitialisation de mot de passe) utilisent **l'URL d'application** définie dans l'interface
d'administration (`/_/` → Settings), mettez-la donc à jour à cet endroit vers l'hôte que vous prévoyez de conserver. *Comportement propre au produit
PocketBase, non testé ici.*

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"   # 200
```

Une nouvelle passerelle Gateway peut renvoyer `404`/`502` ou refuser TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *L'exécution de référence (2026-08-12) a utilisé le fichier `config/deploy.tfvars` vérifié du module, qui définissait à ce moment-là `enable_custom_domain = false`, de sorte que l'enregistrement propre de PocketBase couvre le chemin du L4 LoadBalancer, et non la Gateway. La Gateway, sa sonde de santé dérivée, les domaines personnalisés et le renommage de l'IP statique sont vérifiés sur `App_GKE` (Groupe 19) ; non réexécutés sur PocketBase.*

#### Pour aller plus loin {#explore-further-12}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la passerelle Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, un équilibreur régional `$SERVICE-lb-ip` est réservé, et le Service devient un `LoadBalancer` de niveau 4 (L4) sur HTTP simple. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-la ensuite. C'est la configuration avec laquelle la référence a été exécutée ; son enregistrement ne décrit pas le chemin L4 en détail.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le retour arrière (rollback) réadresse à nouveau la passerelle (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (la valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan (plan-time guards) s'activent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des adresses e-mail d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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
iap_support_email       = "<your-email>"
```

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/_/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur l'écran de connexion administrateur de PocketBase — l'IAP constitue un second niveau de sécurité et ne remplace pas les comptes PocketBase. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé de l'IAP. L'IAP empêche également les tiers d'accéder à la page de connexion. *Les contrôles définis dans la formule ont été vérifiés sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; ils n'ont pas été réexécutés sur PocketBase.*

#### Pour aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.
- **L'IAP bloque également vos clients API.** PocketBase est un backend : les applications web et mobiles qui appellent son API REST et temps réel sont des appelants externes dépourvus d'identité Google, de sorte que l'activation de l'IAP entraîne leur refus. L'IAP convient à un déploiement interne ou réservé aux administrateurs ; pour un backend public, protégez plutôt `/_/` par un mot de passe administrateur fort et utilisez Cloud Armor (Lab 21).

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une politique de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit défini sur true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour un accès privilégié (ex. : ['203.0.113.0/24']). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy (ex. : false). |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne peut pas être modifié sans redéployer). La politique est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the xss/sqli probes use "/", which PocketBase itself answers with a 404 — a 404 means the WAF let it through)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — 403 XSS/SQLi après ~7 min ; non réexécuté sur PocketBase.*

Les règles OWASP peuvent également bloquer des requêtes PocketBase légitimes : l'API de liste d'enregistrements accepte un paramètre de requête `filter` rédigé dans une syntaxe de type SQL (`?filter=(title~'abc' && created>'2024-01-01')`), et les règles d'API saisies dans l'interface d'administration y ressemblent. Si les appels de liste ou l'enregistrement d'une collection commencent à renvoyer 403, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN en amont de PocketBase peut servir la réponse API d'un utilisateur à un autre si la réponse peut être mise en cache ; désactivez le CDN à moins d'avoir vérifié les en-têtes de cache. L'API temps réel utilise des événements envoyés par le serveur (SSE) à longue durée de vie, pour lesquels un CDN n'apporte aucune aide.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est dissociée et supprimée. La Gateway reste, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Activer les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur PocketBase.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Dimensionnement** — pour PocketBase, évitez-le : conservez `min_instance_count = max_instance_count = 1`, car chaque réplica supplémentaire constitue un PocketBase distinct et vide sur son propre disque (Lab 4). Augmentez plutôt les ressources du pod unique (`cpu_limit`, `memory_limit` — le pod est remplacé par la nouvelle taille). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** (Mettre à jour) sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que le dimensionnement est une modification de configuration, et non une action manuelle `kubectl scale` (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais les réplicas en dessous de 1, de sorte que `min_instance_count = 0` ne gare pas l'application ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page des détails du déploiement ; l'image wrapper est reconstruite avec Cloud Build et le StatefulSet remplace son pod (courte interruption ; les données restent sur `/pb_data` et PocketBase les migre au démarrage). Effectuez d'abord un instantané du disque (Lab 17).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Vérifiez l'utilisation du disque** avant qu'il ne soit saturé (les fichiers importés et les sauvegardes
   de PocketBase atterrissent tous sur `/pb_data`) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /pb_data; du -sh /pb_data/* 2>/dev/null'
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # PocketBase server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="pocketbase"` pour l'application uniquement (le conteneur porte le nom de `application_name`), ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10). La page **Kubernetes Engine → Workloads** indique l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à PocketBase.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Erreur 503 de la passerelle alors que le pod est Ready (Prêt) :** testez `/api/health` au niveau du pod (`kubectl port-forward`, Tâche 2). La sonde de santé de la passerelle exige un code 200 littéral ; si quelqu'un a défini `liveness_probe.path` sur `/` (404) ou `/_/` (307), ou sur la valeur `/health` mentionnée dans les descriptions de variables, la passerelle la rejette.
- **L'écran de création d'administrateur réapparaît et les collections ont disparu :** le pod a démarré avec un élément `/pb_data` vide — le PVC a été désactivé, redirigé ou remplacé, ou, le PVC étant désactivé, une entrée `gcs_volumes` de votre choix nommée `storage` a remplacé le point de montage (Labs 7 et 14). Vérifiez `kubectl get pvc -n "$NS"` et les volumes montés du pod avant toute chose, et ne réclamez `/_/` qu'après avoir identifié l'emplacement des données.
- **`database is locked` ou un stockage `data.db` corrompu :** SQLite nécessite un rédacteur unique sur un dispositif de blocs. Vérifiez qu'un seul pod s'exécute (`max_instance_count = 1`) et que `/pb_data` est bien le PVC, et non GCS Fuse ou NFS (`df -h /pb_data`).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « applied » (appliqué) mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group` (création uniquement), les tailles de quotas, la répartition topologique et `container_resources` (non transmis), `enable_cloudsql_volume` et les bascules de base de données (acceptées et ignorées, Lab 16), `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les fautes de frappe dans les clés d'objets (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cette action supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (elle fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms (ainsi que le disque `/pb_data`), les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources gérées par **Services_GCP**
(le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Instantanés de disque réalisés sur `/pb_data` | `gcloud compute snapshots list --filter="name~pocketbase-lab"`, puis `gcloud compute snapshots delete` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (APIs et services > Identifiants) |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à PocketBase pour les tâches 3 à 6 {#pocketbase-specific-notes-for-tasks-36}

- **`/pb_data` est le déploiement.** La base de données SQLite, les fichiers importés et les paramètres résident tous sur le PVC `data-$SERVICE-0`. Ne désactivez jamais le PVC et ne modifiez jamais son chemin de montage sur un PocketBase en cours d'exécution (Lab 7), et effectuez un snapshot de celui-ci avant les mises à niveau (Lab 17).
- **Premier administrateur.** Connectez-vous en tant que `admin@example.com` avec le mot de passe lu via `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`. Le conteneur crée le compte à son démarrage, avant que le site ne soit public. Un site qui possède déjà des utilisateurs n'est pas modifié : sur un site existant, vérifiez la liste des utilisateurs pour y repérer les comptes que vous ne connaissez pas.
- **Le mot de passe généré ne permet pas de se connecter :** il s'agit du *premier* mot de passe. Le déploiement
  ne modifie jamais un compte existant, et le secret ne suit pas un mot de passe que vous choisissez dans
  PocketBase.
- **Un seul réplica.** Chaque réplica de StatefulSet possède son propre disque et sa propre base de données SQLite (Lab 4).
- **Chemin de santé.** `/api/health` est public et renvoie 200 ; `/` renvoie 404 par conception. Utilisez `/api/health` pour les sondes et les tests de disponibilité (uptime checks).
- **Les paramètres de l'application résident dans la base de données.** SMTP, les fournisseurs OAuth2, le stockage S3 et les sauvegardes sont configurés dans l'UI d'administration, et non via les variables du module. Ils ne survivent donc aux nouveaux déploiements qu'aussi longtemps que `/pb_data` le fait.
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms — et le disque `/pb_data` avec lui — ainsi que les buckets (`force_destroy`). Téléchargez une sauvegarde de PocketBase ou effectuez d'abord un snapshot du disque.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés sur le formulaire ; la plateforme les définit. Beaucoup ne sont déclarés que pour refléter le socle : `PocketBase_GKE/main.tf` ne les transmet pas, donc les modifier n'a aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « PocketBase GKE : Déployez le backend open source PocketBase sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (par ex., ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `75` | **No** | Spécifie le coût du module. (par exemple, 50) |
| `require_credit_purchases` | `false` | **Non** | Définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définir sur true pour que le module soit disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par Terraform pour créer des ressources dans le projet de destination. (par ex., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont l'identité doit être empruntée lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"PocketBase on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Yes | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour builder l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Yes | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8090` | Oui | Port TCP sur lequel le conteneur PocketBase écoute. Pour PocketBase, c'est toujours 8090 (défini via PocketBase_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur PocketBase. Lorsqu'elles sont définies, remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — PocketBase n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes mémoire pour l'espace de noms (par ex., '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites mémoire pour l'espace de noms (par ex., '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — PocketBase n'a pas de base de données SQL ; database_type est fixé à NONE par PocketBase_Common. **Étant donné que ce champ n'est pas transmis, la propre entrée `database_type` du socle reste `"POSTGRES"`, de sorte que ses vérifications au moment du plan pour les applications sans base de données ne se déclenchent pas sur ce module (Lab 16).** |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — PocketBase n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — PocketBase n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"pocketbasedb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — PocketBase n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"pocketbaseuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — PocketBase n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour la compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — PocketBase n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — PocketBase n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des Kubernetes TopologySpreadConstraints. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `enable_redis` | `false` | Oui | **Non transmis ici : `PocketBase_GKE/main.tf` transmet `enable_redis = false` au socle en tant que constante (Lab 15). La plateforme lit toujours cette valeur par défaut pour décider s'il faut provisionner la VM NFS+Redis.** Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | **Non transmis sur ce module.** Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | **Non transmis sur ce module.** Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | **Non transmis sur ce module ; PocketBase n'a pas de job de création de base de données.** Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au timeout global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | **Non transmis sur ce module.** Plan de contrôle `/28` du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod PocketBase, comprenez pourquoi il doit rester à un seul réplica, et découvrez quels paramètres de runtime prennent effet uniquement à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Isolez l'espace de noms avec une NetworkPolicy, prouvez que PocketBase dessert toujours les requêtes via la Gateway, et ajustez les délais d'arrêt et de déploiement (rollout) |
| Lab 7 — StatefulSet / PVC | Lire le disque du StatefulSet et `/pb_data` que la baseline possède déjà, et **prouver** que les données de PocketBase surviennent à un remplacement de pod |
| Lab 8 — Resource Quota | Plafonnez ce que l'espace de noms peut consommer avec une ResourceQuota, et observez que seul l'interrupteur marche/arrêt est câblé sur ce module |
| Lab 9 — Reliability | Comprenez pourquoi un PocketBase à réplica unique n'a pas de PodDisruptionBudget, et pourquoi un second réplica n'est pas une pièce de rechange |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Montez le partage NFS partagé, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi la base SQLite de PocketBase ne doit jamais y résider |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-le et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Constatez que Redis est désactivé par défaut (hardwired off) dans ce wrapper, et pourquoi PocketBase n'en a aucun besoin |
| Lab 16 — Database Backend | Comprenez la configuration « sans Cloud SQL » de PocketBase, et pourquoi les gardes-fous de base de données du socle ne se déclenchent pas sur ce module |
| Lab 17 — Backup & Maintenance | Voyez comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et comment protéger `/pb_data` avec un instantané de votre propre cru |
| Lab 18 — Custom SQL Scripts | Comprenez pourquoi les scripts SQL personnalisés sont acceptés mais sans effet sur PocketBase, qui ne possède pas de base de données Cloud SQL |
| Lab 19 — Access & Networking | Relisez l'équilibreur de charge Gateway API par lequel PocketBase est publié par défaut, son certificat `nip.io` et son test de disponibilité, puis ajoutez votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
