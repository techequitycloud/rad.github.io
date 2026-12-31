---
title: "Elasticsearch sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Elasticsearch sur GKE Autopilot dans votre propre projet Google Cloud — installation guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Elasticsearch_GKE.md @ ce7fdd13 sha256:97567dcb4104 -->

# Elasticsearch sur GKE Autopilot — Guide de lab {#elasticsearch-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Elasticsearch_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 45 minutes, dont la majeure partie pour le premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 heures.

Elasticsearch est un moteur de recherche et d'analyse doté d'une API HTTP JSON. Dans ce catalogue, il s'agit principalement d'un **producteur** : d'autres modules (RAGFlow, Zammad) l'utilisent comme backend de recherche et s'y connectent via les sorties de ce module. Le module **Elasticsearch on GKE Autopilot** exécute l'image officielle préconstruite (`docker.elastic.co/elasticsearch/elasticsearch:<application_version>`,
par défaut `8.13.4` ; la valeur `latest`, non publiée par le registre d'Elastic, est mappée sur
`8.11.3`), mise en miroir dans Artifact Registry, en tant que **nœud unique** sur le cluster GKE Autopilot partagé : un pod, 2 vCPU / 4 Gio, un tas JVM (heap) de 512 Mio, HTTP sur le port **9200**. Le module configure Elasticsearch entièrement par le biais de variables d'environnement — `discovery.type=single-node`,
`cluster.name` (par défaut `ragflow`), `ES_JAVA_OPTS`, `xpack.security.enabled`, et
`node.store.allow_mmap=false` —, car Autopilot n'autorise pas le conteneur d'init privilégié qui
permettrait d'augmenter `vm.max_map_count`. Il n'y a pas de base de données Cloud SQL, pas de Redis, pas de job d'init, pas de build d'image et pas d'interface utilisateur dans le navigateur (pas de Kibana).

Trois valeurs par défaut déterminent le comportement de cette base de référence, et il est bon de les connaître avant de déployer :

- **Uniquement sur votre réseau.** Le Service est un `LoadBalancer` doté de l'annotation
  `networking.gke.io/load-balancer-type = "Internal"` : il obtient une adresse à l'intérieur du VPC et aucune
  à l'extérieur. Il n'y a pas de Gateway, pas de certificat et pas d'IP réservée (`enable_custom_domain` et
  `reserve_static_ip` prennent par défaut la valeur `false`).
- **Persistant.** `stateful_pvc_enabled` prend par défaut la valeur `true`, ce qui fait de la charge de travail un **StatefulSet**
  avec un disque de 30 Gio sur `/usr/share/elasticsearch/data` ; les index survivent au remplacement d'un pod (lab 7).
- **Sans authentification.** `enable_xpack_security` prend par défaut la valeur `false`, de sorte que quiconque se trouve dans le VPC et accède à l'adresse peut lire, modifier et supprimer tous les index. Le lab 4 active l'authentification ; le fichier `config/deploy.tfvars` versionné du module fait de même.

Le plan refuse toute adresse publique sans authentification : `enable_custom_domain`, `enable_cdn`,
`enable_cloud_armor`, un `LoadBalancer` sans l'annotation `Internal`, ainsi que tout `LoadBalancer`
inférieur à `enable_cloud_deploy` nécessitent chacun `enable_xpack_security = true`.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur le langage de requêtes d'Elasticsearch. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les paramètres par défaut, vérifier la santé du cluster et trouver le point de terminaison qu'un consommateur utiliserait. Tout le monde effectue cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration, d'application, de vérification, d'exploration et de retour arrière. Deux groupes (base de données, scripts SQL personnalisés) ne nécessitent aucune action car il n'y a pas de base de données SQL ; leurs labs expliquent pourquoi et présentent les protections.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle s'appuie :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Elasticsearch avec les valeurs par défaut, vérifier l'état du cluster et trouver chaque ressource et sortie créée | 30–45 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis afficher le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Modifier le nom d'affichage et la version de l'image, et comprendre quels champs d'identité sont immuables | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Activer l'authentification X-Pack et lire le mot de passe `elastic` généré, dimensionner le tas JVM selon la règle des 50 % au moment du plan, et comprendre pourquoi il reste un seul nœud | 30 min | Non | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Remplacer les paramètres d'Elasticsearch via des variables d'environnement, injecter des secrets Secret Manager et observer le déplacement des valeurs ressemblant à des identifiants dans un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Verrouiller l'espace de noms avec une NetworkPolicy, voir son impact sur l'interruption des consommateurs dans d'autres espaces de noms, et ajuster les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh / multi-cluster nécessite des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspecter le disque persistant sur lequel tourne Elasticsearch et **prouver** qu'un index survit au remplacement d'un pod | 20 min | Non (le disque de 30 Gio est dans la base de référence) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les jobs et la sauvegarde tiennent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Elasticsearch à nœud unique n'a pas de PodDisruptionBudget, et ajouter des contraintes de répartition par zone | 15 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes TCP qui pilotent le pod, ajouter une alerte personnalisée et comprendre pourquoi un test de disponibilité (uptime check) n'a rien à sonder sur une adresse interne | 20 min | Non | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés qui créent un index via le point de terminaison intracluster, un CronJob de santé planifié et un service auxiliaire (sibling) | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et comprendre pourquoi les données d'Elasticsearch ne doivent pas y aller | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse en tant qu'utilisateur Elasticsearch et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » d'Elasticsearch et les protections au moment du plan qui maintiennent sa cohérence | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Découvrir comment le disque de données est sauvegardé sans base de données, et comment protéger les index avec vos propres instantanés | 15 min | Non | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Elasticsearch, qui ne possède pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge interne, choisir le format de point de terminaison utilisable par chaque consommateur, puis publier l'API via une Gateway avec authentification activée | 40 min | Oui (LB global + IP, tant que la Gateway est active) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant l'API avec IAP, et comprendre pourquoi les consommateurs d'API ne peuvent pas la traverser | 30 min | Oui (LB global + IP, tant que la Gateway est active) | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et voir ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des journaux du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Elasticsearch depuis la plateforme RAD, vérifier la santé du cluster et localiser chaque ressource et sortie qu'il provisionne dans le cluster et le projet.
- Activer l'authentification et prouver qu'un index survit au remplacement d'un pod.
- Choisir le format de point de terminaison qu'un consommateur sur GKE ou Cloud Run peut réellement atteindre.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée** et le quota régional `SSD_TOTAL_GB` pour un disque de 30 Gio.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les rôles IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisies (et, dans un projet créé par RAD, guère plus que le nom du locataire et la région). Toute autre saisie — y compris l'ensemble des paramètres des labs de fonctionnalités ci-dessous — se modifie ensuite via **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="elasticsearch"      # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy, Secrets)
export WL="sts/$SERVICE"                   # a StatefulSet by default; its pod is $SERVICE-0
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Your workstation is outside the VPC, so the labs reach the API through a port-forward.
# It ends when the pod is replaced: run es_forward again after every update that replaces the pod.
export URL="http://localhost:9200"
es_forward() {
  pkill -f "port-forward -n $NS" 2>/dev/null
  kubectl port-forward -n "$NS" "svc/$SERVICE" 9200:9200 >/dev/null 2>&1 &
  sleep 3
}
# curl signed in as elastic, for when security is on (Lab 4 sets PW). The password goes in on
# standard input, so it does not show in the process list.
es() { printf 'user = "elastic:%s"\n' "$PW" | curl -s -K - "$@"; }
```

Réexécutez le bloc de noms dérivés après la tâche 1, une fois que l'espace de noms existe. `HOST`, le nom d'hôte HTTPS public, n'existe que lorsqu'une Gateway est active (les labs 19 à 21 le configurent).
À l'intérieur du cluster, Elasticsearch est toujours accessible via `http://$SERVICE.$NS.svc.cluster.local:9200`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le processus de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité de la mise à jour (Update-safe) vs non sécurisée.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce drapeau affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors d'une mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue lors du **plan** avec un message d'erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la modification à l'origine d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou un test d'écriture–redémarrage–lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres ont affiché un résultat vert sans rien modifier (ce cas est signalé dans la section *Watch out for* de chaque lab). Un apply vert ne constitue pas une preuve.

---

## Tâche 1 — Déployer la base de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La base de référence correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que vous procurent les valeurs par défaut : un pod Elasticsearch (2 vCPU / 4 Gio, tas JVM de 512 Mio) et exactement un réplica (`min_instance_count = max_instance_count = 1`, appliqué par une vérification au moment du plan car le nœud exécute `discovery.type=single-node`) ; un **StatefulSet** avec un **disque persistant de 30 Gio** ; pas de base de données, pas de proxy Cloud SQL, pas de NFS et pas de Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; la **sécurité X-Pack désactivée**, donc pas de mot de passe ni de secret ; un Service `LoadBalancer` **interne** sur le port 9200, sans Gateway, certificat ni IP réservée ; un bucket, `gcs-<service>-backups` ; et une sauvegarde quotidienne du disque dans celui-ci (lab 17).

> **Quiconque se trouve dans le VPC et atteint l'adresse peut lire et modifier chaque index.** Avant d'y placer de vraies données, appliquez le lab 4 (sécurité) ou déployez avec `enable_xpack_security = true` dès le départ.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Elasticsearch (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Assistant conversationnel** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut, et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet apporté, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis met en miroir
   `docker.elastic.co/elasticsearch/elasticsearch:8.13.4` dans Artifact Registry (il n'y a pas
   de build Cloud Build), crée l'espace de noms, le StatefulSet avec son disque et le Service. Elasticsearch a besoin
   d'un certain temps pour démarrer la JVM, de sorte que la sonde de démarrage (startup probe) autorise jusqu'à environ dix minutes. Un premier déploiement
   prend environ **20 à 35 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés de la section **Prérequis** afin que
   `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"                         # No resources found
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (`1/1` — pas de conteneur secondaire proxy), un PVC
   `data-$SERVICE-0` (`Bound`, 30 Gio), un Service `LoadBalancer` sur le port 9200 dont l'adresse `EXTERNAL-IP` est
   privée, un Service headless `$SERVICE-headless`, aucun job et un CronJob,
   `$SERVICE-files-export` (lab 17).

4. Recherchez l'adresse et ouvrez un accès depuis votre poste de travail :

   ```bash
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}{"\n"}'   # an address inside the VPC
   es_forward
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                              # 200
   ```

   Seules les machines du VPC atteignent cette adresse ; votre ordinateur portable et Cloud Shell ne le font pas, de sorte que les labs utilisent
   `$URL` (`http://localhost:9200`) via la redirection de port (port-forward). Le lab 19 relit l'adresse depuis
   l'intérieur du réseau et montre comment publier l'API via une Gateway.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources. (ex. : 'us-central1') |
| `project_id` | *(requis)* | **Non** | ID du projet GCP où les ressources sont déployées. (ex. : 'my-project-123') |
| `tenant_id` | `"demo"` | **Non** | Identifiant de locataire (tenant) utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (ex. prod, dev, t1) — la limite est fixée par la contrainte de 30 caractères des ID de compte de service GCP. |

---

