---
title: "Netdata sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Netdata sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Netdata_GKE.md @ ce7fdd13 sha256:3aaa7cea39c7 -->

# Netdata sur GKE Autopilot — Guide de lab {#netdata-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Netdata_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 60 minutes, dont une grande partie passée à attendre le build d'image, le premier déploiement et le certificat Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Netdata est un agent de surveillance en temps réel : il collecte des métriques à la fréquence d'une par seconde sur la machine qui l'exécute et les sert via un tableau de bord intégré et une API REST. Le module **Netdata sur GKE Autopilot** crée une image à l'aide de Cloud Build `FROM netdata/netdata` (`application_version = "latest"` est associé à l'élément épinglé `v2.13.1`) et l'exécute sous forme de **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, publié via une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Le port publié du conteneur est le 19999.

Le tableau de bord de Netdata ne dispose pas de son propre système d'authentification, l'image embarque donc également un binaire **Caddy** statique. Avec `enable_admin_password = true` (la valeur par défaut), Caddy écoute sur le port 19999 et exige une authentification HTTP de base — utilisateur `admin`, un mot de passe généré de 32 caractères stocké dans Secret Manager — pour tous les chemins d'accès à l'exception de `/api/v1/info`, que les sondes et la vérification de santé de la Gateway appellent. Netdata lui-même n'écoute que sur `127.0.0.1:19998` derrière Caddy.

Netdata conserve deux répertoires, et le module les traite différemment :

- **`/var/cache/netdata`** contient la base de données de métriques (fichiers dbengine et métadonnées SQLite). Sur GKE, un **disque persistant** de 20 Gio par pod y est monté (`stateful_pvc_mount_path`), ce qui permet à l'historique de survivre au remplacement des pods.
- **`/var/lib/netdata`** contient les fichiers d'identité et de registre (GUID de la machine, clé API) ainsi que les paramètres configurés dans la page Web. Sur GKE, le script de démarrage le maintient sur le même disque persistant, dans `/var/cache/netdata/var-lib-netdata`. Le lab 7 en montre l'effet.

Il n'y a pas de base de données Cloud SQL, pas de sidecar proxy, pas de job d'initialisation et pas de Redis. Gardez à l'esprit ce que Netdata mesure ici : le pod et le nœud Autopilot sur lequel il atterrit, et non vos autres charges de travail. Tout le reste — la mise en réseau, les jobs, la sécurité et la surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les collecteurs et les alertes de Netdata. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployer une base de référence avec les paramètres par défaut et la vérifier, notamment en vous connectant avec le mot de passe généré et en vérifiant où les métriques sont stockées. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière. Deux groupes (base de données, SQL personnalisé) n'ont aucune action à réaliser car il n'y a pas de base de données ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Netdata avec les valeurs par défaut, se connecter avec le mot de passe généré et identifier chaque ressource créée | 40–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les équipes et attribuer des libellés d'imputation des coûts à chaque ressource, puis observer le tableau de bord et les alertes générées | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs sans modifier les noms des ressources, et voir ce que contrôle `enable_admin_password` | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Netdata, comprendre pourquoi il reste exactement à un réplica, et voir quels paramètres d'exécution ne s'appliquent qu'à la création | 20 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs sensibles en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Ajuster les délais d'arrêt et de déploiement, et verrouiller l'espace de noms avec une NetworkPolicy | 25 min | Non | Le service mesh nécessite ASM (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et son disque `/var/cache/netdata`, et prouver que l'historique des métriques survit au remplacement d'un pod, contrairement à l'identité | 25 min | Non (disque de référence) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Activer le ResourceQuota de l'espace de noms et constater que ses limites proviennent des valeurs par défaut du socle, car ce module ne transmet pas ses champs de quota | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Netdata à réplica unique n'a pas de PodDisruptionBudget, et pourquoi les paramètres de répartition sur ce formulaire n'ont aucun effet | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/api/v1/info` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS distant sur un chemin secondaire et comprendre pourquoi le chemin de montage du disque est le paramètre le plus important de ce module | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, vérifier qu'une écriture atteint le bucket et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que les champs Redis de ce formulaire n'affectent rien : le module désactive Redis pour Netdata | 10 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Netdata et voir que les paramètres de base de données sont acceptés mais sans effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde planifiée des fichiers couvre ce site sans base de données, et comment protéger `/var/cache/netdata` à l'aide d'un instantané de votre choix | 15 min | Un instantané de disque (optionnel) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter dans Netdata | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter la Gateway par laquelle Netdata est publié par défaut, voir le plan refuser un tableau de bord public sans authentification, et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher une WAF Cloud Armor qui bloque les attaques SQLi/XSS et applique la limitation de débit, et observer ce que font (ou ne font pas) les options `enable_cdn` | 35 min | Oui (règle Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Netdata depuis la plateforme RAD, vous connecter avec le mot de passe généré par le module et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Montrer que la base de données de métriques de Netdata réside sur un disque de bloc par réplica qui survit au remplacement d'un réplica, et expliquer ce qui n'est pas persisté.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail, le job, le bucket ou la politique déployés.
- Reconnaître les paramètres affichés par ce module mais non utilisés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `SSD_TOTAL_GB` pour un disque de 20 Gio (ou définir `stateful_pvc_storage_class = "rad-hdd-rwo"` pour utiliser un disque dur HDD).
- **gcloud CLI** et **kubectl** installés, ainsi que la `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous venez avec votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque réglage des labs de fonctionnalités ci-dessous — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="netdata"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Netdata runs as a StatefulSet (the PVC is on by default)
export POD="$SERVICE-0"                    # its single pod
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers used below:
# podenv    - the environment of the Netdata container
podenv() { kubectl exec -n "$NS" "$POD" -c "$APP" -- env; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`. Certaines commandes de socle ci-dessous font référence à `LB_IP` ; la Tâche 1 l'affecte à l'adresse de la Gateway.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ signalé comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une opération écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (ils sont signalés dans la section *Attention* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer le socle [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Netdata (limites de 1 vCPU / 1 Gio) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un disque `standard-rwo` de 20 Gio sur `/var/cache/netdata` et un port de pod `fsGroup` 3000 ; le proxy de connexion activé, avec son mot de passe dans Secret Manager ; aucune base de données, pas de proxy Cloud SQL, pas de NFS ni de Redis ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi que les buckets `gcs-<service>-storage` (créés par la configuration Netdata mais **non** montés tant que le disque est présent) et `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Netdata (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image avec Cloud Build (`FROM netdata/netdata:v2.13.1` plus Caddy), crée l'espace de noms, les buckets et le secret du mot de passe administrateur, puis le StatefulSet (dont le PVC est créé en même temps) et la Gateway. Netdata crée ses bases de données lui-même au premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un deuxième apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prérequis** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à voir un StatefulSet `$SERVICE` avec un pod `$POD` (`1/1` — pas de sidecar), un PVC `data-$SERVICE-0` de 20Go, aucun PodDisruptionBudget (un seul réplica), aucun job, le CronJob `$SERVICE-files-export` (Lab 17) et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Netdata est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisé comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant du tenant utilisé pour le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Le chemin de la sonde est public ; tout le reste nécessite la connexion.** `/api/v1/info` est le chemin des sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) ainsi que du test de disponibilité de la Gateway, qui nécessite un littéral `200` ; Caddy le transmet sans connexion.

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                # 401 — login required
   ```

   Ces deux résultats sont vérifiés sur la variante Cloud Run, qui compile la même image ; sur GKE, ils constituent le premier contrôle de ce chemin.

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80` (le Service écoute sur le port 80 et transfère vers le port 19999), puis utilisez `http://localhost:8080` à la place de `$URL`.

2. **Première connexion.** Lisez le mot de passe généré depuis Secret Manager :

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~netdata-admin-password" --format="value(name)" --limit=1)
   PASS=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -u "admin:$PASS" "${URL}/"   # 200
   ```

   Ouvrez ensuite `$URL` dans un navigateur et connectez-vous en tant qu'**`admin`** avec ce mot de passe. Il n'y a rien à modifier dans Netdata : Caddy vérifie le mot de passe par rapport à la valeur injectée à **chaque** requête, de sorte que le secret *est* l'identifiant tant que le déploiement existe. Sur GKE, la valeur atteint le pod par le biais d'un Secret Kubernetes natif que le socle crée à partir de celle-ci, et non par la synchronisation de Secret Manager.

3. **Vérifiez ce qui a été attribué au conteneur et où résident les métriques :**

   ```bash
   kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c \
     'df -h /var/cache/netdata /var/lib/netdata; ls /var/cache/netdata; printenv NETDATA_LISTENER_PORT'
   kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].env[?(@.name=="NETDATA_ADMIN_PASSWORD")]}{.valueFrom.secretKeyRef.name}{"\n"}{end}'
   kubectl logs -n "$NS" "$POD" -c "$APP" | grep rad-auth
   ```

   Attendu : `/var/cache/netdata` est un périphérique de bloc (le disque persistant) contenant les répertoires de dbengine et `netdata-meta.db` ; `/var/lib/netdata` est un lien vers ce même disque (`/var/cache/netdata/var-lib-netdata`), de sorte que l'identité de la machine persiste également ; `NETDATA_LISTENER_PORT` est `19999` dans l'environnement du pod (le point d'entrée le modifie en 19998 uniquement pour le processus Netdata qu'il lance derrière Caddy) ; le mot de passe est un `secretKeyRef` ; et le journal comporte `[rad-auth] dashboard requires a login (user admin) on :19999; Netdata on
   127.0.0.1:19998`. *Code dérivé de `Netdata_Common/scripts/rad-auth-entrypoint.sh` et du correctif précédent ; non mesuré sur GKE.*

4. **Voyez ce que le socle a provisionné :**

   ```bash
   kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}{"  "}{.spec.storageClassName}{"  "}{.status.capacity.storage}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Notez le nom du volume : le Lab 7 l'utilise pour montrer que le même disque est récupéré.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des étiquettes (labels) d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms (namespace), un Deployment et un compartiment **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Adresses e-mail des utilisateurs auxquels l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications doit être accordé (par ex. ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Yes | Étiquettes fusionnées dans les étiquettes de chaque ressource (aux côtés des propres étiquettes `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les étiquettes soient **mises à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service (service account) et les compartiments. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/v1/info" >/dev/null; done`) pour voir les panneaux de requêtes et de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les étiquettes doivent avoir des clés et des valeurs en minuscules (règles des étiquettes GCP). Une étiquette invalide fait échouer l'apply sur la première ressource GCP qui la rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et voir où il apparaît · tracer `description` jusqu'à son point d'arrêt · voir à quoi correspond `application_version` sur ce module.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"netdata"` | **No** | Nom d'application utilisé dans le nommage des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex. "netdata") |
| `application_version` | `"latest"` | Yes | Tag de version de l'image Docker Netdata. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex. 'latest', 'v1.9.0') |
| `enable_admin_password` | `true` | **No** | Exiger une connexion sur le tableau de bord (vrai par défaut). Un mot de passe aléatoire est généré dans Secret Manager (secret-&lt;prefix>-&lt;app>-admin-password) et appliqué par un proxy d'authentification basique (basic-auth) intégré à l'image : utilisateur admin, tous les chemins sauf la sonde /api/v1/info. Netdata n'ayant pas de système de connexion propre, désactiver cette option laisse le tableau de bord ouvert à quiconque peut l'atteindre -- refusé au moment du plan sur un endpoint public sauf si enable_iap = true. |
| `description` | voir `variables.tf` | Yes | Brève description de l'objectif du déploiement Netdata. Remplit la description de la charge de travail GKE et la documentation de la plateforme. (par ex. 'Netdata Vector Database for AI applications') |
| `application_display_name` | `"Netdata Vector Database"` | Yes | Nom d'application lisible par l'homme à des fins d'affichage. (par ex. "Netdata Vector Database") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Netdata (lab)"                     # shows up in the dashboard title
description              = "Lab deployment"                     # this module's own description variable
```

