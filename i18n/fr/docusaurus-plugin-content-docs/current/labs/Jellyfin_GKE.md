---
title: "Jellyfin on GKE Autopilot — Lab Guide"
description: "Hands-on lab: deploy Jellyfin on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

<!-- translated-from: docs/labs/Jellyfin_GKE.md @ ce7fdd13 sha256:3770f2d4ca6d -->

# Jellyfin on GKE Autopilot — Lab Guide {#jellyfin-on-gke-autopilot--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Jellyfin_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, la majeure partie étant consacrée à l'attente du build de l'image, du premier déploiement et du certificat de la Gateway ; chaque lab de fonctionnalité prend 5 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 heures.

Jellyfin est un serveur multimédia open-source : il analyse des bibliothèques de films, de séries, de musique et de livres, récupère leurs métadonnées et illustrations, et les diffuse en streaming vers des clients web, mobiles et TV, en effectuant un transcodage lorsqu'un client en a besoin. Le module **Jellyfin on GKE Autopilot** crée une image wrapper en une ligne avec Cloud Build (`FROM jellyfin/jellyfin:<version>` ; `latest` pointe vers le tag épinglé `10.10.7`) et l'exécute en tant que **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, desservant le trafic HTTP sur le port **8096**. Jellyfin conserve tout son état — ses bases de données SQLite (`jellyfin.db`, `library.db`), ses utilisateurs, ses paramètres, ses plugins et ses métadonnées — sous **`/config`** (`JELLYFIN_CONFIG_DIR=/config`), et le module place `/config` sur un **disque persistant de 20 Gio** (PVC, classe de stockage `rad-hdd-rwo`, HDD). Il n'y a **pas de base de données Cloud SQL** ni de proxy Cloud SQL, pas de NFS et pas de Redis. Jellyfin est publié via une Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'un wrapper léger : les éléments spécifiques à Jellyfin (le Dockerfile du wrapper, `JELLYFIN_CONFIG_DIR`, les sondes `/health`, un bucket de stockage et une clé API générée en option) proviennent de la configuration de l'application Jellyfin partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

