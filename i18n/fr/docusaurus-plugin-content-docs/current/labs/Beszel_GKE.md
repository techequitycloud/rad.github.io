---
title: "Beszel on GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Beszel sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Beszel_GKE.md @ ce7fdd13 sha256:f02908a6b287 -->

# Beszel on GKE Autopilot — Guide de lab {#beszel-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Beszel_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 60 minutes, dont la majeure partie est consacrée à l'attente du build de l'image, du premier déploiement et du certificat Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble du lab de bout en bout prend environ 7 à 8 heures.

Beszel est un hub de surveillance de serveurs léger : vous installez son petit agent sur les machines que vous souhaitez surveiller, vous les enregistrez dans l'interface Web du hub, et le hub enregistre leurs métriques de processeur, de mémoire, de disque, de réseau et de conteneur, tout en générant des alertes. Le hub repose sur PocketBase et conserve l'ensemble de son état — utilisateurs, systèmes enregistrés, métriques collectées, règles d'alerte — dans des fichiers **SQLite** intégrés sous `/beszel_data`. Le module **Beszel on GKE Autopilot** exécute uniquement le hub (et non les agents). Le module crée une image de surcouche légère avec Cloud Build (le programme de `henrygd/beszel:<tag>` sur une base Alpine ; `application_version = "latest"` est mappé sur le composant épinglé `0.21.2`) et l'exécute en tant que **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, à l'écoute sur le port **8090**, avec un disque persistant (PVC) de 20 GiB monté sur **`/beszel_data`** afin que SQLite dispose d'un véritable périphérique bloc avec des verrouillages de fichiers opérationnels. Il n'y a **pas de base de données Cloud SQL** (`database_type = "NONE"`), pas de proxy sidecar et pas de job d'initialisation. L'application est publiée par le biais d'une passerelle (Gateway) dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Les éléments spécifiques à Beszel (le Dockerfile de surcouche, le port, les sondes `/api/health`, le répertoire de données `/beszel_data` et un seing `gcs-<service>-storage`) proviennent de la configuration d'application Beszel partagée ; tout le reste — réseau, jobs, sécurité et surveillance — provient du socle App_GKE. L'administrateur est créé avec un mot de passe généré avant que le hub ne soit accessible.

Ce guide lit la spécification de pod, l'API et les objets du cluster au lieu de regarder à l'intérieur du conteneur.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de surveillance de Beszel. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la connexion en tant qu'administrateur. Tout le monde effectue cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Deux groupes (base de données, SQL personnalisé) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploiter, observer, dépannage et suppression (tâches 3–6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute des coûts ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Beszel avec les valeurs par défaut, vous connecter en tant qu'administrateur et répertorier chaque ressource créée | 40–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs sans modifier les noms de ressources, constater que `description` n'atteint rien et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Beszel, comprendre pourquoi il doit impérativement rester à un seul réplica, et observer le remplacement du pod suite à une modification de `memory_limit` | 20 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence de secrets vers un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Ajuster les délais d'arrêt et de déploiement, verrouiller l'espace de noms avec une NetworkPolicy et observer pourquoi cette politique isole le hub de ses agents | 25 min | Non | Le maillage de services nécessite ASM (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/beszel_data` déjà présents dans la base de référence, et prouver que le même disque est récupéré après le remplacement d'un pod | 25 min | Non (disque de la base de référence) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Activer la ResourceQuota de l'espace de noms et constater que ses limites proviennent des valeurs par défaut du socle, car ce module ne transmet pas ses champs de quota | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Beszel à réplica unique ne dispose d'aucun PodDisruptionBudget et pourquoi les paramètres de répartition sur ce formulaire restent sans effet | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la passerelle), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé sur un chemin secondaire, prouver qu'un fichier qu'il contient survit à un redémarrage, et comprendre pourquoi le SQLite de Beszel doit rester sur son propre disque | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, prouver qu'une écriture atteint le bucket et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constatez que les champs Redis de ce formulaire n'affectent rien : le module désactive Redis pour Beszel | 10 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Beszel et observer que les paramètres de base de données sont acceptés mais sans effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Consulter la sauvegarde planifiée du disque `/beszel_data`, définir la durée de conservation des archives et créer vous-même un instantané de disque | 15 min | Un instantané de disque (optionnel) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Constater que les scripts SQL personnalisés n'ont pas de base de données sur laquelle s'exécuter avec Beszel | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway API par lequel Beszel est publié par défaut, son certificat `nip.io` et sa vérification de santé, et ajouter votre propre domaine | 40 min | Oui (équilibreur de charge global + IP) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le débit, et observer ce que font (et ne font pas) les éléments `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'enregistrement des audits de projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer le hub Beszel depuis la plateforme RAD, vous y connecter en tant qu'administrateur et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Prouver que les données SQLite de Beszel résident sur un disque de bloc par pod qui subsiste après un remplacement de pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket ou la règle.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et le quota régional `SSD_TOTAL_GB` pour un disque de 20 Gio (ou configurez `stateful_pvc_storage_class = "rad-hdd-rwo"` pour utiliser un disque dur HDD).
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.
- Optionnel : une machine Linux sur laquelle vous pouvez exécuter l'agent Beszel, si vous souhaitez voir le hub enregistrer de vraies métriques (non requis pour les étapes de ce guide).

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="beszel"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Beszel runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers, so that you do not need "kubectl exec":
# podenv  - the environment the Beszel container was given, read from the pod spec
podenv() { kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Réexécutez le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.
Certaines commandes de socle ci-dessous font référence à `LB_IP` ; la tâche 1 la définit sur l'adresse de la passerelle (Gateway).

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion affiche un avertissement avant sa modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en consultant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres ont renvoyé un succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer ; il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous apportent : un pod Beszel (limites de 1 vCPU / 1 Gio) et exactement un réplica (`min_instance_count = max_instance_count = 1`, le HPA restant ainsi à 1 pod) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un disque `standard-rwo` de 20 Gio à `/beszel_data` et le pod `fsGroup` 3000 ; pas de base de données, pas de proxy Cloud SQL, pas de NFS ni de Redis (`database_type = "NONE"`, `enable_nfs = false` et Redis désactivés par le module) ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi que les buckets `gcs-<service>-storage` (ajoutés par la configuration Beszel ; sur GKE, il n'est **pas** monté, car le PVC possède `/beszel_data`) et `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Beszel (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Configurez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue de confirmation du déploiement (**Deployment Confirmation**) et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet externe, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'en est pas doté, puis compile l'image conteneur wrapper avec Cloud Build (`FROM henrygd/beszel:0.21.2`), crée l'espace de noms et les buckets, puis le StatefulSet (dont le PVC est créé simultanément) et la passerelle (Gateway). Beszel crée lui-même ses bases de données SQLite lors du premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend généralement entre **20 et 35 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`1/1` — pas de sidecar), un PVC `data-$SERVICE-0` de 20Go, un HPA configuré de 1 à 1 pod, aucun PodDisruptionBudget (un seul réplica), aucun job ni CronJob, et une passerelle `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. La section **Outputs** du déploiement indique `service_url` ; vous pouvez également la déduire de l'adresse de la passerelle :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La passerelle (Gateway) constitue l'unique point d'entrée public : lorsqu'elle est active, le service Beszel est créé en tant que `ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/health` est le chemin des sondes de vivacité, de disponibilité (readiness) et de démarrage ainsi que du check de santé de la Gateway, qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"               # the web UI
   ```

   *`/api/health` répondant 200 sur ce module, avant et après un remplacement de pod, a été observé lors
   du baseline du 09/09/2026.*

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après
   > la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant,
   > accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8090:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8090/api/health`. (Consultez d'abord le
   > port du Service avec `kubectl get svc "$SERVICE" -n "$NS"`.)

2. **Vérifier ce qui a été attribué à Beszel.** Lisez la spécification du pod :

   ```bash
   podenv                                                      # RAD_ADMIN_EMAIL, RAD_ADMIN_PASSWORD (the secret name) and platform variables
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"  "}{.name}{"\n"}{end}'
   # /beszel_data  data        (plus the service-account token mount)
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].resources}{"\n"}{.spec.securityContext.fsGroup}{"\n"}'
   # limits cpu 1, memory 1Gi; fsGroup 3000
   ```

   La configuration de Beszel ajoute `RAD_ADMIN_EMAIL` et `RAD_ADMIN_PASSWORD`, que le
   point d'entrée n'utilise que tant que le hub n'a pas d'utilisateur. Le socle injecte
   également ses variables génériques `APP_NAME`, `APP_VERSION`, `DB_NAME`, `DB_USER`, `DB_PORT=0` et un
   `DB_HOST` vide (`App_GKE/main.tf:515`), que Beszel ignore ; il n'y a pas de variable
   `REDIS_*`.

3. **Se connecter en tant qu'administrateur.** Le module a créé le compte avant que le hub ne
   soit accessible. Lisez son mot de passe généré (le nom du secret est également la sortie de
   déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~beszel AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur, connectez-vous avec l'e-mail provenant de `admin_email` (par
   défaut `admin@example.com`) et ce mot de passe, puis modifiez le mot de passe. Le secret conserve l'ancienne
   valeur.

4. **Ajouter un système (optionnel).** Dans le hub, **Add System** affiche la commande et la clé
   publique de l'agent Beszel. Le hub se connecte **vers l'extérieur** (out) à chaque agent, l'adresse
   et le port de l'agent doivent donc être accessibles depuis le cluster. Non exercé pour ce guide.

5. **Voir ce que le baseline a provisionné :**

   ```bash
   kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}{"  "}{.spec.storageClassName}{"  "}{.status.capacity.storage}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # the administrator password
   ```

   Notez le nom du volume : le Lab 7 l'utilise pour montrer que le même disque revient.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications sera accordé (par ex., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés dans les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service et les compartiments. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/health" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par l'IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

La réversion supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et voir où il apparaît · retracer `description` jusqu'à l'endroit où il s'arrête · voir à quoi correspond `application_version` sur ce module.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"beszel"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "beszel") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Beszel. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex., 'latest', 'v1.9.0') |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement de Beszel. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Beszel server monitoring hub') |
| `application_display_name` | `"Beszel Server Monitoring"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "Beszel Server Monitoring") |
| `admin_email` | `"admin@example.com"` | **Non** | E-mail de connexion du premier administrateur, créé avec un mot de passe généré (Secret Manager, sortie admin_password_secret). Utilisé uniquement tant que le site n'a pas encore d'utilisateur. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Beszel"                        # shows up in the dashboard title
description              = "Lab Beszel hub"                    # see the note below
```