`description` est la variable propre à ce module : la configuration partagée la transmet au socle en tant que description de l'application. Le paramètre `application_description` du socle (Annexe) n'est pas lu par ce wrapper. `enable_admin_password` est également une variable propre à ce module et n'est pas modifiée dans ce lab — lisez d'abord la section *Watch out for*.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucun changement de charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Netdata (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Le titre du tableau de bord est vérifié sur App_GKE (le groupe 3 relève du code du socle en dehors des deux variables de module décrites ci-dessus).

#### Pour aller plus loin {#explore-further-1}

- **Changement de version (version bump) :** définissez `application_version = "v2.13.1"` — un tag amont exact, avec le préfixe `v` de Netdata (`latest` est traduit en `v2.13.1` pour le build via l'argument de build `NETDATA_VERSION`, de sorte que cela compile la même version sous un tag honnête). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image recompilée sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une modification de version recompilera l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le socle (baseline) est un StatefulSet à un seul réplica, de sorte qu'un déploiement de version remplace `$POD` : l'ancien pod s'arrête avant que le nouveau ne démarre et le tableau de bord est brièvement indisponible. Les métriques restent sur le disque.
- **`enable_admin_password = false` supprime la connexion.** Le secret est supprimé, le point d'entrée consigne `[rad-auth] WARNING: NETDATA_ADMIN_PASSWORD is not set; the dashboard has no login` dans les journaux, et Netdata dessert le port 19999 directement. Le plan refuse cela tant que l'application est accessible via la Gateway ou un LoadBalancer public sans IAP (Lab 19). Réactiver cette option génère un **nouveau** mot de passe ; le module n'a aucun autre moyen de le faire pivoter.
- Les valeurs par défaut `application_display_name` et `description` ("Netdata Vector Database … for AI applications") et l'exemple `application_version` `'v1.9.0'` sont des textes hérités d'un autre module ; Netdata est un agent de surveillance.
- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; une modification crée un nouvel espace de noms et un nouveau disque vide.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Netdata Vector Database"     # the module default
application_version      = "latest"     # only if you bumped it; triggers another build
```

Restaurez `description` à sa valeur par défaut issue de `variables.tf` si vous l'avez modifiée.

---


### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et découvrir quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un second pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour les requêtes de CPU/mémoire qu'il demande (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsqu'il est sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les demandes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour Netdata, définissez au moins 1 pour éviter les démarrages à froid lors du chargement des index. Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Netdata sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'expiration (timeout) des requêtes en secondes (0-3600). Temps maximal qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Netdata n'utilise pas Cloud SQL — cela doit rester à false, sauf si vous exécutez un sidecar personnalisé aux côtés de Netdata. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur Netdata dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages (pulls) dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés (labels) personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag d'image Cloud SQL Auth Proxy. Non applicable — Netdata n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Netdata. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Netdata. Netdata charge les index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collectes. (par ex., '1Gi', '4Gi') |

**Pourquoi un seul réplica.** Chaque réplica StatefulSet obtient **sa propre** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …) et donc sa propre base de données de métriques. Un second pod constituerait un deuxième
Netdata indépendant doté de ses propres graphiques, et la Gateway enverrait chaque requête à l'un ou l'autre. Conservez
`min_instance_count = max_instance_count = 1`. Netdata est également un collecteur continu, il doit
donc toujours disposer d'un pod en cours d'exécution — sur GKE, c'est garanti par `min_instance_count = 1` (il n'y a pas de
passage à zéro / scale-to-zero).

**Quels champs de taille sont live.** `cpu_limit` et `memory_limit` sont les variables propres de ce module :
la configuration partagée les convertit en ressources du conteneur. Le paramètre
`container_resources` du socle (Foundation, voir l'annexe) est déclaré par ce wrapper mais **non transmis**, il ne modifie
donc rien. Une modification de la taille remplace le pod. Les
descriptions `memory_limit` et `min_instance_count` ("index vectoriels", "collectes", "chargement
des index") sont du texte hérité ; Netdata n'en possède aucun. Son image provient toutefois de Docker Hub
(`netdata/netdata`), la logique de `enable_image_mirroring` s'applique donc.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600            # LB backend timeout
memory_limit    = "2Gi"          # the pod is replaced with this size (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le timeout du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get pod "$POD" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (CPU `1` / `2Gi` ; Autopilot peut arrondir une
taille à l'une de ses valeurs autorisées) : le pod est remplacé par la nouvelle taille. *Lu à partir du code
(`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.*

#### Pour aller plus loin {#explore-further-2}

- Définissez `min_instance_count = 2` et `max_instance_count = 2` sur un déploiement jetable : un second
  pod `$SERVICE-1` démarre avec sa propre PVC vide `data-$SERVICE-1`, et la Gateway alterne
  entre deux instances Netdata distinctes. Rien dans le plan ne le refuse. *Code uniquement — ne faites pas
  cela sur un déploiement que vous utilisez.*
- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne
  le pod en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant de
  l'accepter. *Code uniquement sur Netdata.*

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` s'utilisent **uniquement à la création** sur une charge de travail en cours d'exécution : apply vert, pas de diff, aucun changement. `container_resources` ne modifie
  rien du tout ici.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous laissez les requêtes non définies, elles deviennent égales aux limites.
- `enable_cloudsql_volume` et `cloud_sql_proxy_version` n'ont aucune incidence : aucune instance
  Cloud SQL n'est jamais trouvée pour Netdata, aucun conteneur sidecar de proxy n'est donc ajouté, même si vous activez l'option.

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
memory_limit    = "1Gi"
```

---


### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets de Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton se transformer en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Netdata sous forme de paires clé-valeur. (par ex., &#123; NETDATA_LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/v1/info"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (roll). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été relancée sur ce module.

```bash
podenv | grep -E "^LAB_"

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/v1/info
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod à l'état `1/1 Running` constitue en soi une preuve ici : une variable `secretKeyRef` impossible à résoudre empêche le démarrage d'un pod. Netdata ne lit aucune de ces variables `LAB_*` ; elles illustrent le mécanisme de livraison. Vos `environment_variables` sont fusionnées **sous** celles du module lui-même, de sorte que `NETDATA_LISTENER_PORT` ne peut pas être modifié ici.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue toutes les **120 s** environ, de sorte qu'en 1 à 2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- `secret_rotation_period` ne fait tourner (rotate) rien du tout — il planifie uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** déterminer la manière dont la charge de travail est exposée au sein du cluster et son mode de déploiement, puis isoler l'espace de noms à l'aide d'une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** configurer le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et vérifier que Netdata reste accessible via la Gateway · observer ce que la règle bloque.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. Utilisez 'LoadBalancer' pour un accès externe au tableau de bord de surveillance Netdata, 'ClusterIP' pour un accès strictement interne, ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain à false, et désactivez enable_cdn et enable_cloud_armor. (ex. : 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Netdata) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes que Kubernetes attend après SIGTERM avant une terminaison forcée. Augmentez cette valeur pour permettre à Netdata de vider ses écritures en cours. Plage valide : 0 à 3600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Activer les NetworkPolicies Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel déployer. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. (ex. : 'netdata-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes que Terraform attend pour que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme détecte le cluster d'elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant d'en démarrer un nouveau). Laissez null pour inférer : Recreate pour les applications adossées à NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
termination_grace_period_seconds = 90     # give dbengine time to flush to disk on shutdown
deployment_timeout               = 1800
enable_network_segmentation      = true
```

`extra_service_ports` (un champ masqué) est déclaré sur ce module mais n'est jamais transmis au socle, il ne peut donc pas ajouter de port de Service ici. `deployment_strategy` s'applique uniquement aux Deployments ; Netdata est un StatefulSet.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Une NetworkPolicy est créée, et la modification du modèle de pod (délai de grâce) remplace le pod unique. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `Homepage_GKE` (exécuté de manière représentative le 18/11/2026)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# The policy did not cut off the Gateway path
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/v1/info"        # 200
```

La NetworkPolicy autorise l'équilibreur de charge et les plages de test de santé, le trafic client sur le port du conteneur (19999), le DNS, le trafic sortant TCP 443 vers n'importe quelle destination, l'espace de noms propre du pod et le serveur de métadonnées. Netdata ne dispose ni de base de données ni de Redis, aucune règle Cloud SQL ou Redis n'est donc générée.

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Netdata directement — la connexion doit expirer (délai dépassé) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/v1/info`.
- `session_affinity = "ClientIP"` est accepté, mais avec un seul pod, il n'y a rien à épingler.

#### Points de vigilance {#watch-out-for-4}

- **Le trafic sortant est limité au port 443 (ainsi qu'au DNS et au serveur de métadonnées).** La collecte propre à Netdata est locale et n'est pas affectée, et une connexion à Netdata Cloud utilise le port 443. Les notifications d'alerte configurées vers un serveur de messagerie ou un webhook sur un autre port seraient bloquées.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/var/cache/netdata` déjà présents dans la configuration de référence, et prouver que l'historique des métriques survit à un remplacement de pod tandis que l'identité ne le fait pas.

**Vous allez :** consulter le StatefulSet, le PVC et les points de montage associés · ajouter un Service sans tête (headless) · supprimer le pod et confirmer que le remplacement monte le même volume · voir quels changements vous coûteraient vos données.
**Durée :** 25 min · **Coût :** aucun au-delà du disque de référence · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Active une réclamation de volume persistant (PVC) de type stockage par blocs par pod pour le StatefulSet. Activé par défaut pour Netdata : sa base de données de métriques sous /var/cache/netdata, ainsi que son identité et ses paramètres conservés à ses côtés, nécessitent de véritables sémantiques de système de fichiers pour périphérique de blocs (GCS FUSE corrompt les fichiers SQLite/dbengine). Lorsqu'il est défini sur true sans workload_type explicite, se résout automatiquement en 'StatefulSet'. (ex. : true) |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir l'ensemble des collectes Netdata ainsi que la marge nécessaire. (ex. : '20Gi', '50Gi') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête pour le StatefulSet afin d'activer des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages Netdata sûrs. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Netdata s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du chart Helm Netdata) garantit que le PVC dispose des droits d'écriture pour le groupe. Définissez sur 0 pour laisser fsGroup non défini. (ex. : 3000) |

**Ceux-ci constituent la configuration de référence.** `stateful_pvc_enabled = true` avec `workload_type = null` se résout en un StatefulSet. Le chemin de montage du disque est défini dans le Groupe 13 (`stateful_pvc_mount_path`, valeur par défaut `/var/cache/netdata` ; voir le Lab 13). Deux descriptions ci-dessus sont héritées ou obsolètes : `stateful_pvc_mount_path` ne mentionne que les métriques, alors que le script de démarrage conserve également `/var/lib/netdata` (identité, paramètres) sur le même disque ; et l'affirmation de `stateful_fs_group` concernant l'UID/GID de l'image et un chart Helm ne constitue pas une propriété mesurée de cette image.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à modifier pour l'exercice principal. Vous pouvez éventuellement ajouter :

```hcl
stateful_headless_service = true    # a stable DNS name per pod
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update** uniquement si vous avez configuré le Service sans tête (environ 3 minutes) ; sinon, passez directement à Verify.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'grep -E " /var/(cache|lib)/netdata " /proc/mounts; du -sh /var/cache/netdata'
kubectl get pod "$POD" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: note the volume and the machine identity, replace the pod, compare
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}{"\n"}'
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'cat /var/lib/netdata/registry/netdata.public.unique.id 2>/dev/null || ls /var/lib/netdata'
kubectl delete pod "$POD" -n "$NS"
kubectl wait --for=condition=Ready pod/"$POD" -n "$NS" --timeout=300s
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}{"\n"}'
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'cat /var/lib/netdata/registry/netdata.public.unique.id 2>/dev/null || ls /var/lib/netdata'
```

Résultat attendu : seul `/var/cache/netdata` apparaît dans `/proc/mounts` (un périphérique de blocs `ext4`), avec le même nom de volume avant et après. Connectez-vous au tableau de bord (Tâche 2) : les graphiques remontent au-delà du remplacement du pod, car dbengine a conservé ses fichiers sur le disque. L'identité lue depuis `/var/lib/netdata` est **la même** après le remplacement : le script de démarrage conserve ce répertoire sur le disque, dans `/var/cache/netdata/var-lib-netdata`. (Le nom du fichier de registre ci-dessus est celui habituellement utilisé par Netdata ; s'il est absent, comparez plutôt la liste des répertoires.) *Déduit du code : le test précédent mesurait la séparation des répertoires ; ce remplacement ne faisait pas partie de cet enregistrement. Le comportement du disque persistant correspond au code du socle vérifié sur App_GKE.*

#### Pour aller plus loin {#explore-further-5}

- Essayez d'associer `stateful_pvc_mount_path = "/mnt/nfs"` et `enable_nfs = true` : le plan échoue — un conteneur ne peut pas monter deux volumes sur le même chemin.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue.
- Modifiez `stateful_pvc_storage_class` en `"rad-hdd-rwo"` (HDD) et appliquez : rien ne se produit sur le disque existant. La classe s'applique uniquement aux **nouvelles** réclamations ; le disque `standard-rwo` de 20 Gio continue d'être décompté du quota `SSD_TOTAL_GB` du projet tant qu'il existe.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez pas `stateful_pvc_enabled = false`** sur un déploiement en cours d'exécution. Le StatefulSet est remplacé par un Deployment, le disque n'est plus monté, les métriques retournent sur la couche éphémère, et la configuration partagée monte à la place le compartiment `storage` sur `/var/lib/netdata` avec GCS Fuse — disposition propre à la variante Cloud Run.
- `stateful_fs_group` n'est pris en compte qu'à la création sur un StatefulSet.
- La mise à l'échelle à zéro ou la suppression du StatefulSet **conserve** la réclamation et son disque.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue du fournisseur). La modification a généralement bien été appliquée : exécutez à nouveau **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service = null
stateful_pvc_storage_class = "standard-rwo"
```

---


### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs (CPU), de mémoire et de nombres d'objets que l'espace de noms peut utiliser, dimensionnés de sorte que les déploiements normaux passent toujours.

**Vous allez :** créer une ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |

Seul `enable_resource_quota` est présent sur ce formulaire. Les sept champs de taille `quota_*` existent sur le module
en tant que champs de plateforme masqués (Annexe), mais le module ne les transmet jamais au socle
(`Netdata_GKE/main.tf:315` transmet uniquement l'indicateur), de sorte que le quota utilise toujours les valeurs par défaut
du socle : `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4Go, `limits.memory` 8Go, 20 pods,
10 services, 5 PVC.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 4, limits.cpu 4, requests.memory 4Gi, limits.memory 8Gi, pods 20, services 10, persistentvolumeclaims 5
```

Attendu : `Used` affiche l'unique pod Netdata (environ 1 vCPU / 1Go) et un PVC, bien en deçà de `Hard`.
Les valeurs par défaut fixes sont nettement supérieures aux besoins de Netdata, ce qui explique pourquoi cela n'a aucun effet pratique
aujourd'hui.

#### Pour aller plus loin {#explore-further-6}

- Demander un quota plus strict via les champs masqués (en dehors du formulaire RAD, par exemple
  `quota_cpu_requests = "2"` dans une exécution gérée par vos soins) : le plan ne montre aucun changement pour le quota, car
  la valeur n'atteint jamais le socle.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs et les services supplémentaires
  (Lab 11). Dimensionnez pour le pic.
- Vous ne pouvez pas dimensionner ce quota depuis le formulaire. Si les limites de 4 vCPU / 8Go sont trop faibles pour ce que vous ajoutez
  (Lab 11), désactivez le quota.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à servir pendant les interruptions volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre domaines de défaillance.

**Vous allez :** confirmer qu'il n'y a pas de PodDisruptionBudget avec un seul réplica · comprendre pourquoi les paramètres de répartition sur ce module ne changent rien.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires. (par ex. '1') |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Ce qui s'applique ici.** Le socle crée un PodDisruptionBudget uniquement lorsque
`max_instance_count` est supérieur à 1 (`App_GKE/pdb.tf`), et Netdata doit s'exécuter avec un seul réplica (Lab 4), de sorte que
`enable_pod_disruption_budget` et `pdb_min_available` n'ont aucun effet. Une mise à niveau de nœud
expulse le pod unique et le StatefulSet le redémarre avec le même disque — une brève panne,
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

*L'omission du PDB à un seul réplica est lue dans le code (`App_GKE/pdb.tf`) — code uniquement. Le comportement du PDB
avec davantage de réplicas est vérifié sur `App_GKE` (Groupe 9).*

#### Points de vigilance {#watch-out-for-7}

- Un disque persistant zonal épingle le pod à la zone du disque ; une mise à niveau de nœud dans cette zone est la seule
- interruption volontaire que vous observerez.

#### Rétablir {#revert-7}

Rien à annuler.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** définir les minutages des sondes et les observer sur le pod en direct · créer un test de disponibilité par rapport à l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Kubernetes. Utilise /api/v1/info (l'endpoint de vivacité dédié de Netdata). Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Netdata expose /api/v1/info. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/api/v1/info", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Netdata expose /api/v1/info une fois qu'il est entièrement prêt à répondre aux requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /api/v1/info (l'endpoint de vivacité dédié de Netdata). Ne remplacez pas par /api/v1/info — Netdata se signale comme non prêt lors du chargement de collections volumineuses, ce qui provoquerait des redémarrages intempestifs de pods. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/v1/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs.** `startup_probe` et `liveness_probe` atteignent le pod via la
configuration de Netdata. `startup_probe_config` et `health_check_config` ne sont **pas utilisés** sur ce
module (ils sont transmis, mais le socle lit les sondes de la configuration de l'application).
`liveness_probe` pilote les sondes de vivacité *et* de disponibilité (readiness) de kubelet et, comme le socle
les met en miroir dans le `HealthCheckPolicy` de la Gateway, la vérification de santé du répartiteur de charge (load balancer) également — laquelle
nécessite un 200 littéral. Les deux ont par défaut la valeur `/api/v1/info`, l'unique chemin que le proxy de connexion transmet sans
mot de passe ; tout autre chemin renvoie 401 et fait échouer les sondes ainsi que la vérification de santé de la Gateway. La
description de `liveness_probe` (*"Ne remplacez pas par /api/v1/info — Netdata se signale comme non prêt
lors du chargement de collections volumineuses"*) est un texte hérité d'un module de base de données vectorielle : la sonde
utilise déjà `/api/v1/info`, et Netdata ne possède pas de collections.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/info"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 6
  period_seconds        = 20              # visible change
  failure_threshold     = 4
}
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/v1/info"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 18              # up to ~3 minutes for a slow start
}
uptime_check_config = {
  enabled        = true
  path           = "/api/v1/info"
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

**Mise à jour**. Le modèle de pod change (le pod unique est remplacé), le `HealthCheckPolicy` est mis à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# 20  /api/v1/info  18
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/v1/info

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/v1/info   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Pour aller plus loin {#explore-further-7}

- Modifiez `health_check_config` (par exemple `path = "/"`) et appliquez : les sondes du pod et le
  `HealthCheckPolicy` ne changent pas — ce qui confirme quelle variable est active.
- Exécutez la sonde de la manière dont kubelet le fait, depuis l'intérieur de l'espace de noms :
  `POD_IP=$(kubectl get pod "$POD" -n "$NS" -o jsonpath='{.status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:19999/api/v1/info"` → `200` ; la même requête pour `/` → `401`.

#### Points de vigilance {#watch-out-for-8}

- Ne pointez `liveness_probe` que vers un chemin qui renvoie un 200 littéral. Une redirection ou un 204 maintient kubelet
  heureux tandis que la Gateway renvoie 503.
- Un `/api/v1/info` sain prouve que Caddy et Netdata répondent, et non que la connexion fonctionne ; vérifiez
  séparément que `/` sans identifiants renvoie 401 (Tâche 2).
- Le fait que `gcloud compute backend-services get-health` affiche `EMPTY` n'apporte pas d'information utile ; la réponse HTTP
  à travers la Gateway constitue le signal.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/api/v1/info" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe (sibling) que l'application contacte via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (Netdata n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler par son URL injectée.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Netdata ne requiert aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion). Sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, sans attendre que ce dernier réussit — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer aux côtés de Netdata (par exemple, pour des instantanés de collecte ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Netdata (par exemple, des sidecars, des services d'assistance). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # Netdata has no default job, so nothing needs restating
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

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'   # 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` indique à Terraform d'attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle provoque l'échec du plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- La configuration de Netdata reconstruit chaque job à partir d'une liste fixe de champs (name, image, command, args, env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`) ; toute autre clé ajoutée est ignorée. Un job sans `image` reçoit l'image Netdata et y exécute votre `command`, et non Netdata — attribuez sa propre image à chaque job, sauf avis contraire.
- Les jobs d'initialisation s'exécutent en même temps que Netdata ; sur GKE, ils ne retiennent pas le StatefulSet.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods annexes (siblings) comptent pour un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son comportement (ce qu'il fait et ne fait pas), et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur automatisé Cloud Build pour la CI/CD (ex. : false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée (ex. : 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestation (attestations). Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push), et observez **Cloud Build → Historique** (History) construire et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique exigeant des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris lors des retours arrière (rollbacks). `Services_GCP` dispose de son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. N'essayez ceci que dans un projet jetable et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS à un chemin secondaire, prouver qu'un fichier qui s'y trouve survit au remplacement d'un pod, et comprendre pourquoi le chemin de montage du disque est le paramètre le plus important de ce module.

**Vous allez :** lire le chemin de montage du disque · monter le partage à un chemin secondaire · écrire un fichier, remplacer le pod, le relire · constater pourquoi les métriques ne doivent pas être déplacées vers NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** le serveur NFS `Services_GCP` en cours d'exécution.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `stateful_pvc_mount_path` | `"/var/cache/netdata"` | **Non** | Chemin du conteneur où le PVC propre au pod est monté. La base de données de séries temporelles de Netdata (dbengine) et son fichier SQLite netdata-meta.db résident sous /var/cache/netdata, et NON sous /var/lib/netdata — vérifié en conditions réelles, où le PVC situé à /var/lib contenait 56 Ko de fichiers de registre tandis que la BDD des métriques se trouvait sur la couche éphémère et était perdue à chaque redémarrage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM NFS GCE existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM NFS GCE intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**`stateful_pvc_mount_path` est le paramètre qui détermine si ce module conserve un historique.**
Il se trouve dans ce groupe sur le formulaire, mais il positionne le disque du Lab 7. Sa valeur par défaut,
`/var/cache/netdata`, correspond au correctif précédent : avant celui-ci, le disque se trouvait à `/var/lib/netdata` et contenait 56 Ko
de fichiers de registre tandis que dbengine et `netdata-meta.db` étaient perdus à chaque redémarrage. Ne le modifiez pas.
Malgré l'indicateur "update-safe" de la variable, son déplacement remonte le disque existant sur un nouveau chemin —
les anciennes métriques restent sur le disque mais Netdata ne les voit plus, et les nouvelles vont sur la
couche éphémère.

Netdata n'écrit pas dans `nfs_mount_path`, et le module désactive Redis, donc — contrairement aux applications où le serveur NFS fournit également Redis — `enable_nfs` n'ajoute ici qu'un partage pour vos propres
fichiers. Un paramètre `nfs_instance_name` vide découvre automatiquement le serveur NFS `Services_GCP` ;
`nfs_instance_base_name` nomme une VM que le socle ne créerait que dans un déploiement autonome.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # a side path; never /var/cache/netdata
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod est modifié et `$POD` est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/cache/netdata  data;  /srv/shared  lab-nfs-vol
kubectl exec -n "$NS" "$POD" -c "$APP" -- df -h /srv/shared /var/cache/netdata   # NFS + the block disk

# Persistence across a pod replacement
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl delete pod "$POD" -n "$NS" && kubectl wait --for=condition=Ready pod/"$POD" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$POD" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo REDIS_HOST=[$REDIS_HOST]'   # empty: Redis is off
```

Si l'écriture échoue avec l'erreur *permission denied*, le partage n'est pas accessible en écriture par l'utilisateur de Netdata ; il s'agit d'une propriété du partage, et non du module. Le montage et la découverte NFS font partie du code du socle, vérifié sur App_GKE.

#### Points de vigilance {#watch-out-for-11}

- **Ne pointez jamais `nfs_mount_path` vers `/var/cache/netdata`.** Le plan refuse deux volumes sur un
  même chemin ; de plus, les fichiers mappés en mémoire de dbengine et les métadonnées SQLite font partie de ces stockages fondés sur des verrous qui se comportent mal sur un système de fichiers réseau — le disque (Lab 7) existe précisément pour éviter cela.
- `job_active_deadline_seconds` (Appendice) est déclaré par ce module mais n'est pas transmis, il ne
  change donc rien ici.
- `network_tags` (Lab 19) sont documentés comme requis pour NFS ; ils sont calculés et ne sont pas lus par le
  socle, ne comptez donc pas sur eux.

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage ; il est supprimé lors de la suppression du déploiement.

---


### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter à `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.

Comment fonctionne le stockage sur ce module, d'après la lecture du code : le bucket `storage`
(`gcs-$SERVICE-storage`) est toujours créé, mais son montage GCS Fuse à `/var/lib/netdata` est
désactivé tant que le disque persistant est actif, de sorte que sur la configuration de base, le module n'apporte **aucun**
montage GCS. Vos entrées `gcs_volumes` sont ajoutées aux propres montages du module (aucun ici) ; l'affirmation de la description de `gcs_volumes` selon laquelle le bucket de stockage
est "ajouté automatiquement" n'est pas vraie sur la configuration de base.
**Temps :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Indique si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Netdata. |
| `gcs_volumes` | `[]` | **Non** | Montages de volumes GCS FUSE via le pilote CSI. Le bucket de stockage Netdata est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés (keyring) CMEK KMS et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneurs récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images de conteneurs sans tag d'Artifact Registry. (ex. : true) REMARQUE : ceci s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du référentiel à 30 jours, conformément à Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneurs peuvent être supprimées. Définissez sur 0 pour désactiver. (ex. : 30) REMARQUE : ceci s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du référentiel à 30 jours, conformément à Services_GCP. |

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
  # (3000 by default) makes the mount group-writable; add uid=<n> from `id` (below) if needed.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "gid=3000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /srv/gcs
```

Prouvez qu'une écriture depuis le pod atteint le **bucket**, et pas seulement le conteneur :

```bash
kubectl exec -n "$NS" "$POD" -c "$APP" -- id                                            # the user the container runs as
kubectl exec -n "$NS" "$POD" -c "$APP" -- sh -c 'echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                  # hello-gcs
```

#### Pour aller plus loin {#explore-further-10}

- Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les processus non root ; l'option `gid` ci-dessus (ou un `uid` correspondant au processus) est ce qui rend un montage inscriptible. Récupérez l'ID utilisateur à partir de `id` ci-dessus si vous avez besoin de `uid=`.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et affichez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan). Ne montez jamais un bucket à `/var/cache/netdata` : dbengine et ses fichiers SQLite sur GCS Fuse sont précisément ce que le module évite d'implémenter sur un bucket dans les deux variantes.
- Le bucket `gcs-$SERVICE-storage` ajouté par la configuration Netdata est créé mais n'est pas monté sur GKE tant que le PVC est actif.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** confirmer que le module désactive Redis pour Netdata et que le seul paramètre Redis laissé actif sur le formulaire ne change rien.

**Vous allez :** lire l'environnement du pod pour y chercher les variables Redis · définir `redis_auth` et constater que rien ne change.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Netdata. Transmis au module socle pour des raisons de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, il injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement classique et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

Lu dans le code : le paramètre `main.tf` de ce module définit en dur `enable_redis = false` pour le socle, et le socle n'injecte `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` ou `REDIS_AUTH` que lorsque `enable_redis` est à vrai. Par conséquent, `redis_auth` est transmis mais n'a aucun effet, et `enable_redis`, `redis_host` et `redis_port` de l'annexe sont inactifs. Netdata n'utilise pas Redis.

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
redis_auth = "lab-redis-password"
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep REDIS || echo "no REDIS_* variables"
kubectl get secret -n "$NS" -o name | xargs -I{} kubectl get {} -n "$NS" -o jsonpath='{.data}' 2>/dev/null | grep -c REDIS_AUTH
```

Attendu : `no REDIS_* variables`, et aucun `REDIS_AUTH` dans aucun Secret. Ceci relève du *code uniquement* pour ce module — vérifiez-le directement dans le code plutôt que de vous fier à cette phrase.

#### Rétablir {#revert-13}

```hcl
redis_auth = ""
```

---


### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Netdata et constater que les paramètres de base de données de ce formulaire sont acceptés sans avoir aucun effet.

**Vous allez :** activer la rotation des mots de passe et constater que rien n'est créé · confirmer l'absence de sidecar proxy et de variables de base de données.
**Durée :** 10 min · **Coût :** aucun · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Netdata ne possède pas de base de données SQL. Transmis au socle pour des raisons de compatibilité. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification de la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. À définir une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Netdata ne possède pas de base de données SQL. (par ex., false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Netdata ne possède pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — Netdata ne possède pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Netdata ne possède pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Netdata ne possède pas de base de données SQL. |
| `db_name` | `"netdatadb"` | Oui | Non référencé — Netdata ne possède pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"netdatauser"` | Oui | Non référencé — Netdata ne possède pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Netdata conserve ses métriques dans ses propres fichiers dbengine et ses métadonnées SQLite sur le disque (Lab 7) ; la configuration de Netdata définit `database_type = "NONE"`. Le socle recherche par conséquent une instance Cloud SQL sans moteur, n'en trouve aucune et ne crée ni base de données, ni utilisateur, ni secret de mot de passe, ni sidecar proxy, ni job de base de données. Aucun champ de ce groupe n'a d'effet : `db_name` et `db_user` sont transmis au socle en tant que nom de base de données et utilisateur de l'application (`main.tf:294-295`), et ces derniers ainsi que le reste ne sont lus que lorsqu'une base de données existe.

Contrairement aux modules qui transmettent `database_type` au socle, celui-ci ne le fait pas, de sorte que les vérifications au moment du plan (plan-time guards) du socle (qui contrôlent qu'un moteur de base de données est défini) ne se déclenchent pas : l'activation de `enable_auto_password_rotation` ou `enable_custom_sql_scripts` est **acceptée** et ne crée rien.
`enable_backup_import` n'est pas une fonctionnalité de base de données ici : il restaure la sauvegarde des fichiers (Lab 17).

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. L'apply réussit et rien n'est créé. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `Homepage_GKE` (exé représentative du 18-11-2026)*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod "$POD" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # netdata only, no cloud-sql-proxy
podenv | grep -E "^DB_(HOST|PORT|PASSWORD)="                                                 # DB_HOST= (empty), DB_PORT=0, no DB_PASSWORD
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"   # none
```

Le résultat d'absence de rotation est lu dans le code (`App_Common/modules/app_secrets/rotation.tf:59`, qui nécessite également une base de données) — *code uniquement*.

#### Points de vigilance {#watch-out-for-13}

- Un apply vert ici signifie que rien n'a été fait, et non que la rotation est en cours d'exécution.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde le disque de Netdata sans base de données, et comment protéger `/var/cache/netdata` à l'aide d'un instantané (snapshot) personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un instantané du disque `/var/cache/netdata`. **Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées (par ex., '0 2 * * *' pour tous les jours à 2h). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. (par ex., 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (par ex., false) |
| `backup_source` | `"gcs"` | Oui | Laisser à `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan (plan time). |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (par ex., 'tar') |
| `backup_uri` | `""` | **No** | Non utilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

**Ce qui s'applique ici.** Netdata ne dispose pas de base de données Cloud SQL, le socle ne crée donc aucun CronJob `db-export`. À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution réalise un instantané du disque associé à `/var/cache/netdata` (`data-$SERVICE-0`) pendant que Netdata tourne, crée un disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ; le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce moment précis (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée (`sqlite_copies/`). Les fichiers dbengine ne sont pas au format SQLite : ils se trouvent dans l'archive tels que l'instantané les a capturés (cohérents en cas de plantage, crash-consistent). Les buckets du site sont copiés dans le même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie du bucket : une fois qu'une nouvelle archive est terminée, il supprime du bucket `backups/` les archives datant de plus de ce nombre de jours et conserve toujours les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` restaure une telle archive dans un **nouveau** site : déployez le nouveau site avec `deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`) dans son bucket de sauvegardes, puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod exécute alors en première étape `files-import` avant le démarrage de Netdata, ne décompresse jamais par-dessus des fichiers existants et effectue son travail une seule fois. Ne l'activez pas sur un site déjà en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque contenant déjà des fichiers, et le pod ne démarre pas. Il lit uniquement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu par celui-ci, et `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle.

*Lu dans le code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ; non exécuté sur Netdata.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de Netdata.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de sauvegardes ; ce qui suit constitue une seconde copie à un moment de votre choix. Effectuez un instantané du disque qui contient `/var/cache/netdata` — l'historique des métriques dbengine, ses métadonnées SQLite, ainsi que l'identité et les paramètres de `/var/lib/netdata`.

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "netdata-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

Un instantané d'un moteur dbengine et d'un stockage SQLite en cours d'exécution est cohérent en cas de plantage (crash-consistent) ; pour obtenir une copie propre, réduisez d'abord le StatefulSet à 0, puis remontez-le à 1 (`kubectl scale "$WL" -n "$NS" --replicas=0`, puis `--replicas=1`). *Code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les archives planifiées avec lui : copiez d'abord celles que vous souhaitez conserver dans un autre emplacement.
- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** constater que les scripts SQL personnalisés n'ont pas de base de données sur laquelle s'exécuter avec Netdata.

**Vous allez :** comprendre pourquoi cette fonctionnalité n'a aucune cible.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Netdata (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Netdata. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Netdata. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à Netdata. (ex. : false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Netdata n'en a pas — ses métadonnées SQLite résident sur le disque du pod. Avec `enable_custom_sql_scripts = true`, le plan requiert toujours un `custom_sql_scripts_bucket` non vide, mais comme aucune instance Cloud SQL n'est trouvée, le job des scripts n'est jamais créé et l'apply indique un succès.

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Conservez `enable_custom_sql_scripts = false`.

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS"            # no …-custom-sql-scripts
```

*Code uniquement : le job dépend de l'existence d'une instance Cloud SQL (`App_GKE/jobs.tf`).*

#### Rétablir {#revert-16}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat managé devenir ACTIVE et parcourir `https://<a-b-c-d>.nip.io` · constater que la sonde de santé de la Gateway reflète votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge applicatif externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; c'est le cluster qui détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['netdata.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par la ressource HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de Netdata : la configuration de référence s'exécute déjà derrière la Gateway** (Tâche 1, étape 4), donc les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, voir la protection de connexion évaluée au moment du plan, et éventuellement basculer vers votre propre domaine (`application_domains = ["netdata.example.com"]`, et après l'apply, un enregistrement `A` pointant vers l'IP de la Gateway).

**La protection de connexion (login guard).** Netdata ne possède pas de système de connexion propre, ce module refuse donc, au moment du plan, de le publier sans authentification : `enable_admin_password = false` est rejeté lorsque la Gateway est active (`enable_custom_domain`, `enable_cdn` ou `enable_cloud_armor`) ou que le Service est un `LoadBalancer` public, sauf si `enable_iap = true` l'est également (`validation.tf`, ressource `terraform_data.netdata_not_public_without_login`). Essayez :

```hcl
enable_admin_password = false      # with the Gateway on and IAP off
```

Le plan échoue avec l'erreur *"enable_admin_password = false with a public Gateway … puts Netdata's dashboard and REST API on the internet with no login."* Rétablissez la valeur à `true` avant de continuer.
*Cette protection est vérifiée par le plan.*

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (attention : `enable_custom_domain` n'est pas update-safe). Attendez-vous à une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, une route HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'objet `$SERVICE-lb-ip` régional est **libéré** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/v1/info

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info"   # 200
podenv | grep GKE_SERVICE_URL                                            # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir indiqué `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre.

#### Pour aller plus loin {#explore-further-11}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé en tant qu'`ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- La Gateway étant active, ajoutez `uptime_check_config = { enabled = true, path = "/api/v1/info" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io/api/v1/info`.
- Netdata ne génère aucun lien à partir de l'URL injectée, une nouvelle adresse ne nécessite donc aucun redémarrage. Les favoris et tout test de disponibilité créé en dehors du module doivent être mis à jour vers le nouvel hôte.
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change : la valeur est calculée et n'est pas lue par le socle, et sa description indiquant qu'elle est "requise lorsque enable_nfs est à true" est erronée.

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : lorsqu'elle est activée, l'IP de l'équilibreur de charge régional est libérée ; lorsqu'elle est désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec **tiret** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais ne possède pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Supprimez tout enregistrement DNS que vous auriez créé. (Si vous aviez désactivé la Gateway, la réactiver crée une nouvelle IP globale et un nouvel hôte `nip.io` — réexécutez la Tâche 1, étape 4.)

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant que quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement via la console — la création programmatique est déconseillée) ; la Gateway active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, le navigateur demande toujours le mot de passe d'authentification basique Netdata (IAP se place devant le proxy de connexion ; il ne le remplace pas). Avec IAP activé, le plan accepte également `enable_admin_password = false` (lab 19), laissant IAP comme seul point de contrôle. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-12}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-16}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir la section *Explore further* du lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il expose donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/api/v1/info` renvoie à nouveau 200. Si vous aviez défini `enable_admin_password = false`, remettez-le à `true` lors de la même mise à jour, sinon le plan refuse le retour arrière ; un **nouveau** mot de passe est généré. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · voir les sondes SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit à true ou service_type à 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR administratives autorisées pour un accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas update-safe). Si la Gateway n'était pas déjà active (lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. Environ 10 minutes, plus le temps d'obtention du certificat.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-13}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/info"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses basculent vers `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours attachée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (section *Explore further* du lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation du backend — revérifiez `enableCDN` après les mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée. La Gateway reste, car la valeur par défaut `enable_custom_domain = true` de ce module la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module crée (ou refuse honnêtement de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le rôle d'administrateur Access Context Manager au niveau de l'organisation est requis pour le déploiement, `admin_ip_ranges` ne doit pas être vide et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si défini sur Vrai, les violations VPC-SC sont consignées mais non bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. |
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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl delete pod "$SERVICE-0" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé un périmètre VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-14}

- Dans **IAM et administration → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures de Secret Manager.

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

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement (`latest` construit `v2.13.1` ; définissez un tag amont tel que `v2.13.1` pour l'épingler) ; une nouvelle image est construite et le pod StatefulSet unique est remplacé, prévoyez donc une courte interruption.

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the jobs you added (Lab 11) and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Il n'y a pas de base de données à inspecter.** L'état de Netdata correspond à l'historique des métriques sur
   `data-$SERVICE-0` ; protégez-le à l'aide de clichés de disques (Lab 17). Le mot de passe de connexion est le
   secret `…-netdata-admin-password` (Tâche 2).

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Caddy ([rad-auth]) and Netdata output
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="netdata"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez **Surveillance (Monitoring) → Tableaux de bord (Dashboards) → App_GKE Application - GKE Dashboard**, et examinez **Alertes (Alerting) → Règles (Policies)** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Tests de disponibilité (Uptime checks)** (Lab 10). La page **Kubernetes Engine → Charges de travail (Workloads)** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Services réseau (Network services) → Équilibrage de charge (Load balancing)** affiche le taux de requête, la latence et l'état des serveurs principaux (backends), et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types d'erreurs observés lorsque ce module a été testé groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **provoque désormais l'échec du plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Cluster « … » découvert … mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du pod (Tâche 2, étape 3).
- **Chaque page demande un mot de passe, ou renvoie une erreur 401 avec le bon mot de passe :** le proxy de connexion compare la valeur avec le secret injecté au démarrage du pod. Une fois le secret modifié (par exemple, `enable_admin_password` désactivé puis réactivé), redémarrez le pod et lisez à nouveau la **dernière** version (Tâche 2).
- **Le job d'initialisation a échoué ou ne s'est pas exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code HTTP `200` littéral, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge (LB).
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modifier les paramètres ; lors des tests, la seconde exécution a réussi dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → Historique (History)** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service l'autorisation `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete** [Supprimer]). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** [Supprimer]) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, le secret contenant le mot de passe administrateur, les buckets GCS, les jobs Kubernetes, la passerelle et les IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Instantanés de disque `netdata-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 11 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la passerelle |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; règle de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Netdata pour les tâches 3 à 6 {#netdata-specific-notes-for-tasks-36}

- **Les graphiques repartent de « maintenant » après une mise à jour.** Vérifiez que le pod monte toujours `data-$SERVICE-0` à `/var/cache/netdata` (Lab 7). Un `stateful_pvc_mount_path` ou un `stateful_pvc_enabled = false` modifié laisse les métriques sur la couche éphémère ; l'ancien disque est toujours présent et est réutilisé lorsque vous faites un retour arrière.
- **Le nœud apparaît comme une nouvelle machine.** Comportement attendu une seule fois, lors de la mise à jour d'un site créé avant que l'identité ne soit conservée sur le disque. Si cela se reproduit, recherchez `[rad-state]` dans les logs : un volume monté sous `/var/lib/netdata` maintient ce dossier hors du disque (Lab 7).
- **Mise à niveau de Netdata.** `application_version = "latest"` crée un build `v2.13.1` ; définissez un tag amont plus récent pour la mise à niveau, et effectuez d'abord un instantané du disque (Lab 17).
- **Démantèlement.** La suppression du déploiement supprime le StatefulSet ; vérifiez la présence d'un PVC `data-$SERVICE-0` résiduel et de son disque (`gcloud compute disks list --filter="name~pvc"`), ainsi que de tous les instantanés que vous avez pris.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; elles sont définies par la plateforme.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (par exemple, « Netdata GKE : Deploy the Netdata real-time performance and health monitoring agent on GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre dans lequel ils doivent être déployés. (par exemple, ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Map explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette map (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent fidèlement (1:1) les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | voir `75` | **Non** | Spécifie le coût du module. (par exemple, 50) |
| `require_credit_purchases` | voir `false` | **Non** | Définissez sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | voir `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | voir `true` | **Non** | Définissez sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | voir `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | voir `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | voir `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les requêtes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par Terraform pour créer des ressources dans le projet de destination. (par exemple, "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | voir `""` | Oui | E-mail du compte de service à emprunter lors des appels aux API GCP depuis des scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par exemple, 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | voir `"custom"` | Oui | Détermine la manière dont l'image de conteneur est obtenue. Utilisez 'prebuilt' pour déployer directement l'URI d'une image existante, ou 'custom' pour compiler l'image à partir du code source. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | voir `""` | Oui | URI de l'image. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | voir `19999` | Oui | Port TCP sur lequel le conteneur Netdata écoute. Pour Netdata, il s'agit toujours de 19999 (défini via Netdata_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Netdata. Lorsqu'il est défini, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | voir `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | voir `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Netdata ne possède pas de base de données Cloud SQL. |
| `iap_support_email` | voir `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | voir `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | voir `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_requests` | voir `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_cpu_limits` | voir `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_requests` | voir `""` | Oui | Quota total de requêtes mémoire pour l'espace de noms (par exemple, '4Gi'). Non référencé — définir cette variable n'a aucun effet. |
| `quota_memory_limits` | voir `""` | Oui | Quota total de limites mémoire pour l'espace de noms (par exemple, '8Gi'). Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pods` | voir `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_services` | voir `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `quota_max_pvcs` | voir `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet. |
| `database_type` | voir `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Netdata ne possède pas de base de données SQL ; database_type est défini sur NONE par Netdata_Common. |
| `sql_instance_name` | voir `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Netdata ne possède pas de base de données SQL. |
| `sql_instance_base_name` | voir `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Netdata ne possède pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | voir `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | voir `"netdatadb"` | Oui | Nom de base de données pour Cloud SQL. Non référencé — Netdata ne possède pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à la base de données. Les deux socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | voir `"netdatauser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Netdata ne possède pas de base de données SQL. REMARQUE : cette valeur ne donne PAS son nom à l'utilisateur de la base de données. Les deux socles (Foundations) déduisent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | voir `false` | Oui | Active les extensions PostgreSQL. Non référencé — Netdata ne possède pas de base de données SQL. |
| `postgres_extensions` | voir `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Netdata ne possède pas de base de données SQL. |
| `enable_topology_spread` | voir `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes. Non référencé — définir cette variable n'a aucun effet. |
| `topology_spread_strict` | voir `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Non référencé — définir cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | voir `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | voir `"backup.tar"` | Oui | Chemin de la sauvegarde de fichiers à restaurer, dans le bucket de sauvegardes de ce déploiement (par exemple `backups/backup-<time>.tar.gz`). Lu uniquement lorsque `enable_backup_import` est à true (Lab 17). |
| `explicit_secret_values` | voir `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | voir `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | voir `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host` ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | voir `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé sur la même VM NFS de Services_GCP). |
| `redis_port` | voir `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | voir `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de base de données (db-create) se termine avant d'abandonner, afin qu'un job bloqué échoue rapidement lors de l'apply au lieu de patienter jusqu'à l'expiration du délai global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. |
| `extra_service_ports` | voir `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc le définir n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le même Service que celui rendu auparavant par ce module. |
| `prereq_gke_master_cidr_override` | voir `""` | **Non** | Plan de contrôle du cluster Kubernetes `/28` intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | voir `3600` | Oui | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut d'App_GKE qui s'applique — le même motif inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les équipes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs sans toucher aux noms des ressources, et voir ce que contrôle `enable_admin_password` |
| Lab 4 — Runtime & Scaling | Dimensionner le pod Netdata, comprendre pourquoi il reste exactement à un réplica, et voir quels paramètres de runtime ne s'appliquent qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être automatiquement déplacées dans un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Ajuster les délais d'arrêt et de déploiement, et verrouiller l'espace de noms avec une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Lire le StatefulSet et son disque `/var/cache/netdata`, et prouver que l'historique des métriques survit au remplacement d'un pod, contrairement à l'identité |
| Lab 8 — Resource Quota | Activer le ResourceQuota de l'espace de noms et constater que ses limites proviennent des valeurs par défaut du socle, car ce module ne transmet pas ses champs de quota |
| Lab 9 — Reliability | Comprendre pourquoi un Netdata à réplica unique n'a pas de PodDisruptionBudget, et pourquoi les paramètres de répartition sur ce formulaire n'ont aucun effet |
| Lab 10 — Observability | Ajuster les sondes `/api/v1/info` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé sur un chemin secondaire, et comprendre pourquoi le chemin de montage du disque est le paramètre le plus important de ce module |
| Lab 14 — Cloud Storage | Provisionner un compartiment (bucket), le monter dans le pod avec GCS Fuse, prouver qu'une écriture atteint le compartiment, et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Conter que les champs Redis de ce formulaire n'atteignent rien : le module désactive Redis pour Netdata |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de Netdata, et voir que les paramètres de base de données sont acceptés mais sans effet |
| Lab 17 — Backup & Maintenance | Voir comment la sauvegarde planifiée des fichiers protège ce site sans base de données, et comment protéger `/var/cache/netdata` avec un instantané personnel |
| Lab 18 — Custom SQL Scripts | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter avec Netdata |
| Lab 19 — Access & Networking | Lire la Gateway par laquelle Netdata est publié par défaut, voir le plan refuser un tableau de bord public sans authentification, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant l'application avec IAP |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'enregistrement des journaux d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