## Tâche 2 — Accéder à la base de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** La sécurité étant désactivée, l'API répond sans identifiants :

   ```bash
   curl -s "${URL}/"; echo                                        # name, cluster_name "ragflow", version.number 8.13.4
   curl -s "${URL}/_cluster/health?pretty"                        # "status" : "green", "number_of_nodes" : 1
   ```

   *Le port 9200 répondant par 200 et `_cluster/health` signalant l'état **green** avec un nœud ont été observés
   lors de la base de référence du 12/08/2026.* Un nœud unique ne détient aucun
   réplica, de sorte qu'un index créé avec `number_of_replicas` supérieur à 0 fait passer le cluster à l'état **yellow** —
   ce qui est attendu sur un seul nœud et ne constitue pas une erreur.

   > Si `curl` ne parvient pas à se connecter, la redirection de port s'est interrompue (ce qui se produit lorsque le pod est remplacé ou que la connexion est perdue) : réexécutez `es_forward`.

2. **Vérifier les paramètres transmis à Elasticsearch :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'env | grep -E "^(discovery\.type|cluster\.name|http\.port|path\.data|ES_JAVA_OPTS|xpack\.security\.enabled|node\.store\.allow_mmap)="; env | cut -d= -f1 | grep -E "^(ELASTIC_PASSWORD|DB_HOST|REDIS_HOST)$"'
   ```

   Attendu : `discovery.type=single-node`, `cluster.name=ragflow`, `http.port=9200`,
   `path.data=/usr/share/elasticsearch/data`, `ES_JAVA_OPTS=-Xms512m -Xmx512m`,
   `xpack.security.enabled=false`, `node.store.allow_mmap=false`, et aucun de `ELASTIC_PASSWORD`,
   `DB_HOST` ou `REDIS_HOST`. *Ces valeurs sont définies dans la configuration du module ; elles ne sont pas relues
   à partir d'un pod lors des exécutions enregistrées.*

3. **Indexer et lire un document** — la preuve minimale que le nœud accepte les écritures :

   ```bash
   curl -s -X PUT "${URL}/lab" -H 'Content-Type: application/json' -d '{"settings":{"number_of_replicas":0}}'; echo   # no replicas: stays green
   curl -s -X PUT "${URL}/lab/_doc/1?refresh=true" -H 'Content-Type: application/json' -d '{"msg":"hello"}'; echo
   curl -s "${URL}/lab/_doc/1"; echo                                # "found":true, "_source":{"msg":"hello"}
   ```

   Il s'agit d'appels d'API Elasticsearch standard ; *non exécutés sur ce module lors de la base de référence enregistrée.*

4. **Vérifier ce que la base de référence a provisionné et où résident les données :**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/share/elasticsearch/data   # the persistent disk, ~30G
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # …-backups only
   gcloud secrets list --project="$PROJECT" --filter="name~elastic-password" --format="value(name)"     # none (security off)
   ```

   Le répertoire de données est un disque persistant, de sorte que l'index `lab` de l'étape 3 survit au remplacement d'un pod :

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl rollout status "$WL" -n "$NS" --timeout=900s
   es_forward
   curl -s "${URL}/lab/_doc/1"; echo                                # still "found":true
   ```

   *Code uniquement sur ce module ;* le lab 7 examine le disque en détail.

5. **Les sorties qu'un consommateur utilise.** Sur la page de déploiement, **Outputs** affiche :

   - `api_url` — `http://<internal-ip>`, **sans** le port : ajoutez `:9200`. (Avec une Gateway, il s'agit
     de l'adresse HTTPS publique, lab 19.)
   - `elasticsearch_endpoint` — destiné à être transmis à un consommateur en tant que `elasticsearch_hosts`. Après le
     premier déploiement, il peut encore afficher le nom à l'intérieur du cluster ; mettez à jour le déploiement une fois et
     il affichera `http://<internal-ip>:9200`. Avec une Gateway, il n'est pas utilisable :
     il contient alors l'adresse de la Gateway, qui n'écoute pas sur le port 9200 (lab 19).
   - `elasticsearch_username` (`elastic`) et `elasticsearch_password_secret_id` (vide tant que
     la sécurité n'est pas activée, lab 4).

   Un consommateur situé dans le **même cluster** (RAGFlow_GKE, Zammad_GKE) doit utiliser le nom intracluster
   `http://$SERVICE.$NS.svc.cluster.local:9200` ; c'est ce qui a été utilisé lors des séries de tests RAGFlow. Un consommateur Cloud Run
   ne peut pas résoudre ce nom et a besoin de l'adresse IP interne (lab 19).

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un StatefulSet et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun au-delà des objets d'alerte/tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels l'accès au projet et aux alertes de surveillance sera accordé. |
| `resource_labels` | `{}` | Oui | Paires clé-valeur appliquées en tant que libellés sur toutes les ressources créées par ce module. |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le StatefulSet, les objets de compte de service et les buckets. Les libellés se trouvent également sur le pod, de sorte que le pod est remplacé ; son disque est conservé. ~5 à 10 minutes.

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

Attendu : les deux libellés présents sur les trois ressources ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un second canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`es_forward`, puis `for i in $(seq 50); do curl -s "$URL/_cluster/health" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles de nommage GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement à l'envoi d'alertes. L'accès à l'application est contrôlé par IAP (lab 20), et non par cette liste.

#### Retour arrière {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que voient les opérateurs ainsi que la version de l'image, sans perturber aucun nom de ressource, et comprendre quel champ d'identité ne doit jamais changer.

**You will:** définir un nom d'affichage et découvrir où il apparaît · lire le nom du cluster · comprendre pourquoi `application_name` est fixe · observer ce que fait `application_version` sur une image préconstruite.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"elasticsearch"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre, sans espace. (ex. : 'elasticsearch') |
| `application_display_name` | `"Elasticsearch"` | Oui | Nom lisible par l'homme pour l'application. |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. |
| `application_version` | `"8.13.4"` | Oui | [Elasticsearch] Balise de version utilisée comme balise d'image de conteneur. Incrémentez-la pour déclencher le téléchargement d'une nouvelle image et un déploiement. (ex. : '8.13.4') |
| `cluster_name` | `"ragflow"` | **Non** | [Elasticsearch] Définit la propriété cluster.name à l'intérieur d'Elasticsearch. Utilisez un nom descriptif lié au cas d'usage. (ex. : 'ragflow', 'search-cluster') À définir uniquement lors du premier déploiement : une fois que des index existent, Elasticsearch rejette les données du disque sous un autre nom. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Elasticsearch (lab)"     # shows up in the dashboard title
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le tableau de bord est mis à jour sur place ; la charge de travail n'est pas modifiée. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Elasticsearch (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
es_forward
curl -s "${URL}/" | grep cluster_name                              # "cluster_name" : "ragflow"
```

*Nom d'affichage et tableau de bord vérifiés sur `App_GKE` ;
`cluster_name` est lu depuis le code du module et n'a pas été réexécuté.*

#### Aller plus loin {#explore-further-1}

- **Changement de version :** définissez `application_version` avec une autre balise exacte du registre d'Elastic
  (`docker.elastic.co/elasticsearch/elasticsearch`). L'image est mise en miroir à nouveau — sans build —
  et le pod est remplacé : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
  `latest` n'existe pas dans le registre d'Elastic, le module le mappe donc sur `8.11.3`, qui est
  *plus ancien* que la valeur par défaut `8.13.4`.
- `application_description` est transmis au socle ; il n'atteint pas Elasticsearch.

#### Points de vigilance {#watch-out-for-1}

- **Définissez `cluster_name` uniquement lors du premier déploiement.** Ne le modifiez pas une fois que des index existent : le guide de configuration prévient qu'Elasticsearch rejette alors les données présentes sur le disque.
- **Les mises à niveau sont unidirectionnelles.** Elasticsearch met à niveau le répertoire de données sur le disque en place, et un format de données plus récent ne peut pas être ouvert par une version plus ancienne. Effectuez d'abord un instantané (snapshot) du disque (lab 17).
- Elasticsearch 9.x active la sécurité par défaut et modifie ce que voit une sonde ou un client non authentifié ; les sondes TCP du module continuent de fonctionner, mais un consommateur sans identifiants s'arrête.
  *Non testé.*
- Les consommateurs tels que RAGFlow nécessitent une version qu'ils prennent en charge ; le mapping `latest` → `8.11.3` existe pour les besoins de RAGFlow.

#### Retour arrière {#revert-1}

```hcl
application_display_name = "Elasticsearch"
application_version      = "8.13.4"     # only if you changed it
```

---

### Lab 4 — Exécution et dimensionnement (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Activer l'authentification Elasticsearch et lire le mot de passe généré, dimensionner le tas JVM (heap) en respectant la règle des 50 % au moment du plan, et comprendre pourquoi le nœud reste unique.

**You will:** activer la sécurité X-Pack et appeler l'API avec et sans le mot de passe `elastic` · modifier le tas (heap) · observer le plan refuser un deuxième réplica et un tas surdimensionné.
**Durée :** 30 min · **Coût :** aucun au-delà de la base de référence · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Contrôle si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). |
| `container_image_source` | `"prebuilt"` | **Non** | Détermine la source de l'image de conteneur. Elasticsearch utilise toujours 'prebuilt'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods Elasticsearch. Pour le mode à nœud unique, conservez cette valeur à 1. (ex. : 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods Elasticsearch. Pour le mode à nœud unique, conservez cette valeur à 1. (ex. : 1) |
| `container_image` | `""` | Oui | Remplace l'URI de l'image. Laissez vide pour utiliser l'image Elasticsearch officielle. |
| `container_port` | `9200` | Oui | [Elasticsearch] Port HTTP — définit à la fois le port du Service Kubernetes et le paramètre ES http.port. (ex. : 9200) |
| `timeout_seconds` | `300` | Oui | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. Agit uniquement lorsqu'une Gateway est active (labs 19 à 21). (ex. : 300) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. (ex. : 'http1') |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Non utilisé pour Elasticsearch. |
| `service_annotations` | `{ "networking.gke.io/load-balancer-type" = "Internal" }` | Oui | Annotations sur le Service Kubernetes. La valeur par défaut rend le LoadBalancer interne : une adresse accessible uniquement depuis le VPC. Supprimer l'annotation rend le Service public, ce qui nécessite `enable_xpack_security = true` (vérification au moment du plan). Lecture seule lorsque le Service est créé. |
| `service_labels` | `{}` | Yes | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | [Elasticsearch] Limite de CPU pour le conteneur Elasticsearch. Doit être suffisante pour le tas JVM configuré. (ex. : '2000m') |
| `memory_limit` | `"4Gi"` | Oui | [Elasticsearch] Limite de mémoire pour le conteneur Elasticsearch. Doit être au moins égale à 2× la valeur de es_java_heap. (ex. : '4Gi') |
| `es_java_heap` | `"512m"` | Oui | [Elasticsearch] Taille du tas JVM (définit à la fois -Xms et -Xmx). Ne devrait pas dépasser la moitié de memory_limit. (ex. : '1g', '2g') |
| `enable_xpack_security` | `false` | **Non** | [Elasticsearch] Active la sécurité X-Pack (TLS + authentification). Si faux, le cluster est accessible sans identifiants. Recommandé à faux pour la configuration initiale ; à activer pour la production après configuration des certificats. |