**Où va `description`.** La configuration de Beszel le transmet au socle en tant que
description de l'application, et le socle le stocke dans une valeur locale qu'aucune ressource ne lit
(`App_GKE/main.tf:764`). Il n'est pas écrit dans le StatefulSet, l'espace de noms ou le tableau de bord — il
documente le déploiement sur le formulaire et nulle part ailleurs.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour en place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Beszel"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"  "}{.metadata.annotations}{"\n"}'   # still $SERVICE; no description annotation
```

#### Pour aller plus loin {#explore-further-1}

- **Mise à niveau de version :** définissez `application_version` sur un tag de version de Beszel, par exemple `0.9.0` (le
  wrapper le transmet au Dockerfile en tant que `BESZEL_VERSION`). Surveillez **Cloud Build → History** pour un
  nouveau build, puis lisez l'image : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
  *Code uniquement sur Beszel.*

#### Points de vigilance {#watch-out-for-1}

- `application_version = "latest"` ne suit **pas** la dernière version de Beszel : la configuration
  l'associe au `0.21.2` épinglé. Définissez un tag explicite pour effectuer la mise à niveau.
- Un changement de version remplace l'unique pod du StatefulSet (l'ancien s'arrête avant que le nouveau ne
  démarre), attendez-vous donc à une courte interruption ; les données restent sur le PVC. Testez une version plus récente de Beszel avant de l'adopter : un changement de schéma effectué par une version plus récente peut ne pas être lisible par une plus ancienne.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Beszel Server Monitoring"
description              = "Beszel — lightweight server resource monitoring hub (PocketBase-based, embedded SQLite)."
application_version      = "latest"     # only if you bumped it; triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Maîtriser le nombre de pods en cours d'exécution et leur dimensionnement, choisir entre autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres d'exécution ne s'appliquent qu'à la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · augmenter le délai d'expiration du balanceur de charge · modifier la taille du pod et observer son remplacement · comprendre pourquoi Beszel doit impérativement conserver un seul réplica.
**Temps :** 20 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'au retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsque défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, l'autoscaling horizontal (HPA) basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources. (par ex. false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour Beszel, définissez cette valeur sur au moins 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (par ex. 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Beszel sans mode distribué, 1 est la valeur type. Doit être supérieur ou égal à min_instance_count. (par ex. 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0-3600). Durée maximale qu'une requête peut prendre. (par ex. 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Beszel n'utilise pas Cloud SQL — cela doit rester sur false à moins d'exécuter un sidecar personnalisé aux côtés de Beszel. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur Beszel dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des récupérations dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Kubernetes Service. (par ex. &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués spécifiquement à la ressource Kubernetes Service. (par ex. &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag d'image Cloud SQL Auth Proxy. Non applicable — Beszel ne possède pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Beszel. (par ex. '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Beszel. Beszel est léger ; 512Mi suffisent généralement. (par ex. '1Gi', '4Gi') |

**Pourquoi un seul réplica.** Chaque réplica StatefulSet obtient son **propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, etc.) et donc sa propre base de données SQLite. Un second pod constituerait un deuxième hub Beszel vide, sans aucun compte, et la Gateway enverrait les utilisateurs vers l'un ou l'autre. Conservez
`min_instance_count = max_instance_count = 1`. Beszel fait également office de boucle de surveillance : le hub interroge ses agents en continu, il doit donc toujours disposer d'un pod en cours d'exécution — sur GKE, cela est garanti par
`min_instance_count = 1` (il n'y a pas de mise à l'échelle à zéro).

**Quels champs de taille sont dynamiques (live).** `cpu_limit` et `memory_limit` définissent la taille du pod.
`container_resources`, un champ de plateforme masqué (Annexe), est vide par défaut ; lorsqu'il est défini, il
remplace ces deux champs. Toute modification de la taille entraîne le remplacement du pod.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600            # LB backend timeout
memory_limit    = "2Gi"          # the pod is replaced with this size (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le délai d'expiration du backend est mis à jour sur la stratégie de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (CPU `1` / `2Gi` ; Autopilot peut arrondir une taille
à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *Lu à partir du code
(`Beszel_Common/main.tf`, `App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- Définissez `min_instance_count = 2` et `max_instance_count = 2` sur un déploiement jetable : un second
  pod `$SERVICE-1` démarre avec son propre PVC vide `data-$SERVICE-1`, et la Gateway alterne
  entre deux hubs distincts. *Code uniquement — ne faites pas cela sur un hub que vous utilisez.*
- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne
  le pod en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant
  de lui faire confiance. *Code uniquement sur Beszel.*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'appliquent **uniquement au moment de la création** : apply vert, absence de diff, absence de
  modification.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `enable_cloudsql_volume` et `cloud_sql_proxy_version` n'ont aucun effet : aucune instance Cloud SQL
  n'est jamais trouvée pour Beszel, de sorte qu'aucun conteneur sidecar proxy n'est ajouté, même si vous l'activez.

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
memory_limit    = "1Gi"
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets de Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Beszel sous forme de paires clé-valeur. (par ex. &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Durée en secondes à attendre après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex. '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod subit un redémarrage progressif (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code Foundation ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Read the pod spec (secret values stay in the Kubernetes Secrets)
podenv | grep -E "^LAB_"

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

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer. Beszel ne lit aucune de ces variables ; elles servent à illustrer le mécanisme de distribution.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en l'espace de ~1 à 2 minutes, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double underscore (`LAB__KEY`) et observez le rejet par la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; dans le cas contraire, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il se contente de programmer des notifications.
- Les valeurs mises en rotation parviennent au Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** configurer la manière dont la charge de travail est exposée dans le cluster et dont elle se met à jour, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic réel.

**Vous allez :** définir le délai de grâce et le délai d'expiration du rollout · activer la segmentation réseau et prouver que Beszel dessert toujours le trafic via la Gateway · voir ce que la politique bloque.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (pas au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. Valeur par défaut : 'LoadBalancer' (Beszel sert un tableau de bord de surveillance par navigateur, il a donc besoin d'une adresse externe). N'utilisez 'ClusterIP' que si vous le placez derrière votre propre ingress ou si vous le conservez délibérément en interne dans le cluster. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain à false, et laissez enable_cdn et enable_cloud_armor désactivés. (ex. : 'LoadBalancer', 'ClusterIP' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Beszel) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de procéder à une fin de vie forcée. Augmentez cette valeur pour permettre à Beszel d'écrire les données en cours. Plage valide : 0 à 3 600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Activer les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE sur lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (ex. : 'beszel-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site et ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Secondes maximales pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de sélection du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire du VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
termination_grace_period_seconds = 90     # give SQLite time to checkpoint on shutdown
deployment_timeout               = 1800
enable_network_segmentation      = true
```

`extra_service_ports` (un champ masqué) est déclaré sur ce module mais n'est jamais transmis au socle, il ne peut donc pas ajouter de port de service ici. `deployment_strategy` s'applique uniquement aux Deployments ; Beszel est un StatefulSet.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Une NetworkPolicy est créée, et la modification du modèle de pod (délai de grâce) remplace le pod unique. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Homepage_GKE` (exécuté de manière représentative le 18-11-2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# The policy did not cut off the Gateway path
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"        # 200
```

La NetworkPolicy autorise l'équilibreur de charge et les plages de test de santé (health check), le trafic client sur le port du conteneur (8090), le DNS, le trafic TCP sortant vers le port 443 n'importe où, l'espace de noms propre du pod et le serveur de métadonnées. Beszel ne possède ni base de données ni Redis, aucune règle Cloud SQL ou Redis n'est donc générée.

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Beszel directement — la requête doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/health`.
- `session_affinity = "ClientIP"` est accepté, mais avec un seul pod, il n'y a rien à épingler.

#### Points de vigilance {#watch-out-for-4}

- **La segmentation coupe le hub de ses agents.** Le hub se connecte à chaque agent sur son propre port ; la politique autorise le trafic sortant uniquement sur le port 443 (plus le DNS, NFS et Redis lorsqu'ils sont configurés), de sorte que les systèmes enregistrés dans Beszel se déconnectent une fois cette option activée. Laissez-la désactivée si vous surveillez de vraies machines, ou exécutez vos agents sur le port 443.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/beszel_data` que la configuration initiale possède déjà, et prouver que le même disque revient après le remplacement d'un pod.

**Vous allez :** lire le StatefulSet, le PVC et le point de montage · ajouter un Service sans tête (headless) · supprimer le pod et confirmer que le remplacement monte le même volume · voir quels changements vous feraient perdre vos données.
**Durée :** 25 min · **Coût :** aucun au-delà du disque de base · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Activer le Persistent Volume Claim pour le StatefulSet. Valeur par défaut : true pour Beszel (sa base de données SQLite intégrée située dans /beszel_data nécessite un PVC de type bloc, et non GCS FUSE, pour un verrouillage de fichier correct). Lorsque cette option est activée à true sans workload_type explicite, elle se résout automatiquement en 'StatefulSet'. (ex. : true) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir toutes les collectes Beszel ainsi que la surcharge. (ex. : '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/beszel_data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Beszel où le PVC par pod est monté. Beszel y conserve sa base de données SQLite intégrée. (ex. : '/beszel_data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages de Beszel en toute sécurité. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Beszel s'exécute en tant qu'UID 1000 / GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm Beszel) garantit que le PVC dispose des droits d'écriture pour le groupe. Définissez à 0 pour laisser fsGroup non défini. (ex. : 3000) |

Beszel s'exécute déjà en tant que StatefulSet avec un PVC sur `/beszel_data` : SQLite a besoin d'un véritable
périphérique de bloc doté de verrouillages de fichiers fonctionnels, ce que GCS Fuse ne lui fournit pas. Sur GKE,
la configuration de Beszel supprime son volume GCS Fuse sur `/beszel_data` chaque fois que `stateful_pvc_enabled` est à true
(`Beszel_GKE/main.tf:114`), de sorte que les deux ne se rentrent jamais en collision.

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire la configuration de base. Ensuite, ajoutez éventuellement un Service sans tête (headless) et épinglez la classe de stockage pour tout disque futur :

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path` et `stateful_pvc_size` tels qu'ils sont.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Un Service sans tête est ajouté ; le PVC existant reste inchangé (pas de différence de plan pour sa classe). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: note the volume, replace the pod, compare
PV_BEFORE=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
PV_AFTER=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
[ "$PV_BEFORE" = "$PV_AFTER" ] && echo "same volume: $PV_AFTER"
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"            # 200
```

Connectez-vous ensuite à nouveau avec le compte de la tâche 2 : il est toujours présent, car il réside dans la base SQLite sur ce disque. *Le même volume persistant se rattachant après une suppression de pod, avec `/api/health` 200 et 0 redémarrage, a été observé sur Beszel lors de la configuration de référence du 2026-09-09. Aucun fichier n'y a été écrit puis relu (l'image ne disposait d'aucun shell à ce moment-là) ; un cycle écriture-redémarrage-lecture sur ce mécanisme de StatefulSet a été prouvé sur `App_GKE` (Groupe 7).*

#### Pour aller plus loin {#explore-further-5}

- Avec `enable_nfs = true` (Lab 13), essayez `nfs_mount_path = "/beszel_data"` : le plan échoue —
  *"A container cannot mount two volumes at one path."*
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue plutôt que de supprimer le disque silencieusement.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un Beszel en cours d'exécution. Avec le PVC désactivé, la configuration monte à la place le compartiment `gcs-<service>-storage` sur `/beszel_data` via GCS Fuse — le stockage sur lequel il a été constaté que la variante Cloud Run n'écrivait jamais son fichier SQLite principal —, et le nouveau pod démarre un hub vide. L'ancien disque est conservé mais n'est plus monté.
- `stateful_pvc_size` correspond à la taille des **nouveaux** disques ; l'agrandissement d'un PVC existant n'est pas pris en charge par ce module.
- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert (apply) mais ne change rien.
- La classe par défaut est basée sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; la mise à l'échelle à zéro **conserve** le PVC.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'en présence de plusieurs réplicas ou d'un déploiement par étapes ; Beszel n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). La modification a généralement bien été prise en compte : relancez un **Update** à l'identique.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de CPU, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, dimensionnés de sorte que les déploiements normaux tiennent toujours.

**Vous allez :** activer le ResourceQuota · lire ses limites et son utilisation en direct · constater que les tailles de quota sur ce module correspondent aux valeurs par défaut du socle.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |

Seul `enable_resource_quota` se trouve sur ce formulaire. Les sept champs de taille `quota_*` existent sur le module
en tant que champs de plateforme masqués (Annexe), mais le module ne les transmet jamais au socle
(`Beszel_GKE/main.tf:315` ne transmet que le commutateur), de sorte que le quota utilise toujours les valeurs par défaut
du socle : `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4Gi, `limits.memory` 8Gi, 20 pods,
10 services, 5 PVC.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 4, limits.cpu 4, requests.memory 4Gi, limits.memory 8Gi, pods 20, services 10, persistentvolumeclaims 5
```

Attendu : `Used` affiche l'unique pod Beszel (environ 1 CPU / 1Gi) et un PVC, largement en dessous de `Hard`.
Les valeurs par défaut fixes sont confortablement supérieures aux besoins de Beszel, ce qui explique pourquoi cela n'a aucun effet pratique
aujourd'hui.

#### Pour aller plus loin {#explore-further-6}

- Demandez un quota plus strict via les champs masqués (en dehors du formulaire RAD, par exemple
  `quota_cpu_requests = "2"` lors d'une exécution gérée par vos soins) : le plan ne montre aucun changement sur le quota, car
  la valeur n'atteint jamais le socle.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs et les services supplémentaires
  (Lab 11). Dimensionnez pour le pic.
- Vous ne pouvez pas dimensionner ce quota depuis le formulaire. Si les limites de 4 CPU / 8Gi sont trop faibles pour ce que vous ajoutez
  (Lab 11), désactivez le quota.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à répondre malgré des perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** confirmer l'absence de PodDisruptionBudget avec un seul réplica · comprendre pourquoi les paramètres de répartition sur ce module ne modifient rien.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires (ex. '1'). |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors de perturbations volontaires. |

**Ce qui s'applique ici.** Le socle crée un PodDisruptionBudget uniquement lorsque
`max_instance_count` est supérieur à 1 (`App_GKE/pdb.tf`), et Beszel doit tourner avec un seul réplica (Lab 4), de sorte que
`enable_pod_disruption_budget` et `pdb_min_available` n'ont aucun effet. Une mise à niveau de nœud
expulse l'unique pod et le StatefulSet le redémarre avec le même disque — une courte interruption
que le PDB ne pouvait de toute façon pas empêcher avec un seul pod. `enable_topology_spread` et
`topology_spread_strict` sont des champs masqués que ce module déclare mais ne transmet pas au
socle, de sorte qu'ils ne peuvent pas ajouter de contraintes de répartition.

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à modifier. Lisez l'état actuel à l'étape 3.

#### Étape 2 — Appliquer {#step-2--apply-7}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty
```

*L'omission du PDB à un seul réplica se lit dans le code (`App_GKE/pdb.tf`) — code uniquement. Le comportement du PDB
avec un plus grand nombre de réplicas est vérifié sur `App_GKE` (Groupe 9).*

#### Points de vigilance {#watch-out-for-7}

- Un disque persistant zonal épingle le pod à la zone du disque ; une mise à niveau de nœud dans cette zone est la seule
  perturbation volontaire que vous observerez.

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui décident du moment où un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur les métriques.

**Vous allez :** définir les temporisations des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Utilise /api/health (point de terminaison de vivacité dédié de Beszel). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Beszel expose /api/health. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Beszel expose /api/health une fois qu'il est pleinement prêt à traiter des requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise GET /api/health (point de terminaison de santé public et non authentifié de Beszel renvoyant 200). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la
configuration de Beszel. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce
module (ils sont transmis, mais le socle lit les sondes de la configuration de l'application).
`liveness_probe` pilote la sonde de vivacité *et* la sonde de disponibilité (readiness) du kubelet et, comme le socle
la met en miroir dans le `HealthCheckPolicy` de la Gateway, la vérification de santé du répartiteur de charge également — ce qui
nécessite un code 200 littéral. Toutes deux utilisent par défaut le point de terminaison de santé public et non authentifié `/api/health` de Beszel.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 6
  period_seconds        = 20              # visible change
  failure_threshold     = 4
}
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 18              # up to ~3 minutes for a slow start
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"
  check_interval = "60s"                  # note the field name: check_interval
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

**Update**. Le modèle de pod change (l'unique pod est remplacé), le `HealthCheckPolicy` est mis à jour, et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# 20  /api/health  18
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` (par exemple `path = "/"`) et appliquez : les sondes du pod et le
  `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la sonde de la même manière que le kubelet, depuis l'intérieur de l'espace de noms :
  `POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:8090/api/health"` → `200`.

#### Points de vigilance {#watch-out-for-8}

- Ne pointez `liveness_probe` que vers un chemin qui renvoie un code 200 littéral. Une redirection ou un 204 maintient le kubelet
  heureux pendant que la Gateway renvoie des 503.
- Un test de disponibilité sur un hub que vous n'ouvrez que rarement reste utile : Beszel est censé
  vous avertir en cas de panne.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la Gateway constitue le véritable signal.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (Beszel n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler via son URL injectée.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Beszel ne requiert aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Liste de CronJobs à déployer aux côtés de Beszel (par exemple, pour des instantanés de collecte ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Beszel (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # Beszel has no default job, so nothing needs restating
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

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, ainsi qu'un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
podenv | grep NGINX_URL                                                  # NGINX_URL=http://<SERVICE>-nginx:80
incluster -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200 (from a throwaway pod)
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- La configuration de Beszel reconstruit chaque job à partir d'une liste fixe de champs (name, image, command, args, env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`) ; toute autre clé ajoutée est ignorée. Un job sans `image` obtient l'image Beszel — attribuez à chaque job sa propre image.
- Les jobs d'init s'exécutent en même temps que le hub ; sur GKE, ils ne retiennent pas le StatefulSet.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods auxiliaires comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer l'autorisation binaire pour cette application, observer son fonctionnement (ce qu'elle fait et ne fait pas), et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer l'autorisation binaire et consulter le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour l'autorisation binaire ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. L'autorisation binaire ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour l'autorisation binaire. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestor de la politique, y compris lors des retours arrière. `Services_GCP` dispose de son propre attestor, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique d'autorisation binaire est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé lors du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS mutualisé où l'application écrit, prouver que les fichiers survivre à un remplacement de réplica, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** monter le partage sur un chemin secondaire · y écrire un fichier depuis un pod auxiliaire, redémarrer Beszel, le relire · comprendre pourquoi `/beszel_data` ne doit pas être déplacé ici.
**Durée :** 20 min · **Coût :** nul (serveur NFS mutualisé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Beszel n'utilise pas NFS : ses bases de données SQLite ont besoin du disque par pod (Lab 7), et les écritures de Beszel sur un chemin NFS seraient soumises au verrouillage du système de fichiers réseau. Ce lab montre le mécanisme sur un chemin secondaire.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # NOT /beszel_data — that is the PVC's path
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod reçoit le volume NFS et le pod unique est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /beszel_data  data
# /srv/shared   lab-nfs-vol
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.volumes[?(@.nfs)]}{.nfs.server}{":"}{.nfs.path}{"\n"}{end}'
# <nfs-ip>:/share/<SERVICE>
```

Prouvez la persistance grâce à un pod auxiliaire qui monte le même partage :

```bash
NFS_SRV=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[?(@.nfs)].nfs.server}')
NFS_PATH=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[?(@.nfs)].nfs.path}')
cat <<EOF | kubectl apply -n "$NS" -f -
apiVersion: v1
kind: Pod
metadata: { name: lab-nfs-writer }
spec:
  restartPolicy: Never
  containers:
  - name: w
    image: busybox:1.36
    command: ["sh", "-c", "echo lab13-marker > /mnt/marker.txt; cat /mnt/marker.txt"]
    volumeMounts: [{ name: share, mountPath: /mnt }]
  volumes:
  - name: share
    nfs: { server: "$NFS_SRV", path: "$NFS_PATH" }
EOF
kubectl wait --for=jsonpath='{.status.phase}'=Succeeded pod/lab-nfs-writer -n "$NS" --timeout=180s
kubectl logs lab-nfs-writer -n "$NS"                       # lab13-marker
kubectl delete pod "$SERVICE-0" -n "$NS"; kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl delete pod lab-nfs-writer -n "$NS"
```

Relancez l'écriture avec `cat /mnt/marker.txt` uniquement pour relire le fichier après le remplacement du pod Beszel. C'est la méthode utilisée par l'enregistrement du 15-09-2026 pour inspecter le partage de la variante Cloud Run.

#### Pour aller plus loin {#explore-further-10}

- Avec la segmentation réseau activée (Lab 6), la NetworkPolicy gagne une règle de trafic sortant (egress) vers le serveur NFS sur le port 2049.

#### Points de vigilance {#watch-out-for-11}

- **Ne montez pas NFS sur `/beszel_data`.** Le plan le refuse tant que le PVC est actif (un chemin, un volume) ; avec le PVC désactivé, la base SQLite de Beszel tournerait sur un système de fichiers réseau dont le verrouillage conditionne son fonctionnement.
- `job_active_deadline_seconds` (un champ masqué) est déclaré sur ce module mais n'est pas transmis ; les échéances des jobs restent celles par défaut du socle.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage en bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Beszel. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage Beszel est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprimer automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement sur socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé en mode intégré (inline). Dans un déploiement sur socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
  # mount_options REPLACES the defaults, so restate them. gid = the pod's fsGroup
  # (3000 by default) makes the mount group-writable for the Beszel process.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "gid=3000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et potentiellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /srv/gcs
```

Beszel n'écrit jamais dans `/srv/gcs`, prouvez donc que le montage transporte des données dans l'autre sens : téléchargez un fichier et confirmez que le bucket et le pod s'accordent sur le montage, puis lisez-le depuis un pod auxiliaire si vous avez besoin de voir le contenu.

```bash
echo hello-gcs | gcloud storage cp - "gs://gcs-$SERVICE-assets/probe.txt"
gcloud storage ls -l "gs://gcs-$SERVICE-assets/"                                         # probe.txt
```

#### Pour aller plus loin {#explore-further-11}

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les processus non root ; l'option `gid` ci-dessus (ou un `uid` correspondant au processus) est ce qui rend un montage inscriptible. Si vous avez besoin de `uid=`, lisez l'ID utilisateur propre à Beszel avec `kubectl exec -n "$NS" "$SERVICE-0" -- id`.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan). Ne montez jamais un bucket sur `/beszel_data` : SQLite sur GCS Fuse est le problème qui a motivé la correction de la variante Cloud Run.
- Le bucket `gcs-$SERVICE-storage` ajouté par la configuration de Beszel est créé mais n'est pas monté sur GKE tant que le PVC est actif.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que les paramètres Redis de ce formulaire ne produisent aucun effet, car le module désactive Redis pour Beszel.

**Vous allez :** configurer les champs Redis et confirmer qu'aucune variable `REDIS_*` n'apparaît.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Beszel n'utilise pas Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Beszel. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Le module transmet `enable_redis = false` au socle sous forme de valeur
fixe (`Beszel_GKE/main.tf:292`) ; `enable_redis`, `redis_host` et `redis_port` sont des champs masqués
qu'il déclare mais ne transmet jamais. `redis_auth` est transmis, mais comme Redis est désactivé, rien ne le lit.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
redis_auth = "lab-redis-password"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour (Update)**. Rien ne change dans la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
podenv | grep -c REDIS          # 0
```

*Code uniquement : lu depuis `Beszel_GKE/main.tf` ; l'injection Redis elle-même est vérifiée sur `App_GKE`
(Groupe 15).*

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Beszel et constater que les paramètres de base de données sont acceptés mais sans effet.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, d'utilisateur ou de proxy · identifier les champs de ce groupe qui restent sans effet sur Beszel.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Beszel ne possède pas de base de données SQL. Transmis au socle pour compatibilité. (par ex. 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Terraform régénère le mot de passe et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, ce qui empêche tout retour arrière. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Beszel ne possède pas de base de données SQL. (par ex. false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Beszel ne possède pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatique du mot de passe de la base de données. Non applicable — Beszel ne possède pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Beszel ne possède pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Beszel ne possède pas de base de données SQL. |
| `db_name` | `"beszeldb"` | Oui | Non référencé — Beszel ne possède pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"beszeluser"` | Oui | Non référencé — Beszel ne possède pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Beszel stocke tout dans SQLite sur son propre disque ; la configuration
de Beszel définit `database_type = "NONE"`. Le socle recherche par conséquent une instance Cloud SQL
sans moteur, n'en trouve aucune et ne crée ni base de données, ni utilisateur, ni secret de mot de passe, ni sidecar proxy,
ni job de base de données. Aucun champ de ce groupe n'a d'élément sur lequel agir : `db_name` et `db_user` ne sont
pas transmis du tout au socle, et les autres sont transmis mais ne sont lus que lorsqu'une base de données existe.

Contrairement aux modules qui transmettent `database_type` au socle, celui-ci ne le fait pas, de sorte que les vérifications du socle au moment du plan (qui s'assurent qu'un moteur de base de données est configuré) ne se déclenchent pas : activer
`enable_auto_password_rotation` ou `enable_custom_sql_scripts` est **accepté** et ne
crée rien. `enable_backup_import` est également accepté, mais il n'est pas vide : il ajoute l'étape de restauration du
Lab 17 au pod.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour (Update)**. L'apply réussit et rien n'est créé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Homepage_GKE` (exécuté le 18/11/2026 à titre d'exemple)*, qui appelle le même code du Socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # beszel only, no cloud-sql-proxy
podenv | grep -E "^DB_(HOST|PORT|PASSWORD)="                                                 # DB_HOST= (empty), DB_PORT=0, no DB_PASSWORD
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"   # none
```

Le résultat concernant l'absence de rotation est lu dans le code (`App_Common/modules/app_secrets/rotation.tf:59`,
qui nécessite également une base de données) — *code uniquement*.

#### Points de vigilance {#watch-out-for-13}

- Un apply vert signifie ici que rien n'a été fait, et non que la rotation est active.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque `/beszel_data` de Beszel sans base de données, et comment restaurer une sauvegarde.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation des archives · effectuer une sauvegarde · créer un instantané du disque `/beszel_data`.
**Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatiques (par ex. '0 2 * * *' pour tous les jours à 2h du matin). Laisser vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex. 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex. false) |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (par ex. 'tar') |
| `backup_uri` | `""` | **No** | Non utilisé. L'importation lit `backup_file`, un nom de fichier situé dans le bucket de sauvegardes. |

**Ce qui s'applique ici.** Beszel ne possède pas de base de données Cloud SQL, le socle ne crée donc pas de CronJob `db-export`.
Un site qui conserve ses données sur son propre disque bénéficie à la place du CronJob `$SERVICE-files-export`,
exécuté sur `backup_schedule`. Chaque exécution prend un instantané du disque `data-$SERVICE-0` pendant que
Beszel tourne, crée un disque temporaire à partir de celui-ci, permet au job `$SERVICE-files-archive` de lire ce disque
en lecture seule, puis supprime les trois éléments. L'application en cours d'exécution n'est pas touchée. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à
ce moment-là (`nfs_files/`) ainsi qu'une copie vérifiée de chaque base de données SQLite (`sqlite_copies/`).
Le bucket `gcs-$SERVICE-storage` est copié vers `files/` dans le bucket de sauvegardes.
`backup_retention_days` détermine la durée pendant laquelle le job conserve ses archives : une fois qu'une nouvelle archive est terminée, il
supprime celles qui sont plus anciennes que ce nombre de jours, tout en conservant toujours les trois plus récentes. Il ne s'agit pas d'une règle de
cycle de vie du bucket. `enable_backup_import` permet de restaurer une telle archive dans un **nouveau** site (voir la section
*Restore* ci-dessous) ; `backup_source` doit rester `"gcs"`, `backup_file` nomme l'archive, et
`backup_format` n'est pas lu par cette restauration. `backup_uri` est déclaré dans le formulaire de ce module mais n'est jamais transmis au
socle.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour (Update)**. Seul le paramètre de rétention du job de sauvegarde est modifié ; la charge de travail n'est pas touchée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Lu à partir du code du socle (`App_GKE/files_backup.tf` et ses scripts) ; non exécuté sur Beszel. Le
guide du socle le décrit en détail : [App_GKE](../modules/App_GKE.md), Groupe 17.*

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now (not while a scheduled run is in progress) and find the archive
kubectl create job lab-files-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-files-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"                            # backup-<time>.tar.gz
```

La nouvelle rétention apparaît lors d'une exécution ultérieure : dès qu'une nouvelle archive est terminée, les archives de plus de 21
jours sont supprimées et les trois plus récentes sont conservées.

La **restauration (Restore)** s'effectue dans un **nouveau** site, jamais dans celui-ci. Déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`, s'il y en a un) dans son
bucket de sauvegardes, puis mettez-le à jour avec `deploy_application = true`, `enable_backup_import = true` et
`backup_file = "backups/backup-<time>.tar.gz"`. Le pod bénéficie d'une première étape, `files-import`, qui
s'exécute avant le démarrage de Beszel : elle décompresse l'archive sur le nouveau disque, met en place les copies
vérifiées de la base de données et recopie les buckets. Elle ne décompresse jamais par-dessus des fichiers existants et n'effectue son travail qu'une seule fois.
Uniquement depuis le bucket de sauvegardes, et non depuis Google Drive. **Ne définissez pas `enable_backup_import = true` sur
ce site en cours d'exécution :** son disque contient déjà des fichiers, l'étape se solderait donc par une erreur et le pod
ne démarrerait pas.

**Une copie qui survit au déploiement.** Les sauvegardes planifiées sont supprimées avec le déploiement ; un
instantané du disque qui héberge `/beszel_data` — regroupant utilisateurs, systèmes, métriques et règles d'alerte —
ne l'est pas :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "beszel-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

Un instantané d'une base de données SQLite en cours d'exécution est cohérent au regard des incidents (crash-consistent) ; pour obtenir une copie propre, réduisez d'abord le StatefulSet à 0, puis remontez-le à 1 ensuite (`kubectl scale "$WL" -n "$NS" --replicas=0`,
puis `--replicas=1`). *Code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les sauvegardes planifiées avec lui. Copiez
  une archive ailleurs pour tout ce que vous devez impérativement conserver.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter dans Beszel.