**Le déploiement est public dès sa mise en service.** Sur ce module, la Gateway attribue par défaut une adresse HTTPS publique à Jellyfin. Le module crée l'administrateur `admin` avec un mot de passe généré au préalable ; la tâche 2 vous invite à vous connecter et à le modifier. (La variante Cloud Run applique le choix par défaut inverse et est exclusivement interne.)

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités multimédias de Jellyfin. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut, connectez-vous en tant qu'administrateur et vérifiez l'emplacement de ses données. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Deux groupes (base de données, SQL personnalisé) ne nécessitent aucune action car il n'y a pas de base de données ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Toutes les étapes n'ont pas été réexécutées sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape a y été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Jellyfin avec les paramètres par défaut, se connecter en tant qu'administrateur et répertorier toutes les ressources créées | 45–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des destinataires et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer les éléments visibles par les opérateurs (tableau de bord, descriptions) sans modifier les noms de ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner Jellyfin pour les analyses et le transcodage, comprendre pourquoi il doit rester à un seul réplica, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod Jellyfin, et observer la conversion automatique des valeurs de type identifiant en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et maintenir le fonctionnement du chemin de la Gateway | 25 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Lire le StatefulSet et le disque `/config` déjà présents dans la base de référence, et **prouver** que Jellyfin survit au remplacement d'un pod | 25 min | Disque de référence uniquement | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota, et découvrir les tailles de quota autorisées par ce module | 10 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un Jellyfin à réplica unique | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire et ajuster les sondes `/health` de Jellyfin (qui pilotent également le test de santé de la Gateway), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire doté d'une URL injectée aux côtés de Jellyfin | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub et un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé aux côtés de Jellyfin, prouver que les fichiers qu'il contient survivent à un redémarrage, et comprendre pourquoi l'état propre de Jellyfin en est exclu | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Monter un bucket multimédia dans Jellyfin avec GCS Fuse, y ajouter une bibliothèque, et chiffrer les buckets avec CMEK | 30 min | Faible (bucket, clé KMS) | Vos propres fichiers multimédias |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Comprendre pourquoi le seul champ Redis de ce formulaire n'a aucun effet sur Jellyfin | 5 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Confirmer l'absence de base de données Cloud SQL, et constater que les paramètres de base de données s'appliquent en vert mais restent sans effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment la sauvegarde planifiée des fichiers protège ce site sans base de données, et créer vous-même un snapshot du disque `/config` de Jellyfin | 15 min | Faible (un snapshot de disque) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter avec Jellyfin | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway par lequel Jellyfin est publié par défaut, son certificat `nip.io` et son test de santé, et ajouter votre propre domaine | 40 min | Oui (équilibreur global + IP) | Domaine personnel facultatif (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant d'accéder à Jellyfin, et identifier les clients bloqués par cette mesure | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor pour bloquer les attaques SQLi/XSS et limiter le taux de requêtes, et observer le rôle exact de `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Jellyfin depuis la plateforme RAD, vous connecter en tant qu'administrateur et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Indiquer où Jellyfin conserve son état (`/config` sur un disque persistant par pod) et prouver qu'il survit au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en relisant la charge de travail, le job, le bucket, le secret ou la stratégie déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota régional `DISKS_TOTAL_GB` pour un disque de 20 GiB `rad-hdd-rwo` (HDD).
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (**Kubernetes Engine Developer**).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, qui est ouvert à tous les comptes tant que les builds sont inclus dans le prix (dans un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail et un navigateur.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="jellyfin"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Jellyfin runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable en toute sécurité (Update-safe) ou non.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées propres au module. Un champ marqué comme modifiable en toute sécurité peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod Jellyfin (1 vCPU / 1 GiB) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true`) avec un disque `rad-hdd-rwo` de 20 GiB à `/config` et le port de pod `fsGroup` 3000 ; pas de base de données, pas de proxy Cloud SQL, pas de NFS et pas de Redis ; pas de clé d'API ; un secret contenant le mot de passe généré de l'administrateur ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi que deux buckets, `gcs-<service>-storage` (ajouté par la configuration de Jellyfin et monté sur `/config` uniquement si le PVC est désactivé) et `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Jellyfin (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis construit l'image de wrapper avec Cloud Build (`FROM jellyfin/jellyfin:10.10.7`), crée l'espace de noms et les buckets, puis le StatefulSet (dont le PVC est créé en même temps) et la Gateway. Jellyfin crée lui-même ses bases de données sous `/config` lors du premier démarrage ; il n'y a pas de job d'installation. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`1/1` — pas de proxy ni de sidecar gcsfuse), un PVC `data-$SERVICE-0` de 20Gi dans la classe `rad-hdd-rwo`, aucun job, le CronJob `$SERVICE-files-export` (Lab 17) et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est activée, le service Jellyfin est créé en tant que `ClusterIP` bien que `service_type` utilise par défaut `LoadBalancer`.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms séparé. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple : prod, dev, t1) — la limite est fixée par la contrainte de GCP limitant à 30 caractères l'ID du compte de service. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Sign in first.** Le module a déjà créé l'administrateur `admin`, de sorte que personne d'autre ne peut revendiquer le serveur. Lisez son mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellyfin AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur dès que HTTPS répond, connectez-vous et changez le mot de passe dans votre profil utilisateur. Il n'y a pas encore de médiathèque (le Lab 14 en ajoute une).

   > Un tout nouveau certificat géré par Google et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8096:<port>` (lisez le port du Service avec `kubectl get svc "$SERVICE" -n "$NS"`), puis ouvrez `http://localhost:8096`.

2. **Santé et identité :**

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"          # 200 — the probe and Gateway health-check path
   curl -s "${URL}/System/Info/Public"; echo                         # ServerName, Version, Id, StartupWizardCompleted
   ```

   `StartupWizardCompleted` est `true`. Notez l'élément `Id` : le Lab 7 l'utilise pour prouver la persistance. *La conservation de `Id` lors du remplacement d'un pod provient du socle du 2026-09-12 ; la réponse de la Gateway sur `/health` n'y a pas été enregistrée.*

3. **Vérifiez l'emplacement de l'état :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the Jellyfin container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv JELLYFIN_CONFIG_DIR; df -h /config; ls /config/data'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : `JELLYFIN_CONFIG_DIR=/config` ; `/config` sur un périphérique bloc d'environ 20 Go ; `jellyfin.db` et `library.db` (avec leurs fichiers `-wal`/`-shm`) sous `/config/data` ; ainsi que les deux buckets du Task 1, aucun d'eux n'étant monté. *`/config` sur un périphérique bloc ext4 contenant les fichiers SQLite de Jellyfin, sans sidecar gcsfuse, provient du socle du 2026-09-12.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex. ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les propres libellés de chaque ressource (aux côtés des libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur l'espace de noms, le Deployment, les objets de compte de service (service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Jellyfin Media Server - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Group 2 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` est réservé aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** l'élément `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"jellyfin"` | **Non** | Nom de l'application utilisé dans le nommage des ressources. Doit commencer par une lettre et contenir uniquement des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (Par ex. "jellyfin") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Jellyfin. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (Par ex. 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **Non** | Génère une clé API aléatoire et la stocke dans Secret Manager pour un accès programmatique à l'API REST de Jellyfin. Recommandé pour tout déploiement accessible en dehors du pod/espace de noms. L'authentification principale reste le compte administrateur ; les clés API peuvent également être créées et révoquées dans l'application sous Dashboard → API Keys. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Jellyfin. Remplit la description de la charge de travail (workload) GKE et la documentation de la plateforme. (Par ex. 'Serveur multimédia auto-hébergé Jellyfin pour les films, les séries et la musique') |
| `application_display_name` | `"Jellyfin Media Server"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (Par ex. "Jellyfin Media Server") |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Jellyfin (lab)"                   # shows up in the dashboard title
description              = "Media server — module lab walkthrough"
application_version      = "10.10.7"    # an exact tag; the same release `latest` already builds
```

`application_display_name` nomme le tableau de bord de surveillance. `description` correspond à la description de la charge de travail. `application_version` alimente l'argument de build `JELLYFIN_VERSION`, le tag dans la ligne `FROM` du wrapper ; `latest` est traduit vers le tag épinglé `10.10.7`, de sorte que passer de `latest` à `10.10.7` compile la même version sous un tag que vous pouvez lire.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (~3 à 5 min) et le StatefulSet remplace son pod ; `/config` reste sur le PVC. Le tableau de bord est mis à jour en place. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Jellyfin (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}{.spec.template.spec.containers[0].image}{"\n"}'
# still $SERVICE — names did not move; image tag 10.10.7
curl -s "$URL/System/Info/Public"; echo      # Version 10.10.7; the same Id; wizard still complete
```

*Vérifié sur `App_GKE`, Group 3 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-1}

- **`enable_api_key`** (non update-safe) génère une valeur de 32 caractères dans Secret Manager en tant que `secret-<tenant><hash>-jellyfin-api-key` et l'insère dans le pod — sous le nom de `QDRANT__SERVICE__API_KEY`, un paramètre d'un autre produit. Jellyfin ne le lit pas, il n'authentifie donc rien. Définissez-le et constatez-le par vous-même : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | cut -d= -f1 | grep API_KEY'`.
  Les propres clés API de Jellyfin sont créées dans **Dashboard → API Keys**.
- Relancez l'apply avec la même version : aucun nouveau build — une recompilation nécessite un changement de version. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image recompilée sous un tag réutilisé est tout de même récupérée (pull).

#### Points de vigilance {#watch-out-for-1}

- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier déploiement.** Tous deux figurent dans chaque nom de ressource, y compris l'espace de noms et le PVC ; un changement démarre un nouveau Jellyfin vide.
- **Ne passez pas à une version plus ancienne** que celle en cours d'exécution : Jellyfin migre ses bases de données SQLite au démarrage. Effectuez d'abord un instantané (snapshot) du disque (Lab 17).
- Une modification de version reconstruit l'image — si le build échoue, la charge de travail conserve l'image précédente.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Jellyfin Media Server"
description              = "Jellyfin Media Server on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build of 10.10.7
enable_api_key           = false
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** dimensionner le pod Jellyfin pour les scans de bibliothèque et le transcodage, comprendre pourquoi il s'exécute avec exactement un réplica, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création de la charge de travail.

**Vous allez :** augmenter le délai d'expiration (timeout) de l'équilibreur de charge · modifier `cpu_limit`/`memory_limit` et voir le pod être remplacé · comprendre pourquoi `max_instance_count` doit rester à 1.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous fassiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Défini sur true pour déployer l'infrastructure de l'application. Lorsque défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le redimensionnement automatique vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les demandes de ressources. (ex. : false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour Jellyfin, définissez cette valeur sur au moins 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (ex. : 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Jellyfin sans mode distribué, 1 est la valeur typique. Doit être supérieur ou égal à min_instance_count. (ex. : 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0-3600). Temps maximal qu'une requête peut prendre. (ex. : 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Jellyfin n'utilise pas Cloud SQL — cela doit rester à false à moins que vous n'exécutiez un sidecar personnalisé aux côtés de Jellyfin. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur Jellyfin dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource Service Kubernetes. (ex. : &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag d'image Cloud SQL Auth Proxy. Non applicable — Jellyfin n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de processeur (CPU) allouée au conteneur Jellyfin. (ex. : '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Jellyfin. Jellyfin met en cache les métadonnées, les illustrations et le tampon de transcodage en mémoire ; dimensionnez cette valeur en fonction de votre bibliothèque et de vos flux simultanés. (ex. : '1Gi', '4Gi') |

**Pourquoi un seul réplica.** Chaque réplica de StatefulSet obtient **sa propre** PVC. Un deuxième pod `$SERVICE-1`
démarrerait avec un stockage `/config` vide — un deuxième Jellyfin vide derrière la même adresse,
répondant aux requêtes que l'équilibreur de charge lui envoie. Conservez
`min_instance_count = max_instance_count = 1`.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
cpu_limit       = "2000m"    # transcoding and library scans are CPU-bound
memory_limit    = "4Gi"      # metadata, artwork and transcode buffers
timeout_seconds = 3600       # LB backend timeout: long-lived streams (visible from Lab 19 on)
```

`cpu_limit` et `memory_limit` sont les champs de dimensionnement de ce module : la configuration Jellyfin les convertit
en ressources pour le conteneur. `container_resources` est un champ masqué du groupe 0 que ce wrapper
ne transmet pas.

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le délai d'expiration du backend est mis à jour sur place, et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 3600
```

Résultat attendu : les colonnes de ressources affichent les tailles que vous avez définies (CPU `2` / `4Gi` ; Autopilot peut arrondir une taille
à une valeur qu'il autorise) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue à partir du code
(`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-2}

- Essayez `min_instance_count = 2` avec `max_instance_count = 1` : le plan échoue sur la propre
  vérification du module (`Jellyfin_GKE/validation.tf`).
- `enable_vertical_pod_autoscaling = true` (avec un seul réplica) remplace le HPA par un VPA :
  `kubectl get vpa -n "$NS"`.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement applicables à la création**
  sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes** ; si vous ne les définissez pas, elles deviennent égales aux limites.
- Le transcodage accéléré par matériel nécessite un GPU, que ce module ne demande pas ; Jellyfin
  effectue le transcodage sur le CPU.

#### Rétablir {#revert-2}

```hcl
cpu_limit       = "1000m"
memory_limit    = "1Gi"
timeout_seconds = 300
```

---

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre la configuration et les secrets au pod en toute sécurité — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair ayant l'apparence d'identifiants extraites automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · voir une valeur nommée comme un jeton (token) devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Jellyfin sous forme de paires clé-valeur. (ex. : &#123; JELLYFIN_PublishedServerUrl = "https://jellyfin.example.com" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de procéder aux opérations dépendantes. (ex. : 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Fixez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un `secretKeyRef` indéchiffrable empêche un pod de démarrer. Jellyfin ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. La plupart des paramètres de Jellyfin résident dans des fichiers XML sous `/config` et sont modifiés dans le tableau de bord ; ne remplacez pas `JELLYFIN_CONFIG_DIR`. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double underscore (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises en rotation atteignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** isoler l'espace de noms Jellyfin avec une NetworkPolicy et ajuster le minutage
> d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge.

**Vous allez :** activer la segmentation réseau · prouver que Jellyfin dessert toujours les requêtes via la Gateway · ajuster le délai de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services nécessite Cloud
Service Mesh — optionnel et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes. Par défaut 'LoadBalancer' : Jellyfin dessert une interface utilisateur multimédia pour navigateur et application client, il a donc besoin d'une adresse externe. Utilisez 'ClusterIP' uniquement si vous le placez derrière votre propre ingress ou si vous le maintenez délibérément en interne dans le cluster. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés. (ex. : 'LoadBalancer', 'ClusterIP' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Jellyfin) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage adossé à GCS. (ex. : 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes pendant lesquelles Kubernetes attend après SIGTERM avant une interruption forcée. Augmentez cette valeur pour permettre à Jellyfin de vider ses écritures en cours. Plage valide : 0–3600. (ex. : 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les règles NetworkPolicy Kubernetes pour la micro-segmentation. (ex. : false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE sur lequel effectuer le déploiement. Laissez vide pour une détection automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. (ex. : 'jellyfin-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le service Kubernetes. (ex. : 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Secondes maximales pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (ex. : 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement pour le CIDR du sous-réseau primaire VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Remplacement pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight streams and SQLite writes finish
deployment_timeout               = 2400    # first boots on a large library take time
session_affinity                 = "None"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; si le modèle de pod change, le StatefulSet remplace son pod (ses données restent sur le PVC). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                                  # 200
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

La règle autorise le trafic à l'intérieur de l'espace de noms, depuis l'équilibreur de charge de Google et les plages de tests de santé, le DNS, HTTPS vers les API Google, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.
Jellyfin n'utilise aucun des trois derniers. Ses propres appels sortants — fournisseurs de métadonnées et d'illustrations, le dépôt de plugins — vont vers des hôtes tiers que la règle peut ne pas autoriser ; actualisez les métadonnées d'une bibliothèque après l'avoir activé et consultez le journal de Jellyfin. *Code uniquement pour ce cas.*
*Vérifié sur `Odoo_GKE`, Groupe 6 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-4}

- Lancez un pod jetable dans un autre espace de noms et essayez d'atteindre Jellyfin directement — la connexion doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`
  (ajoutez le port du service provenant de `kubectl get svc "$SERVICE" -n "$NS"` s'il n'est pas 80).

#### Points de vigilance {#watch-out-for-4}

- `deployment_strategy` s'applique uniquement à un Deployment. Jellyfin est un StatefulSet, qui remplace son
  pod unique sur place : l'ancien pod s'arrête et libère le disque avant que le nouveau ne le monte.
- `extra_service_ports` est un champ masqué du groupe 0 que ce wrapper ne transmet pas.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors du apply avec
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
deployment_timeout               = 1800
```

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** lire le StatefulSet et le disque `/config` que la base de référence possède déjà, et prouver
> que l'état de Jellyfin survit au remplacement d'un pod.

**Vous allez :** lire le StatefulSet, le PVC et remonter le volume · écrire un marqueur, supprimer le pod, et retrouver
le marqueur, votre compte et le même serveur `Id`.
**Durée :** 25 min · **Coût :** la base de référence paie déjà pour un disque HDD de 20 Gio (conservé jusqu'à ce que vous le supprimiez) · **Prérequis / configuration externe :** la première connexion effectuée (Tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Monte un véritable PersistentVolume par bloc à stateful_pvc_mount_path (/config) et, via main.tf, définit enable_gcs_storage_volume = false afin que le volume GCS FUSE ne monte pas deux fois le même chemin. Doit rester TRUE : Jellyfin conserve ses bases de données SQLite (jellyfin.db, library.db et leurs fichiers associés -wal/-shm/-journal) sous /config, et GCS FUSE ne peut pas héberger de base de données SQLite -- il ne dispose pas de verrouillage POSIX/mémoire partagée et ses écritures en streaming nécessitent des ajouts séquentiels, alors que SQLite écrit à des décalages arbitraires. Confirmé en direct le 12/09/2026 : gcsfuse a enregistré WriteFile: stale file handle pour data/jellyfin.db-shm (écrasé en raison d'une non-correspondance de génération/métagénération) et BufferedWriteHandler.OutOfOrderError pour data/jellyfin.db-shm et data/jellyfin.db-journal, tandis que la propre couche EF Core de Jellyfin a averti que la base de données pouvait ne pas être dans un état attendu -- et le déploiement signalait toujours un état sain. Sur GKE, le même montage a laissé library.db à 4 096 octets derrière un fichier library.db-wal non checkpointé de 434 Ko, car le point de contrôle (checkpointing) nécessite le verrouillage -shm que gcsfuse ne peut pas fournir. Un périphérique de bloc est le seul stockage sur GKE qui offre à SQLite le verrouillage qu'il exige ; workload_type est laissé à null pour que cela se résolve en StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir toutes les collections Jellyfin ainsi que la marge nécessaire. (ex. : '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/config"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Jellyfin où le PVC par pod est monté. (ex. : '/config') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | StorageClass pour le PVC par pod. Utilise par défaut rad-hdd-rwo (pd-standard, HDD ; une classe créée par le module, car un disque de la classe 'standard' propre à GKE ne peut pas prendre l'instantané dont la sauvegarde a besoin) plutôt que standard-rwo (Balanced PD, SSD) : un serveur multimédia correspond exactement à la charge de travail mentionnée par les conseils sur le quota SSD_TOTAL_GB, ce quota n'étant que d'environ 500 Go au niveau régional sur les projets de lab tandis que le quota HDD DISKS_TOTAL_GB est d'environ 4 To, et la réduction à zéro (scaling to zero) CONSERVE le PVC. Le HDD reste un véritable périphérique de bloc, il préserve donc le verrouillage en écriture qui constitue la raison principale d'utiliser un PVC ici. |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin d'activer des identités réseau stables. (ex. : true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages de Jellyfin en toute sécurité. (ex. : 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (ex. : 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Jellyfin s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du graphique Helm Jellyfin) garantit que le PVC est accessible en écriture par le groupe. Définissez sur 0 pour laisser fsGroup non défini. (ex. : 3000) |

**Ceci est le stockage de Jellyfin.** `stateful_pvc_enabled = true` avec `workload_type` laissé à `null`
fait de la charge de travail un StatefulSet doté d'un disque de 20 Gio à `/config`, où Jellyfin conserve ses bases de données SQLite
et tout le reste. C'est le choix par défaut car SQLite a besoin d'un véritable périphérique de bloc : sur un montage GCS Fuse, ses écritures de verrouillage et de journal échouent. La classe est `rad-hdd-rwo` (HDD), ce qui
puise dans le quota étendu `DISKS_TOTAL_GB` plutôt que dans le quota restreint `SSD_TOTAL_GB`. `stateful_fs_group
= 3000` rend le disque accessible en écriture par le groupe pour le pod.

#### Étape 1 — Configurer {#step-1--configure-5}

Commencez par l'étape 3 pour relire la base de référence. Ensuite, facultativement, ajoutez un Service sans tête (headless Service) :

```hcl
stateful_headless_service = true
```

Laissez `stateful_pvc_enabled`, `stateful_pvc_mount_path`, `stateful_pvc_size` et
`stateful_pvc_storage_class` tels quels.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour** (avertissement : `stateful_headless_service` n'est pas "update-safe"). Un Service sans tête est ajouté ;
le PVC existant demeure inchangé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config    # a real block device, ~20G

# Persistence: note the Id, write a marker, replace the pod, read both back
curl -s "$URL/System/Info/Public"; echo                                       # note "Id"
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /config/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /config/lab7-marker.txt   # lab7-marker
curl -s "$URL/System/Info/Public"; echo                                       # the same Id; wizard still complete
```

Connectez-vous ensuite à nouveau : votre compte administrateur est toujours présent. *Cette séquence écriture–redémarrage–lecture — un
fichier de sonde survivant et le serveur `Id` lisant des données strictement identiques après la suppression d'un pod — constituait la
preuve de persistance dans la base de référence du 12/09/2026. Le Service sans tête est vérifié sur `App_GKE`
(Groupe 7).*

#### Pour aller plus loin {#explore-further-5}

- Essayez `enable_nfs = true` avec `nfs_mount_path = "/config"` : le plan échoue — *"A container cannot
  mount two volumes at one path"* (Un conteneur ne peut pas monter deux volumes sur un même chemin).
- Définissez `workload_type = "Deployment"` alors que le PVC est toujours actif : le plan échoue au lieu de
  supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false` et ne modifiez jamais `stateful_pvc_mount_path`** sur un Jellyfin en cours d'exécution. Avec le PVC désactivé, la configuration de Jellyfin monte le compartiment (bucket) `storage` à `/config`
  avec GCS Fuse — la configuration qu'un test antérieur a révélé corrompre les écritures SQLite — et le nouveau pod
  démarre à partir d'un compartiment vide, comme un nouveau serveur. L'ancien disque est conservé mais n'est plus monté.
- `stateful_pvc_size` et `stateful_pvc_storage_class` s'appliquent uniquement aux **nouveaux** disques. L'agrandissement du PVC
  existant n'est pas pris en charge par ce module ; vérifiez `kubectl get pvc` après toute modification.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement apparaît en vert dans le plan
  mais ne change rien.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plus d'un
  réplica ou lors d'un déploiement progressif ; Jellyfin n'en exécute qu'un seul.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un
  bug du fournisseur). Le changement a généralement été appliqué : réexécutez **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
stateful_headless_service = null
```

Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /config/lab7-marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de CPU, de mémoire et de nombre d'objets que l'espace de noms peut utiliser, dimensionnés de sorte que les déploiements normaux tiennent toujours.

**Vous allez :** créer une ResourceQuota avec une marge de sécurité · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
```

Il s'agit du seul champ de quota que ce module propose. Les tailles (`quota_cpu_requests`,
`quota_memory_limits`, `quota_max_pods` et le reste) sont déclarées comme des champs masqués du groupe 0 mais
**ne sont pas transmises** par `Jellyfin_GKE/main.tf`, de sorte que les valeurs par défaut du socle s'appliquent toujours : 4 vCPU en requêtes, 4 vCPU en limites, 4Gi en requêtes mémoire, 8Gi en limites mémoire, 20 pods, 10 Services, 5 PVC.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Un objet ResourceQuota est créé ; le pod n'est pas affecté. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le pod Jellyfin en cours d'exécution (1 vCPU / 1Gi, sans sidecar) bien en deçà de `Hard`.
*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Jellyfin.* Les tailles fixes sont lues depuis `App_GKE/variables.tf` — *code uniquement*.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, les CronJobs et les services
  supplémentaires (Lab 11). Si vous augmentez `cpu_limit`/`memory_limit` (Lab 4) au-delà de la moitié du quota
  fixe, un pod de remplacement ou un job peut ne pas être admis (`kubectl get events -n "$NS" | grep -i quota`).
- Un StatefulSet arrête son pod avant de démarrer le nouveau, il a donc besoin de moins de marge de sécurité qu'un
  déploiement par roulement (rolling Deployment).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un
> Jellyfin à réplica unique.

**Vous allez :** constater qu'aucun PodDisruptionBudget n'existe avec un seul réplica · comprendre pourquoi un deuxième réplica n'est
pas une option de haute disponibilité ici.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des interruptions volontaires. (ex. : '1') |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors des interruptions volontaires. |

**Pourquoi la recette habituelle ne s'applique pas.** La fiabilité sur GKE signifie normalement deux réplicas ou plus et un
PodDisruptionBudget qui permet d'en évicter un. Un second réplica Jellyfin obtient son propre PVC et son propre
`/config` vide (Lab 4), ce n'est donc pas un secours. Avec `max_instance_count = 1`, le socle **ignore
le PDB** même si `enable_pod_disruption_budget = true`, car un budget sur un seul pod
permettrait soit aucune éviction (bloquant les mises à niveau de nœuds), soit ne protégerait rien. Jellyfin subit par conséquent une
courte interruption lorsque Autopilot draine son nœud ; le pod de remplacement est planifié dans la zone de son
disque et monte le même PVC. (`enable_topology_spread` et `topology_spread_strict` sont des champs
masqués du groupe 0 que ce wrapper ne transmet pas.)

#### Étape 1 — Configurer {#step-1--configure-7}

Rien à modifier. Lisez l'état actuel à l'étape 3.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.nodeName}{"\n"}'
```

L'omission du PDB à réplica unique est lue à partir du code (`App_GKE/pdb.tf`) — *code uniquement* ; le comportement
du PDB avec plusieurs réplicas est vérifié sur `App_GKE`, Groupe 9.

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` n'est lu que lorsqu'un PDB est créé, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal épingle le pod à la zone du disque.
- Un drainage au milieu d'un scan de bibliothèque l'interrompt ; Jellyfin reprend les scans planifiés selon son
  propre calendrier, et vous pouvez en relancer un depuis **Tableau de bord → Tâches planifiées** (**Dashboard → Scheduled Tasks**).

#### Rétablir {#revert-7}

Rien à rétablir.

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** lire et ajuster les sondes qui déterminent quand le pod Jellyfin est démarré, vivant et
> prêt — ce qui pilote également la vérification de santé de la Gateway — et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** lire les sondes en direct · ajuster les minutages et les observer sur le pod · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` par défaut · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :**
`support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Kubernetes. Utilise /health (l'endpoint de vivacité dédié de Jellyfin). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Kubernetes. Jellyfin expose /health. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Jellyfin expose /health une fois entièrement prêt à traiter les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /health (l'endpoint de vivacité dédié de Jellyfin). Ne le changez pas en /health — Jellyfin se déclare non-prêt lors du chargement de grandes collections, ce qui provoquerait des redémarrages de pods intempestifs. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes de Jellyfin proviennent de `startup_probe` et
`liveness_probe`, que la configuration de Jellyfin transmet au socle. `liveness_probe` pilote
les sondes de vivacité **et** de disponibilité (readiness), et la sonde `HealthCheckPolicy` de la Gateway en est le reflet.
`startup_probe_config` et `health_check_config` ne sont pas lus. Les valeurs par défaut :

- `startup_probe` — **HTTP** `GET /health`, délai initial de 15 s, expiration de 5 s, toutes les 10 s, 10
  échecs autorisés.
- `liveness_probe` — **HTTP** `GET /health`, délai initial de 30 s, expiration de 5 s, toutes les 30 s, 3
  échecs.

(La description de `liveness_probe` indique *"Do not change to /health"* alors que sa valeur par défaut **est**
`/health` ; la phrase se contredit elle-même, et c'est la valeur par défaut qui s'exécute.) Donnez à une bibliothèque volumineuse
davantage de temps de démarrage, et ajoutez la surveillance :

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10
  failure_threshold = 30                      # was 10
}
uptime_check_config = {
  enabled        = true
  path           = "/health"
  check_interval = "60s"                      # note the field name: check_interval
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod change (le StatefulSet remplace le pod), un test de disponibilité et une
règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /health, periodSeconds 30, failureThreshold 3
# startup:            httpGet /health, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-6}

- Modifiez `health_check_config.path` en `/nope` et appliquez : les sondes du pod ne changent pas — relisez-les
  comme indiqué ci-dessus.
- Vérifiez le chemin de la sonde tel que la Gateway le voit, sans suivre les redirections :
  `curl -s -o /dev/null -w '%{http_code}\n' "$URL/health"` doit être un littéral `200` ; un code 3xx maintient
  kubelet satisfait mais fait échouer la vérification de santé de la Gateway.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable — ici, la Gateway
  avec `enable_custom_domain = true`.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.
- Ne pointez pas les sondes vers `/` ou `/web/` : il s'agit du client web, qui peut rediriger.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) avec une URL injectée aux côtés de Jellyfin.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'initialisation (Jellyfin n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler via son URL injectée.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes pour les tâches d'initialisation. Jellyfin ne nécessite aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depend_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraformattend que le job se termine (wait_for_completion), et sa valeur par défaut est false ici. Un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, et non après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Liste de CronJobs à déployer aux côtés de Jellyfin (par exemple, pour des instantanés de collection ou des tâches de maintenance). |
| `additional_services` | `[]` | **No** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Jellyfin (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. Nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et remplacement du pod Jellyfin (il intègre `NGINX_URL` ; `/config` reste sur le PVC). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $NGINX_URL'  # http://<SERVICE>-nginx:80
kubectl run nginx-test -n "$NS" --rm -it --image=curlimages/curl:8.11.1 --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` oblige Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur. Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Jellyfin n'a **aucun job d'initialisation par défaut**, il n'y a donc rien à reformuler.
- **Les jobs ne peuvent pas lire `/config`.** Le disque est `ReadWriteOnce` et monté par le pod Jellyfin en cours d'exécution ; un job ne peut pas le monter également. Sauvegardez `/config` à l'aide d'un instantané de disque (Lab 17).
- Jellyfin ignore `NGINX_URL` ; le service auxiliaire sert uniquement à démontrer l'URL injectée. Si la segmentation réseau est activée (Lab 6), l'appel au sein de l'espace de noms reste autorisé.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`).

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son fonctionnement, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Déclencheur de build et de déploiement automatisé", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **No** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets correspondants. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit que ce paramètre n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et obserdez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-8}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris les retours arrière. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable et vérifiez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms spécifiques à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** monter le partage NFS partagé à côté de Jellyfin, prouver que les fichiers qui y sont écrits survivent au remplacement d'un pod et comprendre pourquoi l'état propre de Jellyfin en est exclu.

**Vous allez :** activer le protocole NFS sur un nouveau chemin · écrire, redémarrer, lire · confirmer que les données de Jellyfin restent sur `/config` · désactiver à nouveau le protocole NFS.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** le serveur NFS de Services_GCP `RUNNING`.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Résistant aux modifications | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex. '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex. 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour la découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base de la VM GCE NFS intégrée. (par ex. 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

`enable_nfs` est désactivé par défaut sur GKE : l'état de Jellyfin se trouve sur son propre disque (Lab 7). Le partage peut tout de même s'avérer utile pour les **médias** vers lesquels d'autres outils écrivent également.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs      = true
nfs_mount_path  = "/media/shared"     # NOT /config — that is the PVC
nfs_volume_name = "lab-nfs-vol"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `enable_nfs` ne résiste pas aux modifications). Le modèle de pod change et le StatefulSet remplace son pod (le PVC est conservé). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /config  data   and   /media/shared  lab-nfs-vol
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /media/shared /config   # NFS (server:/share/<SERVICE>) and the block disk

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /media/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /media/shared/marker.txt   # lab13-marker
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
```

*Vérifié sur `App_GKE`, Groupe 13 ; non réexécuté sur Jellyfin.* Jellyfin n'utilise pas de Redis — le wrapper épingle `enable_redis = false` — de sorte que sur ce module, le serveur NFS ne transporte rien d'autre que le partage.

#### Explorer plus en détail {#explore-further-9}

- Ajoutez `/media/shared` comme dossier de bibliothèque dans le tableau de bord (**Dashboard → Libraries**) et copiez un fichier dessus depuis un autre pod qui monte le même partage.

#### Points de vigilance {#watch-out-for-11}

- **Ne montez jamais le partage sur `/config`.** SQLite réagit mal sur les systèmes de fichiers réseau ; les bases de données de Jellyfin appartiennent au disque par blocs.
- Le partage est partagé avec le serveur NFS de tout le tenant ; ses contenus ne sont pas supprimés avec l'espace de noms dans tous les cas — vérifiez `/share/<SERVICE>` sur la VM NFS après un nettoyage (teardown).

#### Rétablir {#revert-11}

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** fournir à Jellyfin une bibliothèque multimédia à partir d'un bucket monté avec le pilote CSI GCS Fuse, et chiffrer les buckets du module avec une clé gérée par le client.

**Vous allez :** créer un bucket `media` · le monter en lecture seule sur `/media` · importer des médias et ajouter une bibliothèque · activer le chiffrement CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** la première connexion effectuée (Tâche 2) ; quelques fichiers multimédias personnels.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Résistant aux modifications | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Jellyfin. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. Le bucket de stockage Jellyfin est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée un trousseau de clés KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définir sur 0 pour désactiver. (par ex. 7) |
| `delete_untagged_images` | `true` | Oui | Supprimer automatiquement les images de conteneur sans balise d'Artifact Registry. (par ex. true) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définir sur 0 pour désactiver. (par ex. 30) REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée. Dans un déploiement basé sur un socle, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet là-bas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix = "media"            # -> gs://gcs-<SERVICE>-media
}]
gcs_volumes = [{
  name       = "media"             # matches name_suffix, so bucket_name is derived
  mount_path = "/media"
  readonly   = true                # Jellyfin only reads its media
}]
manage_storage_kms_iam = true      # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux modifications). Un bucket et éventuellement une clé KMS sont créés, et le pod est remplacé avec l'ajout du sidecar Fuse. Environ 8 minutes.
Importez ensuite des médias et ajoutez une bibliothèque :

```bash
gcloud storage cp ./my-media/* "gs://gcs-$SERVICE-media/movies/"
```

Dans le tableau de bord : **Dashboard → Libraries → Add Media Library**, type de contenu *Movies*, dossier `/media/movies`, puis **Scan All Libraries**.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="yaml(default_kms_key,iamConfiguration.publicAccessPrevention)"
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls /media/movies | head'      # your files
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /config                            # still the block disk
```

*Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Jellyfin.* L'ajout d'une bibliothèque à partir du montage n'a pas été testé sur Jellyfin.

#### Explorer plus en détail {#explore-further-10}

- Importez d'autres fichiers et exécutez de nouveau **Scan All Libraries** ; le cache stat de Fuse (60 s par défaut) peut retarder la prise en compte des nouveaux fichiers d'une minute maximum.
- Observez le bucket `gcs-$SERVICE-storage` inutilisé : la configuration de Jellyfin le crée toujours et le monte sur `/config` uniquement lorsque le PVC est désactivé.

#### Points de vigilance {#watch-out-for-12}

- **Ne montez jamais un bucket sur `/config`.** GCS Fuse ne peut pas héberger SQLite — c'est le défaut qu'un test précédent a corrigé. Un chemin de montage GCS ne doit pas non plus être identique au chemin de montage du PVC (vérification au moment du plan).
- `mount_options` remplace la liste par défaut lorsque vous le définissez — redéfinissez `implicit-dirs` et les TTL du cache. Un montage en lecture seule ne nécessite aucune option `uid`/`gid` ; un montage en écriture (pour les illustrations ou les fichiers `.nfo` enregistrés à côté du média) nécessite qu'elles soient définies sur l'utilisateur sous lequel s'exécute Jellyfin (`id` ci-dessus).
- La description de `gcs_volumes` indique que le bucket de stockage Jellyfin "est ajouté automatiquement". Avec le PVC activé (valeur par défaut), il n'est pas monté.
- `storage_buckets` **ne** résiste **pas** aux modifications et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec vos médias**.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient en rien un socle Services_GCP, dont le registre partagé applique sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-media and its objects
manage_storage_kms_iam = false
```

Supprimez d'abord la bibliothèque dans Jellyfin. Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** comprendre pourquoi le seul champ Redis du formulaire de ce module ne change rien.

**Vous allez :** lire la configuration Redis du wrapper · confirmer qu'aucune variable `REDIS_*` ne parvient au pod.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Jellyfin. Transmis au module socle pour des raisons de compatibilité. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; dès qu'il est défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

Jellyfin n'utilise pas Redis. `Jellyfin_GKE/main.tf` transmet `enable_redis = false` au socle
inconditionnellement (les champs `enable_redis`, `redis_host` et `redis_port` sont des champs masqués du groupe 0
qu'il ne transmet pas). `redis_auth` est transmis, mais le socle ne l'utilise que lorsque Redis est activé,
de sorte que sa modification ne change rien.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'   # 0
```

*Le rattachement du wrapper est lu à partir de `Jellyfin_GKE/main.tf` — code uniquement. Un test précédent a mesuré
l'ancienne valeur par défaut de `enable_redis = true` comme étant inerte : aucun `REDIS_HOST` n'est parvenu au conteneur.* Le
comportement d'injection lorsque Redis est activé est vérifié sur `App_GKE`, Groupe 15.

#### Rétablir {#revert-13}

Rien à annuler ; laissez `redis_auth` vide.

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Jellyfin et constater que, sur ce module, les paramètres de base de données sont acceptés avant d'être ignorés.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · activer la rotation et observer la
réussite de l'apply sans qu'aucun élément ne soit créé · identifier les champs de ce groupe qui sont sans effet sur Jellyfin.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencée — Jellyfin n'a pas de base de données SQL. Transmise au socle pour des raisons de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Elle régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de la base de données soit réexécuté manuellement (il est idempotent). Il ne s'agit PAS du même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Jellyfin n'a pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencée — Jellyfin n'a pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — Jellyfin n'a pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Jellyfin n'a pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Jellyfin n'a pas de base de données SQL. |
| `db_name` | `"jellyfindb"` | Oui | Non référencé — Jellyfin n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"jellyfinuser"` | Oui | Non référencé — Jellyfin n'a pas de base de données SQL. Transmis au module socle pour des raisons de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** La configuration de Jellyfin fixe le moteur à `NONE`, de sorte que le socle
ne détecte aucune base de données et n'en crée aucune, pas plus qu'aucun utilisateur, secret de mot de passe, sidecar proxy ou job
de base de données. `database_password_length`, la paire `mysql_plugins`, `db_name`, `db_user` et les
alias `db_*_env_var_name` ne modifient donc rien, et `rotation_propagation_delay_sec` n'est lu
que par la rotation.

**Contrairement à la plupart des modules sans base de données, les vérifications (guards) du plan ne s'activent pas ici.** Le socle refuse
la rotation, le SQL personnalisé et le proxy lorsque son entrée `database_type` est `"NONE"`, mais
`Jellyfin_GKE/main.tf` ne transmet jamais `database_type`, de sorte que le socle vérifie sa propre valeur par défaut
(`"POSTGRES"`) et laisse passer ces éléments. Les fonctionnalités ne trouvent alors aucune base de données et ne créent rien. L'importation d'une
sauvegarde ne fait pas partie de ces cas : pour un site sans base de données, elle restaure la sauvegarde de fichiers (Lab
17).

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_auto_password_rotation = true
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. L'apply réussit et ne crée rien : la rotation nécessite une instance Cloud SQL détectée.
Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                  # no db-* jobs
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~rotat AND metadata.name~$SERVICE"   # none
```

*Vérifié sur Homepage_GKE (exécuté de manière représentative le 2026-11-18), qui utilise le même socle sans base de données ; non réexécuté sur Jellyfin.* La vérification manquante est lue à partir de `Jellyfin_GKE/main.tf` et `App_GKE/validation.tf` —
*code uniquement*.

#### Points de vigilance {#watch-out-for-13}

- Un apply réussi ici prouve qu'aucune rotation n'a eu lieu — il n'y a pas de mot de passe. Ne l'interprétez pas comme
  une fonctionnalité active.
- `database_type` est un champ masqué du groupe 0 qui n'est pas transmis ; Jellyfin n'a pas besoin de base de données.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
```

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque de Jellyfin sans base de données, et
> apprendre à protéger `/config` à l'aide d'un instantané (snapshot) personnel.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de conservation de ses archives · effectuer un instantané du
disque `/config`.
**Temps :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour les sauvegardes automatisées (ex. : '0 2 * * *' pour une exécution quotidienne à 2 h du matin). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **No** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (ex. : false) |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (ex. : 'tar') |
| `backup_uri` | `""` | **No** | Non utilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

**Ce qui s'applique ici.** Jellyfin n'ayant pas de base de données Cloud SQL, le socle ne crée aucun CronJob `db-export`.
À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution
prend un instantané du disque situé derrière `/config` (`data-$SERVICE-0`) pendant que Jellyfin s'exécute, crée un
disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive`, qui lit ce disque en lecture seule ;
le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à ce
moment précis (`nfs_files/`) et, pour chaque base de données SQLite, une copie ouverte et vérifiée
(`sqlite_copies/`). Les buckets du site sont copiés dans ce même bucket (`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie du bucket : lorsqu'une nouvelle archive
est terminée, il supprime les archives présentes dans `backups/` qui sont plus anciennes que le nombre de jours spécifié, tout en conservant systématiquement
les trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` permet de restaurer une telle archive dans un **nouveau** site : déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`) dans son bucket de sauvegardes,
puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod exécute alors une première étape `files-import` avant le
démarrage de Jellyfin, ne décompresse jamais par-dessus des fichiers existants et effectue son travail une seule fois. Ne l'activez pas pour un site
en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque contenant déjà des fichiers, et le pod ne
démarre pas. Elle lit exclusivement depuis le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu
par cette étape, et `backup_uri` est déclaré dans le formulaire de ce module mais n'est jamais transmis au socle.

Le disque de ce module utilise la classe de stockage `rad-hdd-rwo` par défaut : un disque dur
(`pd-standard`) d'une classe créée par le socle, car un disque de la classe propre de GKE `standard` ne peut pas
faire l'objet d'un instantané. Un site créé avant cette modification conserve son disque `standard`, et son job de sauvegarde
échoue avec un message se terminant par « THIS SITE HAS NO BACKUP » ; consultez le [guide du
module](../modules/Jellyfin_GKE.md). La sauvegarde par instantané d'un nouveau disque `rad-hdd-rwo` a été exécutée sur
Radicale, et non sur Jellyfin ; référez-vous à la première exécution planifiée : `kubectl get jobs -n "$NS" -l
job-type=files-export`.

*Lu à partir du code du socle (le [guide d'App_GKE](../modules/App_GKE.md), Groupe 17, le
décrit) ; non exécuté sur Jellyfin.*

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Seul le paramètre de conservation du job de sauvegarde est modifié ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de Jellyfin.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de sauvegardes ;
ce qui suit permet d'effectuer une seconde copie au moment de votre choix. Tout se trouve sur le disque situé derrière `/config`.
Faites-en un instantané :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
DZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "jellyfin-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$DZONE" --project="$PROJECT"
```

Un instantané d'un serveur Jellyfin en cours d'exécution est cohérent au niveau des crashs (crash-consistent), et non au niveau de l'application (application-consistent) : SQLite peut être
en cours d'écriture. Pour obtenir une copie propre, réalisez l'opération lorsqu'aucun utilisateur ne streame et qu'aucun scan n'est en cours. *Code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- Les instantanés ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).
- Le bucket de sauvegardes est supprimé avec le déploiement, de même que les archives planifiées qu'il contient : veillez à copier
  celles que vous souhaitez conserver vers un autre emplacement au préalable.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** constater que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter avec Jellyfin.

**Vous allez :** soumettre la fonctionnalité et constater qu'elle ne crée rien.
**Temps :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Jellyfin (pas de base de données SQL). (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Jellyfin. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Jellyfin. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. Non applicable à Jellyfin. (ex. : false) |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Jellyfin n'en a pas — ses fichiers SQLite se trouvent dans `/config`.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Comme dans le lab 16, la garde `database_type` du socle ne se déclenche pas sur ce module, et le job de script a besoin d'une base de données découverte, donc l'apply réussit et ne crée aucun job. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -i sql      # nothing
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # 200
```

*Vérifié sur Homepage_GKE (exécution représentative du 18/11/2026), qui exécute le même socle sans base de données ; non réexécuté sur Jellyfin.*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre le répartiteur de charge global (load balancer) de l'API Gateway par lequel Jellyfin est publié par défaut — son certificat `nip.io`, sa sonde de santé (health check) et son IP statique — et le déplacer vers votre propre domaine.

**You will :** relire le Gateway déjà créé par la ligne de base · voir sa sonde de santé refléter la sonde de vivacité de Jellyfin · ajouter votre propre domaine · apprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat prend l'essentiel du temps) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est obligatoire lorsque enable_nfs est à true. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['jellyfin.example.com']). |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laisser vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (ex. : 'dev') |

#### Étape 1 — Configurer {#step-1--configure-16}

La ligne de base a déjà le Gateway activé (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour le relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["media.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (attention : `application_domains` n'est pas update-safe). Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et parcourez le nouvel hôte une fois le DNS résolu. Jellyfin dessert l'hôte que vous utilisez ; les clients qui découvrent le serveur peuvent annoncer l'adresse apprise depuis la requête, connectez-les donc en utilisant l'hôte que vous conservez.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200 once the certificate is ACTIVE
kubectl get svc "$SERVICE" -n "$NS"                                # ClusterIP, no external IP
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le protocole TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. *Vérifié sur `App_GKE`, Groupe 19 ; non réexécuté sur Jellyfin.*

#### Pour aller plus loin {#explore-further-11}

- **Désactiver le Gateway** (`enable_custom_domain = false`) : le Gateway, le certificat et l'IP globale sont supprimés, une IP régionale `$SERVICE-lb-ip` est réservée, et le Service devient un `LoadBalancer` L4 en HTTP simple. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-le ensuite. *Code uniquement sur Jellyfin.*
- **Privé uniquement :** `service_type = "ClusterIP"` avec `enable_custom_domain = false` ne laisse aucune adresse externe ; accédez à Jellyfin avec `kubectl port-forward`. *Code uniquement sur Jellyfin.*
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse le Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-15}

- **Le Gateway rend Jellyfin public.** Rien en amont ne vérifie l'identité à moins d'activer l'IAP (Lab 20). Les comptes propres de Jellyfin constituent le contrôle d'accès — changez d'abord le mot de passe généré (Tâche 2) et utilisez des mots de passe robustes.
- `network_tags` est fusionné dans une valeur que rien ne lit ; le modifier n'a aucun effet.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas de certificat.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous auriez créé.

---

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** placer une authentification Google, limitée à des utilisateurs ou des groupes nommés, en amont de Jellyfin.

**Vous allez :** créer un client OAuth · activer l'IAP sur le Gateway · voir une requête anonyme redirigée vers la connexion Google.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement).

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via le Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. (ex. : false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via l'IAP (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via l'IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour l'IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour l'IAP. Requis lorsque enable_iap est à true. |

**Ce dont l'IAP a besoin ici.** Le Gateway, que ce module possède par défaut, et un client OAuth personnel. L'e-mail de support appartient à l'écran de consentement de ce client, il n'y a donc pas de champ dédié dans le formulaire.

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **API et services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **API et services → Identifiants → Créer des identifiants → ID client OAuth**, type **Application Web**. Créez-le, puis modifiez-le pour ajouter l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (avec le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, et rien n'est modifié. Une liste vide d'utilisateurs et de groupes est également refusée. Renseignez ensuite tous les champs et effectuez un **Update**. Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `$URL` dans un navigateur en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la page de connexion propre de Jellyfin. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé.

*Vérifié sur `App_GKE`, Groupe 20 ; non réexécuté sur Jellyfin.*

#### Points de vigilance {#watch-out-for-16}

- Le droit de traverser l'IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- L'IAP protège uniquement le chemin du **Gateway**. `service_type = "NodePort"` ne se trouve pas derrière.
- Les applications mobiles et TV de Jellyfin ne peuvent pas finaliser une connexion Google en amont de l'API, l'IAP est donc destiné à un usage exclusif via navigateur.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Supprimez le client OAuth dans la console si vous n'en avez plus l'utilité.

---

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle avec un certificat `nip.io` même sans le Lab 19) · trouver la stratégie associée au service de backend de la passerelle · observer les sondes SQLi/XSS passer du code 200 au code 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans redéployer | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une stratégie de sécurité Cloud Armor au backend GKE Ingress. Nécessite que enable_custom_domain soit à true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'il est désactivé, aucune stratégie n'est attachée. |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = false
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (attention : `enable_cloud_armor` ne permet pas la modification sans redéployer). La passerelle de base existe déjà, seule la stratégie est donc créée et attachée ; l'adresse ne change pas. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 ; non rejoué sur Jellyfin.*

#### Pour aller plus loin {#explore-further-12}

- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de stratégie — seule la stratégie propre au module est systématiquement attachée.
- **La règle basée sur le débit peut bloquer un client actif.** Une application TV parcourant une bibliothèque volumineuse, ou plusieurs appareils domestiques derrière une même IP, envoient de nombreuses requêtes rapidement. Ajoutez ce réseau à `admin_ip_ranges` si le streaming commence à échouer avec les erreurs `429`/`403`.
- `enable_cdn` n'active pas la mise en cache sur GKE (la stratégie de backend de la passerelle ne comporte aucun champ CDN) ; elle force uniquement le chemin de la passerelle. Les flux et l'API de Jellyfin sont spécifiques à chaque utilisateur ; ne les mettez pas en cache.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
```

La stratégie est détachée et supprimée. La passerelle reste en place, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit (ou refuse honnêtement de construire) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé ou non.
**Durée :** 15 min · **Coût :** volume accru pour Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable sans redéployer | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Activer l'application du périmètre VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque cette option est activée, les violations VPC-SC sont consignées mais non bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Activer les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads synced secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties (Outputs) de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Endroit où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Jellyfin.*

#### Pour aller plus loin {#explore-further-13}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit s'appliquent **à l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures de Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget d'interruption et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** — pour Jellyfin, ne le faites pas : conservez `min_instance_count = max_instance_count = 1`, car chaque réplica supplémentaire constitue un serveur Jellyfin distinct et vide sur son propre disque (Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, la mise à l'échelle relève donc d'une modification de configuration et non d'un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité dans le cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image conteneur est reconstruite avec Cloud Build et le StatefulSet remplace son pod (courte interruption ; Jellyfin migre ses bases de données sur `/config` au démarrage). Prenez d'abord un instantané (snapshot) du disque (Lab 17).

4. **Redémarrer les pods** pour appliquer les secrets pivotés ou une image redéployée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~jellyfin"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Vérifier l'espace disque utilisé** avant qu'il ne soit saturé (les métadonnées, les illustrations et les caches de transcodage augmentent avec la bibliothèque) :

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /config; du -sh /config/* 2>/dev/null'
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Jellyfin server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="jellyfin"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → Jellyfin Media Server - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche l'utilisation du processeur et de la mémoire ainsi que le nombre de redémarrages par réplica.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (Labs 19–21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les logs de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet réel.

- **Le apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en effectuant un emprunt d'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes traitaient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'attribution de l'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff :** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde**, et non un problème de mémoire saturée (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un littéral 200 au niveau du pod (Lab 2, étape 3).
- **Les bibliothèques ont disparu et seul l'utilisateur `admin` existe :** le pod n'utilise pas le PVC à l'emplacement `/config`. Vérifiez `kubectl get pvc -n "$NS"` et `df -h /config` dans le pod (Lab 7) ; `stateful_pvc_enabled` doit rester `true` et `stateful_pvc_mount_path` `/config`.
- **`database is locked` ou `malformed` dans le log de Jellyfin :** un élément autre que le disque en bloc prend en charge `/config` (un montage GCS ou NFS), ou deux processus Jellyfin le partagent. Conservez un seul réplica (Lab 4) et le PVC (Lab 7).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot à froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de ne pas s'exécuter silencieusement.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (attendez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification d'intégrité de la Gateway nécessite un littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** vérifiez la section *Attention à* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la seconde exécution a réussi les deux fois.
- **Échec du build ou de la mise en miroir d'image :** examinez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le pod s'exécute en tant que compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les particularités propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes, **ainsi que le disque `/config` (tout l'état de Jellyfin)**, les secrets Secret Manager, les buckets GCS y compris tout bucket de média ajouté dans le Lab 14, les Jobs Kubernetes, la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Instantanés de disque `jellyfin-lab-…` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement, si vous les avez créés | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique du projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Jellyfin pour les tâches 3 à 6 {#jellyfin-specific-notes-for-tasks-36}

- **`/config` est le déploiement.** Les utilisateurs, les bibliothèques, l'historique de visionnage, les plugins et les paramètres résident tous sur le PVC `data-$SERVICE-0`. Ne désactivez jamais le PVC et ne déplacez jamais son chemin de montage (Lab 7), et effectuez un instantané de celui-ci avant les mises à niveau (Lab 17).
- **Public dès le premier déploiement.** L'administrateur `admin` existe déjà ; modifiez son mot de passe généré immédiatement (Task 2).
- **Un seul réplica.** Chaque réplica du StatefulSet possède son propre disque et son propre Jellyfin (Lab 4).
- **Les médias sont séparés.** Les bibliothèques pointent vers ce que vous avez monté (Lab 14 ou Lab 13) ; le module ne fournit aucun stockage de médias qui lui soit propre.
- **`enable_api_key` ne protège rien.** La clé générée parvient au pod sous un nom de variable que Jellyfin ne lit pas (Lab 3) ; créez les clés d'API dans **Dashboard → API Keys**.
- **Suppression (Tear-down).** La suppression du déploiement supprime l'espace de noms — ainsi que le disque `/config` — ainsi que les buckets (`force_destroy`). Effectuez d'abord un instantané du disque.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

Plusieurs d'entre elles sont déclarées mais **non transmises** par `Jellyfin_GKE/main.tf`, leur définition n'a donc aucun effet ici : `database_type` (le socle vérifie alors sa propre valeur par défaut `"POSTGRES"` — voir le lab 16), `sql_instance_name`, `sql_instance_base_name`, `application_database_name`, `application_database_user`, `enable_postgres_extensions`, `postgres_extensions`, `enable_redis` (désactivé), `redis_host`, `redis_port`, `iap_support_email` (sans effet ; IAP utilise votre propre client OAuth, lab 20), les sept tailles `quota_*` (lab 8), `enable_topology_spread`, `topology_spread_strict`, `extra_service_ports`, `container_image`, `container_image_source`, `container_build_config`, `container_port`, `container_protocol`, `container_resources` (utilisez `cpu_limit`/`memory_limit`), `cloudsql_volume_mount_path`, `network_name`, `prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`, `enable_multi_cluster_service`, `binauthz_evaluation_mode`, `job_execution_wait_timeout`, `job_active_deadline_seconds` et `explicit_secret_values`.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (ex. : « Jellyfin GKE : Déployer le serveur multimédia auto-hébergé Jellyfin sur GKE Autopilot. ») |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (ex. : ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Mappe explicitement les ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer les bascules create_* de Services_GCP qui doivent être activées lors du provisionnement automatique ou de la mise à jour du déploiement partagé de Services_GCP pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester à faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `75` | **Non** | Spécifie le coût du module. (ex. : 50) |
| `require_credit_purchases` | `false` | **Non** | À définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement efface toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | À définir sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. À définir sur false pour permettre un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (ex. : "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | `"Jellyfin Media Server on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine la provenance de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement un URI d'image existant, ou 'custom' pour compiler l'image à partir des sources. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `8096` | Oui | Port TCP sur lequel le conteneur Jellyfin écoute. Pour Jellyfin, il s'agit toujours de 8096 (défini via Jellyfin_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Jellyfin. Lorsqu'il est défini, surcharge cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build (Build Config). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Jellyfin n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour la découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (ex. : '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (ex. : '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Jellyfin n'a pas de base de données SQL ; le type de base de données est fixé à NONE par Jellyfin_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Jellyfin n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée. Non référencé — Jellyfin n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"jellyfindb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — Jellyfin n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données à partir du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"jellyfinuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Jellyfin n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Non référencé — Jellyfin n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Jellyfin n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints Kubernetes. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.tar"` | Oui | Chemin de la sauvegarde de fichiers à restaurer, dans le bucket de sauvegardes de ce déploiement (par exemple `backups/backup-<time>.tar.gz`). Lu uniquement lorsque `enable_backup_import` est à true (lab 17). |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la machine virtuelle NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'à l'expiration du délai maximal externe du build. Définissez-le au moins sur la propre durée d'exécution du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le même service que ce module produisait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **No** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget temporel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, le premier job après une période d'inactivité attend donc qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. Il s'agit également d'un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, c'est donc la valeur par défaut d'App_GKE qui s'applique — le même motif inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les équipes et étiqueter chaque ressource pour l'attribution des coûts, puis observer le tableau de bord et les alertes générés |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans modifier les noms des ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner Jellyfin pour les analyses et le transcodage, comprendre pourquoi il doit rester à un seul réplica, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration simple et des secrets de Secret Manager dans le pod Jellyfin, et observer le déplacement automatique des valeurs sensibles vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Sécuriser l'espace de noms avec une NetworkPolicy, ajuster les délais d'arrêt et de déploiement, et maintenir le fonctionnement du chemin d'accès de la Gateway |
| Lab 7 — StatefulSet / PVC | Examiner le StatefulSet et le disque `/config` déjà présents dans le socle, et **prouver** que Jellyfin survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec un ResourceQuota, et découvrir les tailles de quota configurables dans ce module |
| Lab 9 — Reliability | Comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un Jellyfin à réplica unique |
| Lab 10 — Observability | Lire et ajuster les sondes `/health` de Jellyfin (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire doté d'une URL injectée aux côtés de Jellyfin |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé à côté de Jellyfin, prouver que les fichiers qu'il contient persistent après un redémarrage, et comprendre pourquoi l'état propre de Jellyfin n'y est pas stocké |
| Lab 14 — Cloud Storage | Monter un bucket multimédia dans Jellyfin avec GCS Fuse, y ajouter une bibliothèque et chiffrer les buckets avec des clés CMEK |
| Lab 15 — Redis Cache | Comprendre pourquoi l'unique champ Redis de ce formulaire ne modifie en rien le comportement de Jellyfin |
| Lab 16 — Database Backend | Confirmer l'absence de base de données Cloud SQL et constater que les paramètres de base de données s'affichent en vert sans aucun effet |
| Lab 17 — Backup & Maintenance | Découvrir comment la sauvegarde planifiée des fichiers protège ce site sans base de données, et créer vous-même un snapshot du disque `/config` de Jellyfin |
| Lab 18 — Custom SQL Scripts | Conster que les scripts SQL personnalisés n'ont aucune base de données sur laquelle s'exécuter avec Jellyfin |
| Lab 19 — Access & Networking | Consulter l'équilibreur de charge Gateway par lequel Jellyfin est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google, restreinte à des utilisateurs ou groupes nommés, avant d'accéder à Jellyfin, et voir quels clients se trouvent bloqués par cette mesure |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des journaux du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