**Pourquoi un seul nœud.** Le module définit `discovery.type=single-node`, et une vérification au moment du plan refuse tout
`max_instance_count` autre que `1`. Un second pod constituerait un second cluster séparé à nœud unique
avec ses propres données, et le Service enverrait chaque requête à l'un ou l'autre de manière aléatoire.

**Fonctionnement des champs de dimensionnement.** `cpu_limit` et `memory_limit` deviennent les limites du conteneur et
`es_java_heap` devient `ES_JAVA_OPTS=-Xms… -Xmx…`. Une vérification au moment du plan exige que le tas ne dépasse pas
**la moitié** de `memory_limit` : le cache de fichiers de Lucene et la propre surcharge de la JVM résident dans l'autre moitié. Une modification de l'un de ces trois paramètres se récapitule sur la charge de travail en cours : le pod est remplacé par la nouvelle taille.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
enable_xpack_security = true      # authentication on; a password is generated
es_java_heap          = "1g"      # 1 GiB ≤ half of the 4Gi memory limit
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Un mot de passe aléatoire de 28 caractères est généré et stocké dans Secret Manager en tant que
`secret-<tenant><hash>-elasticsearch-elastic-password`, synchronisé dans l'espace de noms et injecté en tant que
`ELASTIC_PASSWORD` ; le pod est remplacé avec le nouveau tas. `enable_xpack_security` n'est pas sécurisé pour la mise à jour — attendez-vous à l'avertissement. ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $ES_JAVA_OPTS; env | grep ^xpack.security.enabled='
#   -Xms1g -Xmx1g / xpack.security.enabled=true

SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~elasticsearch-elastic-password" --format="value(name.basename())" --limit=1)
PW=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
es_forward                                                                         # the pod was replaced
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_cluster/health"                  # 401 without credentials
es "${URL}/_cluster/health?pretty" | grep status                                   # green; es sends the password in $PW
```

Les **Outputs** du déploiement affichent désormais `elasticsearch_password_secret_id` — le nom référencé par les consommateurs. *Le chemin de distribution des secrets est celui du socle, vérifié sur `App_GKE`, groupe 5 ; X-Pack sur ce module est lu à partir du code et du fichier `config/deploy.tfvars` versionné (qui le définit sur `true`) ; la paire 401/200 n'a pas été enregistrée.*

#### Aller plus loin {#explore-further-2}

- Soumettez `es_java_heap = "3g"` avec `memory_limit = "4Gi"` : le plan échoue avec l'erreur *"es_java_heap (3g) must be no more than half of memory_limit (4Gi)…"*. Rien ne change.
- Soumettez `max_instance_count = 2` : le plan échoue avec l'erreur *"max_instance_count must be 1 for single-node Elasticsearch…"*.
- Lisez les limites du pod : `kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].resources}'`
  — 2 CPU / 4 Gio, telles que normalisées par Autopilot. Définissez `memory_limit = "6Gi"`, mettez à jour, et relisez-les.
  *Code uniquement (`App_GKE/container_sizes.tf`).*

#### Points de vigilance {#watch-out-for-2}

- **Augmentez `memory_limit` en même temps que le tas.** La vérification compare les deux valeurs du formulaire ; un tas proche de la mémoire du pod se solde par une interruption pour dépassement de mémoire (OOM kill). Le pod est remplacé à chaque modification de taille, de sorte qu'Elasticsearch est indisponible pendant une minute ou plus.
- X-Pack signifie ici **authentification uniquement** : le module force
  `xpack.security.http.ssl.enabled=false`, ce qui fait qu'Elasticsearch lui-même parle en HTTP clair, et les consommateurs
  du VPC envoient le mot de passe en clair. (Une Gateway, au lab 19, termine le HTTPS en amont.)
- La description du champ mentionne TLS et les certificats ; aucun des deux n'est configuré.
- Le commentaire du module décrit le mot de passe comme étant défini au premier démarrage d'un répertoire de données **vide**. Ce lab active la sécurité sur un disque contenant déjà des données, ce qui n'a pas été testé. Si
  le mot de passe est refusé, déployez un nouveau site avec `enable_xpack_security = true` dès le départ.
