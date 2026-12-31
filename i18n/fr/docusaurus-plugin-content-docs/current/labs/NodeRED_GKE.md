---
title: "NodeRED sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer NodeRED sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/NodeRED_GKE.md @ ce7fdd13 sha256:01385de121c7 -->

# Node-RED sur GKE Autopilot — Guide de lab {#node-red-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/NodeRED_GKE)**

## Vue d'ensemble {#overview}

**Durée estimée :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont une grande partie passée à attendre la construction de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

Node-RED est un outil de programmation visuelle open-source basé sur des flux : vous reliez des nœuds entre eux dans un éditeur de navigateur pour connecter des appareils, des API et des services, et le moteur d'exécution exécute ces flux. Le module **Node-RED on GKE Autopilot** construit une image de surcouche légère avec Cloud Build (`FROM nodered/node-red:<NODERED_VERSION>` ; le `application_version = "latest"` par défaut est épinglé à `5.0.9` par le module) qui ajoute un fichier, `rad-settings.js`, transmis à Node-RED avec `--settings`. Ce fichier charge `/data/settings.js` lorsqu'il existe (sinon, les valeurs par défaut intégrées de Node-RED) et, à moins que ces paramètres ne définissent déjà `adminAuth`, **exige une connexion à l'éditeur** : utilisateur `admin`, mot de passe provenant de la variable d'environnement `NODE_RED_ADMIN_PASSWORD`. Le mot de passe est généré par le module (24 caractères) et stocké dans Secret Manager ; sans lui, Node-RED refuse de démarrer plutôt que de servir un éditeur ouvert. Le module exécute Node-RED sous la forme d'un **Deployment** à réplica unique sur le cluster GKE Autopilot partagé, à l'écoute sur le port **1880**, avec le partage **NFS** monté sur **`/data`** — le répertoire utilisateur de Node-RED, où il conserve ses flux, ses identifiants de flux, ses nœuds installés et ses paramètres. Il n'y a **pas de base de données** (`database_type = "NONE"`) ni de proxy Cloud SQL. L'application est publiée via une passerelle (Gateway) avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`. Il s'agit d'une surcouche légère : les éléments spécifiques à Node-RED (le Dockerfile, `rad-settings.js`, le secret du mot de passe administrateur et les variables d'environnement `NODE_RED_ENABLE_SAFE_MODE=false`, `NODE_RED_ADMIN_USERNAME=admin`) proviennent de la configuration de l'application Node-RED partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab consiste à exploiter le **module GKE et la plateforme Google Cloud**, et non à créer des flux. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la connexion à l'éditeur avec le mot de passe généré. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes configurer → apply → vérifier → explorer → revenir en arrière (revert). Deux groupes (database, custom SQL) n'ont rien à faire car il n'y a pas de base de données ; leurs labs expliquent pourquoi et montrent les mécanismes de protection. Ce module ne comporte pas de Groupe 8 (quota de ressources) sur son formulaire, il n'y a donc pas de Lab 8.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Node-RED avec les valeurs par défaut, se connecter à l'éditeur avec le mot de passe généré et trouver chaque ressource créée | 45–60 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Node-RED, comprendre pourquoi il doit rester à un seul réplica et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (plus de pods, brièvement) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Ajuster l'affinité du Service Kubernetes, le calendrier de déploiement et la période de grâce, et verrouiller l'espace de noms avec une NetworkPolicy pendant que Node-RED continue de servir | 30 min | Non | Le maillage de services nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet avec un disque persistant par pod aux côtés du partage NFS et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Node-RED à réplica unique n'obtient pas de PodDisruptionBudget, et ce qu'un PDB fait une fois qu'il y a deux pods | 20 min | Oui (un deuxième pod, brièvement) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Relire le partage NFS qui héberge `/data` de Node-RED, prouver qu'un fichier qui s'y trouve survit au remplacement d'un pod, et voir pourquoi le déplacement du point de montage vide l'éditeur | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de Node-RED et le chiffrer avec CMEK | 30 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Lire exactement quelles variables Redis le module injecterait, et pourquoi Node-RED ne les utilise pas | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration "sans base de données" de Node-RED et les protections au moment du plan qui la maintiennent cohérente | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Voir comment le dossier de Node-RED sur le disque partagé est sauvegardé sans base de données, et comment conserver vous-même une copie de vos flux et de `/data` | 15 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Node-RED, qui ne dispose pas de base de données SQL | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API par lequel Node-RED est publié par défaut, son certificat `nip.io` et sa sonde de santé (health check), et ajouter votre propre domaine | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Node-RED depuis la plateforme RAD, se connecter à son éditeur avec le mot de passe généré et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Prouver que le répertoire `/data` de Node-RED se trouve sur le partage NFS partagé et survit au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="nodered"            # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="deploy/$SERVICE"                # Node-RED runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous procurent : un pod Node-RED (CPU `500m` / limites `512Mi`) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **Deployment** doté de la stratégie de déploiement progressif **Recreate** (déduite car NFS est monté) ; le partage NFS commun monté sur `/data` (`enable_nfs = true`, `nfs_mount_path = "/data"`) ; pas de base de données, pas de proxy Cloud SQL et pas de Redis (`database_type = "NONE"`, `enable_redis = false`) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; le mot de passe de l'éditeur dans Secret Manager (`secret-<tenant><hash>-nodered-admin-password`), synchronisé dans l'espace de noms ; et les buckets `gcs-<service>-data` (l'entrée `storage_buckets` par défaut du module), `gcs-<service>-storage` (ajouté par la configuration de Node-RED) et `gcs-<service>-backups`. Rien ne monte les buckets.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Node-RED (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie Services_GCP d'abord si le projet ne l'a pas, puis build l'image conteneur wrapper avec Cloud Build (`FROM nodered/node-red:5.0.9` plus `rad-settings.js`), crée le secret du mot de passe administrateur, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, puis le Deployment et la Gateway. Node-RED crée ses propres fichiers dans `/data` au premier démarrage ; il n'y a pas de job d'initialisation. Un premier déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un seul pod (`1/1` — pas de sidecar proxy), aucun PVC, aucun job, le CronJob `$SERVICE-files-export` (Lab 17), et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est activée, le service Node-RED est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(requis)* | **Non** | L'ID de projet d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-west2'). Utilisé comme secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/` (la page de l'éditeur) est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) et de la vérification de santé de la Gateway, qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                  # 200
   curl -s "${URL}/auth/login"; echo                                    # {"type":"credentials",…}
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/flows"             # 401 without a token
   ```

   *HTTP 200 a été enregistré dans la référence 2026-08-12, avant que la connexion à l'éditeur n'existe. Les réponses `/auth/login` et `/flows` ont été observées sur NodeRED_CloudRun le 2026-11-18 ; code uniquement sur GKE.*

   > Un certificat géré par Google et une passerelle (Gateway) flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Lire le mot de passe de l'éditeur.** Il est généré par le module et n'est affiché nulle part ailleurs :

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="secret-${PREFIX}-${APP}-admin-password"
   ```

3. **Se connecter.** Ouvrez `$URL` dans un navigateur. Node-RED affiche sa boîte de dialogue de connexion ; connectez-vous en tant qu'**`admin`** avec ce mot de passe. L'éditeur s'ouvre avec un onglet de flux vide. Glissez un nœud **inject** et un nœud **debug** sur la zone de dessin, reliez-les, cliquez sur **Deploy**, puis cliquez sur le bouton d'injection et observez le message dans la barre latérale de débogage — cela prouve que le runtime exécute des flux, et pas seulement que la page se charge. *Code uniquement sur GKE ; la même connexion a été vérifiée sur NodeRED_CloudRun.*

   Pour vérifier la connexion à partir de la ligne de commande à la place (flux de jeton de l'API d'administration de Node-RED) :

   ```bash
   PW=$(gcloud secrets versions access latest --project="$PROJECT" --secret="secret-${PREFIX}-${APP}-admin-password")
   TOKEN=$(curl -s "${URL}/auth/token" -d client_id=node-red-admin -d grant_type=password \
     -d scope='*' -d username=admin --data-urlencode "password=${PW}" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer ${TOKEN}" "${URL}/flows"   # 200
   ```

4. **Vérifier ce qui a été indiqué à Node-RED** (noms pour le secret uniquement) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in NODE_RED_ENABLE_SAFE_MODE NODE_RED_ADMIN_USERNAME REDIS_HOST DB_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -x NODE_RED_ADMIN_PASSWORD'
   ```

   Attendu : `NODE_RED_ENABLE_SAFE_MODE=false`, `NODE_RED_ADMIN_USERNAME=admin`, `REDIS_HOST` et `DB_HOST` vides, un `NFS_SERVER_IP`, et le nom `NODE_RED_ADMIN_PASSWORD` présent. *Code uniquement.*

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # just the nodered container
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /data            # an NFS filesystem (server:/share/<SERVICE>)
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -la /data           # flows.json, .config.*.json, node_modules, …
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Attendez-vous aux trois buckets répertoriés dans la tâche 1 et au secret `secret-<tenant><hash>-nodered-admin-password`. Node-RED écrit `flows.json` uniquement après votre premier **Deploy** depuis l'éditeur. *Code uniquement.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des destinataires des alertes de surveillance. (par ex. ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources créées par ce module. (par exemple, &#123; env = "prod", team = "engineering" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service et les compartiments (buckets). Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Node-RED - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non rejoué sur Node-RED.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de requête et de processeur (CPU) bouger.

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

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Durée :** 10 min · **Coût :** nul · **Prérequis / configuration externe :** Le `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"nodered"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes, Artifact Registry et les secrets Secret Manager. Doit être en minuscules sans espaces. (par ex. 'nodered') |
| `application_display_name` | `"Node-RED"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface utilisateur de la plateforme et les tableaux de bord de surveillance. (par ex. 'Node-RED') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Remplit les annotations du déploiement Kubernetes. (par ex. 'Node-RED - Programmation par flux pour l'IoT et l'automatisation d'événements') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image conteneur. Correspond au tag Docker Hub nodered/node-red. (par ex. 'latest', '4.0.9') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Node-RED (lab)"                    # shows up in the dashboard title
application_description  = "Node-RED lab deployment"           # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Node-RED (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non rejoué sur Node-RED.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur un tag de version Node-RED publié en tant que `nodered/node-red:<tag>` (vérifiez d'abord sur Docker Hub — le build échoue sur un tag qui n'existe pas ; `latest` est épinglé à `5.0.9` par le module, et l'exemple du champ lui-même `4.0.9` constituerait une rétrogradation). Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image re-buildée sous un tag réutilisé est tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La version de référence utilise la stratégie **Recreate** (NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre. Les flux et les nœuds installés restent sur le partage et sont repris par la nouvelle version.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Node-RED"
application_description  = "Node-RED - Flow-based programming for IoT and event automation"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième réplica · allonger le délai d'expiration (timeout) de l'équilibreur de charge · redimensionner le conteneur de l'application et voir le pod remplacé par la nouvelle taille · voir le plan refuser un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque réplica supplémentaire est facturé pour ses requêtes CPU/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `container_image_source` | `"custom"` | **No** | Détermine la provenance de l'image de conteneur. 'custom' (par défaut) compile nodered/node-red avec le fichier de paramètres de RAD, ce qui nécessite une connexion d'éditeur. 'prebuilt' déploie container_image tel quel, SANS connexion d'éditeur sauf si votre image configure adminAuth (par ex., 'prebuilt' ou 'custom'). |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE (par ex., 1). |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods. Les flux Node-RED étant dotés d'un état (stateful), gardez cette valeur basse à moins d'utiliser un stockage de contexte externe (par ex., 1). |
| `container_image` | `"nodered/node-red:latest"` | Yes | URI complet de l'image de conteneur à déployer. Utilisé lorsque container_image_source est défini sur 'prebuilt' (par ex., 'nodered/node-red:latest'). |
| `container_port` | `1880` | Yes | Port TCP sur lequel Node-RED écoute à l'intérieur du conteneur. La valeur par défaut est 1880. |
| `container_resources` | see `variables.tf` | Yes | Requêtes et limites de ressources CPU et mémoire pour le conteneur Node-RED. Exemple : &#123; cpu_limit = "500m", memory_limit = "512Mi" }. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build pour Cloud Build lorsque container_image_source est défini sur 'custom'. Définissez enabled = false pour une image pré-construite. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis Docker Hub vers Artifact Registry avant le déploiement. Recommandé pour éviter les limitations de taux (rate limits). |
| `enable_cloudsql_volume` | `false` | Yes | Non utilisé par Node-RED (aucune base de données requise). Conservé pour la compatibilité de l'API avec App_GKE. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Non utilisé par Node-RED. Conservé pour la compatibilité de l'API avec App_GKE. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Kubernetes Service. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA), qui ajuste automatiquement les requêtes de CPU et de mémoire pour les pods. Recommandé pour GKE Autopilot. |
| `timeout_seconds` | `300` | Yes | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend (par ex., 300). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pods are replaced with the new size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le pod est remplacé par la nouvelle taille (Recreate, attendez-vous donc à une courte interruption). Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 réplicas en une minute ou deux. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size the running pods have
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA affiche `2/5`, deux pods s'exécutent et les colonnes de ressources affichent les nouvelles requêtes et limites (Autopilot peut arrondir une taille à une valeur autorisée).

*La partie HPA est vérifiée sur `App_GKE`, Groupe 4 ; les nouvelles tailles sont lues depuis le code du socle (`App_GKE/container_sizes.tf`). Non réexécuté sur Node-RED.*

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` tout en activant `min_instance_count = 2`. La mise à jour échoue au plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image préconstruite :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez-le pour voir le message. Une véritable image préconstruite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- **Node-RED doit exécuter un seul réplica.** Les deux pods montent le même partage `/data` et chaque runtime charge et **exécute chaque flux** — deux minuteurs d'injection se déclenchent, deux points de terminaison HTTP-in répondent, et un flux déployé depuis l'éditeur n'atteint que le pod que votre navigateur a touché par hasard. Traitez l'étape à deux pods ci-dessus comme un exercice de mise à l'échelle et rétablissez-la immédiatement. *Code uniquement.*
- **`container_image_source = "prebuilt"` supprime la connexion de l'éditeur.** Cela ignore le build du wrapper, de sorte que `rad-settings.js` n'est jamais ajouté et l'éditeur est accessible à toute personne disposant de l'URL, à moins que votre propre image ne configure `adminAuth`. Conservez `custom`.
- `enable_cloudsql_volume` doit rester `false` : avec `database_type = "NONE"`, le plan le refuse (Lab 16).

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA redimensionne l'application à un seul réplica, qui est remplacé par la taille d'origine.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement en texte clair injectées dans le pod GKE au moment de l'exécution (par ex., &#123; NODE_RED_ENABLE_PROJECTS = "true", NODE_OPTIONS = "--max-old-space-size=256" }). |
| `secret_environment_variables` | `{}` | Yes | Références de secrets Secret Manager injectées en tant que variables d'environnement dans le pod GKE. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's' (par ex., '2592000s' pour 30 jours). |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/lab"  # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/lab / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/lab
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "secret-${PREFIX}-${APP}-admin-password" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un `secretKeyRef` non résoluble empêche un pod de démarrer. Node-RED ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. Un flux peut lire n'importe laquelle d'entre elles avec une propriété **env** (`$env('LAB_GROUP')` dans une expression JSONata). *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Node-RED.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- **Ne remplacez pas `NODE_RED_ADMIN_PASSWORD`** via ces maps. Pour modifier le mot de passe de l'éditeur, ajoutez une nouvelle version à `secret-<tenant><hash>-nodered-admin-password` et redémarrez le pod (Tâche 3).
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

> **Objectif :** Définir la manière dont la charge de travail est exposée dans le cluster et dont elle se déploie, et isoler l'espace de noms avec une NetworkPolicy sans couper le trafic légitime.

**Vous allez :** commuter l'affinité de session · définir le délai de grâce (grace period) et le délai d'expiration du rollout · activer la segmentation réseau et prouver que Node-RED dessert toujours le trafic via la Gateway.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin de socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `service_type` | `"LoadBalancer"` | **No** | Type de service Kubernetes. Utilisez 'LoadBalancer' pour un accès externe ou 'ClusterIP' pour un accès interne uniquement. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false, et laissez enable_cdn et enable_cloud_armor désactivés (par ex., 'ClusterIP', 'LoadBalancer'). |
| `workload_type` | `null` | **No** | Contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour des réplicas sans état ou 'StatefulSet' pour un stockage persistant par pod (par ex., 'Deployment' ou 'StatefulSet'). |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend après l'envoi de SIGTERM avant de terminer de force le conteneur. (ex. : 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic d'entrée et de sortie entre les pods. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour l'application. Laissez vide pour un générer un automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : toute mise à jour qui le modifie est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le Service Kubernetes. Utilisez 'ClientIP' pour des sessions persistantes (sticky) ou 'None' pour une répartition de type tournant (round-robin). (ex. : 'ClientIP') |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour sur place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un déploiement progressif (rollout) (Recreate : une brève interruption). ~5 minutes.

`extra_service_ports` est déclaré sur ce module mais **n'est pas transmis au socle**, il ne fait donc pas partie de ce lab : sa configuration applique vert et n'ajoute aucun port.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->1880/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut off the public path, and /data (NFS) is still mounted
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                     # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /data                     # still lists Node-RED's files
```

La NetworkPolicy autorise explicitement la passerelle de réseau (load balancer) et les plages de sondes de santé, le trafic client sur le port du conteneur, le DNS, HTTPS vers les API Google, ainsi que le trafic sortant (egress) vers la base de données et les hôtes Redis lorsqu'ils sont configurés (aucun ne l'est ici). *Vérifié sur `App_GKE`, Groupe 6 ; non re-exécuté sur Node-RED.* Un pod déjà en cours d'exécution conserve son montage NFS ; le trafic NFS sortant d'un **nouveau** pod soumis à la politique n'a pas été mesuré sur Node-RED.

#### Pour aller plus loin {#explore-further-4}

- Définissez `deployment_strategy = "RollingUpdate"` et effectuez une montée de version : deux pods se chevauchent brièvement et exécutent tous deux chaque flux vers le même `/data`. C'est exactement la situation que l'élément déduit `Recreate` évite. (La description du champ indique toujours *"Not referenced"* ; le module le transmet tout de même au socle.)
- `service_type = "ClusterIP"` supprime entièrement l'IP externe (et avec elle, votre accès `curl`) — utile pour les applications strictement internes ; accédez-y avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (sur un déploiement frais) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et le répartiteur de charge (LB) ; tout le reste est bloqué — et les flux Node-RED contactent fréquemment des **courtiers MQTT, des bases de données et des API sur des ports autres que le port 443**, ce qui cesse de fonctionner sans modification du flux.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---


---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Active les modèles de PersistentVolumeClaim dans la spécification du StatefulSet. S'applique uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC provisionné par le StatefulSet. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur de chaque pod où le PVC propre au pod est monté. (ex. : '/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. S'applique uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pod_management_policy` | `null` | Yes | Politique de gestion des pods pour le StatefulSet. Utilisez 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup` : Kubernetes rend le groupe de volumes accessible en écriture pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges (non-root) d'écrire. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /data — that is the NFS share; one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # Node-RED runs as uid 1000 (user node-red); this GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne peuvent pas être mis à jour en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /data      # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # 200 — still serving
```

*Vérifié sur `App_GKE`, Groupe 7 ; non re-exécuté sur Node-RED.* Le marqueur prouve la présence du disque ; les flux propres à Node-RED restent sur le partage NFS à l'adresse `/data` pendant toute la durée.

#### Pour aller plus loin {#explore-further-5}

- Essayez de laisser `stateful_pvc_mount_path` à sa valeur par défaut `/data` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."* Les valeurs par défaut des deux mécanismes entrent en collision sur ce module ; l'activation du PVC nécessite donc toujours un changement de chemin ou `enable_nfs = false`.
- **Déplacer Node-RED lui-même sur le PVC** signifierait `enable_nfs = false` et `stateful_pvc_mount_path = "/data"`. Le nouveau disque démarre vide : vos flux restent sur le partage et l'éditeur s'ouvre vide. *Code uniquement.*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` ne démarre qu'après que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé (utilisez NFS, Lab 13, pour cela).

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *« Missing Resource Identity After Update »* (un bogue du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** constater que la configuration de base à un seul réplica n'a pas de PDB · exécuter brièvement deux réplicas avec un PDB qui autorise exactement une seule éviction · apprendre quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget pour limiter le nombre de pods pouvant être indisponibles simultanément lors d'interruptions volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

#### Étape 2 — Appliquer {#step-2--apply-6}

Avant d'appliquer la configuration, vérifiez que la base n'a **pas** de PDB : `kubectl get pdb -n "$NS"` ne renvoie rien, car le module l'omet tant que `max_instance_count` vaut 1.

**Mise à jour**. Le PDB est créé et le HPA met à l'échelle à 2 réplicas. ~5 minutes. `enable_topology_spread` et `topology_spread_strict` sont déclarés sur ce module mais **ne sont pas transmis au socle**, ils ne font donc pas partie de ce lab. Sur un StatefulSet (si vous avez conservé le Lab 7), vous risquez de rencontrer l'erreur du fournisseur "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

*Vérifié sur `App_GKE`, Groupe 9 ; non re-exécuté sur Node-RED.* Deux pods Node-RED exécutent chaque flux deux fois (Lab 4) — effectuez un retour arrière sans tarder.

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` vaut `0` — 50 % d'un réplica arrondi à l'unité donne un, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau de GKE. Prévoyez une marge.
- `pdb_min_available = "1"` sur un seul réplica autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les deltas des sondes et les observer sur le pod actif ainsi que sur le test de santé de la Gateway · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité Kubernetes. Node-RED répond sur / avec l'interface utilisateur de l'éditeur. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage Kubernetes. Node-RED démarre rapidement — un délai initial de 30 s est suffisant. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration pour un test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"         # the editor page
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"          # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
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

Sur ce module, `health_check_config` est **actif (live)** : le wrapper le transmet à la configuration Node-RED sous la forme de `liveness_probe`, que le socle utilise pour les sondes de vivacité et de disponibilité (readiness), **ainsi** que pour le test de santé de la Gateway. `startup_probe_config` devient de même la sonde de démarrage (startup). Les valeurs par défaut sondent `/` (démarrage : 30 s de délai, toutes les 10 s, 3 échecs ; vivacité : 30 s de délai, toutes les 30 s, 3 échecs).

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (tests de disponibilité) indique que le test réussit depuis plusieurs régions. *Vérifié sur `App_GKE`, Groupe 10 ; non retesté sur Node-RED.*

#### Pour aller plus loin {#explore-further-7}

- Pointez plutôt le test de disponibilité sur `/auth/login` : il répond 200 sans authentification et prouve que l'API d'administration est active, et pas seulement la page statique de l'éditeur. *Code uniquement.*
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque le point de terminaison possède un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la Gateway avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait kubelet mais fait échouer le test de santé de la Gateway (qui exige un 200 explicite), et sur ce module, la Gateway est active dès le départ — un mauvais chemin se traduit par une erreur 503 de la Gateway derrière un pod Ready.
- `/flows`, `/settings` et les autres points de terminaison d'administration répondent par **401** sans jeton (token) une fois l'authentification activée — ne les utilisez jamais comme chemins de sonde.
- Le budget de démarrage par défaut est court (30 s + 3 × 10 s). Si un grand nombre de nœuds installés ralentit le démarrage de Node-RED, augmentez `failure_threshold` plutôt que le délai.

#### Rétablir {#revert-7}

```hcl
startup_probe_config = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 3 }
health_check_config  = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (Node-RED n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un composant frère `nginx` et l'appeler depuis l'intérieur du conteneur Node-RED.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Liste des Kubernetes Jobs exécutés une seule fois pendant ou après le déploiement. Node-RED ne requiert aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, et non après la réussite de ce job — les deux pods s'exécutent alors en parallèle. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Liste des tâches planifiées récurrentes déployées sous forme de Kubernetes CronJobs. |
| `additional_services` | `[]` | **Non** | Liste des Kubernetes Deployments supplémentaires déployés aux côtés de l'application principale. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(r=>r.text().then(b=>console.log(r.status,b.slice(0,40))))"
# 200 <!DOCTYPE html>...
```

*Vérifié sur `App_GKE`, Groupe 11 ; non retesté sur Node-RED.* L'ajout de `additional_services` modifie le modèle de pod (pod template), ce qui entraîne le remplacement du pod Node-RED (Recreate) ; ses flux restent sur le partage. L'appel `node -e` suppose que le Node.js de l'image dispose de `fetch` (Node 18+) — *non vérifié sur cette image*.

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Node-RED ne livre aucun job d'init, donc `initialization_jobs` ne s'ajoute à rien ; un job orienté base de données (`needs_db = true`) n'a aucune base de données à atteindre ici.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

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

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour des builds automatiques lors d'un push de code. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub à connecter à Cloud Build (ex. : 'https://github.com/my-org/my-repo'). |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée pour le déclencheur Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré avec des étapes de promotion. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes de promotion pour le pipeline Cloud Deploy. Utilisé uniquement lorsque enable_cloud_deploy est à true. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true            # the policy's evaluation mode stays ALWAYS_ALLOW
```

#### Étape 2 — Appliquer {#step-2--apply-9}

`binauthz_evaluation_mode` est déclaré sur ce module mais **n'est pas transmis au socle**, de sorte que le `ALWAYS_ALLOW` par défaut du socle s'applique toujours ici.

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non retesté sur Node-RED.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-9}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** confirmer que le répertoire de données propre à Node-RED est le partage NFS partagé, prouver qu'un fichier qui s'y trouve survit au remplacement d'un pod, et comprendre pourquoi le déplacement du point de montage vide l'éditeur.

**Vous allez :** relire le point de montage à `/data` · écrire, remplacer le pod, relire · comparer `NFS_SERVER_IP` avec `REDIS_HOST` · voir ce qu'un autre `nfs_mount_path` produirait.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte sur nfs_mount_path. Node-RED stocke toutes ses données persistantes (flux, identifiants, nœuds installés) dans /data — NFS est le backend de stockage recommandé. |
| `nfs_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Par défaut, Node-RED lit et écrit toutes ses données persistantes dans /data. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante à utiliser. Laissez vide pour une découverte automatique ou une création intégrée (inline). |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

Sur ce module, le NFS est **porteur de charge (load-bearing)** : `/data` correspond au répertoire utilisateur de Node-RED (l'image amont le démarre avec `--userDir /data`), et les valeurs par défaut montent le partage exactement à cet endroit. Le partage est le répertoire `/share/<SERVICE>` (périmètre de l'application) sur le serveur NFS de Services_GCP. La base en dispose déjà, ce lab commence donc par le relire plutôt que par le modifier.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier pour le chemin principal — les valeurs par défaut correspondent à la configuration testée :

```hcl
enable_nfs      = true
nfs_mount_path  = "/data"              # Node-RED's --userDir; do not move it on a running deployment
nfs_volume_name = "nfs-data-volume"
```

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucune mise à jour n'est nécessaire. (Si vous avez modifié l'un de ces éléments dans un autre lab, remettez-les en l'état et lancez **Update** ; le pod est recréé selon la stratégie Recreate. ~5 minutes.)

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /data   nfs-data-volume   (plus the service-account token mount)
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /data              # an NFS filesystem (server:/share/<SERVICE>)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /data/lab13-marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /data/lab13-marker.txt   # lab13-marker

# NFS is not carrying Redis for Node-RED: enable_redis is false, so REDIS_HOST is empty
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

Répétez ensuite le test de persistance avec de vraies données Node-RED : déployez un flux dans l'éditeur (Tâche 2), redémarrez le pod comme ci-dessus, reconnectez-vous et confirmez que le flux est toujours présent sur le canevas.

*Vérifié sur `App_GKE`, Groupe 13 ; non réexécuté sur Node-RED.* — déplacement du point de montage et écriture-redémarrage-lecture prouvés sur place. *Le fait que les flows de ce Node-RED survivent à un remplacement de pod sur ce partage n'a pas été mesuré sur Node-RED_GKE.*

#### Pour aller plus loin {#explore-further-10}

- **Ce que fait le déplacement du point de montage** (en lecture, à ne pas appliquer sur un déploiement auquel vous tenez) : avec `nfs_mount_path = "/srv/shared"`, le partage s'éloigne de `/data`, de sorte que le répertoire utilisateur de Node-RED retombe sur le propre disque du conteneur. L'éditeur s'ouvre vide, les nœuds installés ont disparu et tout ce que vous déployez est perdu au remplacement de pod suivant — tandis que le pod, les sondes et le partage monté ont l'air sains. *Code uniquement sur Node-RED.*
- `enable_nfs = false` a le même effet, et est refusé au moment du plan uniquement lorsque `enable_redis` est `true` sans `redis_host` (le serveur Redis par défaut **est** le serveur NFS).
- Lire la vue du serveur NFS : `gcloud compute ssh <nfs-vm> --zone=<zone> --command='sudo ls -la /share'` montre un répertoire par application sur le tenant.

#### Points de vigilance {#watch-out-for-10}

- Monter le partage là où l'application **écrit réellement**. Un montage au mauvais chemin donne un partage vide et sain tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture-redémarrage-lecture le prouve.
- Node-RED conserve les flows sous forme de simples fichiers JSON et ne les verrouille pas, ce qui convient à NFS — **tant qu'un seul runtime écrit** (un seul réplica, stratégie Recreate ; Lab 4).
- `job_active_deadline_seconds` est déclaré sur ce module mais n'est pas transmis au socle, de sorte que la valeur par défaut du socle s'applique à chaque job.

#### Rétablir {#revert-10}

Rien à rétablir. Supprimez le marqueur si vous le souhaitez : `kubectl exec -n "$NS" "$WL" -c "$APP" -- rm /data/lab13-marker.txt`. Tout ce qui se trouve sur le partage est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | voir `variables.tf` | **Non** | Liste des buckets GCS à provisionner pour l'application. |
| `gcs_volumes` | `[]` | **Non** | Liste des buckets GCS à monter en tant que volumes de système de fichiers à l'aide du pilote CSI GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés CMEK KMS et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK pour le dépôt Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même portée que ci-dessus. |

#### Étape 1 — Configurer {#step-1--configure-11}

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
  # writable by Node-RED's non-root user (node-red, uid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid 999) ; non réexécuté sur Node-RED.* Un flow peut alors écrire dans le bucket avec un nœud **file** pointant vers `/srv/gcs/…`.

#### Pour aller plus loin {#explore-further-11}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un déploiement, le montage appartient alors à root et le processus Node-RED (uid 1000) obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`, et que `gcs-$SERVICE-storage` est ajouté par la configuration Node-RED quel que soit votre paramétrage ici.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** lire exactement quelles variables Redis le module injecterait, avec et sans mot de passe, et constater que Node-RED ne les utilise pas.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun (Node-RED n'utilisant pas Redis, ce lab inspecte la configuration injectée).

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour le stockage de contexte de Node-RED. Permet aux flows de partager des données de contexte entre les redémarrages et les instances. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est défini sur true. (ex. '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si Redis ne nécessite pas d'authentification. Définir une valeur MODIFIE également ce que le socle injecte : tant qu'il est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

**Node-RED ignore ces variables.** La description `enable_redis` promet un stockage de contexte partagé entre les redémarrages et les instances, mais rien dans la configuration du module ne configure un magasin de contexte Node-RED : `rad-settings.js` définit uniquement `adminAuth`, de sorte que le contexte global et des flows reste en mémoire (perdu au redémarrage) à moins que votre propre `/data/settings.js` ne configure un magasin tel que `localfilesystem`. Le module injecte uniquement des variables d'environnement `REDIS_*`, qu'aucun paramètre de Node-RED ne lit.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. Le secret explicite est mis à jour et le pod est redémarré (rolling). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` et sans mot de passe, `REDIS_URL` est présent (`redis://<nfs-ip>:<port>/<number>`, ou une référence à un secret Kubernetes lorsque le Redis partagé demande un mot de passe) et `REDIS_AUTH` est absent ; la référence Node-RED n'en a aucun. *Vérifié sur `App_GKE`, Groupe 15 ; non réexécuté sur Node-RED.*

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le bon paramètre pour Node-RED.
- Pour conserver le contexte au fil des redémarrages sans Redis, ajoutez un bloc `contextStorage` avec le module `localfilesystem` à `/data/settings.js` (il se trouve sur le partage NFS) et redémarrez le pod. *Comportement du produit Node-RED, non testé ici.*
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration "sans base de données" de Node-RED et les gardes-fous qui en garantissent la cohérence.

**Vous allez :** confirmer qu'il n'y a pas de base de données Cloud SQL, d'utilisateur ou de proxy · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur Node-RED.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation des secrets d'authentification. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après une rotation de secret avant de redémarrer l'application (par ex. 90). |
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Node-RED ne requiert pas de base de données — définir à « NONE ». |
| `application_database_name` | `"nodered"` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles déduisent le nom réel de la base de données à partir du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"nodered"` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles déduisent l'utilisateur réel à partir du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour la compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur du secret d'authentification généré aléatoirement utilisé comme NODE_RED_CREDENTIAL_SECRET. Plage valide : 16–64. (par ex., 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS casse l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. |
| `postgres_extensions` | `[]` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. |
| `enable_mysql_plugins` | `false` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. |
| `mysql_plugins` | `[]` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de Node-RED et doit le rester : Node-RED conserve tout dans des fichiers sous `/data`. Avec cela, le socle ne crée aucune base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Ainsi, `application_database_name`, `application_database_user` et `database_password_length` ne changent rien (malgré sa description, `database_password_length` n'alimente aucun `NODE_RED_CREDENTIAL_SECRET` — rien dans le module ne définit cette variable) ; les paires `postgres_extensions` et `mysql_plugins` n'ont pas de base de données sur laquelle agir ; les alias `db_*_env_var_name` n'ont aucune connexion à alias ; et `rotation_propagation_delay_sec` est uniquement lu par la rotation.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Chacun échoue au plan avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                       # no db-* jobs
```

*La configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécution représentative du 18/11/2026) ; la garde se trouve dans la validation du socle (`App_GKE/validation.tf`) ; non réexécutée sur Node-RED.*

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que Node-RED ne lit jamais, ajouterait un sidecar proxy et des jobs de base de données, et activerait la rotation et les sauvegardes pour rien.
- Le **mot de passe de l'éditeur n'est pas un mot de passe de base de données** : la rotation (ce groupe) n'y touche pas. Modifiez-le en ajoutant une version dans Secret Manager et en redémarrant le pod (tâche 3).

#### Rétablir {#revert-13}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** voir comment le socle sauvegarde le dossier de Node-RED sur le disque partagé sans base de données, et comment conserver vous-même une copie de vos flux et de `/data`.

**Vous allez :** confirmer le CronJob `files-export` · définir la durée de conservation de ses archives · lire ce que fait une import ici · exporter vos flux et copier `/data` hors du pod.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Déclenche un job de restauration unique lors du déploiement. Configurez backup_source et backup_file avant l'activation. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.tar"` | Oui | Nom de fichier de la sauvegarde à importer. Doit exister dans le bucket de sauvegarde GCS avant le déploiement. (par ex., 'nodered-backup.tar') |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (par ex., 'tar', 'gz', 'sql') |
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job de sauvegarde NFS automatisé. Laissez vide pour désactiver. (par ex., '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL et ne crée aucun CronJob `db-export`. Un site sans base de données obtient à la place le CronJob `$SERVICE-files-export`, sur `backup_schedule` : son pod monte le dossier de Node-RED sur le disque partagé (`/data`) en lecture seule et écrit `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` pendant que Node-RED s'exécute. L'archive contient chaque fichier du dossier (`nfs_files/`) tel qu'il a été lu, comme après une coupure de courant, ainsi qu'une copie vérifiée de chaque base de données SQLite qu'elle trouve (`sqlite_copies/`). Les buckets sont copiés vers `files/<bucket>/`. `backup_retention_days` est appliqué par ce job : une fois qu'une nouvelle archive est terminée, il supprime ses propres archives plus anciennes que cette valeur et conserve les trois plus récentes. Il ne s'agit pas d'une règle de cycle de vie de bucket.

`enable_backup_import = true` n'est plus refusé au moment du plan. Il restaure une telle archive, et uniquement dans un **nouveau** site : déployez-le avec `deploy_application = false`, copiez l'archive et le dossier `files/` dans son bucket de sauvegardes, puis définissez `deploy_application = true`, `enable_backup_import = true` et `backup_file = "backups/backup-<time>.tar.gz"`. Le pod bénéficie d'une première étape `files-import` qui s'exécute avant Node-RED, n'écrase jamais les fichiers par décompression et effectue son travail une seule fois. `backup_source` doit rester `"gcs"`. *Lu à partir du code du socle (`App_GKE/files_backup.tf`, `validation.tf`) ; non exécuté sur Node-RED.*

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Ne soumettez pas `enable_backup_import = true` sur ce site en cours d'exécution : le plan s'exécute, l'étape de restauration constate que le dossier contient déjà des fichiers, s'arrête avec une erreur et le pod ne démarre pas.
*Lu dans le code du socle ; non exécuté sur Node-RED.*

**Une copie qui vous appartient.** Deux couches supplémentaires en plus de la sauvegarde planifiée :

1. **Exporter les flows** depuis l'éditeur : menu → **Export** → **All flows** → **Download** vous fournit un
   `flows.json` que vous pouvez **Import** dans n'importe quel Node-RED. Les identifiants (mots de passe dans les nœuds) ne sont pas inclus dans un export simple. *Comportement du produit Node-RED, non testé ici.*
2. **Copier `/data`** — les flows, le fichier d'identifiants chiffrés, les nœuds installés et la configuration du runtime qui détient la clé des identifiants — vers votre station de travail et vers le bucket de sauvegardes si vous souhaitez qu'il soit conservé dans le projet :

   ```bash
   POD=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].metadata.name}')
   kubectl exec -n "$NS" "$POD" -c "$APP" -- tar czf - -C /data --exclude=node_modules . > nodered-data.tgz
   gcloud storage cp nodered-data.tgz "gs://gcs-$SERVICE-backups/"
   ```

   `flows_cred.json` ne peut être déchiffré qu'avec la clé stockée à côté dans `/data`, conservez donc les fichiers ensemble. *Code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- Le bucket de sauvegardes est supprimé avec le déploiement (`force_destroy`), de même que le répertoire NFS. Conservez une copie en dehors du projet.
- Les copies que vous effectuez sur votre station de travail vous appartiennent et doivent être protégées — `flows_cred.json` et sa clé permettent de déchiffrer tous les identifiants de vos flows.

#### Rétablir {#revert-14}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Non applicable à Node-RED. Conservé pour la compatibilité des API. |
| `custom_sql_scripts_bucket` | `""` | Yes | Non utilisé par Node-RED. |
| `custom_sql_scripts_path` | `""` | Yes | Non utilisé par Node-RED. |
| `custom_sql_scripts_use_root` | `false` | Yes | Non utilisé par Node-RED. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Node-RED n'en a pas.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-15}

La dernière opération du déploiement affiche l'échec du plan, et Node-RED continue de répondre (`curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` → 200). *La configuration « sans base de données » sur GKE a été vérifiée sur Homepage_GKE (exécution représentative du 18-11-2026) ; la vérification est assurée par la validation du socle (`App_GKE/validation.tf`) ; non réexécuté sur Node-RED.*

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge global de la Gateway API par lequel Node-RED est publié par défaut — son certificat `nip.io`, sa sonde de santé (health check) et son IP statique — et le déplacer vers votre propre domaine.

**Vous allez :** relire la Gateway déjà créée par la baseline · voir sa sonde de santé refléter la sonde de vivacité de Node-RED · ajouter votre propre domaine · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un Application Load Balancer externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds GKE. La balise 'nfsserver' est requise pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne une ressource Ingress Kubernetes pour le routage des domaines personnalisés. Requis pour la terminaison SSL sur les domaines personnalisés. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est à true. (ex. : ['nodered.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour la production. |
| `static_ip_name` | `""` | **No** | Nom de l'adresse IP statique réservée. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-16}

La configuration de base a déjà activé la Gateway (`enable_custom_domain = true`, `application_domains = []`, `reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["flows.example.com"]   # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la Gateway ; l'IP de la Gateway ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la Gateway (`$GW_IP`) et consultez le nouvel hôte une fois que le DNS est résolu. La Gateway de la baseline se compose d'une IP globale `$SERVICE-gateway-ip`, d'une Gateway `$PREFIX-gateway`, d'un HTTPRoute `$PREFIX-route`, d'un `HealthCheckPolicy`, d'un `GCPBackendPolicy` et d'objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. Ce module n'attribue aucun paramètre d'URL publique à Node-RED, qui dessert l'hôte que vous utilisez.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période. *Le code HTTP 200 pour Node-RED a été enregistré lors de la baseline du 12-08-2026 ; les objets Gateway, les domaines personnalisés et le renommage de l'IP statique sont vérifiés sur `App_GKE` (Groupe 19) ; non réexécuté sur Node-RED.*

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la Gateway** (`enable_custom_domain = false`) : la Gateway, le certificat et l'IP globale sont supprimés, un `$SERVICE-lb-ip` régional est réservé, et le Service devient un `LoadBalancer` L4 en **HTTP simple** — le mot de passe de connexion à l'éditeur transiterait alors sur Internet sans chiffrement. Réactivez-la ensuite. *Code uniquement sur Node-RED.*
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucune nouvelle balise, le NFS est toujours monté). La description du champ indique que la balise `nfsserver` est *requise* pour le NFS, mais le socle n'applique jamais ces balises, elle ne l'est donc pas.

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le fait de revenir en arrière ré-adresse à nouveau la Gateway (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; la Gateway active (elle l'est dans la référence) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes au moment du plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à Node-RED. Recommandé en production pour empêcher tout accès non autorisé aux flows. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs individuels autorisés à accéder via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Groupes Google autorisés via IAP (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail de support affichée sur l'écran de consentement OAuth. Obligatoire lorsque enable_iap est défini sur true. N'apparaît pas dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir cette adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Internal* (Interne) si votre projet se trouve dans une organisation, sinon *External* (Externe)), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Testez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis. Sans identifiants, l'IAP est désactivée silencieusement et l'application est exposée sans authentification.) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à la page de connexion propre à Node-RED — l'IAP constitue une seconde barrière et ne remplace pas le mot de passe de l'éditeur. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé de l'IAP. *Les vérifications au moment du plan ont été effectuées sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécutées sur Node-RED.*

#### Pour aller plus loin {#explore-further-14}

- **L'IAP protège également les points de terminaison HTTP de vos flux.** Chaque nœud **http in** est desservi depuis le même hôte, de sorte que les webhooks provenant de services externes (qui ne peuvent pas présenter une identité Google) cessent de les atteindre. L'IAP convient à un Node-RED réservé à l'édition ; pour des points de terminaison publics, utilisez plutôt Cloud Armor (Lab 21). *Code uniquement.*
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-16}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` renvoie de nouveau le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Active une politique de sécurité WAF Cloud Armor placée derrière un équilibreur de charge HTTPS global (Global HTTPS Load Balancer). |
| `admin_ip_ranges` | `[]` | Yes | Plages IP CIDR autorisées pour l'accès administratif. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). La politique est créée et attachée au backend de la Gateway ; la Gateway et son adresse ne changent pas. ~10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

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

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `Odoo_GKE`, Groupe 21 ; non réexécuté sur Node-RED.* — Erreur 403 XSS/SQLi après environ 7 min. Les règles OWASP peuvent également bloquer des requêtes légitimes de l'éditeur : le déploiement d'un nœud **function** dont le code JavaScript ressemble à un motif d'injection peut renvoyer une erreur 403. Si le **Deploy** commence à échouer, consultez le journal des requêtes de l'équilibreur de charge pour identifier la règle qui s'est déclenchée.

#### Pour aller plus loin {#explore-further-15}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- La mise en cache CDN en amont de l'éditeur et de l'API d'administration peut servir la réponse d'un utilisateur à un autre si une réponse peut être mise en cache ; désactivez le CDN à moins d'avoir vérifié les en-têtes de cache.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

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

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Yes | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Lorsqu'elles sont vides, les sous-réseaux sont découverts automatiquement. |
| `vpc_sc_dry_run` | `true` | Yes | Lorsque cette valeur est à true, les violations de VPC-SC sont journalisées mais ne sont pas bloquées. Définissez-la à false pour appliquer activement le périmètre. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a new pod reads the admin-password secret, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur Node-RED.*

#### Pour aller plus loin {#explore-further-16}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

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

2. **Scale** — pour Node-RED, ne le faites pas : conservez `min_instance_count = max_instance_count = 1`, car chaque réplica exécute l'intégralité des flux sur le même `/data` (Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que le dimensionnement relève d'une modification de configuration et non d'une action `kubectl scale` manuelle (une modification manuelle est écrasée par le HPA ou par le apply suivant). Le HPA ne réduit jamais le nombre d'instances en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image du wrapper est reconstruite avec Cloud Build et le pod est remplacé (Recreate tant que NFS est monté, prévoyez donc une courte interruption). Exportez d'abord vos flux (Lab 17) ; les nœuds installés dans `/data/node_modules` sont conservés et peuvent nécessiter une mise à jour depuis le menu **Manage palette** de l'éditeur.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # …-files-export, and your own jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Modifier le mot de passe de l'éditeur** — ajoutez une nouvelle version au secret généré et redémarrez le
   pod ; la synchronisation Secret Manager met à jour le Secret Kubernetes en deux minutes environ, et le
   nouveau pod le lit au démarrage :

   ```bash
   printf '%s' "<new-password>" | gcloud secrets versions add "secret-${PREFIX}-${APP}-admin-password" \
     --project="$PROJECT" --data-file=-
   sleep 150
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   *Code uniquement.* Un **Update** ultérieur du déploiement ne régénère pas le mot de passe : la
   valeur aléatoire du module est figée dans l'état Terraform, et il n'écrit une nouvelle version de secret
   que si cette valeur change.

7. **Vérifier ce qui utilise le partage** avant qu'il ne s'étende (les nœuds installés en sont généralement la cause) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /data; du -sh /data/* /data/.[!.]* 2>/dev/null'
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Node-RED runtime log: settings file, user directory, flows started
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="nodered"` pour l'application seule, ou `severity>=ERROR` en cas d'échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → Node-RED - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à Node-RED.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Le pod s'arrête au démarrage avec l'erreur `NODE_RED_ADMIN_PASSWORD is not set` :** `rad-settings.js` refuse de
   démarrer un éditeur ouvert. Vérifiez que `$PREFIX-secrets` existe dans l'espace de noms et contient
   `NODE_RED_ADMIN_PASSWORD` (`kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | grep -o NODE_RED_ADMIN_PASSWORD`) ;
   sur un cluster flambant neuf, le second apply (qui prend en compte Kubernetes) crée la synchronisation.
- **La connexion est rejetée :** vous utilisez un ancien mot de passe — lisez la dernière version du secret
   (Tâche 2). Si `/data/settings.js` définit son propre `adminAuth`, celui-ci l'emporte et le
   mot de passe généré n'est pas utilisé du tout.
- **L'éditeur est vide après un redémarrage :** Node-RED a démarré avec un `/data` qui n'est pas le partage —
   `nfs_mount_path` a été modifié ou `enable_nfs` a été désactivé (Lab 13). Vérifiez
   `kubectl exec … -- df -h /data` avant toute autre chose.
- **Erreur 503 Gateway alors que le pod est Ready :** testez `/` au niveau du pod (`kubectl port-forward`, Tâche 2). La
   sonde de santé de la passerelle nécessite un code 200 littéral ; un chemin d'administration tel que `/flows` renvoie 401.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la Gateway nécessite un `200` littéral, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'est pas instructif ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été "applied" mais rien n'a changé :** consultez la section *Attention à* (Watch out for) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un module socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** sans modification ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **La construction ou la mise en miroir de l'image a échoué :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, le secret du mot de passe administrateur, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP
statiques, la règle Cloud Armor, ainsi que les objets de surveillance et le répertoire du déploiement sur le partage NFS
(avec vos flux). Les ressources possédées par **Services_GCP** (le VPC, le cluster GKE, le serveur NFS,
le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | `nodered-data.tgz` sur votre station de travail (contient des identifiants déchiffrables) | Supprimez-le lorsque vous n'en avez plus besoin |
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

### Remarques spécifiques à Node-RED pour les tâches 3 à 6 {#node-red-specific-notes-for-tasks-36}

- **`/data` est le déploiement.** Les flux, le fichier d'identifiants chiffrés et sa clé, les nœuds installés
  et tout `settings.js` résident sur le partage NFS à `/data`. Ne déplacez jamais `nfs_mount_path` et n'éteignez pas
  `enable_nfs` sur un Node-RED en cours d'exécution (Lab 13), et copiez `/data` avant les mises à niveau (Lab 17).
- **La connexion à l'éditeur.** Utilisateur `admin`, mot de passe dans `secret-<tenant><hash>-nodered-admin-password`.
  `container_image_source = "prebuilt"` supprime la connexion (Lab 4) — conservez `custom`.
- **Un seul réplica.** Chaque réplica exécute tous les flux (Lab 4).
- **Chemin de santé.** `/` répond 200 sans connexion ; l'API d'administration (`/flows`, `/settings`) répond
  401 sans jeton. Utilisez `/` pour les sondes et les tests de disponibilité.
- **Suppression.** La suppression du déploiement supprime l'espace de noms, le répertoire de partage avec vos
  flux, les buckets (`force_destroy`) et le secret. Exportez ou copiez au préalable.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** (Non) | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Spécifiez les noms des modules dont dépend ce module. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **Non** | Spécifie le coût du module. |
| `require_credit_purchases` | `false` | **No** | Définissez sur true pour exiger l'achat de crédits. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources (par exemple, « deployer@my-project.iam.gserviceaccount.com »). |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez « http1 » pour le protocole HTTP/1.1 standard. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (Multi-Cluster Services) en créant un ServiceExport pour l'application. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible (par exemple, « explicit », « round-robin » ou « primary »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms pour limiter la consommation totale de ressources. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de CPU totales autorisées sur l'ensemble des pods de l'espace de noms (par exemple, « 4 »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Limites de CPU totales autorisées sur l'ensemble des pods de l'espace de noms (par exemple, « 8 »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms (par exemple, « 4Gi »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms (par exemple, « 8Gi »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. (ex. : '20') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. (ex. : '10') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms (par exemple, « 5 »). Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Non utilisé par Node-RED. Conservé pour la compatibilité des API. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Non utilisé par Node-RED. Conservé pour la compatibilité des API. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré (inline). Ne doit pas chevaucher d'autres sous-réseaux. (ex. : '10.201.0.0/24') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `topology_spread_strict` | `false` | Oui | Contrôle si les pods sont rejetés (DoNotSchedule) ou placés malgré tout (ScheduleAnyway) lorsque les contraintes de répartition ne peuvent pas être satisfaites. Utilisé uniquement lorsque enable_topology_spread est défini sur true. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour Binary Authorization. Utilisez « ALWAYS_ALLOW », « REQUIRE_ATTESTATION » ou « ALWAYS_DENY ». Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module wrapper. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod Node-RED, comprenez pourquoi il doit rester à un seul réplica et découvrez quels paramètres d'exécution ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Ajuster l'affinité du service Kubernetes, le timing de déploiement et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy pendant que Node-RED continue de servir |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica en plus du partage NFS et **prouver** la persistance avec une séquence écriture-redémarrage-lecture |
| Lab 9 — Reliability | Comprendre pourquoi un Node-RED à réplica unique n'a pas de PodDisruptionBudget, et ce qu'un PDB apporte dès qu'il y a deux réplicas |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Relire le partage NFS qui contient le `/data` de Node-RED, prouver qu'un fichier qui s'y trouve survit au remplacement d'un réplica, et comprendre pourquoi le déplacement du point de montage vide l'éditeur |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le réplica avec GCS Fuse, y écrire en tant qu'utilisateur non root de Node-RED et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Lire exactement quelles variables Redis le module injecterait, et pourquoi Node-RED ne les utilise pas |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » de Node-RED et les gardes au moment du plan qui assurent sa cohérence |
| Lab 17 — Backup & Maintenance | Voir comment le dossier de Node-RED sur le disque partagé est sauvegardé sans base de données, et comment conserver vous-même une copie de vos flux et de votre `/data` |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Node-RED, qui ne dispose pas de base de données SQL |
| Lab 19 — Access & Networking | Relire l'équilibreur de charge Gateway API par lequel Node-RED est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
