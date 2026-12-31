---
title: "Ollama sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Ollama sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Ollama_GKE.md @ ce7fdd13 sha256:d9ceee86b8f2 -->

# Ollama sur GKE Autopilot — Guide de lab {#ollama-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Ollama_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (Tâches 1–2) environ 45 à 60 minutes, dont une grande partie d'attente pour
le premier déploiement (Autopilot provisionne un nœud pour un pod de 8 vCPU) et pour le téléchargement d'un modèle ; chaque lab de fonctionnalité
10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Ollama est un serveur open-source qui exécute de grands modèles de langage (Llama, Mistral, Gemma, Qwen,
Phi et autres) et les expose via une API REST sur le port 11434 (`/api/generate`, `/api/chat`,
`/api/tags`, `/api/pull`, `/api/version`). Il ne dispose **d'aucune interface de navigateur et d'aucune authentification
propre** : quiconque peut atteindre le port peut télécharger des modèles et exécuter des inférences. Le module
**Ollama on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes (processeur uniquement) sur le
cluster GKE Autopilot partagé, à partir de l'image amont `ollama/ollama`, qu'il **met en miroir** dans Artifact
Registry avec le tag `application_version` (par défaut `latest`) — il n'y a pas de build d'image. Les poids des modèles résident
dans un bucket Cloud Storage, `<tenant-prefix>-models`, monté avec le pilote CSI GCS Fuse à l'emplacement `/mnt/gcs` ;
le module configure `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434` et
`OLLAMA_KEEP_ALIVE=24h`. Il n'y a pas de base de données, pas de proxy Cloud SQL, pas de Redis (désactivé dans
le wrapper) et pas de secret applicatif.

**Il est privé par défaut.** Le Service Kubernetes est un `LoadBalancer` portant l'annotation
`networking.gke.io/load-balancer-type: Internal`, ce qui lui procure une adresse **interne** (RFC 1918) au sein
du VPC, joignable depuis les pods GKE, les machines virtuelles et les services Cloud Run en sortie directe VPC (Direct VPC egress), et jamais depuis
l'internet. Il n'y a ni Gateway (`enable_custom_domain = false`) ni IP externe réservée
(`reserve_static_ip = false`), et un contrôle au moment du plan (plan-time guard) **refuse** une Gateway publique sans IAP et un
`LoadBalancer` sans l'annotation Internal. Lorsque vous configurez `default_model`, le module ajoute un
job unique `model-pull` qui télécharge ce modèle dans le bucket. C'est un wrapper léger : les éléments
spécifiques à Ollama (image, port, point de montage, environnement, sondes, le job `model-pull` et son script)
proviennent de la configuration applicative partagée Ollama, et tout le reste — mise en réseau, jobs,
sécurité et surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non le choix ou
l'ingénierie des prompts des modèles. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie un socle de référence (baseline), puis vous choisissez
les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1–2).** Déployer un socle de référence avec les valeurs par défaut et le vérifier depuis l'intérieur du
  cluster et du VPC, y compris le téléchargement d'un petit modèle et l'exécution d'une inférence. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Ce module regroupe ses paramètres différemment du socle
  App_GKE, de sorte que plusieurs labs combinent des sujets ; le titre de chaque lab indique ce qu'il couvre. Après le
  socle, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun énonce son
  objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Les groupes liés à la base de données n'ont aucune action à effectuer puisqu'il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les contrôles de sécurité.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Ollama avec les valeurs par défaut, l'atteindre depuis l'intérieur du cluster et du VPC, télécharger un petit modèle, exécuter une inférence et identifier chaque ressource créée | 45–60 min | Socle (Baseline) | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler `application_version` à une version exacte d'Ollama et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime-scaling--service-exposure-group-4) | 4 | Dimensionnez le pod pour le modèle que vous servez, mettez-le à l'échelle avec le HPA et vérifiez comment l'équilibreur de charge interne l'expose | 30 min | Oui (pods plus nombreux ou plus grands) | Aucun |