- Lorsque la sécurité est active, utilisez `es` au lieu de `curl -s` dans les autres labs.
- Désactiver à nouveau la sécurité ouvre l'API à tout le monde dans le VPC ; les consommateurs configurés avec le mot de passe continuent de fonctionner (Elasticsearch ignore les identifiants qu'il ne vérifie pas). Le plan le refuse tant qu'un élément public est actif (labs 19 à 21).
- `container_image_source` doit rester `prebuilt` (il n'y a pas de Dockerfile), `container_port` doit
  rester à 9200 (il définit également `http.port`), et `cloudsql_volume_mount_path` ainsi que `container_protocol`
  n'ont aucune action à mener.

#### Retour arrière {#revert-2}

```hcl
enable_xpack_security = false     # removes the secret; the API is open inside the VPC again
es_java_heap          = "512m"
memory_limit          = "4Gi"     # only if you changed it
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et déplacement automatique des valeurs en clair d'allure confidentielle hors de la spécification du pod.

**You will:** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un objet `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | [Elasticsearch] Variables d'environnement supplémentaires fusionnées dans le conteneur ES. Les valeurs ici remplacent les valeurs par défaut intégrées d'ES du module (cluster.name, http.port, ES_JAVA_OPTS, etc.). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (ex. : '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (ex. : 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica sur votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL):9200/_cluster/health"   # placeholder replaced with the service URL, which has no port
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
  "action.destructive_requires_name" = "true"   # an Elasticsearch setting: dotted names are read as settings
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
# -> 5 / http://<internal-ip>:9200/_cluster/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   http://<internal-ip>:9200/_cluster/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
# The Elasticsearch setting reached the node (use es instead of curl -s if security is on, Lab 4)
es_forward
curl -s "${URL}/_cluster/settings?include_defaults=true&filter_path=**.destructive_requires_name"; echo
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"
```

Un pod à l'état `Running` constitue en soi une preuve : une variable `secretKeyRef` non résoluble empêche un pod de démarrer. Elasticsearch ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. **Vos entrées prévalent sur les propres paramètres Elasticsearch du module** (`cluster.name`, `http.port`, `ES_JAVA_OPTS`, `discovery.type`, etc.), de sorte qu'une faute de frappe ici peut empêcher le nœud de démarrer — et contourner `ES_JAVA_OPTS` contourne la vérification du tas du lab 4. *Transmission vérifiée sur `App_GKE`, groupe 5 ; le paramètre Elasticsearch n'est pas réexécuté sur ce module.*

#### Aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en cours d'**exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Retour arrière {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** Isoler l'espace de noms Elasticsearch avec une NetworkPolicy, observer son impact sur les consommateurs d'autres espaces de noms, et ajuster les délais d'arrêt et de déploiement.

**You will:** activer la segmentation réseau ; prouver qu'Elasticsearch dessert toujours son propre espace de noms ; observer l'isolement d'un pod situé dans un autre espace de noms ; ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux optionnels et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) en créant un ServiceExport. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. Utilisez 'LoadBalancer' pour un accès inter-espaces de noms depuis RAGFlow. (ex. : 'ClusterIP', 'LoadBalancer') |
| `workload_type` | `null` | **Non** | Type de charge de travail (Workload Type). Laissé `null`, il suit `stateful_pvc_enabled` : un StatefulSet par défaut. `"Deployment"` avec le disque activé est refusé au moment du plan. |
| `termination_grace_period_seconds` | `120` | Oui | Secondes que Kubernetes attend après SIGTERM avant une interruption forcée. Elasticsearch a besoin de temps pour vider ses segments. (ex. : 120) |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources Kubernetes NetworkPolicy pour restreindre le trafic entrant (ingress) et sortant (egress). |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour Elasticsearch. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifierait est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. |
| `preserve_client_ip` | `false` | **Non** | Indique à Elasticsearch la véritable adresse de l'appelant lorsque le Service est un LoadBalancer simple ; sans cela, il voit l'adresse d'une machine du cluster. Activer cette option interrompt le service pendant environ deux minutes. |
| `deployment_timeout` | `1800` | Oui | Secondes maximales pendant lesquelles Terraform attend la fin du déploiement du StatefulSet. Le démarrage d'Elasticsearch peut être lent. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (zéro interruption, deux pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien pod avant de démarrer le nouveau). Laissez null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 180     # more time to flush segments on shutdown (default 120)
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"          # the default: internal, see service_annotations in Lab 4
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (période de grâce), le pod Elasticsearch est donc remplacé ; ses index restent sur le disque. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Elasticsearch still serves pods in its own namespace. (A port-forward would not test the policy.)
kubectl run np-in -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -m 5 -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE:9200/"              # 200 (401 with security on)
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 180
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge et des sondes de santé de Google, et, étant donné que le Service est un `LoadBalancer`, depuis n'importe quelle adresse vers le port 9200. Par conséquent, les appelants qui utilisent l'adresse interne depuis un autre endroit du VPC, tel qu'un consommateur Cloud Run, passent toujours. Sur Autopilot, une règle d'adresse ne correspond pas aux pods, et **aucune règle n'admet d'autres espaces de noms** — or, chaque consommateur sur GKE (RAGFlow_GKE, Zammad_GKE) s'exécute dans son propre espace de noms, ce qui les coupe d'Elasticsearch. Laissez cette option désactivée tant qu'un élément du cluster consomme ce déploiement, ou ajoutez votre propre politique autorisant les espaces de noms des consommateurs. Ce n'est pas un remplacement pour l'authentification (lab 4). *Vérifié sur `Odoo_GKE`, groupe 6 ; l'effet sur le consommateur est déduit de la politique et n'a pas été réexécuté.*

#### Aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et accédez à Elasticsearch comme le ferait un consommateur — la connexion doit expirer (délai dépassé, `000`), alors qu'avant la mise à jour, elle renvoyait `200` :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:9200/`.
- Lisez les règles de trafic sortant (egress) : DNS, HTTPS, l'espace de noms lui-même et le serveur de métadonnées. Il n'y a pas de règle pour Cloud SQL, NFS ou Redis, car ce déploiement n'en utilise aucun.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas sécurisés pour la mise à jour : les modifier déplace l'application (et la démarre avec un nouveau disque vide). Si vous devez les épingler, épinglez-les aux valeurs dérivées observées aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy` n'a aucune action ici : elle s'applique à un Deployment, et la charge de travail par défaut est un StatefulSet, qui remplace son pod unique sur place (`stateful_update_strategy`).
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou n'a aucun effet utile.

#### Retour arrière {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 120`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Inspecter le disque persistant qui héberge le répertoire de données d'Elasticsearch et prouver qu'un index survit au remplacement d'un pod.

**You will:** lire le StatefulSet, son disque de 30 Gio sur `/usr/share/elasticsearch/data` et le chemin `fsGroup` du pod · écrire, remplacer le pod et relire · observer le plan refuser un Deployment associé à un disque.
**Durée :** 20 min · **Coût :** aucun au-delà de la base de référence, qui inclut le disque · **Prérequis / configuration externe :** quota régional `SSD_TOTAL_GB` pour 30 Gio.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Persiste `/usr/share/elasticsearch/data` sur un disque persistant (la charge de travail devient un StatefulSet). Sans cela, les index résident sur le propre disque du pod et sont perdus à chaque redémarrage. Définissez `false` uniquement pour un cluster de test jetable. |
| `stateful_pvc_size` | `"30Gi"` | Oui | Taille de stockage pour le PVC de données Elasticsearch. La taille dépend du volume d'index. (ex. : '30Gi') |
| `stateful_pvc_mount_path` | `"/usr/share/elasticsearch/data"` | **Non** | Chemin de montage pour le volume de données Elasticsearch. Doit correspondre au paramètre ES path.data. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour le PVC. 'standard-rwo' est la valeur par défaut de GKE Autopilot. (ex. : 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes headless pour des entrées DNS de pod stables. `null` le crée pour un StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre de création/suppression des pods dans le StatefulSet. |
| `stateful_update_strategy` | `null` | Yes | Stratégie de mise à jour du StatefulSet. |

**Pourquoi ce lab est important pour Elasticsearch.** Les index constituent le seul élément détenu par ce déploiement, tout dépend donc de ce disque. Les éléments s'emboîtent : `stateful_pvc_enabled = true` fait de la charge de travail un StatefulSet (`workload_type`, du groupe 6, reste `null` et en découle), le chemin de montage correspond à `path.data`, et le module définit toujours le paramètre `fsGroup` du pod à 1000 (l'utilisateur `elasticsearch`) pour que le disque soit inscriptible.

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à modifier : ce sont les valeurs par défaut.

```hcl
workload_type        = null               # Group 6 — follows stateful_pvc_enabled
stateful_pvc_enabled = true
stateful_pvc_size    = "30Gi"             # for a real deployment, size it for your indices at the first deploy
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer ; le disque a été créé avec la base de référence.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                      # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 30Gi standard-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /usr/share/elasticsearch/data   # a real block device, ~30G
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000

# Persistence: write to the lab index from Task 2, replace the pod, read back (use es instead of curl -s if security is on)
es_forward
curl -s -X PUT "${URL}/lab/_doc/7?refresh=true" -H 'Content-Type: application/json' -d '{"msg":"before"}'; echo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.metadata.uid}{"\n"}'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.metadata.uid}{"\n"}'   # another uid: a new pod
es_forward
curl -s "${URL}/lab/_doc/7"; echo                 # "found":true, "_source":{"msg":"before"}
```

*Création du StatefulSet, du PVC et test d'écriture–redémarrage–lecture lors d'un remplacement de pod vérifiés sur
`App_GKE` (groupe 7) ; non réexécuté sur Elasticsearch, dont la base de référence enregistrée n'indique pas si le disque était actif.*

#### Aller plus loin {#explore-further-5}

- Soumettez `workload_type = "Deployment"` : le plan échoue avec l'erreur
  *"stateful_pvc_enabled requires a StatefulSet; leave workload_type unset (inferred) or set it to 'StatefulSet'…"*.
- Lisez `kubectl get svc "$SERVICE-headless" -n "$NS"` (cluster IP `None`) — DNS stable par pod, créé avec chaque StatefulSet, utile uniquement pour les clusters multi-nœuds.
- Essayez `enable_nfs = true` avec `nfs_mount_path = "/usr/share/elasticsearch/data"` : le plan échoue
  — *"A container cannot mount two volumes at one path."*

#### Points de vigilance {#watch-out-for-5}

- **Ne définissez jamais `stateful_pvc_enabled = false`, ne définissez pas `workload_type = "Deployment"` et ne modifiez pas
  `stateful_pvc_mount_path`** une fois que de vrais index se trouvent sur le disque : le nouveau pod démarrera vide. L'ancien PVC est conservé mais n'est plus monté.
- `stateful_pvc_size` correspond à la taille des **nouveaux** disques ; l'agrandissement d'un PVC existant n'est pas géré par ce module.
- La classe par défaut `standard-rwo` repose sur des SSD et le quota régional `SSD_TOTAL_GB` est restreint sur les projets de lab ; `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) est moins cher et plus lent. Cela s'applique uniquement aux nouveaux disques.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). La modification a généralement abouti : réexécutez **Update** sans changement.
- `stateful_pod_management_policy` et `stateful_update_strategy` n'ont d'importance qu'avec plusieurs réplicas ; ce nœud n'en exécute qu'un seul.

#### Retour arrière {#revert-5}

Rien à annuler : les paramètres sont les valeurs par défaut. Pour supprimer le document de test :
`curl -s -X DELETE "${URL}/lab/_doc/7"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total des processeurs, de la mémoire et du nombre d'objets que l'espace de noms peut consommer, avec un dimensionnement permettant aux jobs et à la sauvegarde de s'insérer.

**You will:** créer un ResourceQuota doté d'une marge (headroom) · lire l'utilisation en direct par rapport à ce quota · observer le plan rejeter une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms. |
| `quota_cpu_requests` | `""` | Oui | Total des demandes de CPU (CPU requests) autorisées dans l'espace de noms. |
| `quota_cpu_limits` | `""` | Oui | Total des limites de CPU (CPU limits) autorisées dans l'espace de noms. |
| `quota_memory_requests` | `""` | Oui | Total des demandes de mémoire autorisées dans l'espace de noms. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire autorisées dans l'espace de noms. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + jobs request,
quota_cpu_limits      = "8"       # so Jobs and the backup can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Ce module ne déclare pas `quota_max_pods`, `quota_max_services` ou `quota_max_pvcs`, de sorte que les propres valeurs par défaut du socle s'appliquent à ces compteurs.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Une ressource ResourceQuota est créée ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` affiche le pod Elasticsearch en cours d'exécution (il n'y a pas de conteneur secondaire proxy) sous `Hard`. Dimensionnez le quota pour l'équivalent de **deux** pods en termes de requêtes (4 vCPU / 8 Gio aux valeurs par défaut) afin que les pods de sauvegarde (lab 17), les jobs et les services auxiliaires puissent toujours être admis à côté. *Vérifié sur `App_GKE`, groupe 8 ; non réexécuté sur Elasticsearch.*

#### Aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Réduisez le quota en dessous de ce que demande le pod (`quota_cpu_requests = "1"`) et exécutez `kubectl rollout restart "$WL" -n "$NS"`. Le pod en cours d'exécution est arrêté et son remplacement est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) : Elasticsearch est arrêté jusqu'à ce que vous augmentiez à nouveau le quota. Son disque n'est pas touché.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'init, le CronJob de sauvegarde et les services supplémentaires (lab 11). Dimensionnez en fonction du pic et non de l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution refuse tous les jobs ainsi que la sauvegarde nocturne. Le StatefulSet lui-même n'a pas besoin de marge : il arrête l'ancien pod avant de démarrer le nouveau.

#### Retour arrière {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Comprendre ce que les paramètres de fiabilité peuvent et ne peuvent pas faire pour un Elasticsearch à nœud unique.

**You will:** constater l'absence de PodDisruptionBudget avec un seul réplica · ajouter des contraintes de répartition par zone (topology spread constraints) et les lire sur la spécification du pod · comprendre pourquoi un second réplica n'est pas une option de haute disponibilité ici.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes. Recommandé pour un Elasticsearch de production. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors des perturbations. Pour un ES à nœud unique, utilisez '1'. |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la répartition topologique. |

**Pourquoi la méthode habituelle ne s'applique pas.** La fiabilité sur GKE signifie normalement deux réplicas ou plus et un PodDisruptionBudget permettant d'en évincer un. Ce module exécute `discovery.type=single-node`
et refuse un second réplica au moment du plan (lab 4) ; un véritable cluster multi-nœuds nécessite une configuration de découverte différente que ce module ne fournit pas. Avec `max_instance_count = 1`, le module
**ignore le PDB** même si `enable_pod_disruption_budget = true`, car un budget sur un seul pod
interdirait soit toute éviction (bloquant les mises à niveau de nœuds), soit ne protégerait rien. Elasticsearch
subit donc une coupure — un démarrage de la JVM d'une minute ou plus — chaque fois qu'Autopilot draine son nœud ;
le pod de remplacement est planifié dans la zone du disque et monte le même PVC (lab 7).

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod acquiert les contraintes de répartition, le pod est donc remplacé ; les index restent sur le disque. Vous observerez peut-être l'erreur "Missing Resource Identity" du fournisseur — réexécutez **Update**.
~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, groupe 9 — contraintes de répartition ; non réexécuté sur Elasticsearch.* L'omission du PDB avec un réplica unique est lue à partir du code (`App_GKE/pdb.tf`) — *code uniquement*. Avec un seul pod, les contraintes n'ont rien à répartir ; elles n'ont d'importance que si vous en exécutez plusieurs par la suite.

#### Points de vigilance {#watch-out-for-7}

- `pdb_min_available` est lu uniquement lors de la création d'un PDB, ce qui nécessite plus d'un réplica.
- Un disque persistant zonal épingle le pod dans la zone du disque ; la répartition topologique ne peut pas le déplacer.

#### Retour arrière {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Lire les sondes TCP qui déterminent quand Elasticsearch est démarré, vivant (liveness) et prêt (readiness), ajouter une surveillance basée sur des métriques, et comprendre ce dont a besoin un test de disponibilité (uptime check).

**You will:** lire les sondes sur les objets en direct · ajouter une politique d'alerte personnalisée · demander un test de disponibilité sur `_cluster/health` et comprendre pourquoi aucun n'est créé pour une adresse interne.
**Durée :** 20 min · **Coût :** aucun · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (liveness probe). Elasticsearch expose /_cluster/health pour les bilans de santé. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup probe). Elasticsearch nécessite un temps généreux pour la récupération initiale des fragments. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

#### Étape 1 — Configurer {#step-1--configure-8}

**Les sondes sont fixées par la configuration d'Elasticsearch, et non par ce formulaire.** Le module définit
les deux sondes lui-même, sous forme de vérifications **TCP** sur le port 9200, de sorte qu'elles fonctionnent que la sécurité X-Pack soit activée ou non (une sonde HTTP renverrait `401` une fois la sécurité activée) :

- démarrage (startup) — TCP 9200, délai initial de 30 s, toutes les 10 s, délai d'expiration (timeout) de 5 s, **60 échecs** autorisés (environ dix minutes, pour le provisionnement du nœud, le téléchargement de l'image et le démarrage de la JVM).
- vivacité (liveness) — TCP 9200, délai initial de 60 s, toutes les 30 s, délai d'expiration de 5 s, 3 échecs. Le socle l'utilise également pour la disponibilité (readiness). Lorsqu'une Gateway est active (lab 19), son `HealthCheckPolicy` en fait un miroir, de sorte que le bilan de santé de l'équilibreur de charge est également une vérification TCP.

`startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle
ne les lit pas tant que la configuration de l'application fournit des sondes ; ce module ne possède aucune
variable `liveness_probe` ou `startup_probe`, de sorte que les sondes ne peuvent pas être modifiées depuis le formulaire.

Ce que vous pouvez ajouter, c'est de la surveillance :

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/_cluster/health"   # needs a public address: not created on the defaults
  check_interval = "60s"                # note the field name: check_interval
  timeout        = "10s"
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. La politique d'alerte est créée. Le test de disponibilité est ignoré sans erreur, car le Service est interne ; la charge de travail n'est pas modifiée. ~3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: tcpSocket 9200, initialDelaySeconds 60, periodSeconds 30, failureThreshold 3
# startup:            tcpSocket 9200, initialDelaySeconds 30, periodSeconds 10, failureThreshold 60
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# empty: Google's probes come from outside and cannot reach an address inside the VPC
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
```