**Vous allez :** comprendre pourquoi la fonctionnalité n'a aucune cible sur laquelle agir.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucune.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Beszel (pas de base de données SQL). (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Beszel. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Beszel. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à Beszel. (par ex., false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Beszel n'en a pas — ses fichiers SQLite se trouvent sur le disque du pod. Avec `enable_custom_sql_scripts = true`, le plan requiert toujours un `custom_sql_scripts_bucket` non vide, mais comme aucune instance Cloud SQL n'est trouvée, le job de scripts n'est jamais créé et l'apply indique un succès.

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Laissez `enable_custom_sql_scripts = false`.

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS"            # no …-custom-sql-scripts
```

*Code uniquement : le job est conditionné à l'existence d'une instance Cloud SQL (`App_GKE/jobs.tf`).*

#### Rétablir {#revert-16}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Servir l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et naviguer vers `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise lorsque enable_nfs est true. (par ex., ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. (par ex., false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (par ex., ['beszel.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est true. (par ex., 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (attention : `enable_custom_domain` n'est pas update-safe). Attendez-vous à une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'objet régional `$SERVICE-lb-ip` est **libéré** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config, on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"   # 200
podenv | grep GKE_SERVICE_URL                                            # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-12}

- **Confirmer qu'il n'y a pas de deuxième porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods concernant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Une fois la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/api/health" }` (Lab 10) : le test sonde désormais `https://<a-b-c-d>.nip.io/api/health`.
- Beszel ne génère aucun lien à partir de l'URL injectée, une nouvelle adresse ne nécessite donc aucun redémarrage ; les agents ne connectent rien au hub (le hub se connecte vers l'extérieur), de sorte que le déplacement de l'adresse du hub ne les affecte pas.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise, NFS est toujours monté).

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Supprimez tout enregistrement DNS que vous avez créé. (Si vous aviez désactivé la Gateway, la réactiver crée une nouvelle IP globale et un nouvel hôte `nip.io` — réexécutez la tâche 1, étape 4.)

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (`enable_custom_domain = true` du Lab 19 ou `enable_cloud_armor = true` du Lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Requiert que enable_custom_domain ou enable_cdn soit à true. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services (API et services) → OAuth consent screen (Écran de consentement OAuth)** : configurez-le (tapez *Internal* (Interne) si votre projet est dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services (API et services) → Credentials (Identifiants) → Create credentials (Créer des identifiants) → OAuth client ID (ID client OAuth)**, tapez **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion de Beszel (IAP se place devant la connexion de Beszel ; il ne la remplace pas). Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-16}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé sous la forme `ClusterIP`, il n'y a donc pas de deuxième adresse (voir Lab 19 *Explore further*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/api/health` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la passerelle · observer les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend GKE Ingress. Nécessite que enable_custom_domain soit à true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et attache toujours son propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` n'est pas update-safe). Si la passerelle n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours attachée.
- Armor protège uniquement la passerelle. Une IP L4 externe restante sur le Service (lab 19 *Explore further*) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. La passerelle reste, car le paramètre par défaut `enable_custom_domain = true` de ce module la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le propre rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'agent de déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur true, les violations VPC-SC sont journalisées mais pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la politique Access Context Manager VPC-SC. |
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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl delete pod "$SERVICE-0" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Audit Logs** (IAM et administration > Journaux d'audit), consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violations avant de configurer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement (`latest` reste sur `0.21.2` ; définissez un tag) ; une nouvelle image est compilée et le pod StatefulSet unique est remplacé, prévoyez donc une courte interruption.

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image rediffusée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # only the jobs you added (Lab 11); Beszel has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Il n'y a pas de base de données à inspecter.** L'état de Beszel correspond aux fichiers SQLite situés sur `data-$SERVICE-0` ;
   la sauvegarde planifiée les archive, et vous pouvez ajouter des instantanés de disques (lab 17).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Beszel (PocketBase) output
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="beszel"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et consultez **Alerting → Policies** (utilisation processeur et mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue du balanceur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** indique le taux de requêtes, la latence et l'état de santé des backends, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes du balanceur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques pérennes et modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a aucune charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son statut en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt est refusé, la lecture du statut échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* ainsi que la commande `gcloud … --impersonate-service-account` exacte pour reproduire le problème. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` indique une **interruption par la sonde (probe kill)** et non un dépassement de mémoire (qui indique `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (tâche 2, étape 3).
- **Le job d'initialisation a échoué ou ne s'est pas exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement de nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez) ou `FailedScaleUp` (quota processeur du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur disque SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé sur le pod — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte pas d'informations utiles ; fiez-vous à la réponse HTTP passant par le balanceur de charge.
- **Un paramètre a été « applied » mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objets mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bug du provider. Relancez **Update** à l'identique ; lors des tests, la deuxième tentative est arrivée à terme dans les deux cas.
- **L'Échec du build ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute sous l'identité du compte de service (SA) Kubernetes associé via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit octroyer à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (RAD « oublie » ainsi le déploiement). Cette action supprime tout ce qui a été créé par le module : la charge de travail et l'espace de noms Kubernetes,
la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les Jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor
ainsi que les objets de surveillance. Les ressources gérées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent les labs fonctionnels — supprimez ces éléments vous-même :**

| Laissé par | Élément | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétracté le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 12 | Trousse de clés (keyring) KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Snapshots de disques `beszel-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, vérifiez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes avant d'être libérée après la suppression de son balanceur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Beszel pour les tâches 3 à 6 {#beszel-specific-notes-for-tasks-36}

- **Les systèmes apparaissent comme inactifs après une modification.** Si vous avez activé la segmentation réseau (Lab 6), le hub
  ne peut plus joindre les agents sur leur propre port. Désactivez-la ou exposez les agents sur le port 443.
- **Le hub est vide après une mise à jour.** Vérifiez que le pod monte toujours `data-$SERVICE-0` sur
  `/beszel_data` (Lab 7). Une modification de `stateful_pvc_mount_path` ou `stateful_pvc_enabled = false`
  démarre un nouveau hub, où seul le mot de passe généré par Secret Manager fonctionne ; l'ancien disque est toujours présent et peut être remonté en effectuant un retour arrière (rollback).
- **Mise à niveau de Beszel.** `application_version = "latest"` est épinglé à `0.21.2` ; définissez un tag pour
  effectuer la mise à niveau, et commencez par faire un snapshot du disque (Lab 17).
- **Suppression (Tear-down).** La suppression du déploiement supprime le StatefulSet ; recherchez un éventuel
  PVC `data-$SERVICE-0` résiduel et son disque (`gcloud compute disks list --filter="name~pvc"`), ainsi que tous les
  snapshots que vous avez pris.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (ex. : « Beszel GKE : Déployer le hub de surveillance de serveur Beszel sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifiez les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (ex. : ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms de variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifiez les services du module. |
| `credit_cost` | `75` | **Non** | Spécifiez le coût du module. (ex. : 50) |
| `require_credit_purchases` | `false` | **Non** | Définissez sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définissez sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque cette valeur est définie sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour permettre un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les requêtes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (ex. : "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter lors de l'appel aux API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement l'URI d'une image existante, ou 'custom' pour compiler l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8090` | Oui | Port TCP sur lequel le conteneur Beszel écoute. Pour Beszel, il s'agit toujours de 8090 (défini via Beszel_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | `null` | Oui | Limites de CPU/mémoire pour le conteneur Beszel. Lorsqu'elles sont définies, elles remplacent cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Vide par défaut, afin que cpu_limit et memory_limit s'appliquent. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build (Build Config). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Beszel n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (ex. : '4Gi'). Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (ex. : '8Gi'). Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Beszel n'a pas de base de données SQL ; le type de base de données (database_type) est fixé à NONE par Beszel_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Beszel n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Beszel n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"beszeldb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — Beszel n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) dérivent le nom réel de la base de données du NOM DU SERVICE uniquement (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"beszeluser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Beszel n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) dérivent l'utilisateur réel du NOM DU SERVICE uniquement (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — Beszel n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Beszel n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes. Non référencé — définir cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — définir cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.tar"` | Oui | Chemin de l'archive dans le bucket de sauvegardes pour une restauration (`backups/backup-<time>.tar.gz`). Lu lorsque `enable_backup_import = true` : `main.tf` la transmet au socle (Lab 17). |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai maximal externe du build. Définissez cette valeur au moins à la durée d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le Service que ce module générait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle du cluster intégré `/28`. Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant que tout travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, de sorte que la valeur par défaut d'App_GKE s'applique — le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs sans modifier les noms de ressources, constater que `description` ne joint rien et comprendre quels champs d'identité sont immuables |
| Lab 4 — Exécution et mise à l'échelle | Dimensionner le pod Beszel, comprendre pourquoi il doit rester exactement à un réplica et observer le remplacement du pod suite à une modification de `memory_limit` |
| Lab 5 — Variables d'environnement et secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence de secrets vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Ajuster les délais d'arrêt et de déploiement, verrouiller l'espace de noms avec une NetworkPolicy, et comprendre pourquoi cette règle isole le hub de ses agents |
| Lab 7 — StatefulSet / PVC | Consulter le StatefulSet et le disque `/beszel_data` déjà configurés dans le socle, et prouver que le même disque est remonté après le remplacement d'un pod |
| Lab 8 — Quota de ressources | Activer le ResourceQuota de l'espace de noms et constater que ses limites proviennent des valeurs par défaut du socle, car ce module ne transmet pas ses champs de quota |
| Lab 9 — Fiabilité | Comprendre pourquoi un Beszel à réplica unique ne dispose d'aucune PodDisruptionBudget et pourquoi les paramètres de répartition de ce formulaire n'ont aucun effet |
| Lab 10 — Observabilité | Ajuster les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), puis ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application joint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Monter le partage NFS mutualisé sur un chemin secondaire, prouver qu'un fichier qui s'y trouve survit à un redémarrage et comprendre pourquoi la base SQLite de Beszel doit rester sur son propre disque |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, prouver qu'une écriture atteint le bucket et le chiffrer avec une CMEK |
| Lab 15 — Cache Redis | Constater que les champs Redis de ce formulaire n'ont aucun effet : le module désactive Redis pour Beszel |
| Lab 16 — Backend de base de données | Comprendre la configuration « sans base de données » de Beszel et constater que les paramètres de base de données sont acceptés mais sans effet |
| Lab 17 — Sauvegarde et maintenance | Consulter la sauvegarde planifiée du disque `/beszel_data`, définir la durée de conservation des archives et effectuer vous-même un instantané de disque |
| Lab 18 — Scripts SQL personnalisés | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter dans Beszel |
| Lab 19 — Accès et mise en réseau | Consulter l'équilibreur de charge Gateway API par lequel Beszel est publié par défaut, son certificat `nip.io` et sa sonde de santé, puis ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application grâce à IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et applique une limitation de débit, et observer ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