| [Lab 5](#lab-5--access-iap-gateway-cloud-armor--vpc-sc-group-5) | 5 | Découvrez la protection qui bloque l'API non authentifiée sur Internet et ce qu'impliquerait une passerelle avec IAP ; activez les journaux d'audit et demandez un périmètre VPC-SC | 30–40 min | Oui (uniquement si vous créez une passerelle) | IAP : écran de consentement OAuth + client OAuth ; VPC-SC : une organisation GCP |
| [Lab 6](#lab-6--environment-variables-secrets--service-port-group-6) | 6 | Injectez des variables d'environnement en clair et depuis Secret Manager, ajustez Ollama via ses propres variables et modifiez le port utilisé par les appelants | 25 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Découvrez pourquoi aucun job de sauvegarde ne s'exécute par défaut, ce qu'un planning copierait et comment protéger vous-même le stockage des modèles | 10 min | Non | Aucun |
| [Lab 8](#lab-8--cicd-binary-authorization--quota-values-group-8) | 8 | Activez Binary Authorization pour le cluster ; comprenez la CI/CD pour un module sans build ; définissez les valeurs de ResourceQuota appliquées par le Lab 16 | 20 min (BinAuthz) | Non | **La CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 9](#lab-9--jobs-additional-services--custom-sql-group-9) | 9 | Ajoutez votre propre job qui extrait un modèle, ajoutez un CronJob, répartissez les pods entre les zones et comprenez pourquoi le SQL personnalisé est refusé | 30 min | Faible (pods de job) | Aucun |
| [Lab 11](#lab-11--cloud-storage-group-11) | 11 | Lisez le bucket des modèles et son point de montage GCS Fuse, prouvez qu'un modèle survit au remplacement d'un pod et comprenez pourquoi l'ajout d'un volume GCS supprime le montage des modèles | 25 min | Petit | Options CMEK : un trousseau de clés KMS (créé automatiquement) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Comprendre la configuration « sans base de données » d'Ollama et les protections lors du plan qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Comprenez pourquoi le nom du volume NFS n'a aucun effet dans un module qui désactive NFS | 5 min | Non | Aucun |
| [Lab 14](#lab-14--observability-group-14) | 14 | Lisez et ajustez les sondes d'Ollama, comprenez pourquoi le test de disponibilité ne peut pas exister sur un service interne et ajoutez une alerte personnalisée | 20 min | Petit | Aucun |
| [Lab 16](#lab-16--cluster-namespace--reliability-group-16) | 16 | Choisissez le cluster et l'espace de noms, ajoutez un PodDisruptionBudget, une NetworkPolicy et un ResourceQuota, et découvrez quels alias de base de données n'ont aucun effet | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 17](#lab-17--statefulset--pvc-group-17) | 17 | Conservez les modèles sur un disque persistant par pod au lieu de GCS, et **prouvez** où Ollama écrit réellement | 35 min | Oui (un disque par pod) | Aucun |
| [Lab 19](#lab-19--module-settings-group-19) | 19 | Extrayez un modèle pendant l'apply avec `default_model`, dimensionnez le délai d'attente (timeout) du job et prouvez que le modèle a atteint le bucket | 20–40 min | Petit (stockage bucket, pod de job) | Aucun (le modèle est téléchargé depuis le registre Ollama) |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Ollama depuis la plateforme RAD, accédez à son API privée depuis l'intérieur du cluster et du VPC, et localisez chaque ressource qu'il provisionne dans le cluster et le projet.
- Extrayez un modèle dans le stockage de modèles basé sur GCS et prouvez qu'il survit au remplacement d'un pod.
- Modifiez n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouvez que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et un quota de processeur (CPU) régional suffisant pour un pod de 8 vCPU / 16 Go (le Lab 4 explique pourquoi le pod demande sa limite maximale).
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ollama"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character tenant hash
# the namespace has the same name unless you set namespace_name, and the models
# bucket is named after the TENANT prefix (tenant_id + the same hash).
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d
export MODELS_BUCKET="${PREFIX}-models"
export WL="deploy/$SERVICE"                # a Deployment (Lab 17 switches to a StatefulSet)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  Bucket=$MODELS_BUCKET"

# Run one shell command in a throwaway curl pod inside the namespace
in_cluster() {
  kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
    --image=curlimages/curl:8.10.1 --command -- sh -c "$1"
}
```

Exécutez à nouveau le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies lors de la tâche 1 : `ILB_IP` (l'adresse de l'équilibreur de charge interne) et `API` (l'URL de base dans le cluster). *L'auxiliaire `in_cluster` est propre à ce guide ; sur Autopilot, la première exécution peut prendre une minute le temps qu'un nœud soit trouvé pour le pod.*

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

Ce que les valeurs par défaut vous procurent : un **Deployment** de `ollama/ollama:latest` mis en miroir dans Artifact Registry, avec des limites de 8 vCPU / 16 Go, un HPA de 1 à 3 pods, pas de sidecar Cloud SQL proxy (`enable_cloudsql_volume = false`), le bucket `<tenant-prefix>-models` monté en lecture-écriture sur `/mnt/gcs` via le pilote CSI GCS Fuse, et un Service de type `LoadBalancer` avec l'annotation `networking.gke.io/load-balancer-type: Internal`, à l'écoute sur le port **80** (`service_port`) et redirigeant vers le port 11434 du conteneur. Pas de passerelle, pas d'IP réservée, pas de NFS, pas de Redis, pas de base de données et pas de secrets ; **pas de modèle** (`default_model = ""`, donc pas de job `model-pull`).

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Ollama (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous fournissez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis met en miroir l'image Ollama (pas de build Cloud Build), crée le bucket de modèles, l'espace de noms, le Deployment, le HPA et le Service interne. Un premier déploiement dans un projet qui possède déjà Services_GCP prend environ **15–25 minutes** ; l'image est volumineuse et Autopilot doit provisionner un nœud suffisamment grand pour le pod.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type} {.metadata.annotations}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un seul pod (`1/1` — sans sidecar), un HPA `1/3`, aucun job, un
   Service de type `LoadBalancer` dont les annotations incluent
   `networking.gke.io/load-balancer-type: Internal`, ainsi que le bucket des modèles en plus des propres
   buckets du socle (par exemple `gcs-$SERVICE-backups`, dans lequel rien n'écrit par défaut).

4. Recherchez les adresses utilisées par les appelants :

   ```bash
   export ILB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export API="http://$SERVICE.$NS.svc.cluster.local"     # port 80, the Service port
   echo "internal LB: http://$ILB_IP   in-cluster: $API"
   ```

   `ILB_IP` doit être une adresse privée provenant du sous-réseau du cluster (par exemple `10.x.x.x`). Les
   **Sorties** (Outputs) du déploiement affichent `api_url`, qui correspond à `http://<that address>` une fois que l'équilibreur de charge
   en possède une, et sinon au nom DNS au sein du cluster. *Vérifié uniquement par plan : un plan a confirmé
   que le comportement par défaut prévoit un `LoadBalancer` interne ; la ligne de base a exécuté un Service `ClusterIP`. Le fait
   que App_GKE fusionne `service_annotations` en dernier, de sorte que l'annotation Internal l'emporte, relève du
   comportement du socle consigné dans les conventions du projet, et non mesuré sur ce module.*

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **Non** | ID du projet GCP dans lequel toutes les ressources du module sont déployées. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-west2'). Utilisé comme secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé et version, via le Service.** `/` est le chemin des sondes de démarrage et de vivacité ;
   Ollama y répond avec le texte brut `Ollama is running` :

   ```bash
   in_cluster "curl -sS $API/; echo; curl -sS $API/api/version; echo; curl -sS $API/api/tags"
   ```

   Attendez-vous à `Ollama is running`, `{"version":"…"}` et `{"models":[]}` — aucun modèle pour l'instant. *`/api/version`
   (épinglé à `0.3.14`) et `/api/tags` ont été observés dans la ligne de base du 14-09-2026 ; les appels DNS au sein du cluster vers un service Ollama ont été vérifiés
   sur N8N_AI_GKE (exécuté de référence le 18-11-2026).* Depuis votre station de travail, utilisez plutôt un port-forward :
   `kubectl port-forward -n "$NS" "svc/$SERVICE" 11434:80`, puis
   `curl -s http://localhost:11434/api/version`.

2. **Depuis un autre emplacement du VPC.** N'importe quelle VM, pod GKE ou service Cloud Run disposant d'un accès direct VPC sortant (Direct VPC egress) dans le
   même VPC et la même région peut appeler `http://$ILB_IP/`. Rien sur Internet ne le peut : l'adresse est
   privée. *Code uniquement sur ce module (voir la Tâche 1, étape 4).* Pour un appelant Cloud Run, le paramètre par défaut
   `PRIVATE_RANGES_ONLY` pour le trafic sortant suffit, car l'adresse est conforme à la norme RFC 1918.

3. **Il n'y a pas de connexion à la première utilisation.** Ollama ne possède aucun compte, aucun mot de passe administrateur et aucun secret dans Secret Manager. Tout ce qui peut atteindre le Service peut l'utiliser — c'est pourquoi son adresse privée, ainsi que la protection de la Lab 5, constituent la limite de sécurité.

4. **Récupérez un petit modèle et exécutez une inférence.** L'interface en ligne de commande `ollama` dans le pod communique avec le serveur local, qui écrit dans `OLLAMA_MODELS` sur le volume monté adossé à GCS :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull qwen2.5:0.5b
   in_cluster "curl -sS $API/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Reply with the single word OK\",\"stream\":false}'"
   gcloud storage ls -r "gs://$MODELS_BUCKET/ollama/models/" | head
   ```

   Attendez-vous à ce que le téléchargement se termine par `success`, suivi d'un objet JSON contenant un champ `response` et
   `"done":true`, ainsi que des objets `blobs/` et `manifests/` dans le bucket. La première génération sur processeur (CPU)
   peut prendre des dizaines de secondes pendant que le modèle se charge. *Un véritable `POST /api/generate` avec ce modèle
   renvoyant 200 et `"done_reason":"stop"` a été observé sur cette variante GKE lors de la ligne de base du 14-09-2026.*

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # just ollama
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^OLLAMA_; df -h /mnt/gcs'
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].resources}{"\n"}'
   ```

   Attendez-vous à `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434`,
   `OLLAMA_KEEP_ALIVE=24h`, un système de fichiers `gcsfuse` sur `/mnt/gcs`, et des ressources dont les
   **requests sont égales aux limits** (8 CPU / 16Gi) — voir la Lab 4. *Le chemin d'image mise en miroir et l'absence de proxy sidecar sans base de données ont été vérifiés sur Homepage_GKE (exécuté de référence le 18-11-2026).*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses électroniques disposant d'un accès IAM et destinataires des alertes de surveillance. (ex. : ['admin@example.com']) |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "ai" &#125;) |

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

Attendu : les deux étiquettes présentes sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord dont le titre contient `Ollama LLM Server` (le nom affiché). Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, Groupe 2 ; non réexécuté sur Ollama.* Les étiquettes sont également appliquées au bucket des modèles : `gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="yaml(labels)"`.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`in_cluster "for i in \$(seq 50); do curl -s $API/api/tags >/dev/null; done"`) pour voir les graphiques de CPU bouger ; une génération (Tâche 2) les fait bouger beaucoup plus.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. Il n'accorde aucun droit sur l'API Ollama, qui n'a pas d'utilisateurs ; l'accès est contrôlé par l'adresse privée du Service (Lab 4) et, si vous ajoutez une passerelle, par IAP (Lab 5).

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom affiché et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · épingler `application_version` et observer le déploiement de la nouvelle image mise en miroir.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** le composant `support_users` de la Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom affiché apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"ollama"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour les ressources Kubernetes et le bucket GCS. (ex. : 'ollama', 'ollama-shared') |
| `application_display_name` | `"Ollama LLM Server"` | Oui | Nom lisible par l'humain affiché dans l'interface utilisateur de la plateforme. (ex. : 'Ollama LLM Server') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"latest"` | Oui | Tag de l'image Docker Ollama. (ex. : 'latest', '0.3.12') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Ollama (lab)"                      # shows up in the dashboard title
application_description  = "Ollama lab deployment"             # recorded as the workload description
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Ollama (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, Groupe 3 ; non réexécuté sur Ollama.*

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version :** définissez `application_version = "0.3.14"` (ou n'importe quel tag exact provenant de la page `ollama/ollama` de Docker Hub). Le module met en miroir `ollama/ollama:<tag>` dans Artifact Registry — une étape de copie via Cloud Build, et non un build — et déploie le Deployment. Confirmez avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` et `in_cluster "curl -sS $API/api/version"`. Les images mises en miroir obtiennent `imagePullPolicy: Always`, de sorte qu'un tag `latest` remis en miroir est téléchargé à nouveau lors du prochain démarrage du pod. *Une mise en miroir de `0.3.14` sans étape de build et avec `/api/version` indiquant `0.3.14` a été observée dans la ligne de base du 14-09-2026.*

#### Points de vigilance {#watch-out-for-1}

- Un tag qui n'existe pas entraîne l'échec de l'étape de mise en miroir, et la charge de travail conserve l'image précédente.
- La ligne de base utilise une stratégie **RollingUpdate** (sans NFS) : le nouveau pod doit être planifié et prêt (Ready) avant que l'ancien ne disparaisse, de sorte que pendant un moment, deux pods de 8 vCPU s'exécutent simultanément.
- **Ne modifiez jamais `application_name` (ni `tenant_id`) après le premier apply.** Tous deux figurent dans le nom de chaque ressource ; toute modification crée un nouvel espace de noms, une nouvelle charge de travail et un nouveau bucket de modèles, tout en abandonnant ou en détruisant les anciens — y compris tous les modèles téléchargés.
- Le bucket de modèles est nommé d'après le préfixe du **tenant**, et non d'après le nom du service : deux déploiements Ollama dotés de `application_name` différents au sein d'un même tenant revendiqueraient tous deux `<tenant-prefix>-models`.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Ollama LLM Server"
application_description  = "Ollama — standalone open-source LLM inference server on GKE. Serves models via REST API on port 11434. Model weights persist to GCS."
application_version      = "latest"     # only if you pinned it; triggers another mirror
```

---

### Lab 4 — Runtime, Scaling & Service Exposure (Group 4) {#lab-4--runtime-scaling--service-exposure-group-4}

> **Objectif :** dimensionner le pod Ollama pour le modèle que vous servez, le mettre à l'échelle avec le HPA, et vérifier
> précisément comment le Service l'expose.

**Vous allez :** lire les requêtes et limites effectives · augmenter le plafond du HPA et observer un second pod
partager le même stockage de modèles · consulter le répartiteur de charge interne · identifier les champs du runtime qui ne peuvent être définis qu'à la création ou qui sont inertes ici.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour le CPU et la mémoire qu'il demande (Autopilot
 facture les requêtes) — 8 vCPU / 16 GiB par pod par défaut · **Prérequis / configuration externe :** un modèle
téléchargé (tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si le Deployment Kubernetes est créé. Définissez à false pour provisionner le stockage et l'IAM sans déployer le conteneur. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'Deployment' pour un Ollama sans état (s'appuyant sur GCS). Utilisez 'StatefulSet' uniquement si le stockage PVC local est privilégié par rapport à GCS. |
| `container_resources` | see `variables.tf` | Yes | Limites de processeur et de mémoire du conteneur. Pour les modèles 3B : cpu_limit='4', memory_limit='8Gi'. Pour les modèles 7B : cpu_limit='8', memory_limit='16Gi'. Exemple : &#123; cpu_limit = '8', memory_limit = '16Gi', cpu_request = '4', mem_request = '8Gi' }. |
| `min_instance_count` | `1` | Yes | Nombre minimal de réplicas de pods. Définissez sur 1 pour conserver une instance chaude (par ex. 1). |
| `max_instance_count` | `3` | Yes | Maximum pod replicas for HPA. (e.g., 3) |
| `timeout_seconds` | `300` | Yes | Kubernetes pod termination grace period seconds. Increase for long inference requests. (e.g., 300) |
| `termination_grace_period_seconds` | `60` | Yes | Secondes que Kubernetes attend pour que le pod se termine proprement avant de le tuer de force (par ex. 60). |
| `service_type` | `"LoadBalancer"` | **No** | Type de service Kubernetes. 'LoadBalancer' (par défaut) attribue à Ollama une adresse au sein du VPC, en raison des service_annotations par défaut. 'ClusterIP' limite l'accès au cluster. |
| `session_affinity` | `"None"` | Yes | Mode d'affinité de session pour le service Kubernetes. Utilisez 'ClientIP' pour acheminer toutes les requêtes provenant de la même IP client vers le même pod. Utilisez 'None' pour répartir les requêtes sur tous les pods. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Activer le VPA pour ajuster automatiquement les requêtes de processeur et de mémoire. Recommandé pour GKE Autopilot. |
| `container_image` | `"ollama/ollama"` | Yes | URI complète de l'image de conteneur lorsque container_image_source est défini sur 'prebuilt'. Par défaut 'ollama/ollama'. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version. Use 'http1' for standard HTTP/1.1. |
| `service_annotations` | see `variables.tf` | Yes | Annotations sur le service Kubernetes. La valeur par défaut rend le LoadBalancer INTERNAL : une adresse RFC1918 accessible depuis le VPC (charges de travail sur GKE, ou sur Cloud Run via une sortie VPC directe / Direct VPC egress) et jamais depuis Internet. Ollama ne dispose d'aucune authentification propre, un LoadBalancer public est donc refusé lors du plan. |
| `service_labels` | `{}` | Yes | Labels personnalisés appliqués au service Kubernetes. |
| `enable_cloudsql_volume` | `false` | Yes | Injecter un sidecar Cloud SQL Auth Proxy. Inutile pour Ollama (pas de base de données). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin de montage du socket Cloud SQL Auth Proxy. Requis par l'interface App_GKE même lorsque la base de données est désactivée. |
| `container_port` | `11434` | Yes | Port sur lequel le conteneur écoute ; le Service le cible. **Sans effet ici :** le port 11434 provient de la configuration d'Ollama. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag de l'image du sidecar proxy (mis en miroir dans Artifact Registry). |

**Comment le dimensionnement s'applique au pod.** Le wrapper transmet uniquement `container_resources.cpu_limit` et
`memory_limit` à la configuration d'Ollama, qui applique les limites de base **sans requêtes**.
`cpu_request` et `mem_request` dans cette variable sont ignorés, peu importe ce qu'indique l'exemple de la description,
et Kubernetes définit alors chaque requête manquante de sorte qu'elle soit égale à sa limite — ainsi, le pod par défaut
**demande** 8 vCPU / 16 GiB, et non les 4 / 8 GiB listés par l'objet par défaut, et Autopilot facture la
requête (*code uniquement — à lire depuis `Ollama_GKE/main.tf` et `Ollama_Common/main.tf` ; la commande ci-dessous
l'affiche*). La modification des limites remplace le pod par la nouvelle taille.

**Comment les appelants l'atteignent.** `service_type = "LoadBalancer"` ainsi que le `service_annotations` par défaut
(`networking.gke.io/load-balancer-type: Internal`) fournissent un répartiteur de charge de type passthrough **interne**
doté d'une adresse privée dans le VPC, sur `service_port` (80, Group 6) → port du conteneur 11434.
`ClusterIP` le limiterait aux seuls appelants internes au cluster. Un `LoadBalancer` **sans** l'annotation
Internal serait public, et la règle de sécurité du Lab 5 le refuse au plan. `NodePort` est accepté mais
n'atteint rien en dehors des nœuds du cluster. `session_affinity = "ClientIP"` épingle un appelant à un seul
pod, ce qui maintient un modèle chargé chaud pour cet appelant lorsque le HPA exécute plusieurs pods.
`timeout_seconds` (300 par défaut) est le délai d'expiration (*timeout*) du backend **Gateway** — malgré sa description, il ne
s'agit pas d'une période de grâce du pod, et sans Gateway, il n'a aucun effet ; `termination_grace_period_seconds` est
la période de grâce du pod.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count               = 1
max_instance_count               = 2          # HPA ceiling: a second pod can start under load
session_affinity                 = "ClientIP" # keep each caller on one pod
termination_grace_period_seconds = 120        # let an in-flight generation finish on shutdown
service_labels                   = { tier = "inference" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA et le Service sont mis à jour sur place, et la modification de la période de grâce entraîne un retour arrière/redémarrage (*roll*) du pod.
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 2
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type} {.spec.sessionAffinity} {.spec.ports[0].port}->{.spec.ports[0].targetPort} {.metadata.annotations.networking\.gke\.io/load-balancer-type} {.metadata.labels.tier}{"\n"}'
# LoadBalancer ClientIP 80->11434 Internal inference
kubectl get pod -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory,GRACE:.spec.terminationGracePeriodSeconds"
gcloud compute forwarding-rules list --project="$PROJECT" \
  --format="table(name,IPAddress,loadBalancingScheme,ports)" | grep -i INTERNAL
```

Attendu : le HPA à `1/2` ; le Service tel qu'affiché ; les requêtes égales aux limites ; le délai de grâce `120` ; et une règle de transfert `INTERNAL` dont l'adresse est `$ILB_IP`. *HPA et ressources vérifiés le `App_GKE`, Groupe 4. La règle de transfert interne est vérifiée par plan uniquement sur ce module.*

**Charger un deuxième pod.** Sous charge CPU, le HPA peut ajouter un pod. Le nouveau pod monte le **même** bucket, il liste donc les mêmes modèles sans les télécharger :

```bash
kubectl scale "$WL" -n "$NS" --replicas=2     # or wait for load; the HPA owns the count afterwards
kubectl get pods -n "$NS" -l app="$APP"
for p in $(kubectl get pods -n "$NS" -l app="$APP" -o name); do kubectl exec -n "$NS" "$p" -c "$APP" -- ollama list; done
```

*Code uniquement sur ce module.* Chaque pod charge sa propre copie d'un modèle en mémoire lors de sa première utilisation.

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `service_annotations = {}` et soumettez. Le plan échoue avec le message : *"A LoadBalancer Service without the networking.gke.io/load-balancer-type = Internal annotation … puts Ollama on the internet unauthenticated."* Rien n'est modifié. *Le refus a été vérifié par le plan.*
- `service_type = "ClusterIP"` supprime l'équilibreur de charge interne ; seuls les pods du cluster peuvent alors appeler `$API`. *Code uniquement.*
- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) remplace le HPA par un VPA qui redimensionne le pod en le recréant — utile pour trouver une requête plus petite pour un petit modèle. *Code uniquement sur Ollama.*

#### Points de vigilance {#watch-out-for-2}

- **La mémoire doit contenir le modèle.** Un modèle plus grand que la mémoire libre ne parvient pas à se charger ou le pod est arrêté par le mécanisme OOM (`reason: OOMKilled`). Un pod arrêté avec `137` et `reason: Error` est une interruption par sonde, pas une erreur OOM.
- Un pod de 8 vCPU / 16 Go nécessite un grand nœud Autopilot ; dans un projet aux quotas restreints, il peut rester `Pending` avec `FailedScaleUp`. Réduisez les limites (pour un modèle 3B, 4 / 8 Go) avant d'augmenter `max_instance_count`.
- L’équilibreur de charge interne est **régional**. Les appelants situés dans d'autres régions du VPC ont besoin d'un accès global
  (`networking.gke.io/internal-load-balancer-allow-global-access: "true"` dans
  `service_annotations`, en conservant la clé Internal). *Code seulement.*
- `container_image` correspond à `ollama/ollama` ; le remplacer par une autre image est possible mais non testé, car les sondes, le port et l'environnement partent du principe qu'il s'agit d'Ollama.
- `enable_cloudsql_volume = true` est refusé au plan : il n'y a pas de base de données. `cloudsql_volume_mount_path`, `cloud_sql_proxy_version` et `container_protocol` n'ont aucune cible sur laquelle agir.

#### Rétablir {#revert-2}

```hcl
min_instance_count               = 1
max_instance_count               = 3
session_affinity                 = "None"
termination_grace_period_seconds = 60
service_labels                   = {}
```

---

### Lab 5 — Access: IAP, Gateway, Cloud Armor & VPC-SC (Group 5) {#lab-5--access-iap-gateway-cloud-armor--vpc-sc-group-5}

> **Objectif :** comprendre la protection qui empêche l'API non authentifiée d'Ollama d'être exposée sur Internet, et ce qu'il faut pour la publier en toute sécurité derrière une Gateway avec Identity-Aware Proxy.

**Vous allez :** observer le plan refuser une Gateway publique · (en option) publier Ollama sur une Gateway HTTPS `nip.io` avec IAP et voir les appels anonymes redirigés vers la page de connexion Google · activer la journalisation d'audit · découvrir les besoins de VPC Service Controls.
**Durée :** 10 min pour la protection ; 40 min de plus pour la Gateway IAP (l'émission du certificat représente la majeure partie du temps) · **Coût :** aucun pour la protection ; un équilibreur de charge applicatif externe global et une IP globale pour la Gateway · **Prérequis / configuration externe :** pour l'IAP, un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement) ; pour VPC-SC, une organisation GCP.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy pour l'authentification par identité Google. |
| `iap_authorized_users` | `[]` | Yes | Utilisateurs autorisés à accéder via l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups ayant accès via IAP. (par ex. ['group:ai-team@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour l'IAP. |
| `iap_support_email` | `""` | Oui | Adresse e-mail du support affichée sur l'écran de consentement IAP. Non affichée dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |
| `enable_cloud_armor` | `false` | **Non** | Activer le WAF Cloud Armor. |
| `cloud_armor_policy_name` | `""` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsqu'Armor est désactivé, aucune politique n'est associée. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'équilibreur de charge. |
| `enable_custom_domain` | `false` | **Non** | Place Ollama derrière une Gateway publique (nip.io ou vos domaines). Par défaut à faux : Ollama ne dispose d'aucune authentification propre, une Gateway publique permettrait donc à n'quiconque de l'utiliser. L'activer nécessite enable_iap = true (vérification au moment du plan). |
| `enable_cdn` | `false` | Oui | Activer Cloud CDN sur l'équilibreur de charge. |
| `reserve_static_ip` | `false` | Oui | Réserve une IP EXTERNE statique globale pour le Service. Par défaut à faux : l'adresse statique est externe, elle ne peut donc pas servir de backend à un LoadBalancer interne. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `enable_vpc_sc` | `false` | Oui | Activer l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Journaliser les violations VPC-SC sans les bloquer. Définissez sur faux pour appliquer le blocage. |
| `organization_id` | `""` | Yes | ID d'organisation GCP pour la règle VPC-SC Access Context Manager. |
| `enable_audit_logging` | `false` | **Non** | Activer les Cloud Audit Logs détaillés. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR IP autorisées pour l'accès administratif. |

**La protection.** `Ollama_GKE/validation.tf` comporte deux vérifications au moment du plan (vérifiées par le plan uniquement) :

1. Tout paramètre créant une Gateway — `enable_custom_domain`, `enable_cdn` ou `enable_cloud_armor` — est refusé à moins que `enable_iap = true` : *"Ollama has no authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone use it. Set enable_iap = true, or keep the default (no Gateway)."*
2. En l'absence de Gateway, `service_type = "LoadBalancer"` est refusé à moins que `service_annotations` ne contienne `networking.gke.io/load-balancer-type = "Internal"`, et refusé catégoriquement avec `enable_cloud_deploy = true` (Lab 8), car ce chemin génère son propre manifeste de Service.

Un plan refusé ne modifie rien. `enable_iap` seul ne fait rien : l'IAP ne s'attache qu'à un backend de Gateway.

#### Step 1 — See the guard {#step-1--see-the-guard}

```hcl
enable_custom_domain = true      # a Gateway, without IAP
```

**Update**. Le plan échoue avec le premier message ci-dessus ; le déploiement reste inchangé. Rétablissez le champ avant de continuer. *Refus vérifié par le plan.*

#### Step 2 — (Optional) Publish behind IAP {#step-2--optional-publish-behind-iap}

Configuration externe dans la console :

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
3. Copiez l'ID client et le secret.

```hcl
enable_custom_domain    = true                       # Gateway + nip.io HTTPS certificate
application_domains     = []                         # empty -> <a-b-c-d>.nip.io
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-admin-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-admin-email>"
```

**Update** (`enable_custom_domain` n'est pas sécurisé pour les mises à jour). Attendez-vous à un Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy` et un `GCPBackendPolicy` dans l'espace de noms, une IP globale et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. Tant que le Gateway est actif, le Service `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que l'équilibreur de charge interne et `ILB_IP` disparaissent — les appelants au sein du VPC perdent leur adresse (relisez la tâche 1, étape 4 après le retour arrière).

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'  # requestPath /
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/api/tags"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Dans un navigateur connecté en tant qu'utilisateur autorisé, `https://$HOST/` affiche `Ollama is running`. *L'IAP sur le Gateway, le certificat `nip.io` et la règle de vérification de santé (health-check) reproduisant la sonde de vivacité ont été vérifiés sur `App_GKE`, Groupes 19–20 ; non réexécutés sur Ollama.* Un nouveau Gateway peut renvoyer `404`/`502` pendant 5 à 15 minutes après `PROGRAMMED`, et le certificat peut prendre 10 à 60 minutes.

#### Pour aller plus loin {#explore-further-3}

- **Les clients d'API derrière IAP** doivent envoyer un jeton d'identité OIDC pour le client OAuth (`Authorization: Bearer <token>`) ; les clients ordinaires compatibles avec Ollama et OpenAI ne le font pas, l'IAP convient donc aux personnes et aux comptes de service que vous contrôlez, et non à des outils arbitraires. *Code uniquement.*
- `enable_cloud_armor = true` (avec IAP) crée et joint un `$SERVICE-waf-policy`, qui applique également `admin_ip_ranges` comme liste autorisée. *Vérifié sur `App_GKE`, Groupe 20.*
- `enable_audit_logging = true` active les journaux d'audit d'accès aux données ; consultez-les sous **Logging → Logs Explorer** (Journalisation → Explorateur de journaux) avec `logName:"cloudaudit.googleapis.com%2Fdata_access"`. Il enregistre les appels d'API Google, et non les requêtes Ollama.
- **VPC Service Controls** (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`) nécessitent une organisation et sont masqués dans les projets gérés par RAD ; en mode simulation (dry-run), ils se contentent de consigner les violations. *Vérifié sur `App_GKE` ; non réexécuté sur Ollama.*

#### Points de vigilance {#watch-out-for-3}

- Le rôle d'accédant IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes. Une liste autorisée vide est refusée lors de la phase de plan.
- `reserve_static_ip = true` réserve une adresse **externe**. Sans Gateway, elle alimenterait le Service `LoadBalancer` — qui doit rester interne — laissez-la donc `false` à moins d'utiliser le Gateway. *Code uniquement.*
- `cloud_armor_policy_name` n'est pas appliqué ; le module crée toujours sa propre règle.
- Activer et désactiver le Gateway modifie l'adresse de chaque appelant. Faites-le dans un projet de lab, et non sous une application cliente pour laquelle l'adresse interne est configurée.

#### Rétablir {#revert-3}

```hcl
enable_custom_domain    = false
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
enable_cloud_armor      = false
enable_audit_logging    = false
```

Le Gateway, le certificat et l'IP globale sont supprimés et le `LoadBalancer` interne réapparaît avec une nouvelle adresse privée — relisez `ILB_IP` (tâche 1, étape 4). Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 6 — Environment Variables, Secrets & Service Port (Group 6) {#lab-6--environment-variables-secrets--service-port-group-6}

> **Objectif :** configurer Ollama via ses propres variables d'environnement, injecter un secret, modifier le port utilisé par les appelants et choisir le cluster et la stratégie de déploiement (rollout).

**Vous allez :** définir `OLLAMA_NUM_PARALLEL` et `OLLAMA_MAX_LOADED_MODELS` et les relire dans le pod · injecter une valeur Secret Manager · déplacer le Service sur le port 11434 afin que les appelants utilisent le port habituel d'Ollama · voir quelle stratégie le déploiement utilise.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (illustré).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement supplémentaires injectées dans le conteneur. OLLAMA_MODELS, OLLAMA_HOST et OLLAMA_KEEP_ALIVE sont définies automatiquement. (par ex., &#123; OLLAMA_NUM_PARALLEL = "2" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. (e.g., &#123; API_KEY = "ollama-api-key" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création du secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s') |
| `enable_auto_password_rotation` | `false` | Yes | Déployer la rotation automatisée des mots de passe. Non applicable pour Ollama. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting pods. (e.g., 90) |
| `service_port` | `80` | Yes | Port exposé sur le Service Kubernetes (le port auquel les clients se connectent). Par défaut à 80 pour les applications HTTP standard. Définissez-le pour correspondre au port natif de l'application lorsque les clients doivent se connecter sur ce port spécifique. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | `primary`, `round-robin` ou `explicit` (nécessite `gke_cluster_name` ; vérification au plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `enable_multi_cluster_service` | `false` | Yes | Destiné à activer les services multicluster (MCS) en créant un ServiceExport Kubernetes pour l'espace de noms de l'application, permettant au service d'être découvert et consommé par d'autres clusters GKE enregistrés dans le même GKE Fleet. Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Inline-cluster subnet. Inline clusters only; never change after creation. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Remplacement de la plage de pods du cluster intégré. Intégré (inline) uniquement. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Remplacement pour le CIDR de la plage secondaire de services du cluster GKE intégré. Lorsqu'il est vide (par défaut), le socle dérive un /20 unique par déploiement à partir de l'ID de déploiement aléatoire. Définissez-le sur la valeur précédemment appliquée (par ex., '10.8.0.0/20') sur les déploiements existants pour éviter le remplacement du cluster GKE. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui parvient au conteneur.** `environment_variables` est fusionné avec les propres variables de la configuration d'Ollama, si bien qu'une entrée portant le même nom **remplace** `OLLAMA_MODELS`, `OLLAMA_HOST` ou `OLLAMA_KEEP_ALIVE` — déplacez `OLLAMA_MODELS` et les modèles sont sortis du montage GCS. Ollama lit de nombreuses autres variables `OLLAMA_*` (requêtes parallèles, modèles conservés en mémoire, longueur du contexte, origines des requêtes) ; le module ne les définit pas, les valeurs par défaut d'Ollama s'appliquent donc. `secret_environment_variables` associe une variable d'environnement à un secret Secret Manager, synchronisé dans l'espace de noms. Ollama lui-même n'a besoin d'aucun secret ; le mécanisme est présent pour les sidecars ou vos propres jobs. `enable_auto_password_rotation` n'a pas de mot de passe de base de données à faire pivoter ici. `deployment_strategy` **est** transmis au socle et appliqué, bien que sa description indique pour finir qu'il n'est pas référencé ; laissé `null`, il se résout en `RollingUpdate` car NFS est désactivé.

#### Étape 1 — Configurer {#step-1--configure-3}

```bash
printf 'lab-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  OLLAMA_NUM_PARALLEL      = "2"     # concurrent requests per loaded model
  OLLAMA_MAX_LOADED_MODELS = "1"     # keep one model in memory at a time
}
secret_environment_variables = { LAB_API_KEY = "lab-api-key" }
service_port                 = 11434 # callers use Ollama's usual port
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Mise à jour**. Le modèle de pod change, le Deployment subit donc un rolling update ; le port du Service change sur place.
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^OLLAMA_|^LAB_API_KEY" | sed "s/=.*KEY=.*/=<set>/"'
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.ports[0].port}->{.spec.ports[0].targetPort}{"\n"}'   # 11434->11434
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                                          # RollingUpdate
export API="http://$SERVICE.$NS.svc.cluster.local:11434"
in_cluster "curl -sS $API/api/version"
```

Attendez-vous à voir les deux nouvelles valeurs `OLLAMA_*` aux côtés des trois définies par le module, `LAB_API_KEY` présent, le Service sur `11434`, et la version répondant sur le nouveau port. *Variables d'environnement en clair et secrètes et `service_port` vérifiés sur `App_GKE`, Groupe 6 ; non réexécuté sur Ollama.* L'équilibreur de charge interne suit le port du Service, les appelants au sein du VPC utilisent donc désormais `http://$ILB_IP:11434`.

#### Pour aller plus loin {#explore-further-4}

- Chargez deux modèles tour à tour avec `OLLAMA_MAX_LOADED_MODELS = "1"` et observez `ollama ps` dans le pod n'en afficher qu'un seul en résident. *Code uniquement.*
- `gke_cluster_selection_mode = "explicit"` avec `gke_cluster_name` cible un cluster nommé lorsque Services_GCP en a créé plusieurs ; `explicit` sans nom est refusé lors du plan.
- `deployment_strategy = "Recreate"` arrête l'ancien pod avant de démarrer le nouveau, ce qui évite de faire tourner brièvement deux pods de 8 vCPU lors d'un déploiement au prix d'une courte interruption.

#### Points de vigilance {#watch-out-for-4}

- Maintenez `service_port` et l'URL de chaque client synchronisés : la modifier rompt chaque appelant configuré avec l'ancien port. La sortie `ollama_cluster_url` indique toujours `:11434`, ce qui est correct **uniquement** lorsque `service_port = 11434` ; avec la valeur par défaut 80, elle pointe vers un port que le Service n'expose pas.
- `protect_sensitive_environment_variables = true` déplace toute entrée `environment_variables` dont le nom ressemble à un identifiant de connexion (`…_API_KEY`, `…_TOKEN`, …) dans un Secret Kubernetes. Le conteneur le voit toujours ; `kubectl describe` ne l'affiche plus.
- `enable_multi_cluster_service` et les CIDRs `prereq_*` s'appliquent respectivement uniquement aux flottes et aux clusters intégrés ; rien ici ne les utilise.

#### Rétablir {#revert-4}

```hcl
environment_variables        = {}
secret_environment_variables = {}
service_port                 = 80
```

Réinitialisez `API` à `http://$SERVICE.$NS.svc.cluster.local`. Conservez ou supprimez le secret (Tâche 6).

---

### Lab 7 — Sauvegarde et maintenance (Groupe 7) {#lab-7--backup--maintenance-group-7}

> **Objectif :** comprendre pourquoi aucun job de sauvegarde ne s'exécute ici par défaut et ce qu'un planning copierait, tout en protégeant l'élément qui détient l'état d'Ollama — le stockage de modèles.

**Vous allez :** confirmer l'absence de CronJob de sauvegarde · découvrir ce qu'un planning et un import feraient · copier le bucket de modèles vers un bucket d'archivage et apprendre à le restaurer.
**Durée :** 10 min · **Coût :** stockage de la copie · **Prérequis / configuration externe :** un bucket qui vous appartient pour stocker la copie, si vous en créez un.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup` : Kubernetes rend le groupe de volumes accessible en écriture pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges (non-root) d'écrire. |
| `backup_schedule` | `""` | Oui | Expression Cron pour le job de sauvegarde. Vide par défaut : aucun job. Avec un planning, le CronJob `$SERVICE-files-export` copie le bucket de modèles dans le bucket de sauvegardes (voir ci-dessous). |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives. Rien à supprimer ici : un site disposant uniquement d'un bucket n'a pas d'archive. |
| `enable_backup_import` | `false` | **Non** | Restaure la copie du bucket de modèles depuis le bucket de sauvegardes, une seule fois, avant qu'Ollama ne démarre. Pour un nouveau site uniquement (voir ci-dessous). |
| `backup_source` | `"gcs"` | Oui | Système source pour l'import de sauvegarde. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde. |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, il n'y a pas de CronJob `db-export`. Un site sans base de données reçoit à la place une sauvegarde de ses fichiers, le CronJob `$SERVICE-files-export`, mais uniquement avec un planning : `backup_schedule` est vide sur ce module, aucun job n'est donc créé par défaut. Si vous en configurez un, le job copie le bucket de modèles dans `files/models/` de `gcs-$SERVICE-backups` (une seule copie, mise à jour à chaque exécution, dans laquelle rien n'est jamais supprimé), ce qui double à peu près le stockage des modèles. Il n'y a pas d'archive, `backup_retention_days` n'a donc rien à supprimer. `enable_backup_import = true` n'est plus refusé au plan : le pod bénéficie d'une première étape, `files-import`, qui recopie `files/models/` dans le bucket de modèles, uniquement si ce bucket est vide, et une seule fois. Ceci est destiné à un **nouveau** site (déployé avec `deploy_application = false`, puis le dossier `files/` copié dans son bucket de sauvegardes) ; sur un site dont le bucket contient des modèles, l'étape s'arrête avec une erreur et le nouveau pod ne démarre pas. *Lu à partir du code du socle (`App_GKE/files_backup.tf`, `import-files-backup.sh`) ; non exécuté sur Ollama.* Le seul état d'Ollama est le stockage de modèles dans `$MODELS_BUCKET`, et chaque modèle qui s'y trouve peut être téléchargé à nouveau depuis le registre, si bien que pour la plupart des déploiements, un nouveau téléchargement **constitue** la restauration. `stateful_fs_group` n'importe qu'avec le disque persistant du Lab 17.

#### Étape 1 — Vérification {#step-1--check}

```bash
kubectl get cronjobs -n "$NS"                              # none: backup_schedule is empty
gcloud storage du -s "gs://$MODELS_BUCKET"                 # what a copy would cost
```

#### Étape 2 — Copier le stockage de modèles (optionnel) {#step-2--copy-the-model-store-optional}

```bash
gcloud storage cp -r "gs://$MODELS_BUCKET/ollama" "gs://<your-archive-bucket>/ollama-$(date +%Y%m%d)/"
```

Pour restaurer, recopiez l'arborescence dans `gs://$MODELS_BUCKET/ollama/` et redémarrez le pod (`kubectl rollout restart "$WL" -n "$NS"`) ; Ollama relit ses manifestes au démarrage. *Code uniquement.*

#### Points de vigilance {#watch-out-for-5}

- Le bucket de modèles est créé avec `force_destroy = true` : la suppression du déploiement supprime tous les modèles qu'il contient. Copiez tout ce que vous ne pouvez pas retélécharger (par exemple un modèle que vous avez créé avec `ollama create`) avant la Tâche 6.
- Le socle crée toujours son bucket `gcs-$SERVICE-backups` ; rien n'y écrit tant que `backup_schedule` est vide.

#### Rétablir {#revert-5}

Rien à rétablir. Supprimez la copie d'archive lorsque vous n'en avez plus besoin (tâche 6).

---

### Lab 8 — CI/CD, Binary Authorization & Quota Values (Group 8) {#lab-8--cicd-binary-authorization--quota-values-group-8}

> **Objectif :** activer Binary Authorization pour cette application, comprendre ce que signifie la CI/CD pour un module qui ne compile rien et définir les valeurs de ResourceQuota que le Lab 16 impose.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer un déclencheur (trigger) Cloud Build pour des builds automatisés lors des pushs sur GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Cloud Deploy géré. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Phases de promotion ordonnées pour le pipeline Cloud Deploy. Supprimer une phase de la liste supprime la base de données et les buckets de cette phase. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `quota_cpu_requests` | `"4"` | Oui | Requêtes CPU totales sur tous les pods (vide = pas de limite). |
| `quota_cpu_limits` | `"4"` | Oui | Limites CPU totales ; ≥ requêtes. |
| `quota_memory_requests` | `"4Gi"` | Oui | Requêtes mémoire totales. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté lors du plan. |
| `quota_memory_limits` | `"8Gi"` | Oui | Limites mémoire totales ; ≥ requêtes. Suffixe binaire requis. |
| `quota_max_pods` | `"20"` | Oui | Max de pods (inclut les pods Job et CronJob). |
| `quota_max_services` | `"10"` | Oui | Max de Services. |
| `quota_max_pvcs` | `"5"` | Oui | Max de PVC. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

*Binary Authorization vérifié sur `App_GKE`,
Group 8 ; non réexécuté sur Ollama.* `binauthz_evaluation_mode` se trouve dans le Group 12 sur le formulaire de ce module.

#### CI/CD sur un module sans build {#cicd-on-a-module-with-no-build}

Le wrapper configure en dur `container_image_source = "prebuilt"` : l'image est mise en miroir depuis Docker Hub, jamais construite. Un déclencheur Cloud Build (`enable_cicd_trigger`) compilerait le Dockerfile de **votre** dépôt et mettrait à jour le déploiement (Deployment) vers cette image — ce qui n'a de sens que si vous maintenez votre propre image Ollama (par exemple avec des modèles intégrés). *Code uniquement sur Ollama ; le déclencheur lui-même a été vérifié sur `App_GKE`.* `enable_cloud_deploy = true` est refusé au plan tant que le Service est un `LoadBalancer` (garde-fou du Lab 5), car le chemin Cloud Deploy génère son propre manifeste de Service sans l'annotation Internal ; utilisez `service_type = "ClusterIP"` si vous en avez besoin.

#### Les valeurs de quota {#the-quota-values}

`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`,
`quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont les plafonds du ResourceQuota de l'espace de noms. Ils n'ont aucun effet tant que `enable_resource_quota = true` n'est pas activé (Group 16, Lab 16). **Leurs valeurs par défaut sont trop petites pour ce module :** le pod par défaut demande 8 vCPU / 16 Go (Lab 4), ce qui dépasse les requêtes par défaut de 4 CPU / 4 Go et les limites de 4 CPU / 8 Go. Activer le quota avec ses valeurs par défaut empêcherait donc la création du pod. Dimensionnez-les pour au moins le double d'un pod (une mise à jour par roulement en exécute brièvement deux) plus le job `model-pull` si vous l'utilisez :

```hcl
quota_cpu_requests    = "20"
quota_cpu_limits      = "20"
quota_memory_requests = "40Gi"
quota_memory_limits   = "40Gi"
```

Les valeurs de mémoire nécessitent un suffixe binaire ; un nombre brut représente des octets et est rejeté au plan.

#### Pour aller plus loin {#explore-further-5}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

#### Points de vigilance {#watch-out-for-6}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Avec Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape, et les appelants auraient besoin de nouvelles adresses.

#### Rétablir {#revert-6}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 9 — Jobs, Additional Services & Custom SQL (Group 9) {#lab-9--jobs-additional-services--custom-sql-group-9}

> **Objectif :** remplacer le téléchargement automatique du modèle par votre propre job d'initialisation, ajouter un
> job planifié, répartir les pods entre les zones et comprendre pourquoi le SQL personnalisé est refusé.

**Vous allez :** exécuter un job `lab-pull` qui télécharge deux modèles dans le stockage GCS · ajouter un CronJob `lab-refresh` · activer la répartition topologique · observer le plan refuser les scripts SQL personnalisés.
**Durée :** 30 min · **Coût :** faible (pods de job pendant leur exécution) · **Prérequis / configuration externe :**
aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécuter des scripts SQL personnalisés depuis GCS. Non applicable pour Ollama. |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS contenant les scripts SQL. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL en tant qu'utilisateur racine de la base de données. |
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter une seule fois pendant le déploiement. Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45s et son dépendant ont tous deux affiché active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches planifiées récurrentes déployées en tant que CronJobs Kubernetes. |
| `additional_services` | `[]` | **Non** | Conteneurs supplémentaires déployés aux côtés d'Ollama en tant que déploiements Kubernetes (Deployments) séparés avec des services ClusterIP (par exemple, la base de données vectorielle Qdrant). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester à l'état Pending) ; `false` = `ScheduleAnyway`. |

**Fonctionnement des tâches ici.** Vos propres `initialization_jobs` s'exécutent à côté de la tâche
`model-pull` de la configuration Ollama (Lab 19) ; seule une tâche elle-même nommée `model-pull` la remplace. Chaque tâche devient un Job Kubernetes
`$SERVICE-<name>` dans l'espace de noms, qui exécute l'image Ollama sauf si vous indiquez `image` ; une tâche ne voit le
bucket des modèles que si elle liste `ollama-models` dans `mount_gcs_volumes`. Comme l'indique la description de la variable,
sur GKE `execute_on_apply` détermine si l'application **attend** une tâche, et non si celle-ci s'exécute :
le pod est planifié dans les deux cas. `needs_db` vaut `true` par défaut, mais il n'y a pas de base de données : aucun
proxy Cloud SQL n'est donc attaché. Les `cron_jobs` deviennent des CronJobs Kubernetes. `additional_services` ajoute
des Deployments distincts avec des Services ClusterIP (par exemple une base de données vectorielle à côté d'Ollama).
Le **SQL personnalisé** nécessite une base de données : `enable_custom_sql_scripts = true` est refusé lors de la planification avec
*"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not
"NONE")."* (autrement dit : cette option exige que le type de base de données désigne un vrai moteur de base de données, et non la valeur « NONE »).

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
initialization_jobs = [{
  name              = "lab-pull"
  description       = "Pull two models into the GCS model store"
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b && ollama pull all-minilm; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  cpu_limit         = "2000m"
  memory_limit      = "4Gi"
  timeout_seconds   = 1800
  needs_db          = false
  needs_secrets     = false
  execute_on_apply  = true      # the apply waits for it
}]
cron_jobs = [{
  name              = "lab-refresh"
  schedule          = "0 3 * * *"     # 03:00 UTC daily: re-pull to pick up updated tags
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  memory_limit      = "2Gi"
  timeout_seconds   = 1800
}]
enable_topology_spread = true
topology_spread_strict = false    # ScheduleAnyway: never leaves a pod Pending
```

Les scripts des jobs utilisent `/bin/sh` (tiret dans cette image) et attendent avec `ollama list`, car l'image
ne contient pas `curl` — les deux erreurs qui ont cassé le job du module lui-même avant le correctif du 14-09-2026.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Crée et attend `$SERVICE-lab-pull`, crée le CronJob `$SERVICE-lab-refresh`,
et redéploie le Deployment avec les contraintes de répartition (spread constraints). Environ 5 à 10 minutes, la majeure partie étant constituée par le téléchargement.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get jobs,cronjobs -n "$NS"                                     # lab-pull 1/1, lab-refresh 0 3 * * *
kubectl logs -n "$NS" job/"$SERVICE"-lab-pull --all-containers | tail -5
in_cluster "curl -sS $API/api/tags"                                    # qwen2.5:0.5b and all-minilm
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'
kubectl create job --from=cronjob/"$SERVICE"-lab-refresh lab-refresh-now -n "$NS"   # run the CronJob once now
```

*Initialisation jobs, CronJobs, GCS volume mounts on jobs and topology spread verified on `App_GKE`, Group 9; not re-run on Ollama. Module-supplied
`additional_services` verified on N8N_AI_GKE (2026-11-18 representative run).*

#### Pour aller plus loin {#explore-further-6}

- Définissez `enable_custom_sql_scripts = true` et validez : le plan échoue avec le message ci-dessus et
  rien ne change.
- Ajoutez un magasin de vecteurs Qdrant en tant qu'entrée `additional_services` et appelez-le depuis l'espace de noms à l'emplacement `http://$SERVICE-<name>:<port>`. *Code sur Ollama uniquement.*

#### Points de vigilance {#watch-out-for-7}

- `model-pull` n'existe que tant que `default_model` est défini ; votre job `lab-pull` n'y change rien.
- Un job sans `ollama-models` dans `mount_gcs_volumes` écrit les données sur son propre disque éphémère, qui disparaît à la fin du pod.
- Le pod d'un job est dimensionné séparément du pod Ollama ; les valeurs par défaut `initialization_jobs`
  (4 vCPU / 16 GiB) sont importantes — définissez explicitement `cpu_limit`/`memory_limit`.

#### Rétablir {#revert-7}

```hcl
initialization_jobs    = []
cron_jobs              = []
enable_topology_spread = false
```

La suppression d'un CronJob le supprime ; les modèles qu'il a téléchargés restent dans le bucket.

---

### Lab 11 — Cloud Storage (Groupe 11) {#lab-11--cloud-storage-group-11}

> **Objectif :** relire le bucket des modèles et son point de montage GCS Fuse, prouver qu'un modèle
> téléchargé persiste après le remplacement d'un pod, et ajouter votre propre bucket sans perdre le stockage des modèles.

**Vous allez :** inspecter le bucket des modèles et le point de montage `/mnt/gcs` du pod · remplacer le pod et lister
à nouveau les modèles · ajouter un bucket `assets` et le monter à côté du montage des modèles.
**Durée :** 25 min · **Coût :** faible (stockage dans un bucket ; une version de clé KMS si vous testez CMEK) ·
**Prérequis / configuration externe :** un modèle téléchargé (Tâche 2).

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Provisionner les buckets GCS définis dans storage_buckets. Le bucket des modèles est toujours créé. |
| `storage_buckets` | `[]` | **No** | Buckets GCS supplémentaires à provisionner en plus du bucket de modèles Ollama. |
| `enable_nfs` | `false` | **No** | Provisionner et monter un dossier réseau partagé (NFS). Non requis pour Ollama (utilise GCS). |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers où le volume NFS est monté. |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |
| `gcs_volumes` | `[]` | **No** | Buckets GCS supplémentaires à monter en tant que volumes du système de fichiers. Le bucket de modèles Ollama est toujours ajouté à la fin. |
| `manage_storage_kms_iam` | `false` | **No** | Créer une clé KMS CMEK pour le chiffrement GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Activer le chiffrement CMEK pour Artifact Registry. |

**Le stockage des modèles.** La configuration d'Ollama déclare un bucket, `<tenant-prefix>-models`
(`$MODELS_BUCKET`, `force_destroy = true`, `public_access_prevention = "inherited"`), et un volume GCS
Fuse, `ollama-models`, qui le monte en lecture-écriture sur `/mnt/gcs` avec l'option de montage par défaut du socle
`implicit-dirs`. `OLLAMA_MODELS` pointe vers `/mnt/gcs/ollama/models`. Le bucket est
créé uniquement lorsque `create_cloud_storage = true`, bien que sa description indique qu'il est toujours
créé — configurez `false` et le pod monte toujours un bucket par son nom que le module ne crée plus.
`enable_nfs` est actif (transmis au socle) mais désactivé ; Ollama n'en a pas besoin, et NFS rendrait
également le déploiement `Recreate`. `nfs_mount_path`, `nfs_instance_name` et
`nfs_instance_base_name` n'importent que lorsque NFS est activé.

#### Step 1 — Read back and prove persistence {#step-1--read-back-and-prove-persistence}

```bash
gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="yaml(name,location,iamConfiguration.publicAccessPrevention)"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.volumes[*]}{.name} {.csi.driver} {.csi.volumeAttributes.bucketName}{"\n"}{end}'
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list
kubectl delete pod -n "$NS" -l app="$APP"          # the Deployment starts a fresh pod
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list   # the same models, not pulled again
```

Attendez-vous à `ollama-models gcsfuse.csi.storage.gke.io <tenant-prefix>-models`, et le modèle que vous avez récupéré (pulled) dans la tâche 2 a été répertorié à la fois avant et après le remplacement. *Les volumes GCS Fuse et un cycle write–restart–read ont été vérifiés sur `App_GKE` et `Odoo_GKE`, Groupe 11 ; sur ce module, la référence (baseline) du 14-09-2026 a enregistré un modèle récupéré par un job dans le bucket, puis répertorié par le serveur, ce qui ne fonctionne que via le bucket partagé.*

#### Step 2 — Configure an extra bucket and mount {#step-2--configure-an-extra-bucket-and-mount}

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name       = "assets"
    mount_path = "/srv/assets"
  },
]
```

**Mise à jour** (`storage_buckets` ne tolère pas les mises à jour sans perte). Un bucket est créé et le pod est remplacé.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="yaml(versioning)"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /srv/assets/probe.txt && echo WRITE-OK; df -h /mnt/gcs /srv/assets'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"          # hello-gcs
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list            # models still there
```

#### Pour aller plus loin {#explore-further-7}

- **Pourquoi le montage des modèles est conservé :** vos entrées `gcs_volumes` sont ajoutées à celles du module. Le nom `ollama-models` appartient au module : une entrée de votre part portant ce nom est ignorée ; utilisez donc un autre nom. *Code uniquement — lu depuis `Ollama_GKE/main.tf` et `App_GKE/modules.tf`.*
- `manage_storage_kms_iam = true` puts the module's buckets under a customer-managed key.
  *Verified on `App_GKE`, Group 11.*

#### Points de vigilance {#watch-out-for-8}

- `storage_buckets` a pour valeur par défaut `force_destroy = true` : supprimer une entrée supprime le bucket avec son contenu. Une entrée `storage_buckets` avec `name_suffix = "models"` remplacerait la définition du bucket de modèles du module.
- A `gcs_volumes` `mount_options` list replaces the defaults; restate `implicit-dirs`.
- Les paramètres de conservation du registre et `enable_artifact_registry_cmek` ne modifient en rien un
  socle Services_GCP, dont le registre partagé possède sa propre règle.
- Le bucket des modèles est nommé à partir du préfixe du tenant, il est donc partagé par tous les déploiements Ollama de n'importe quel `application_name` au sein du même tenant.

#### Rétablir {#revert-8}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Le montage des modèles provient de la configuration Ollama et est conservé.

---

### Lab 12 — Backend de base de données (Groupe 12) {#lab-12--database-backend-group-12}

> **Objectif :** comprendre la configuration « sans base de données » d'Ollama et les gardes-fous au moment du plan qui garantissent sa cohérence.

**Vous allez :** confirmer qu'aucun élément lié à une base de données n'existe · observer le plan refuser les fonctionnalités nécessitant exclusivement une base de données · trouver où réside `binauthz_evaluation_mode`.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Longueur du mot de passe de base de données généré. Non utilisé par Ollama. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc aucun retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Yes | Installe les extensions PostgreSQL. Non applicable pour Ollama. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer. Non applicable pour Ollama. |
| `enable_mysql_plugins` | `false` | Yes | Installe les plugins MySQL. Non applicable pour Ollama. |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL à installer. Non applicable pour Ollama. |
| `database_type` | `"NONE"` | **No** | Moteur de base de données Cloud SQL. Défini sur 'NONE' pour Ollama — aucune base de données n'est provisionnée. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage complet. Utilisé uniquement lorsque enable_binary_authorization est défini sur true. |

**Ce qui s'applique ici.** Le moteur de base de données provient de la configuration d'Ollama, qui définit
`database_type = "NONE"` ; le formulaire ne propose que `NONE`, et le socle récupère le moteur depuis la
configuration du module plutôt qu'à partir de ce champ. Il n'y a donc ni base de données Cloud SQL, ni utilisateur,
ni secret de mot de passe, ni job `db-create`, ni proxy Cloud SQL, et `database_password_length`,
`enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins` et `mysql_plugins` n'ont
rien sur quoi agir. Les règles de planification (plan-time) du socle refusent les fonctionnalités spécifiques aux bases de données lorsque le
moteur est `NONE` : `enable_cloudsql_volume`, `enable_custom_sql_scripts` (lab 9) et
`enable_auto_password_rotation` (lab 6). `enable_backup_import` n'est pas refusé : sur un site sans
base de données, il restaure la sauvegarde des fichiers (lab 7).
`binauthz_evaluation_mode` est le mode Binary Authorization utilisé dans le lab 8 ; il n'a d'importance qu'avec
`enable_binary_authorization = true`.

#### Étape 1 — Vérification {#step-1--check-1}

```bash
kubectl get jobs -n "$NS"                                                    # no $SERVICE-db-create
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'   # no cloud-sql-proxy
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"      # nothing for a DB password
```

#### Step 2 — See a guard {#step-2--see-a-guard}

```hcl
enable_auto_password_rotation = true
```

**Mise à jour**. Le plan échoue avec l'erreur : *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié ; rétablissez la valeur précédente du champ.

*Vérifié sur Homepage_GKE (exécuté de manière représentative le 18-11-2026), qui s'exécute également sans base de données ; les gardes-fous sont des vérifications du plan du socle.*

#### Points de vigilance {#watch-out-for-9}

- L'API Ollama ne stocke rien de relationnel ; il n'y a pas de base de données à sauvegarder, migrer ou faire pivoter. Le stockage des modèles (lab 11) constitue le seul état.

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** comprendre pourquoi le nom de volume NFS n'a aucun effet dans un module qui désactive NFS.

**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Kubernetes pour le montage. |

`nfs_volume_name` nomme le volume Kubernetes pour le montage NFS. Il est transmis au socle, mais
NFS est désactivé (`enable_nfs = false`, lab 11), il n'y a donc aucun volume NFS à nommer. Ollama conserve ses
modèles dans GCS et n'a pas besoin de système de fichiers partagé, et NFS ferait basculer le déploiement induit vers
`Recreate`. Si vous activez NFS pour un sidecar or un job, montez-le ailleurs qu'en `/mnt/gcs`,
et ne pointez pas `OLLAMA_MODELS` vers lui sans avoir prouvé la persistance par un test d'écriture, de redémarrage et de lecture.
*Les montages NFS ont été vérifiés sur `App_GKE`, groupe 13 ;
non réexécutés sur Ollama.*

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.volumes[*]}{.name}{"\n"}{end}'   # no nfs-data-volume
```

---

### Lab 14 — Observabilité (Groupe 14) {#lab-14--observability-group-14}

> **Objectif :** lire et ajuster les sondes qui déterminent quand le pod Ollama est démarré, vivant et
> prêt, comprendre pourquoi un test de disponibilité (uptime check) ne peut pas exister sur un service privé, et ajouter une alerte sur métrique.

**Vous allez :** lire les sondes en direct · allonger la sonde de démarrage pour un nœud lent · ajouter une politique d'alerte personnalisée · confirmer que le test de disponibilité n'est pas créé.
**Durée :** 20 min · **Coût :** faible · **Prérequis / configuration externe :** l'élément `support_users` du lab 2
si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `max_images_to_retain` | `7` | Yes | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même portée que ci-dessus. |
| `startup_probe_config` | voir `variables.tf` | Yes | Sonde de démarrage GKE. Ollama a besoin d'un délai initial plus long lors du chargement d'un modèle depuis GCS. |
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité GKE. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité Google Cloud Monitoring. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Yes | Sonde de démarrage transmise à la configuration Ollama_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à la configuration Ollama_Common. |

**Quelles variables de sonde sont actives.** `startup_probe` et `liveness_probe` sont fournies à la
configuration d'Ollama, et le socle construit les sondes de démarrage, de vivacité **et de disponibilité (readiness)** du pod à partir
d'elles — celle de vivacité pilote également la vérification de santé de la Gateway si vous en ajoutez une (lab 5). Toutes deux utilisent par défaut HTTP `GET /` sur le port 11434, auquel Ollama répond par `Ollama is running` dès que
le serveur est prêt : démarrage avec un délai initial de 30 s, une période de 15 s, 20 échecs (jusqu'à environ 5 minutes et demie) ;
vivacité avec un délai de 60 s, une période de 30 s, 3 échecs. `startup_probe_config` et `health_check_config` sont
transmises mais le socle ne les lit pas. Les paramètres de rétention d'images s'appliquent uniquement à un
registre créé par le module, et non au registre partagé Services_GCP.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 15
  failure_threshold     = 40      # up to ~10 min, for a slow node or image pull
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.9
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le modèle de pod change (déploiement d'une nouvelle révision) et une politique d'alerte est créée. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# startup: httpGet / port 11434, failureThreshold 40; liveness/readiness: httpGet /, period 30
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE"   # nothing
in_cluster "curl -s -o /dev/null -w '%{http_code}\n' $API/"                                  # 200
```

*Sondes construites à partir de `liveness_probe`/`startup_probe`, et politiques d'alerte personnalisées, vérifiées sur
`App_GKE`, groupe 14 ; non réexécutées sur Ollama.* La
dernière commande appelle le chemin de la sonde de la même manière que le fait kubelet, sans suivre les redirections ; il doit s'agir d'un
code 200 littéral pour la vérification de santé d'une Gateway.

#### Pour aller plus loin {#explore-further-8}

- **Pas de test de disponibilité ici.** `uptime_check_config` crée un test uniquement pour un
  hôte accessible publiquement — une Gateway, un domaine personnalisé ou un `LoadBalancer` externe. L'adresse interne d'Ollama ne correspond à
  aucun de ces cas, donc définir `enabled = true` ne crée rien (*code uniquement*). Surveillez plutôt l'alerte ci-dessus,
  les redémarrages de pods et le HPA.
- Provoquez intentionnellement une panne de la sonde de vivacité (`path = "/nope"`) : Ollama renvoie 404, le kubelet redémarre le
  conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages
  augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-10}

- La génération sollicite fortement le CPU : une requête longue peut provoquer le dépassement du délai d'attente d'une sonde si le pod est saturé.
  Préférez une configuration de vivacité `timeout_seconds` généreuse plutôt que de la raccourcir.
- Les clés non déclarées sur une variable objet sont ignorées sans erreur. Vérifiez l'orthographe.

#### Rétablir {#revert-9}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 15
  failure_threshold     = 20
}
alert_policies = []
```

---

### Lab 16 — Cluster, Namespace & Reliability (Group 16) {#lab-16--cluster-namespace--reliability-group-16}

> **Objectif :** choisir où Ollama s'exécute, assurer sa disponibilité lors de la maintenance des nœuds, cloisonner
> l'espace de noms et plafonner sa consommation.

**Vous allez :** relire le PodDisruptionBudget · activer la segmentation réseau et prouver que les appelants
passent toujours · activer une ResourceQuota dimensionnée pour un pod de 8 vCPU · identifier quels paramètres de ce
groupe n'ont aucun effet ici.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh nécessite Cloud
Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `gke_cluster_name` | `""` | **No** | Nom d'un cluster GKE Autopilot existant. Laissez vide pour utiliser le cluster géré par Services_GCP. |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour le déploiement Ollama. Laissez vide pour une génération automatique à partir du nom de l'application (par ex. 'ai-services'). Un site installé conserve son espace de noms : toute mise à jour qui le modifie est refusée, car elle supprimerait le site et ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `enable_pod_disruption_budget` | `true` | Yes | Créer un PodDisruptionBudget pour maintenir la disponibilité lors des mises à niveau des nœuds. |
| `pdb_min_available` | `1` | Yes | Nombre minimal de pods qui doivent rester disponibles lors des perturbations volontaires (par ex. 1). |
| `enable_network_segmentation` | `false` | **No** | Appliquer des NetworkPolicies Kubernetes pour restreindre le trafic de pod à pod. |
| `configure_service_mesh` | `false` | **No** | Configurer Anthos Service Mesh (Istio) pour la gestion du trafic et le mTLS. |
| `network_tags` | `[]` | Yes | Tags réseau GCP appliqués aux nœuds GKE pour la correspondance des règles de pare-feu. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les tags de ses machines. |
| `deployment_timeout` | `1800` | Yes | Secondes à attendre pour que le Deployment Kubernetes devienne prêt (par ex. 600). |
| `enable_resource_quota` | `false` | **No** | Appliquer une ResourceQuota Kubernetes à l'espace de noms. |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `gke_cluster_name` et `namespace_name` choisissent le cluster et l'espace de noms (ne les configurez
que sur un **nouveau** déploiement ; les modifier ultérieurement déplace l'ensemble). Le PodDisruptionBudget
est activé par défaut avec `pdb_min_available = 1`. `enable_network_segmentation` ajoute une NetworkPolicy :
elle autorise le trafic provenant du même espace de noms, des plages de l'équilibreur de charge et des sondes de santé de Google, et —
étant donné que le Service est un `LoadBalancer`, ce qui préserve les adresses client — toute source sur le
port du conteneur ; elle autorise l'accès sortant vers le DNS, vers HTTPS n'importe où (pour que les téléchargements de modèles fonctionnent toujours) et vers les pods.
`enable_resource_quota` applique les valeurs de `quota_*` définies dans le Lab 8. `deployment_timeout` (1800 s
ici) correspond au temps pendant lequel l'apply attend que le Deployment devienne prêt — une valeur généreuse car le premier
nœud pour un pod à 8 vCPU prend un certain temps. `network_tags` n'atteint rien sur le cluster (le socle
le calcule sans jamais l'appliquer). `sql_instance_name`, `sql_instance_base_name` et les cinq
alias `db_*_env_var_name` n'ont aucune base de données vers laquelle pointer.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_network_segmentation = true
enable_resource_quota       = true
quota_cpu_requests          = "20"     # from Lab 8: at least two 8 vCPU pods plus a job
quota_cpu_limits            = "20"
quota_memory_requests       = "40Gi"
quota_memory_limits         = "40Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour** (les deux activations affichent un avertissement : non sécurisé pour une mise à jour). Création d'une NetworkPolicy et d'une ResourceQuota.
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get pdb -n "$NS"                                           # MIN AVAILABLE 1
kubectl get networkpolicy,resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS" | head -20                 # used vs hard
in_cluster "curl -sS $API/api/version"                             # same-namespace caller still works
kubectl run "lab-other-$RANDOM" -n default --rm -i --restart=Never --quiet \
  --image=curlimages/curl:8.10.1 --command -- curl -sS "$API/api/version"   # another namespace still works
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull all-minilm    # egress to the model registry still works
```

*NetworkPolicy, PodDisruptionBudget et ResourceQuota vérifiés sur `App_GKE`, Groupe 16 ; non réexécutés sur Ollama.* Le fait que les appelants
provenant d'autres espaces de noms passent toujours découle de la règle `LoadBalancer` de la politique et relève
ici du *code uniquement*.

#### Pour aller plus loin {#explore-further-9}

- Définissez `quota_cpu_requests = "4"` (la valeur par défaut) avec le quota activé : le pod suivant ne peut pas être admis,
  car un pod Ollama en demande 8. `kubectl get events -n "$NS"` indique `exceeded quota`. Rétablissez
  la situation rapidement.
- Avec `max_instance_count = 2` (Lab 4) et `pdb_min_available = 1`, le drainage d'un nœud déplace les pods
  un par un.

#### Points de vigilance {#watch-out-for-11}

- **Dimensionner le quota pour un déploiement progressif.** Une mise à jour propagée (rolling update) exécute brièvement deux pods ; un quota dimensionné pour un seul
  pod bloque la mise à jour (interblocage).
- Une NetworkPolicy bloque le trafic sortant qui ne concerne pas le DNS, HTTPS ou le cluster. Un conteneur d'accompagnement (sidecar) qui appelle un
  service sur un autre port serait coupé.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`. |

#### Rétablir {#revert-10}

```hcl
enable_network_segmentation = false
enable_resource_quota       = false
```

---

### Lab 17 — StatefulSet / PVC (Groupe 17) {#lab-17--statefulset--pvc-group-17}

> **Objectif :** conserver les modèles sur un disque persistant par pod au lieu de GCS, et **prouver** où
> Ollama écrit réellement.

**Vous allez :** convertir le Deployment en un StatefulSet doté d'un PVC · pointer `OLLAMA_MODELS` vers celui-ci ·
télécharger un modèle, remplacer le pod, puis le lister à nouveau depuis le disque.
**Durée :** 35 min · **Coût :** un disque persistant par réplica (conservé jusqu'à sa suppression) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Provisionner un PersistentVolumeClaim pour le stockage local des modèles. Non requis lors de l'utilisation de GCS Fuse. |
| `stateful_pvc_size` | `"50Gi"` | Yes | Taille du PVC. Utilisé uniquement lorsque stateful_pvc_enabled = true (par ex. '50Gi'). |
| `stateful_pvc_mount_path` | `"/mnt/data"` | **No** | Chemin du système de fichiers pour le PVC à l'intérieur du conteneur (par ex. '/mnt/data'). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass Kubernetes pour le PVC (par ex. 'standard-rwo'). |
| `stateful_headless_service` | `null` | **No** | Créer un service sans tête (headless service) pour le StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Politique de gestion des pods du StatefulSet. Utilisez 'Parallel' pour des opérations de mise à l'échelle plus rapides. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour du StatefulSet (par ex. 'RollingUpdate'). |
| `backup_file` | `"backup.sql"` | Yes | Nom du fichier de sauvegarde à restaurer, dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (par ex., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What the PVC does — and does not do — on its own.** `stateful_pvc_enabled = true` bascule la
charge de travail vers un StatefulSet (avec `workload_type` laissé à `null`) et monte un disque sur
`stateful_pvc_mount_path` (par défaut `/mnt/data`). Mais `OLLAMA_MODELS` pointe toujours sur
`/mnt/gcs/ollama/models` sur le point de montage GCS, donc **avec le PVC seul, Ollama n'y écrit jamais** —
le disque est provisionné, monté et vide, bien que la description de la variable le présente comme un
stockage de modèle. Vous devez également déplacer `OLLAMA_MODELS` sur le disque (*code uniquement — lu depuis
`Ollama_Common/main.tf`*). Un disque local charge les modèles plus rapidement que GCS Fuse, mais chaque réplica a sa
propre copie et ses propres téléchargements. `backup_file` nomme l'archive qu'une restauration lit (Lab 7) ; avec le
disque de ce lab, il s'agit de `backups/backup-<time>.tar.gz`, écrite par le job de sauvegarde lorsqu'un planning
est configuré.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "50Gi"
stateful_pvc_mount_path    = "/mnt/data"
stateful_pvc_storage_class = "rad-hdd-rwo"        # HDD: keeps the small SSD_TOTAL_GB quota free
environment_variables      = { OLLAMA_MODELS = "/mnt/data/models" }   # make Ollama use the disk
```

#### Étape 2 — Appliquer {#step-2--apply-8}

Le formulaire prévient : `stateful_pvc_enabled` n'est pas modifiable en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
kubectl get sts,pvc -n "$NS"                                          # sts/$SERVICE 1/1; a Bound 50Gi rad-hdd-rwo PVC
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $OLLAMA_MODELS; df -h /mnt/data /mnt/gcs'
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ollama pull qwen2.5:0.5b
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /mnt/data/models           # the model is on the disk
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ollama list                       # still listed
```

*Conversion en StatefulSet et écriture–redémarrage–lecture avec PVC vérifiés sur `App_GKE`, Groupe 17 ; non réexécutés sur Ollama.* Les modèles téléchargés
auparavant dans GCS ne sont **pas** visibles maintenant — ils sont toujours dans `$MODELS_BUCKET`, sur un chemin qu'Ollama ne
lit plus.

#### Pour aller plus loin {#explore-further-10}

- Ignorez la ligne `environment_variables` et répétez : `du` montre le disque vide et les modèles dans le
  bucket — la configuration qui a l'air persistante mais ne fait rien.
- Augmentez `min_instance_count` à 2 : un deuxième pod `$SERVICE-1` obtient son **propre** PVC et ne possède aucun des
  modèles du premier pod tant qu'il ne les a pas téléchargés.

#### Points de vigilance {#watch-out-for-12}

- `stateful_pvc_mount_path` ne doit pas être égal à `/mnt/gcs` (deux volumes sur un même chemin sont refusés lors du plan).
- Modifier `stateful_pvc_storage_class` plus tard n'affecte que les nouveaux PVC.
- Le passage de l'échelle à zéro **conserve** les PVC et leur quota.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.

#### Rétablir {#revert-11}

```hcl
stateful_pvc_enabled       = null
stateful_pvc_size          = "50Gi"
stateful_pvc_mount_path    = "/mnt/data"
stateful_pvc_storage_class = "standard-rwo"
environment_variables      = {}
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`) et Ollama lit à nouveau
le stockage GCS. **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer :
`kubectl delete pvc -n "$NS" --all` (uniquement si rien d'autre dans l'espace de noms n'en utilise un).

---

### Lab 19 — Paramètres du module (Groupe 19) {#lab-19--module-settings-group-19}

> **Objectif :** télécharger un modèle pendant l'apply avec `default_model`, donner au job assez de temps, et
> prouver que le modèle a atteint le bucket et le serveur.

**Vous allez :** définir `default_model` et observer l'exécution du Job `model-pull` pendant l'apply · lire son
journal et le contenu du bucket · exécuter une inférence sur le modèle téléchargé.
**Durée :** 20 à 40 min, selon la taille du modèle · **Coût :** faible (stockage du bucket ; le pod du
job pendant son téléchargement) · **Prérequis / configuration externe :** aucun — le job télécharge depuis le registre de modèles Ollama
via Internet.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `default_model` | `""` | Oui | Modèle Ollama à télécharger lors du premier déploiement. Stocké dans GCS. Laisser vide pour ignorer le téléchargement automatique (par ex. 'llama3.2:3b', 'mistral', 'phi3:mini'). |
| `model_pull_timeout_seconds` | `3600` | Oui | Délai d'expiration (timeout) en secondes pour le job d'initialisation de téléchargement du modèle. Les grands modèles peuvent prendre 20 à 30 minutes. Plage valide : 300–7200 (par ex. 3600). |
| `network_name` | `""` | Yes | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par le HTTPRoute de la Gateway. Une seule étape est desservie par la Gateway à la fois. La valeur par défaut 'dev' est l'étape que Terraform provisionne toujours lors du premier apply, afin que la Gateway dispose immédiatement d'un backend. Passez à 'staging' ou 'prod' une fois que Cloud Deploy a promu le déploiement vers cette étape. Ignoré lorsque enable_cloud_deploy est à false (par ex. 'dev', 'staging', 'prod'). |

**Ce que font ces paramètres.** Lorsque `default_model` n'est pas vide (et `initialization_jobs` vide — une
liste personnalisée remplace ce job, Lab 9), la configuration d'Ollama ajoute un Job Kubernetes
`$SERVICE-model-pull` avec `execute_on_apply = true`, de sorte que l'apply **attend** qu'il se termine, pendant un maximum de
`model_pull_timeout_seconds` (300–7200, vérifié au moment du plan), et échoue s'il ne se termine pas.
Le job exécute le `model-pull.sh` du module dans l'image Ollama : il démarre `ollama serve` en
arrière-plan, attend que `ollama list` réponde, exécute `ollama pull <default_model>` dans
`/mnt/gcs/ollama/models` sur le point de montage `ollama-models`, et arrête le serveur. Il est dimensionné comme le
pod (limites `container_resources`) et rejoué jusqu'à trois fois. `network_name` sélectionne le VPC
uniquement lorsque plusieurs réseaux Services_GCP existent. `gateway_backend_stage` n'a d'importance qu'avec Cloud
Deploy et une Gateway, dont aucun n'est utilisé par défaut par ce module.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
default_model              = "qwen2.5:0.5b"   # about 400 MB — quick to pull on CPU
model_pull_timeout_seconds = 1200
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Crée `$SERVICE-model-pull` et attend qu'il se termine. Un petit modèle prend une minute ou deux
une fois que le pod a un nœud ; un modèle de 7B prend plusieurs minutes ou plus.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get job "$SERVICE-model-pull" -n "$NS"                   # COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers \
  | grep -E "Ollama is ready|Pulling model|Pull complete|Done|ERROR"
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/registry.ollama.ai/library/"
in_cluster "curl -sS $API/api/tags; echo; curl -sS $API/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Say OK\",\"stream\":false}'"
```

Attendez-vous au Job `1/1` ; `Ollama is ready (attempt N)`, `Pulling model: qwen2.5:0.5b`,
`Pull complete. Stopping server...` et `Done.` dans le journal ; un répertoire de manifestes `qwen2.5` dans le
bucket ; et le modèle dans `/api/tags` avec une génération qui répond. *Vérifié sur cette variante GKE dans
la référence 2026-09-14 : le job `Complete 1/1` en 48 s,
`/api/tags` listant `qwen2.5:0.5b`, et `POST /api/generate` renvoyant 200 avec
`"done_reason":"stop"`.*

#### Pour aller plus loin {#explore-further-11}

- Télécharger un modèle plus grand que la mémoire du pod : le **téléchargement** réussit (il se contente de télécharger), mais une
  génération échoue ou le pod est arrêté par le gestionnaire de mémoire (OOM-killed). Le téléchargement et le service doivent être dimensionnés séparément dans votre esprit,
  même si le job et le pod partagent une taille unique ici.
- Définir `model_pull_timeout_seconds = 300` avec un modèle de plusieurs gigaoctets : l'apply arrête d'attendre après
  cinq minutes et échoue, tandis que le Job peut continuer à s'exécuter dans le cluster. *Code uniquement.*

#### Points de vigilance {#watch-out-for-13}

- **Le job est recréé chaque fois que sa définition change** — un nouveau `default_model`, délai d'attente (timeout) ou
  taille. Retélécharger un modèle déjà présent dans le stockage est rapide (seules les couches manquantes sont téléchargées).
- `default_model` télécharge **un seul** modèle. Pour plusieurs, utilisez `initialization_jobs` (Lab 9).
- Avec la configuration par défaut de 8 vCPU / 16 GiB, le pod du job a besoin d'un nœud aussi grand que le pod du serveur ; sur un projet
  où les quotas sont serrés, il peut devoir attendre de la capacité, ce qui est décompté du délai d'attente (timeout).
- Avant le correctif de la version 171, ce job échouait à chaque fois (le tiret rejetait `set -o pipefail` et
  l'image n'a pas de `curl`). Si vous copiez le script dans votre propre job, conservez-le en POSIX `sh` et testez
  la disponibilité (readiness) avec `ollama list`.

#### Rétablir {#revert-12}

```hcl
default_model              = ""
model_pull_timeout_seconds = 3600
```

Le Job est supprimé ; le modèle téléchargé reste dans le bucket (supprimez-le avec `/api/delete`, Tâche 3).

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc,svc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory; high memory while a model is loaded
   ```

2. **Dimensionnement et échelle** (Scale and size) en modifiant `min_instance_count` / `max_instance_count` ainsi que les ressources, puis en cliquant sur **Update** (Mettre à jour) — le module gère la spécification de la charge de travail et le HPA, tout `kubectl scale` manuel est donc écrasé. Reportez-vous au lab 4 pour comprendre pourquoi chaque pod demande l'intégralité de sa limite.

3. **Mettre à jour Ollama** (Update Ollama) en modifiant `application_version` via **Update** (Mettre à jour) ; le nouveau tag est mis en miroir (pas de build) et le pod est remplacé sur le même stockage de modèles. Reportez-vous au lab 3.

4. **Gérer les modèles** depuis l'intérieur du cluster ou du VPC :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list                       # list
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull <name:tag>            # add
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama rm <name:tag>              # remove
   gcloud storage du -s "gs://$MODELS_BUCKET"                                 # store size
   ```

   Ou laissez le module télécharger un modèle pendant l'apply (`default_model`, Lab 19).

5. **Pointez vos applications dessus.** Les appelants situés dans le cluster utilisent `http://<service>.<namespace>.svc.cluster.local` sur `service_port` (80 par défaut) ; les appelants situés ailleurs dans le VPC utilisent la sortie `api_url`, `http://<internal-ip>`. Ajoutez `/v1` pour l'API compatible OpenAI d'Ollama. La sortie `ollama_cluster_url` ajoute `:11434` à la fin, ce qui n'est correct que si vous définissez `service_port = 11434` (lab 6).

6. **Redémarrer les pods** après modification d'un secret ou pour prendre en compte un `latest` re-mis en miroir :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
   ```

7. **Libérer de la capacité partagée.** Un pod de 8 vCPU consomme une grande part du quota de CPU du projet. Lorsque vous ne l'utilisez pas, mettez-le en pause avec `kubectl scale "$WL" -n "$NS" --replicas=0` et relancez-le avec `--replicas=1`. Un pod en pause ne coûte rien ; les modèles restent dans le bucket. Notez que la prochaine **Update** (Mettre à jour) ne rétablit pas nécessairement le nombre de réplicas — réajustez l'échelle vous-même.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50      # one [GIN] line per API request, plus model loads
   kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers   # if default_model is set
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="ollama"
   ```

2. **Surveillance** — avec `support_users` configuré (lab 2), ouvrez le tableau de bord GKE nommé d'après le nom d'affichage et consultez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que tout `alert_policies`). La mémoire reste élevée tant qu'un modèle est chargé (`OLLAMA_KEEP_ALIVE=24h`). Il n'y a pas de test de disponibilité sur le Service privé (lab 14).

3. **Vue de l'équilibreur de charge** — **Network services → Load balancing** répertorie l'équilibreur de charge interne (passthrough) avec l'état de santé de ses serveurs principaux.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Un appelant obtient un délai d'attente (timeout) ou un refus de connexion (connection refused) :** il se trouve en dehors du VPC (l'adresse est privée), dans une autre région sans accès global (lab 4), ou utilise le port 11434 face au `service_port = 80` par défaut. Testez d'abord depuis l'intérieur : `in_cluster "curl -sS $API/api/version"`.
- **Le plan est refusé avec le message "puts Ollama on the internet unauthenticated" ou "would let anyone use it" :** il s'agit de la protection dans `validation.tf` (lab 5). Conservez l'annotation Internal, utilisez `ClusterIP`, ou ajoutez IAP avec une passerelle (Gateway).
- **Pod `Pending` :** les événements `kubectl describe pod` indiquent la raison — `Insufficient cpu/memory` pendant qu'Autopilot trouve un nœud pour un pod de 8 vCPU / 16 GiB (attente), `FailedScaleUp` (quota CPU — réduisez les limites, lab 4) ou `exceeded quota` (lab 16).
- **Pod non Ready / en cours de redémarrage :**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `reason: OOMKilled` signifie que le modèle ne tient pas en mémoire ; `exitCode 137` avec `reason: Error` correspond à une suppression par la sonde. Les sondes appellent `GET /` sur le port 11434, auquel Ollama répond dès son démarrage.
- **`ollama list` vide après un redémarrage :** vérifiez que le pod monte toujours `/mnt/gcs` (`kubectl exec … df -h /mnt/gcs`). Une modification de `OLLAMA_MODELS` déplace le stockage (labs 6, 17).
- **`model-pull` a échoué ou l'apply a expiré en l'attendant :** `kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers`. `ERROR: Ollama failed to start after 30 attempts` signifie que le serveur local n'a jamais répondu ; une erreur de registre indique généralement un nom de modèle ou un tag mal orthographié ; un délai d'attente (timeout) signifie qu'il faut augmenter `model_pull_timeout_seconds`.
- **Première réponse très lente :** le modèle est en cours de chargement depuis GCS vers la mémoire. Les requêtes suivantes sont plus rapides tant que le modèle reste chargé.
- **Échec de la mise en miroir de l'image :** tag `application_version` inexistant ; consultez **Cloud Build → History**.
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Relancez **Update** (Mettre à jour) à l'identique.

Consultez la section *Configuration Pitfalls* du Guide de configuration pour les pièges propres à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la corbeille (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). La suppression supprime tout ce que le module a créé : l'espace de noms et la charge de travail, l'équilibreur de charge interne, les jobs, les buckets, **y compris le bucket de modèles et tous les modèles qu'il contient** (`force_destroy = true`), toute passerelle (Gateway), certificat et IP statique, ainsi que les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-api-key` (créé en dehors du module) | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Une copie du stockage des modèles dans votre bucket d'archive | `gcloud storage rm -r "gs://<your-archive-bucket>/ollama-…"` |
| Lab 17 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant de supprimer | `kubectl get pvc -A` ; supprimez-les, puis vérifiez `gcloud compute disks list` |
| Lab 11 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés inutilisées coûtent peu |
| Lab 5 | Client OAuth et écran de consentement ; enregistrements DNS pour votre propre domaine | **APIs & Services → Credentials** ; votre fournisseur DNS |
| Lab 8 | Attestateur Binary Authorization, note et clé de signature ; politique du projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                                    # NotFound
gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"   # no models bucket
gcloud compute forwarding-rules list --project="$PROJECT" | grep -i internal            # no leftover rule for this Service
```

Si un autre déploiement d'Ollama ou d'application partage le locataire (tenant), vérifiez avant de supprimer : le bucket de modèles est propre au locataire (lab 11).

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne sont jamais affichés dans le formulaire ; la plateforme les définit. Le wrapper configure en dur `container_image_source = "prebuilt"`, `enable_image_mirroring = true` et désactive Redis, de sorte que les lignes image, mirroring, build et Redis ci-dessous sont **inertes** quelle que soit leur description ; il en va de même pour `backup_uri`, `application_database_*`, `explicit_secret_values`, `scripts_dir`, `job_execution_wait_timeout`, `extra_service_ports`, `prereq_gke_master_cidr_override` et `job_active_deadline_seconds`, qui sont déclarés mais non transmis au socle.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Décrit l'objectif du module. |
| `module_documentation` | see `variables.tf` | **No** | URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Modules qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Services GCP activés ou consommés par ce module. |
| `credit_cost` | `300` | **Non** | Crédits de plateforme consommés lors du déploiement de ce module. |
| `require_credit_purchases` | `false` | **Non** | Appliquer une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du compte de service utilisé par Terraform pour créer les ressources. (par ex. `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`) |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `enable_image_mirroring` | `true` | Oui | **Inerte.** Le wrapper effectue toujours une mise en miroir. |
| `container_image_source` | `"prebuilt"` | Oui | **Inerte.** Le wrapper transmet toujours `prebuilt`. |
| `container_build_config` | voir `variables.tf` | Oui | **Inerte** (pas de build). |
| `backup_uri` | `""` | **Non** | Non utilisé : l'import lit backup_file, un nom de fichier brut dans le bucket de sauvegardes. Modifier cette valeur ne change rien ; elle est conservée pour que les configurations existantes puissent toujours être analysées. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte.** Pas de base de données. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte.** Pas de base de données. |
| `enable_redis` | `false` | Oui | **Inerte.** Le wrapper transmet `false`. |
| `redis_host` | `""` | Oui | **Inert** (Redis est désactivé en dur). |
| `redis_port` | `"6379"` | Oui | **Inert** (Redis est désactivé en dur). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `explicit_secret_values` | `{}` | Oui | Valeurs secrètes brutes fournies directement par un module wrapper. Les clés doivent correspondre aux entrées de secret_environment_variables. Lorsqu'elles sont fournies, le module ignore la recherche de source de données Secret Manager au moment du plan pour ces clés, ce qui permet au premier apply de réussir avant que les secrets n'existent dans Secret Manager. Laissez vide en cas de déploiement autonome. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer lors de la fourniture de scripts personnalisés depuis un module wrapper. |
| `job_execution_wait_timeout` | `900` | Oui | **Inerte** (non transmis). Sur GKE, l'attente `model-pull` est limitée par `model_pull_timeout_seconds` (Lab 19). |
| `extra_service_ports` | `[]` | Oui | **Inerte** (non transmis). |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | **Inerte** (non transmis). |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs, épingler `application_version` à une version exacte d'Ollama et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime, mise à l'échelle et exposition du service | Dimensionner le pod pour le modèle que vous servez, le mettre à l'échelle avec le HPA et consulter la façon dont l'équilibreur de charge interne l'expose |
| Lab 5 — Accès : IAP, Gateway, Cloud Armor & VPC-SC | Voir la protection qui maintient l'API non authentifiée hors d'internet, et ce que nécessiterait une Gateway avec IAP ; activer la journalisation d'audit et demander un périmètre VPC-SC |
| Lab 6 — Variables d'environnement, secrets et port du service | Injecter des variables d'environnement en clair et issues de Secret Manager, configurer Ollama via ses propres variables et modifier le port utilisé par les appelants |
| Lab 7 — Sauvegarde et maintenance | Comprendre pourquoi aucun job de sauvegarde ne s'exécute par défaut, ce qu'une planification copierait et comment protéger vous-même le stockage des modèles |
| Lab 8 — CI/CD, Binary Authorization et valeurs de quota | Activer Binary Authorization pour le cluster ; comprendre la CI/CD pour un module sans build ; définir les valeurs de ResourceQuota appliquées au Lab 16 |
| Lab 9 — Jobs, services additionnels et SQL personnalisé | Ajouter votre propre job qui télécharge un modèle, ajouter un CronJob, répartir les pods entre plusieurs zones et comprendre pourquoi le SQL personnalisé est refusé |
| Lab 11 — Cloud Storage | Consulter le bucket des modèles et son point de montage GCS Fuse, prouver qu'un modèle survit au remplacement d'un pod et apprendre pourquoi l'ajout d'un volume GCS supprime le montage des modèles |
| Lab 12 — Backend de base de données | Comprendre la configuration « sans base de données » d'Ollama et les garde-fous au moment du plan qui la maintiennent cohérente |
| Lab 13 — Stockage NFS | Comprendre pourquoi le nom du volume NFS n'a aucun effet dans un module qui désactive NFS |
| Lab 14 — Observabilité | Lire et ajuster les sondes d'Ollama, comprendre pourquoi le test de disponibilité (uptime check) ne peut pas exister sur un service interne et ajouter une alerte personnalisée |
| Lab 16 — Cluster, espace de noms et fiabilité | Choisir le cluster et l'espace de noms, ajouter un PodDisruptionBudget, une NetworkPolicy et un ResourceQuota, et voir quels alias de base de données n'ont aucun effet |
| Lab 17 — StatefulSet / PVC | Conserver les modèles sur un disque persistant par pod au lieu de GCS, et **prouver** où Ollama écrit réellement |
| Lab 19 — Paramètres du module | Télécharger un modèle pendant l'apply avec `default_model`, dimensionner le délai d'expiration (timeout) du job, et prouver que le modèle a atteint le bucket |