*Les valeurs des sondes TCP sont lues à partir de la configuration du module ; la politique d'alerte est vérifiée sur
`App_GKE` (groupe 10) ; non réexécuté sur Elasticsearch.
Le fait que le test de disponibilité soit ignoré est lu à partir du code (`App_GKE/monitoring.tf`) — code uniquement.*

#### Aller plus loin {#explore-further-7}

- Modifiez `health_check_config.path` et appliquez : les sondes du pod ne changent pas — relisez-les comme indiqué ci-dessus. C'est le champ inerte, démontré.
- Une sonde TCP indique uniquement que le port est ouvert. `_cluster/health` indique si le nœud dessert des requêtes : exécutez `es_forward`, puis comparez `curl -s "$URL/_cluster/health"` avec l'état de la sonde après avoir créé un index avec des réplicas (jaune, toujours "sain" pour la sonde).

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque le point de terminaison dispose d'un nom d'hôte public stable : une Gateway (`enable_custom_domain`, `enable_cdn` ou `enable_cloud_armor`), ou un Service LoadBalancer public avec `reserve_static_ip = true` ou un domaine. Chacun de ces éléments nécessite `enable_xpack_security = true` ici.
- Avec la sécurité activée (lab 4), la vérification obtient `401` et signale le service comme étant hors service ; le test de disponibilité ne dispose d'aucun champ pour les identifiants. Il est donc peu utile sur ce module : surveillez plutôt `_cluster/health` de l'intérieur, par exemple à l'aide du CronJob du lab 11.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.

#### Retour arrière {#revert-8}

```hcl
uptime_check_config = { enabled = false, path = "/_cluster/health" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation uniques dans un ordre contrôlé, un CronJob planifié et un service auxiliaire (sibling) que l'application atteint via une URL injectée.

**You will:** ajouter une chaîne ordonnée de jobs d'init, dont le deuxième crée un index via le point de terminaison intracluster (Elasticsearch n'en ayant aucun propre) · ajouter un CronJob qui lit la santé du cluster et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur Elasticsearch.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'init. Les jobs Kubernetes s'exécutent avant le pod Elasticsearch. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette valeur est définie par défaut à false ici, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init s'y terminent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées. |
| `additional_services` | `[]` | **Non** | Services GKE secondaires ou d'assistance. Supprimer une entrée disposant d'un persistent_volume supprime ce disque avec ses données. |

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
    # <SERVICE> is the literal service name (echo $SERVICE); the job runs in the same namespace.
    # Retry: on GKE the job's pod is scheduled at once, whether or not Elasticsearch is up yet.
    args            = ["for i in $(seq 30); do curl -sf -o /dev/null http://<SERVICE>:9200/lab11 || curl -sf -X PUT http://<SERVICE>:9200/lab11 && exit 0; sleep 10; done; exit 1"]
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
  args     = ["curl -s http://<SERVICE>:9200/_cluster/health"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un redéploiement (rolling) de l'application (qui acquiert `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # {"cluster_name":…,"status":"yellow",…}: lab11 asks for a replica
es_forward                                                               # the pod was replaced
curl -s "${URL}/_cat/indices/lab11?v"                                    # the index the dependent job created

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

*Ordonnancement des jobs, CronJob et service auxiliaire vérifiés sur `App_GKE`, groupe 11 ; non réexécuté sur Elasticsearch.* L'ajout de `additional_services` modifie le modèle de pod, de sorte que le pod Elasticsearch est remplacé ; ses index, y compris `lab11`, restent sur le disque.

#### Aller plus loin {#explore-further-8}

- Retirez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait en sorte que Terraform attende leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Elasticsearch n'a **pas de job d'initialisation par défaut**, rien ne nécessite donc de réinitialisation. Avec la sécurité activée (lab 4), les jobs nécessitent le mot de passe : injectez-le avec `secret_env_vars` sur le job et transmettez-le à `curl` sur l'entrée standard, et non en tant qu'argument : `printf 'user = "elastic:%s"' "$ELASTIC_PASSWORD" | curl -K - …`.
- Elasticsearch ignore `NGINX_URL` ; le service auxiliaire sert uniquement à démontrer l'URL injectée. L'appel `curl` s'appuie sur le fait que l'image Elasticsearch intègre `curl` — *non vérifié sur cette image*.
- Une politique réseau (lab 6) autorise toujours le trafic à l'intérieur de l'espace de noms, ces jobs continuent donc de fonctionner avec la segmentation active.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods auxiliaires comptent dans le ResourceQuota (lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Retour arrière {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

L'index `lab11` reste sur le disque et maintient le cluster en jaune : supprimez-le avec
`es_forward; curl -s -X DELETE "${URL}/lab11"`.

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son action et son inactivité, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**You will:** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub pour Cloud Build. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub pour Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration de déclencheur avancée. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule la CI/CD vers un pipeline Google Cloud Deploy géré. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes du pipeline Cloud Deploy. Supprimer une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien par soi-même : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de chaque image. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré sur ce module mais **non transmis** par
`Elasticsearch_GKE/main.tf`, de sorte que la valeur par défaut du socle (`ALWAYS_ALLOW` : chaque image s'exécute) s'applique quel que soit votre choix.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire prévient : non update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, groupe 12 ; non réexécuté sur Elasticsearch.*

**Cela ne bloque rien par soi-même.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster contrôle les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent alors à l'ensemble des pods du cluster.

#### Parcours CI/CD (en lecture seule sauf si vous disposez d'un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Elasticsearch ne possède **pas de Dockerfile** : le module utilise toujours l'image préconstruite (`container_image_source = "prebuilt"`) et se contente de la mettre en miroir. Un déclencheur CI/CD nécessite un dépôt muni d'un Dockerfile pour effectuer un build, il construirait donc sur ce module votre propre image — définissez `container_image_source = "custom"` et fournissez ce Dockerfile, ce qui vous sort du cadre pour lequel ce module a été conçu. *Code uniquement.* Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** construire et déployer (rouler) une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation. Sur ce module, `enable_cloud_deploy` avec la valeur par défaut `service_type = "LoadBalancer"` nécessite également `enable_xpack_security = true` (lab 4), sinon le plan le refuse.

#### Aller plus loin {#explore-further-9}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, y compris les retours arrière (rollbacks).

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : la durcir affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape, chacun doté d'un nouveau disque vide ; les index de la base de référence ne s'y déplacent pas.

#### Retour arrière {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé, prouver que les fichiers écrits dessus survivent au remplacement d'un pod, et comprendre pourquoi les données d'Elasticsearch ne doivent pas y aller.

**You will:** activer NFS sur un nouveau chemin · écrire, redémarrer, relire · confirmer que les index d'Elasticsearch ne se trouvent pas sur le partage · désactiver à nouveau NFS.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). Non requis pour Elasticsearch — utilisez stateful_pvc à la place. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une machine virtuelle GCE NFS existante. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la machine virtuelle GCE NFS intégrée. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` est déclaré sur ce module mais non transmis par
`Elasticsearch_GKE/main.tf`, de sorte que le délai d'expiration de job par défaut du socle s'applique quel que soit votre choix.)

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update**. Le modèle de pod change et le pod est remplacé (les index restent sur le PVC). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Elasticsearch does not write here: the share holds only your marker
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /usr/share/elasticsearch/data'
# Redis is forced off on this module, so REDIS_HOST stays empty
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, groupe 13 — montage déplacé et test d'écriture–redémarrage–lecture prouvé ; non réexécuté sur Elasticsearch.*

#### Aller plus loin {#explore-further-10}

- NFS ne modifie pas la façon dont le pod est remplacé : la charge de travail reste un StatefulSet avec `RollingUpdate` — vérifiez `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.updateStrategy.type}'`.

#### Points de vigilance {#watch-out-for-11}

- **Ne placez pas le répertoire de données d'Elasticsearch sur NFS.** Elasticsearch repose sur le verrouillage de fichiers et des E/S locales rapides ; utilisez le disque par pod (lab 7). Le partage est destiné aux fichiers que *vous* souhaitez partager, tels que des dépôts d'instantanés (snapshot repositories) ou des dictionnaires — et Elasticsearch ne les lit que si vous le configurez en conséquence (`path.repo`, via le lab 5). *Non testé.*
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (lab 7) pour ceux-ci.

#### Retour arrière {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Stockage Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root, et le chiffrer avec une clé gérée par le client (CMEK).

**You will:** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Contrôle si le module provisionne des buckets GCS. Non requis pour Elasticsearch. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **Non** | Si vrai, crée un trousseau de clés (keyring) KMS CMEK pour le chiffrement du stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Active le chiffrement CMEK pour Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Protection de rétention des images — uniquement pour un registre créé par le module ; sans effet sur le registre partagé de Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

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

Avant d'appliquer, lisez l'identifiant (UID) de l'utilisateur sous lequel le test d'écriture s'exécutera et remplacez `<uid>` / `<gid>` par ces valeurs : `kubectl exec -n "$NS" "$WL" -c "$APP" -- id`. Non vérifié pour cette image.

**Update** (avertissement : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, groupe 14 (en tant qu'UID 999) ; non réexécuté sur Elasticsearch.*

Elasticsearch ne possède pas de bucket propre (`[]` par défaut pour `storage_buckets`, et la configuration d'Elasticsearch n'en ajoute aucun). Il ne lit jamais `/srv/gcs` à moins que vous n'y pointiez un paramètre : **ne montez pas de bucket sur `/usr/share/elasticsearch/data`** — GCS Fuse ne fournit aucun verrouillage de fichiers et le plan refuse de toute façon un montage GCS sur le chemin du PVC.

#### Aller plus loin {#explore-further-11}

- Retirez les options `uid`/`gid`/mode et écrivez à nouveau. Le montage appartiendra alors à root et un processus non root obtiendra typiquement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Le paramètre fsGroup 1000 du module le rend peut-être inscriptible par le groupe à la place.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` prend par défaut la valeur `true` : supprimer une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — ré-indiquez toujours `implicit-dirs` ainsi que les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Retour arrière {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []     # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

Les trousseaux de clés et clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Comprendre la configuration « sans base de données » d'Elasticsearch et les protections qui maintiennent sa cohérence.

**You will:** confirmer l'absence de base de données Cloud SQL, d'utilisateur ou de proxy · observer le plan refuser la rotation des mot de passe · apprendre quels champs de ce groupe n'ont aucun effet sur Elasticsearch.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_database_name` | `"none"` | Oui | Non utilisé pour Elasticsearch. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"none"` | Oui | Non utilisé pour Elasticsearch. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Non utilisé pour Elasticsearch. AVERTISSEMENT : modifier ceci sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toute connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est pas le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. À définir une seule fois, au premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Non utilisé pour Elasticsearch. |
| `postgres_extensions` | `[]` | Oui | Non utilisé pour Elasticsearch. |
| `enable_mysql_plugins` | `false` | Oui | Non utilisé pour Elasticsearch. |
| `mysql_plugins` | `[]` | Oui | Non utilisé pour Elasticsearch. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique des secrets. Inapplicable lorsque database_type est NONE. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de mot de passe avant de redémarrer les pods. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la BD (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la BD. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la BD. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la BD. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la BD. |

**Ce qui s'applique ici.** `Elasticsearch_GKE/main.tf` transmet `database_type = "NONE"` et
`enable_cloudsql_volume = false` au socle en tant que valeurs fixes — Elasticsearch constitue son propre
stockage. Avec elles, le socle ne crée aucune base de données, aucun
utilisateur, aucun secret de mot de passe pour l'application, aucun conteneur secondaire proxy et aucun job de base de données. Par conséquent,
`application_database_name`, `application_database_user` et `database_password_length` ne changent
rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont aucune base de données sur laquelle agir ; les
alias `db_*_env_var_name` n'ont aucune connexion à aliaser ; et `rotation_propagation_delay_sec` est
uniquement lu lors d'une rotation.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez, l'un après l'autre, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

(`enable_cloudsql_volume` est un champ masqué du groupe 0 ici, et `main.tf` transmet `false` quelle que soit sa valeur.)

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Le plan échoue avec l'erreur *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."* ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Les protections se trouvent dans la validation du socle (`App_GKE/validation.tf`) ; la configuration « sans base de données » sur GKE n'a pas été testée. Le groupe 16
s'est validé sur Elasticsearch lors de la base de référence du 12/08/2026, avec un
pod `1/1`.*

#### Points de vigilance {#watch-out-for-13}

- `database_type` (groupe 0) n'a aucun effet ici : `main.tf` transmet `"NONE"` quelle que soit sa valeur.
- `application_database_name` et `application_database_user` prennent par défaut la valeur littérale `"none"`
  et sont transmis, mais rien ne crée de base de données pour eux.

#### Retour arrière {#revert-13}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Découvrir comment le socle sauvegarde Elasticsearch sans base de données Cloud SQL (une archive planifiée de son disque de données), et comment protéger vous-même ses index.

**You will:** lire le CronJob `files-export` · définir la durée de conservation de ses archives · lire ce que fait une importation ici · effectuer un instantané du disque de données.
**Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron de sauvegarde. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'importation de base de données ponctuel. Inapplicable pour Elasticsearch. |
| `backup_source` | `"gcs"` | Oui | Source pour l'importation de sauvegarde. |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file`, un nom de fichier dans le bucket de sauvegardes. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. |
| `backup_include_buckets` | `true` | Oui | Copie également les fichiers des propres buckets du module (lab 14) dans le bucket de sauvegardes. Rien à copier tant que `storage_buckets` est vide. |

**Ce qui s'applique ici.** Avec `database_type = "NONE"`, le socle ne trouve aucune instance Cloud SQL
et ne crée aucun CronJob `db-export`. Le comportement d'un site sans base de données dépend de la présence ou non
d'un disque propre (`stateful_pvc_enabled`, `true` par défaut, lab 7) :

- **Avec le disque de données (par défaut) :** le CronJob `$SERVICE-files-export` s'exécute à `backup_schedule`. Son pod
  prend un instantané du disque `data-$SERVICE-0`, crée un disque temporaire à partir de celui-ci et démarre le job
  `$SERVICE-files-archive`, qui lit ce disque en lecture seule et écrit
  `backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` ; l'instantané, le disque temporaire et le job sont
  supprimés ensuite, et le nœud en cours d'exécution n'est pas touché. L'archive contient les fichiers du répertoire
  de données tels qu'ils étaient au moment de l'instantané, comme après une coupure de courant. Il ne s'agit pas d'un instantané Elasticsearch. `backup_retention_days` est appliqué par ce job : une fois qu'une nouvelle archive est
  terminée, il supprime ses propres archives antérieures à cette valeur et conserve les trois plus récentes.
  `enable_backup_import = true` restaure une telle archive dans un **nouveau** site (déployez-le avec
  `deploy_application = false`, copiez l'archive dans son bucket de sauvegardes, puis définissez
  `deploy_application = true`, `enable_backup_import = true` et
  `backup_file = "backups/backup-<time>.tar.gz"`) : le pod bénéficie d'une première étape `files-import` qui
  s'exécute avant Elasticsearch, n'écrase jamais de fichiers par décompression et effectue son travail une seule fois.
- **Sans disque** (`stateful_pvc_enabled = false`) : il n'y a rien à sauvegarder et aucun job, `backup_schedule` et
  `backup_retention_days` ne modifient rien, et `enable_backup_import = true` est refusé au moment du
  plan.

`backup_retention_days` n'est pas une règle de cycle de vie de bucket. **`backup_uri` est déclaré sur ce module
mais n'est jamais transmis au socle** — il est inerte quelle que soit la valeur saisie. *Lu à partir du
code du socle (`App_GKE/files_backup.tf`, `validation.tf`) ; ni la sauvegarde ni une restauration
n'ont été exécutées sur Elasticsearch.*

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update**. Seul le paramètre de rétention du job de sauvegarde est modifié ; la charge de travail n'est pas touchée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export; …-files-export, SCHEDULE 0 2 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

N'essayez pas `enable_backup_import = true` sur ce site en cours d'exécution : il possède un disque de données, le plan
passe donc et l'étape de restauration est ajoutée. Sur un site **sans** disque, le plan la refuse :
*"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore into."*
*La protection se trouve dans la validation du socle (`App_GKE/validation.tf`) ; lue à partir du code, non
réexécutée sur Elasticsearch avec ce message.*

**Protéger Elasticsearch vous-même.** Deux couches supplémentaires en plus de l'archive planifiée.

1. **Instantanés Elasticsearch (Snapshots)** vers un dépôt (un système de fichiers partagé enregistré sous
   `path.repo`, ou un dépôt GCS avec des identifiants). Le module ne configure ni l'un ni l'autre ; vous ajouteriez
   les paramètres via le lab 5 et enregistreriez le dépôt avec l'API `_snapshot`. *Comportement du produit Elasticsearch, non testé ici.*
2. **Prendre un instantané du disque** hébergeant `/usr/share/elasticsearch/data` :

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "es-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   Un instantané d'un nœud en cours d'exécution est cohérent en cas de panne (crash-consistent), mais pas cohérent au niveau de l'application ; pour une copie propre,
   effectuez d'abord un flush (`es_forward`, puis `curl -X POST "$URL/_flush"`) ou réduisez le StatefulSet à 0 puis remontez-le à 1. *Code uniquement.*

#### Points de vigilance {#watch-out-for-14}

- Le bucket de sauvegardes est supprimé avec le déploiement, de même que les archives qu'il contient. Copiez-en une
  ailleurs si vous souhaitez la conserver.
- Les instantanés de disques ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (tâche 6).

#### Retour arrière {#revert-14}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Constater que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu de ne rien faire silencieusement.

**You will:** soumettre la fonctionnalité et lire le refus au moment du plan.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Non utilisé pour Elasticsearch. |
| `custom_sql_scripts_bucket` | `""` | Oui | Non utilisé pour Elasticsearch. |
| `custom_sql_scripts_path` | `""` | Oui | Non utilisé pour Elasticsearch. |
| `custom_sql_scripts_use_root` | `false` | Oui | Non utilisé pour Elasticsearch. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. Elasticsearch n'en a aucune, et sa propre
interface SQL n'est pas la cible de cette fonctionnalité.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu
uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-15}

La dernière opération du déploiement indique l'échec du plan, et Elasticsearch continue de desservir les requêtes (`es_forward`,
puis `curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` → 200). *La protection se trouve dans la validation du socle ; les tests du 12/08/2026 enregistrent le groupe 18 comme
inapplicable par conception.*

#### Retour arrière {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Relire l'équilibreur de charge interne sur lequel Elasticsearch est publié par défaut, choisir le format de point de terminaison accessible par chaque consommateur, puis publier l'API via une Gateway avec authentification activée.

**You will:** lire l'adresse interne et l'atteindre depuis l'intérieur du VPC · apprendre quel format de point de terminaison un consommateur GKE et Cloud Run nécessitent · observer le plan refuser une adresse publique sans authentification · activer la Gateway et lire son certificat ainsi que sa sonde de santé TCP · comprendre pourquoi `elasticsearch_endpoint` est inutilisable derrière la Gateway.
**Durée :** 40 min · **Coût :** aucun pour l'équilibreur de charge interne au-delà de la base de référence ; tant que la Gateway est active, un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_custom_domain` | `false` | **Non** | Place Elasticsearch derrière une Gateway publique (nip.io ou votre domaine). Nécessite `enable_xpack_security = true` (vérification au moment du plan). |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour la Gateway. |
| `reserve_static_ip` | `false` | Oui | Réserve une adresse IP **externe** statique pour le Service. Inutilisable avec le LoadBalancer interne par défaut. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

**Les trois façons d'y accéder.** Elasticsearch est consommé par d'autres services, pas par des navigateurs, ce qui importe donc
est l'adresse qu'un consommateur peut atteindre :

| Configuration | Service | `elasticsearch_endpoint` | Qui peut l'utiliser |
|---|---|---|---|
| Par défaut | L4 **interne** `LoadBalancer`, une adresse à l'intérieur du VPC sur le port 9200 | `http://<internal IP>:9200` | Consommateurs GKE et consommateurs Cloud Run sur le même VPC (Direct VPC egress) ; personne à l'extérieur |
| `enable_custom_domain = true` avec `enable_xpack_security = true` | `ClusterIP` derrière une Gateway globale sur le port 443 (`https://<a-b-c-d>.nip.io` ; le port 80 redirige uniquement) | `http://<Gateway IP>:9200` — **rien n'écoute ici** | Quiconque dispose du mot de passe via `api_url` (pas de port 9200) ; aucun consommateur via la sortie |
| N'importe laquelle | — | — | Les consommateurs GKE dans le même cluster peuvent toujours utiliser `http://<SERVICE>.<NS>.svc.cluster.local:9200` |

La sortie prend l'adresse globale de la Gateway chaque fois qu'une Gateway existe, et la Gateway n'écoute
que sur les ports 80 et 443 — de sorte qu'avec une Gateway, la sortie nomme un port que l'adresse ne dessert pas.
*Lu à partir du code (`Elasticsearch_GKE/outputs.tf`, `App_GKE/main.tf`, `App_GKE/gateway.tf`) ;
la base de référence du 12/08/2026 a enregistré un désaccord entre la sortie et l'adresse en direct, et a connecté les consommateurs au nom DNS à la place.*

#### Étape 1 — Configurer {#step-1--configure-16}

Lisez d'abord l'adresse interne (étape 3, premier bloc). Publiez ensuite l'API. Essayez-la d'abord **sans**
`enable_xpack_security` : le plan échoue avec l'erreur *"This configuration would expose Elasticsearch on the internet without authentication…"* et rien ne change. Ensuite :

```hcl
enable_xpack_security = true        # Group 4 — required for any public address
enable_custom_domain  = true        # a Gateway with HTTPS; the Service becomes ClusterIP
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Update**. Une adresse IP globale, un certificat géré par Google et la Gateway sont créés ; le Service
devient `ClusterIP`, de sorte que **l'adresse interne disparaît** et les consommateurs configurés pour l'utiliser perdent
Elasticsearch. Le pod est remplacé (sécurité). Aucun des deux champs n'est update-safe. ~10 à 20 minutes, et jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
# Before the change: an internal L4 load balancer on 9200
kubectl get svc "$SERVICE" -n "$NS" -o wide                 # TYPE LoadBalancer, EXTERNAL-IP a private address, PORT 9200
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations.networking\.gke\.io/load-balancer-type}{"\n"}'   # Internal
ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
kubectl run es-test -n default --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$ILB:9200/"       # 200 (401 with security on) — from inside the VPC
curl -s -m 5 -o /dev/null -w "%{http_code}\n" "http://$ILB:9200/"    # 000 from your workstation — not public

# After the change: the Gateway, its health check and its certificate
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="$(echo "$GW_IP" | tr . -).nip.io"              # the dashed form is the one the certificate covers
PW=$(gcloud secrets versions access latest --secret="secret-$PREFIX-$APP-elastic-password" --project="$PROJECT")
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"   # 401 without credentials
es "https://$HOST/_cluster/health?pretty" | grep status     # an answer: signed in
```

Avant la modification, lisez également les **Outputs** du déploiement : `elasticsearch_endpoint` devrait être
`http://$ILB:9200`. Si l'adresse n'était pas encore attribuée au moment du calcul des sorties, la sortie
se rabat sur le format DNS intracluster ; réexécutez **Update** une fois de plus et relisez-la. Après la modification, elle
nomme l'adresse de la Gateway, et `api_url` vaut `https://$HOST`. *Code uniquement : le format interne est la
valeur par défaut du module, et les deux branches de la sortie sont lues à partir du code du socle. Non réexécuté sur
Elasticsearch.*

#### Aller plus loin {#explore-further-12}

- Pointez un consommateur vers celui-ci : RAGFlow_GKE dans le même cluster avec
  `elasticsearch_hosts = "http://<SERVICE>.<NS>.svc.cluster.local:9200"`, ou RAGFlow_CloudRun avec
  l'adresse interne (Gateway désactivée). Transmettez également `elasticsearch_password_secret_id` lorsque la sécurité est active.
- **Domaine personnel sur la Gateway :** avec la Gateway et la sécurité activées, `application_domains = ["search.example.com"]`
  remplace le nom `nip.io` par un certificat pour le vôtre ; créez un enregistrement `A` pointant vers l'IP de la Gateway. Cela dessert
  du HTTPS sur le port 443 — idéal pour les personnes disposant de `curl`, mais ne résout pas le problème du port de la sortie. *Vérifié sur
  `App_GKE` (groupe 19).*
- Avec la Gateway active, `timeout_seconds = 600` (groupe 4) donne plus de temps aux recherches longues :
  `kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'` affiche `600`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change : la valeur est calculée
  dans une variable locale que rien ne lit (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise).

#### Points de vigilance {#watch-out-for-15}

- **`reserve_static_ip = true` avec l'annotation Internal ne fonctionne pas** : l'adresse réservée
  est externe, et un équilibreur de charge interne ne peut pas l'utiliser. Laissez-la à `false`.
- `service_annotations` est lu uniquement lors de la création du Service. Le modifier sur un déploiement en cours
  d'exécution s'applique en vert et laisse l'équilibreur de charge tel quel.
- Une adresse interne éphémère peut changer si le Service est recréé ou si la Gateway est activée
  et désactivée ; les consommateurs connectés à l'IP pointent alors vers le vide. Le nom DNS intracluster ne change jamais.
- Activer ou désactiver la Gateway modifie toutes les adresses — mettez à jour les consommateurs.

#### Retour arrière {#revert-16}

```hcl
enable_custom_domain  = false
enable_xpack_security = false      # or keep it on: recommended for real data
reserve_static_ip     = false
timeout_seconds       = 300
application_domains   = []
network_tags          = ["nfsserver"]
```

La Gateway, son certificat et son IP globale sont supprimés, et le Service redevient un
`LoadBalancer` interne, éventuellement doté d'une autre adresse : relisez-la comme à l'étape 3.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une authentification Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'atteigne l'application.

**You will:** créer un client OAuth · activer la Gateway, avec la sécurité et IAP sur son backend · observer une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir · comprendre pourquoi les consommateurs d'API ne peuvent pas la traverser.
**Durée :** 30 min · **Coût :** un équilibreur de charge global et une IP tant que la Gateway est active · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; une Gateway, qui est publique et nécessite donc `enable_xpack_security = true` (l'étape 2 définit les deux) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les protections au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy (IAP). Non recommandé pour Elasticsearch — utilisez une politique réseau à la place. |
| `iap_authorized_users` | `[]` | Oui | Liste blanche des utilisateurs IAP (Allowlist). |
| `iap_authorized_groups` | `[]` | Oui | Liste blanche des groupes IAP (Allowlist). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour IAP. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. |
| `iap_support_email` | `""` | Oui | Adresse e-mail du support pour l'écran de consentement OAuth. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** : configurez-le (type *Internal* si votre projet appartient à une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en y substituant le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_xpack_security   = true                       # required for any public address (Lab 4)
enable_custom_domain    = true                       # Gateway with HTTPS
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Essayez-la d'abord **sans** l'ID client / secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* Une vérification complémentaire refuse IAP sans au moins un utilisateur ou groupe autorisé. Renseignez-les ensuite et exécutez **Update**. ~10 à 20 minutes, et jusqu'à une heure pour un nouveau certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
export HOST="$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}' | tr . -).nip.io"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/_cluster/health` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, Elasticsearch demande son propre nom d'utilisateur et mot de passe (`elastic`, lab 4), puis affiche le JSON (*code uniquement*). Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP, et une requête `curl` anonyme obtient une redirection `302` vers la connexion Google. *Les vérifications au moment du plan ont été validées sur `App_GKE` (groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (groupe 20) ; non réexécuté sur Elasticsearch.*

#### Aller plus loin {#explore-further-13}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-16}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, le Service `LoadBalancer` devient `ClusterIP`, il n'y a donc pas de seconde adresse (lab 19) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste blanche vide est refusée au moment du plan plutôt que de verrouiller l'accès à tout le monde.
- **IAP et Elasticsearch cohabitent rarement.** Ses appelants sont des programmes (RAGFlow, Zammad, scripts) qui ne peuvent pas finaliser une connexion par navigateur, ce qui explique pourquoi la description du champ elle-même le déconseille. IAP couvre uniquement la Gateway : les consommateurs intracluster utilisant le nom DNS la contournent, et lorsque la Gateway est désactivée (valeur par défaut), il n'y a rien sur quoi IAP puisse se brancher.

#### Retour arrière {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
enable_custom_domain    = false
enable_xpack_security   = false     # or keep it on: recommended for real data
```

La Gateway est supprimée et le Service redevient interne (lab 19). Supprimez le client OAuth dans la Console si vous n'en avez plus l'utilité.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit (rate-limiting) des clients, et voir précisément ce que fait et ne fait pas `enable_cdn` sur GKE.

**You will:** activer Cloud Armor, ce qui entraîne une Gateway, avec la sécurité activée · trouver la politique attachée au service backend de la Gateway · observer les sondes d'attaque XSS/SQLi passer du code 401 au code 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5 à 10 min ; un nouveau certificat peut prendre plus de temps) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une politique de sécurité Cloud Armor au backend de la Gateway, et active la Gateway. Nécessite `enable_xpack_security = true`. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour un accès privilégié. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et attache toujours sa propre politique `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune politique n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN. Inapplicable pour Elasticsearch. Sur GKE, cela active uniquement la Gateway, et nécessite donc `enable_xpack_security = true`. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_xpack_security = true                   # required for any public address (Lab 4)
enable_cloud_armor    = true                   # also creates the Gateway
admin_ip_ranges       = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn            = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` et `enable_xpack_security` ne sont pas update-safe). La politique, une IP globale, un certificat et la Gateway sont créés, et le Service devient `ClusterIP` (lab 19). ~10 à 20 minutes, et jusqu'à une heure pour le certificat.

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
PW=$(gcloud secrets versions access latest --secret="secret-$PREFIX-$APP-elastic-password" --project="$PROJECT")
es -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/_cluster/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes send no password: a 401 comes from Elasticsearch and means the WAF let them through)
```

*Vérifié sur `Odoo_GKE`, groupe 21 — XSS/SQLi renvoyant 403 après ~7 min ; non réexécuté sur Elasticsearch.*

Les règles OWASP inspectent le corps des requêtes, et le DSL de recherche d'Elasticsearch peut ressembler à une attaque (scripts, caractères génériques). Si des recherches via la Gateway commencent à renvoyer 403, consultez les journaux de requêtes (request logs) de l'équilibreur de charge pour identifier la règle qui s'est déclenchée. Les consommateurs intracluster utilisant le nom DNS ne passent pas du tout par Cloud Armor.

Activez vous-même le CDN (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_cluster/health"; done | sort | uniq -c`) — une fois que la règle basée sur le débit se déclenche, les réponses passent du code `401` (pas de mot de passe) au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors une erreur 401 d'Elasticsearch au lieu de 403, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-17}

- Les règles nécessitent **5 à 10 minutes** pour se propager ; une erreur 401 immédiate sur une sonde d'attaque ne constitue pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours attachée.
- Armor protège uniquement la Gateway. Les consommateurs situés à l'intérieur du cluster ne passent pas par elle.
- La mise en cache CDN en amont d'une API de recherche peut servir des résultats obsolètes ou appartenant à un autre appelant si une réponse peut être mise en cache ; laissez le CDN désactivé.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Retour arrière {#revert-18}

```hcl
enable_cloud_armor    = false
admin_ip_ranges       = []
enable_cdn            = false
enable_xpack_security = false     # or keep it on: recommended for real data
```

La politique est détachée et supprimée, et la Gateway disparaît avec elle, car aucun autre élément n'en demande une. Le Service redevient interne (lab 19).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module construit — ou s'abstient honnêtement de construire — un périmètre VPC Service Controls.

**You will:** activer les journaux d'audit d'accès aux données (data-access audit logs) et les relire · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le propre rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume de journaux Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin des droits d'administrateur Access Context Manager à la portée de l'organisation, `admin_ip_ranges` doit être non vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager VPC-SC. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés. |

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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-19}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, groupe 22 ; non réexécuté sur Elasticsearch.*

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Lorsqu'il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Audit Logs**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation, examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-18}

- Les configurations d'audit s'appliquent à **l'échelle du projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut perturber immédiatement les téléchargements d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Retour arrière {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** — pour ce module, ne le faites pas : le plan refuse tout sauf `max_instance_count = 1`, car le nœud exécute `discovery.type=single-node` (Lab 4). Augmentez plutôt (**up**) la taille (plus de mémoire et un heap plus grand, Lab 4). Sur d'autres modules, vous modifieriez `min_instance_count` / `max_instance_count` et cliqueriez sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, le mise à l'échelle est donc une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne gare pas l'application ; pour libérer de la capacité dans le cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Update the application version** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; le nouveau tag est mis en miroir et le pod est remplacé (un intervalle d'une minute ou plus pendant que la JVM démarre). Le répertoire de données sur le disque est mis à niveau sur place et ne peut plus être ouvert par l'ancienne version par la suite — effectuez d'abord un snapshot (Lab 17). Vérifiez que vos consommateurs prennent en charge la nouvelle version.

4. **Restart pods** pour appliquer les secrets pivotés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and …-files-export (Lab 17)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** avant qu'il ne se remplisse — Elasticsearch cesse d'allouer des shards à ses seuils d'alerte disque (85 % / 90 %) et rend les index en lecture seule à 95 % :

   ```bash
   es_forward                                               # with security on, use es instead of curl -s (Lab 4)
   curl -s "${URL}/_cat/allocation?v"; curl -s "${URL}/_cat/indices?v&s=store.size:desc" | head
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/share/elasticsearch/data
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # JSON log lines from the Elasticsearch node
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="elasticsearch"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (vide sur une adresse interne, Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Load-balancer view** — par défaut, **Network services → Load balancing** ne liste que l'équilibreur de charge L4 interne. Lorsqu'une passerelle (Gateway) est active (Labs 19–21), elle affiche également le taux de requêtes, la latence et l'état des serveurs principaux (backends), et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à Elasticsearch.

- **The apply succeeded but there is no workload (no namespace, no pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod not Ready / CrashLoopBackOff:** examinez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est une **interruption par sonde (probe kill)**, et non une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Un Elasticsearch en `OOMKilled` a généralement un heap trop proche de la limite de mémoire (Lab 4). Les échecs de vérification au démarrage (bootstrap-checks) s'affichent dans les journaux avant que le nœud ne s'arrête.
- **A consumer cannot connect:** vérifiez l'adresse qui lui a été attribuée. La sortie `elasticsearch_endpoint` indique une adresse à l'intérieur du VPC, inaccessible depuis l'extérieur, et derrière une Gateway, elle indique le port 9200, qui n'y écoute pas (Lab 19) ; un consommateur Cloud Run ne peut pas résoudre `*.svc.cluster.local` ; la segmentation réseau (Lab 6) bloque les autres espaces de noms ; et avec la sécurité activée, le consommateur a besoin du secret contenant le mot de passe.
- **`curl` to `$URL` cannot connect:** le transfert de port (port-forward) a pris fin lors du remplacement du pod ; exécutez à nouveau `es_forward`.
- **Indices are gone after a restart:** le disque de données n'est pas utilisé — `stateful_pvc_enabled = false`, `workload_type` ou le chemin de montage a été modifié (Lab 7). `kubectl get pvc -n "$NS"` indique si l'ancien PVC est toujours présent.
- **`401` everywhere after Lab 4:** la sécurité est activée ; utilisez `es` (Lab 4). Le test de disponibilité (uptime check) ne peut pas envoyer d'informations d'identification (Lab 10).
- **Cluster yellow:** un index demande des réplicas qu'un seul nœud ne peut pas placer ; définissez `number_of_replicas` à 0 sur cet index.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan plutôt que de ne pas s'exécuter silencieusement.
- **Pending pod:** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"` ; les événements donnent la raison. L'adresse interne par défaut provient du sous-réseau du VPC. Pour une adresse publique, un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est peut-être épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway (Labs 19–21) returns 503 / 404 / no TLS:** patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. La sonde de santé (health check) de ce module est de type TCP sur le port 9200, donc un pod qui écoute est considéré comme sain par celle-ci. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **A setting "applied" but nothing changed:** consultez la section *Watch out for* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographié (ignorées silencieusement).
- **StatefulSet update fails with "Missing Resource Identity After Update":** un bug du fournisseur (provider). Exécutez à nouveau **Update** sans modification ; lors des tests, la deuxième exécution a réussi les deux fois.
- **Image mirror failed (`manifest unknown`):** le tag n'existe pas dans le registre d'Elastic ; il n'y a pas de `latest`. La charge de travail conserve son image précédente.
- **403 / permission errors from the app:** le pod s'exécute avec le compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**,ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail et l'espace de noms Kubernetes (ainsi que le disque de données associé), les secrets Secret Manager, les buckets GCS, les Jobs Kubernetes, toute Gateway, l'IP statique et la règle Cloud Armor des Labs 19–21, ainsi que les objets de surveillance. Les ressources gérées par **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez désactivé le disque de données ou changé d'espace de noms avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Jobs manuels (`lab-cron-manual`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées ou inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 17 | Snapshots du disque de données que vous avez pris | `gcloud compute snapshots list --filter="name~es-lab"`, puis `gcloud compute snapshots delete` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Elasticsearch pour les tâches 3 à 6 {#elasticsearch-specific-notes-for-tasks-36}

- **Know your three defaults.** Par défaut, l'API est interne au VPC, persistante et sans authentification. Activez la sécurité (Lab 4) avant qu'aucun élément ne dépende de ce déploiement ; toute adresse publique en a besoin.
- **Wire consumers deliberately.** Même cluster : le nom DNS interne au cluster. Cloud Run : l'adresse de l'équilibreur de charge interne. N'utilisez jamais la sortie `elasticsearch_endpoint` lorsqu'une Gateway est active (Lab 19). Maintenez ce déploiement en cours d'exécution tant que ses consommateurs le sont ; il s'agit de leur base de données de recherche.
- **One node only.** `discovery.type=single-node` ; les index avec des réplicas s'affichent en jaune.
- **Probes are TCP.** Elles prouvent que le port est ouvert, et non que le cluster est sain — surveillez `_cluster/health` (Lab 10).
- **Tear-down.** La suppression du déploiement supprime l'espace de noms — et le disque de données avec lui — ainsi que le secret du mot de passe. Les consommateurs perdent leur backend de recherche ; supprimez-les ou redirigez-les au préalable.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ceux-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit. Beaucoup sont déclarés uniquement pour refléter le socle : `Elasticsearch_GKE/main.tf` ne les transmet pas, leur modification n'a donc aucun effet — ces lignes le signalent.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation du déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés correspondent 1:1 aux noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé reçoit ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. Elasticsearch_GKE est lui-même une dépendance partagée de plus de 40 autres modules (voir par ex. RAGFlow_CloudRun), de sorte que lorsque cette carte est combinée avec les requires_services d'un module dépendant lors du chaînage à plusieurs sauts, les besoins de ce module doivent également être comptabilisés — et pas seulement ceux du module feuille. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lorsque ce module est déployé. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde de crédits avant le déploiement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsqu'il est vrai, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). **Non transmis par ce wrapper — aucun effet ici.** |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour la configuration initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage. Utilisé uniquement lorsque enable_binary_authorization est vrai et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture par le groupe pour ce GID et l'ajoute aux groupes de chaque conteneur, afin qu'une application non-root puisse écrire. **Non transmis — `main.tf` définit toujours fsGroup sur `1000` (l'utilisateur elasticsearch).** |
| `resource_creator_identity` | voir `variables.tf` | Oui | SA du créateur. Liaisons IAM. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service à usurper (emprunter l'identité) lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `backup_file` | `"backup.sql"` | Oui | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. **Non transmis — l'image est toujours pré-construite ; il n'y a rien à compiler.** |
| `container_resources` | voir `variables.tf` | Oui | Limites plus `cpu_request`, `mem_request` optionnels (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Les requêtes utilisent les limites par défaut. **Non transmis — dimensionnez le pod avec `cpu_limit` et `memory_limit` (Lab 4).** |
| `database_type` | `"POSTGRES"` | **Non** | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification au moment du plan). Changer de moteur par la suite pointe l'application vers une base de données différente et vide. **Non transmis — `main.tf` transmet `"NONE"` au socle quel que soit le contenu de ceci.** |
| `enable_cloudsql_volume` | `true` | Oui | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application atteint la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). **Non transmis — `main.tf` transmet `false`.** |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. **Non transmis — `main.tf` transmet `false` ; Redis est désactivé sur ce module.** |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant de s'interrompre, afin qu'un job bloqué fasse échouer le plan rapidement au lieu de se bloquer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job plus une marge. **Non transmis par ce wrapper — aucun effet ici.** |
| `network_name` | `""` | Oui | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. **Non transmis par ce wrapper — aucun effet ici.** |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec l'authentification (AUTH) activée, définissez ceci sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme variable d'environnement en clair et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé sur la même machine virtuelle NFS Services_GCP). **Non transmis — `main.tf` transmet `""`.** |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. **Non transmis — `main.tf` transmet `"6379"`.** |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). **Non transmis par ce wrapper — aucun effet ici.** |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. **Non transmis par ce wrapper — aucun effet ici.** |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de conventions ; déclaré mais NON transféré par ce module, sa définition n'a donc aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `job_active_deadline_seconds` | `3600` | Oui | Budget temporel pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB — et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son mot à dire : le cluster se réduit à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant le début de tout travail. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, la valeur par défaut d'App_GKE s'applique donc — le même modèle inerte que job_execution_wait_timeout. **Non transmis par ce wrapper — aucun effet ici.** |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les personnes et apposer des étiquettes d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Modifier le nom d'affichage et la version de l'image, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Activer l'authentification X-Pack et lire le mot de passe `elastic` généré, dimensionner le heap de la JVM par rapport à la règle des 50 % au moment du plan, et comprendre pourquoi il reste sur un seul nœud |
| Lab 5 — Environment Variables & Secrets | Remplacer les paramètres d'Elasticsearch via des variables d'environnement, injecter des secrets Secret Manager et observer le déplacement des valeurs ressemblant à des identifiants dans un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isoler l'espace de noms avec une NetworkPolicy, constater qu'elle coupe l'accès aux consommateurs des autres espaces de noms, et affiner les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Inspecter le disque persistant sur lequel s'exécute Elasticsearch et **prouver** qu'un index survit au remplacement d'un pod |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les Jobs et la sauvegarde puissent toujours s'exécuter |
| Lab 9 — Reliability | Comprendre pourquoi un Elasticsearch à nœud unique ne bénéficie d'aucun PodDisruptionBudget, et ajouter des contraintes de répartition par zone |
| Lab 10 — Observability | Lire les sondes TCP qui pilotent le pod, ajouter une alerte personnalisée et comprendre pourquoi un test de disponibilité (uptime check) n'a rien à sonder sur une adresse interne |
| Lab 11 — Workload Automation | Exécuter des Jobs d'initialisation ordonnés qui créent un index sur l'endpoint du cluster, un CronJob de santé planifié et un service auxiliaire |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé, prouver que les fichiers survit à un redémarrage, et comprendre pourquoi les données d'Elasticsearch ne doivent pas y aller |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse en tant qu'utilisateur Elasticsearch, et le chiffrer avec CMEK |
| Lab 16 — Database Backend | Comprendre la configuration « sans base de données » d'Elasticsearch et les gardes-fous au moment du plan qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Voir comment le disque de données est sauvegardé sans base de données, et comment protéger les index avec vos propres snapshots |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur Elasticsearch, qui ne dispose pas de base de données SQL |
| Lab 19 — Access & Networking | Consulter l'équilibreur de charge interne, choisir le format d'endpoint que chaque consommateur peut utiliser, puis publier l'API via une Gateway avec l'authentification activée |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'API avec IAP, et comprendre pourquoi les consommateurs de l'API ne peuvent pas la contourner |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le taux de requêtes, et observer ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer la journalisation d'audit du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) |
