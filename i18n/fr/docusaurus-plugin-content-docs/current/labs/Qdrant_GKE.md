---
title: "Qdrant sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Qdrant sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Qdrant_GKE.md @ ce7fdd13 sha256:bb454ddbb417 -->

# Qdrant sur GKE Autopilot — Guide de lab {#qdrant-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Qdrant_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 35 à 50 minutes, la majeure partie étant consacrée à l'attente du build de l'image ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Qdrant est une base de données vectorielle open-source et un moteur de recherche par similarité : les applications stockent des embeddings avec des charges utiles JSON dans des *collections* et les interrogent par similarité vectorielle, ce qui en fait un backend courant pour la génération augmentée par récupération (RAG) et la recherche sémantique. Le module **Qdrant on GKE Autopilot** construit une image légère avec Cloud Build (`FROM qdrant/qdrant:<version>`, sans aucune autre modification) et l'exécute en tant que **StatefulSet** à réplica unique sur le cluster GKE Autopilot partagé, servant l'API REST et le tableau de bord web de Qdrant sur le port **6333**. gRPC (6334) est délibérément désactivé, car aucun Service ne l'expose. Qdrant conserve chaque collection sous **`/qdrant/storage`**, qui est un disque persistant (PVC) de 20 Gio de la classe `standard-rwo` (SSD) — un véritable périphérique de bloc. C'est plus important pour Qdrant que pour la plupart des applications : Qdrant exécute au démarrage une **vérification du système de fichiers** et journalise une erreur, par son nom, pour GCS FUSE comme pour NFS (voir le lab 7). Le module ne provisionne **aucune base de données Cloud SQL, aucun Redis et aucun NFS**, et par défaut **aucune adresse publique** : Qdrant ne dispose d'aucune authentification propre sauf si `enable_api_key = true`, le Service est donc `ClusterIP` et il n'y a pas de Gateway. Il s'agit d'une surcouche légère : les éléments spécifiques à Qdrant (le Dockerfile, les paramètres `QDRANT__STORAGE__STORAGE_PATH` et `QDRANT__SERVICE__HTTP_PORT`, les sondes `/readyz` et `/livez`, la clé API optionnelle et un bucket `storage`) proviennent de la configuration d'application Qdrant partagée, et tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de recherche de Qdrant. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployez une base de référence avec les valeurs par défaut, accédez à Qdrant via un port-forward, créez une collection et prouvez qu'elle réside sur le disque persistant. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalité.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (lab 4 = groupe 4). Plusieurs groupes n'existent que pour les applications s'appuyant sur une base de données ; sur Qdrant, ces labs montrent pourquoi leurs paramètres n'ont aucun effet. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
- **Partie 3 — Exploiter, observer, dépanner, supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Durée | Ajoute des coûts ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Qdrant avec les valeurs par défaut, y accéder de manière privée, créer une collection et trouver toutes les ressources créées | 35–50 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, activer la clé API de Qdrant et prouver qu'elle est appliquée, et comprendre quels champs d'identité sont immuables | 20 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Comprendre pourquoi Qdrant s'exécute avec exactement un réplica, quels champs de dimensionnement sont dynamiques, et voir une nouvelle taille atteindre le pod | 20 min | Non | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence d'identifiants être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Comprendre pourquoi Qdrant reste sur un Service ClusterIP, l'exposer sur un équilibreur de charge interne pour les appelants Cloud Run, et verrouiller l'espace de noms avec une NetworkPolicy | 30 min | Faible (équilibreur de charge interne) | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prouver que les collections de Qdrant survivent à la suppression d'un pod sur le disque de bloc par défaut, et lire la vérification du système de fichiers au démarrage | 35 min | Déjà dans la base de référence (disque SSD de 20 Gio) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Qdrant à réplica unique n'obtient pas de PodDisruptionBudget, et ce que font les paramètres de répartition avec un seul pod | 10 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Lire les sondes `/readyz` et `/livez` de Qdrant sur le pod, les ajuster et ajouter une alerte personnalisée (ainsi qu'un test de disponibilité une fois qu'il est public) | 25 min | Faible | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire que l'application atteint par une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé à côté du stockage de Qdrant, et voir pourquoi Qdrant lui-même rejette NFS pour ses données | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Monter un bucket dans le pod Qdrant avec GCS FUSE pour les instantanés, et voir pourquoi Qdrant rejette GCS FUSE pour ses données | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Constater que le module n'injecte jamais Redis pour Qdrant, de sorte que `redis_auth` n'a aucun effet | 5 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données SQL » de Qdrant et quels champs de ce groupe n'ont aucun effet | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Voir comment le socle sauvegarde le disque de Qdrant sans base de données, et protéger les collections avec des instantanés Qdrant et un instantané de disque | 20 min | Faible (un instantané de disque) | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Qdrant, qui n'a pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Voir le plan refuser une Gateway publique sans authentification, puis publier Qdrant via une Gateway HTTPS `nip.io` avec la clé API activée | 40 min | Oui (équilibreur de charge global + IP) | Domaine propre optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant la Gateway de Qdrant avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor (ce qui crée une Gateway, nécessitant donc la clé API ou IAP), et voir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (politique Armor, LB) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer la journalisation d'audit du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de journaux) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Qdrant depuis la plateforme RAD, y accéder de manière privée et localiser chaque ressource provisionnée par le module dans le cluster et le projet.
- Prouver que les collections de Qdrant résident sur un disque de bloc et survivent à la suppression d'un pod, et lire le verdict de Qdrant sur son propre stockage.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail, le job, le bucket, le secret ou la politique déployés — ou identifier lorsqu'un paramètre n'a aucun effet sur Qdrant.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée** (**billing enabled**).
- **gcloud CLI** et **kubectl** installés, ainsi que la `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire le cluster, les disques Compute, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Kubernetes Engine Developer** (la Tâche 2 utilise `kubectl port-forward`).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tous les autres paramètres — y compris chaque paramètre des labs de fonctionnalités ci-dessous — sont modifiés ultérieurement à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="qdrant"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Qdrant runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. La Tâche 2 ajoute `URL`, une adresse de redirection de port locale ; le Lab 19 la remplace par une adresse publique.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres mentionnés par le lab, puis soumettez. La plateforme recalcule le plan (re-plans) et applique le module sur le même déploiement. Les snippets HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Modifiable sans risque ou non (Update-safe vs not).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme modifiable sans risque peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce signal affiche un avertissement avant modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est défini sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'une modification.
- **Vérifiez en consultant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'point de terminaison (endpoint), ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert tout en ne modifiant rien (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi (vert) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La version de référence (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod Qdrant (1 vCPU / 1 Go) et exactement un réplica (`min_instance_count = max_instance_count = 1`) ; un **StatefulSet** (car `stateful_pvc_enabled = true` et `workload_type` sont laissés vides) avec un disque de 20 Go à `/qdrant/storage` utilisant la classe `standard-rwo` (SSD) ; une image construite par Cloud Build à partir de `qdrant/qdrant` ; aucune base de données Cloud SQL et aucun proxy sidecar ; un Service **`ClusterIP`** **sans passerelle (Gateway) ni IP statique** ; aucune clé API ; un bucket `storage` et un bucket de sauvegardes ; aucun NFS et aucun Redis.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Qdrant (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste par défaut. Si un Qdrant s'exécute déjà sur le même tenant dans ce projet, définissez `application_name` (Groupe 3) sur une autre valeur, telle que `qdrant-lab`, et mettez à jour `APP` dans vos variables d'environnement pour y correspondre. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

   > **Projets de lab :** la classe `standard-rwo` par défaut puise dans le quota régional `SSD_TOTAL_GB`, qui est restreint sur les projets de lab. Définissez `stateful_pvc_storage_class = "rad-hdd-rwo"` (Groupe 7) au moment du déploiement pour utiliser un disque HDD à la place — il s'agit toujours d'un véritable périphérique de bloc, ce que requiert la vérification du système de fichiers de Qdrant. Il ne pourra pas être remplacé par la suite sur le disque existant.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'en est pas doté, puis construit l'image Qdrant avec Cloud Build et crée l'espace de noms ainsi que le StatefulSet, dont le PVC est créé simultanément. Il n'y a pas de base de données ni de job d'initialisation. Un premier déploiement prend environ **20 à 35 minutes** lorsque Services_GCP existe déjà.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux. Si un apply échoue avec l'erreur *"Missing Resource Identity After Update"* sur le StatefulSet, relancez **Update** sans modifier les paramètres.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,pvc,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"            # No resources found — Qdrant is private by default
   ```

   Attendez-vous à trouver un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` affichant `1/1` (Qdrant uniquement — pas de proxy), un PVC `data-$SERVICE-0` de 20 Go, un Service `ClusterIP` `$SERVICE` sans adresse externe, et aucun job.

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisé comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(required)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans la nommant des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques en minuscules, sans tirets (par ex., prod, dev, t1) — la limite est imposée par la restriction de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Atteindre Qdrant de manière privée.** En l'absence d'adresse publique, utilisez un transfert de port (le Service écoute sur
   le port 80 et transfère vers le port 6333 de Qdrant). Laissez-le tourner dans un deuxième terminal :

   ```bash
   kubectl port-forward -n "$NS" svc/"$SERVICE" 6333:80
   ```

   Ensuite, dans votre terminal de travail :

   ```bash
   export URL="http://localhost:6333"
   curl -s -o /dev/null -w "readyz %{http_code}\n" "$URL/readyz"     # 200
   curl -s -o /dev/null -w "livez  %{http_code}\n" "$URL/livez"      # 200
   curl -s "$URL/" ; echo                                              # Qdrant's title and version as JSON
   ```

   `/readyz` est la sonde de vivacité et `/livez` la sonde de disponibilité (readiness). Le tableau de bord se trouve à
   l'adresse `$URL/dashboard` dans votre navigateur. *Le service de Qdrant sur le PVC a été observé dans le
   compte rendu de test du 10-09-2026, via la Gateway qui existait alors ;
   le chemin par transfert de port est le choix par défaut actuel et ne faisait pas partie de ce compte rendu.*

2. **Créer une collection et ajouter des points** — selon le même format de test que celui exécuté dans le compte rendu de test :

   ```bash
   curl -s -X PUT "$URL/collections/lab" -H 'Content-Type: application/json' \
     -d '{"vectors":{"size":4,"distance":"Cosine"}}'; echo
   curl -s -X PUT "$URL/collections/lab/points?wait=true" -H 'Content-Type: application/json' \
     -d '{"points":[{"id":1,"vector":[0.1,0.2,0.3,0.4],"payload":{"name":"a"}},
                    {"id":2,"vector":[0.4,0.3,0.2,0.1],"payload":{"name":"b"}},
                    {"id":3,"vector":[0.2,0.2,0.2,0.2],"payload":{"name":"c"}}]}'; echo
   curl -s -X POST "$URL/collections/lab/points/search" -H 'Content-Type: application/json' \
     -d '{"vector":[0.1,0.2,0.3,0.4],"limit":3}'; echo        # note the ids and scores
   ```

3. **Prouver que la collection est sur le disque et survit à la suppression d'un pod :**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /qdrant/storage     # /dev/… ext4, about 20G
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   ```

   Redémarrez le transfert de port (il s'arrête lorsque le pod disparaît), puis répétez la recherche : les mêmes identifiants et
   les mêmes scores reviennent, et `curl -s "$URL/collections/lab"` indique `points_count` 3.
   *Mesuré sur Qdrant dans le compte rendu de test du 10-09-2026 : `/qdrant/storage` sur ext4 `/dev/nvme0n2`
   avec Qdrant en service après le passage sur le PVC ; le test de redémarrage et de comparaison a été exécuté sur
   l'agencement GCS FUSE précédent.*

4. **Lire le verdict de Qdrant sur son stockage.** Qdrant vérifie son système de fichiers de stockage à chaque démarrage :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"
   ```

   Sur le PVC, il n'y a aucun avertissement. *Dans le compte rendu de test, l'erreur "FUSE filesystems may cause data
   corruption" apparaissait à chaque démarrage avec l'ancien paramètre par défaut GCS FUSE et a disparu sur
   le PVC.*

5. **Voir ce que le socle a provisionné :**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # qdrant only
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'env | grep ^QDRANT__'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : un conteneur ; `QDRANT__STORAGE__STORAGE_PATH=/qdrant/storage` et
   `QDRANT__SERVICE__HTTP_PORT=6333` (pas de `QDRANT__SERVICE__API_KEY` — la clé est désactivée par défaut) ;
   ainsi que deux buckets, `gcs-$SERVICE-backups` et `gcs-$SERVICE-storage`. Avec le PVC activé, rien
   ne monte le bucket `storage` — il s'agit de la solution de repli que le module monterait sur `/qdrant/storage` si
   vous désactiviez le PVC, ce qu'il ne faut pas faire (Lab 7). *Code uniquement pour les valeurs de variables.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs devant obtenir l'accès au projet Google Cloud, aux alertes de surveillance et aux notifications (par ex. ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (en plus des libellés propres au module `application`, `deployment`, `tenant`, `managed-by`, `module`). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update** (Mettre à jour). Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms, le Deployment, les objets de compte de service et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois éléments ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Qdrant Vector Database - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié sur `App_GKE`, Groupe 2 ; non re-exécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une seconde adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic via votre transfert de port (`for i in $(seq 50); do curl -s "$URL/readyz" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, activer la clé API de Qdrant et prouver qu'elle est appliquée, et identifier le champ d'identité qui ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description · activer `enable_api_key` et constater qu'un appel non authentifié est refusé · voir ce que fait `application_version` sur une image personnalisée.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 permet d'afficher le tableau de bord, là où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `application_name` | `"qdrant"` | **Non** | Nom de l'application utilisé pour nommer les ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (par ex., "qdrant") |
| `application_version` | `"latest"` | Oui | Tag de version de l'image Docker Qdrant. Utilisez 'latest' pour la version stable la plus récente, ou épinglez une version spécifique pour des déploiements reproductibles. (par ex., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **Non** | Génère une clé API aléatoire et la stocke dans Secret Manager. Si activé, Qdrant démarre avec QDRANT__SERVICE__API_KEY afin que tous les appels REST et gRPC exigent la clé. Recommandé pour tout déploiement accessible en dehors du pod ou de l'espace de noms. |
| `description` | voir `variables.tf` | Oui | Brève description de l'utilité du déploiement Qdrant. Alimente la description de la charge de travail GKE et la documentation de la plateforme. (par ex., 'Qdrant Vector Database for AI applications') |
| `application_display_name` | `"Qdrant Vector Database"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (par ex., "Qdrant Vector Database") |

**Ce qui s'applique ici.** `enable_api_key` est le seul paramètre de ce groupe qui modifie le
comportement de Qdrant. Lorsqu'il est activé, la configuration de Qdrant génère une clé aléatoire de 32 caractères, la stocke
dans Secret Manager sous le nom `secret-<tenant prefix>-qdrant-api-key`, et le wrapper la transmet au
pod sous la forme `QDRANT__SERVICE__API_KEY`. Ce nom contient `__`, ce que la
synchronisation Secret Manager de GKE rejette ; le wrapper place donc la valeur dans le Secret Kubernetes **natif** du socle
`$PREFIX-explicit-secrets` plutôt que dans un secret synchronisé. Qdrant exige alors la clé, dans un
en-tête `api-key`, pour chaque appel REST. C'est également l'indicateur que les contrôles au moment du plan (plan-time guards) recherchent avant de pouvoir publier Qdrant (Lab 19).

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Qdrant"              # shows up in the dashboard title
description              = "Qdrant lab deployment"    # the foundation's application description
enable_api_key           = true                       # not update-safe: the pod is replaced
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update** (attention : `enable_api_key` n'est pas update-safe). Un secret est créé, le Secret
Kubernetes explicite reçoit la clé, le tableau de bord est renommé et `$SERVICE-0` est remplacé. Environ 5 à 8
minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Qdrant"
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name)"
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep API_KEY                                     # QDRANT__SERVICE__API_KEY  <PREFIX>-explicit-secrets

export QKEY=$(kubectl get secret "$PREFIX-explicit-secrets" -n "$NS" \
  -o jsonpath='{.data.QDRANT__SERVICE__API_KEY}' | base64 -d)
# restart the port-forward from Task 2 (the pod was replaced), then:
curl -s -o /dev/null -w "no key:   %{http_code}\n" "$URL/collections"                 # 401
curl -s -o /dev/null -w "with key: %{http_code}\n" -H "api-key: $QKEY" "$URL/collections"   # 200
curl -s -o /dev/null -w "readyz:   %{http_code}\n" "$URL/readyz"                      # still 200
```

*Le nom d'affichage et la description sont vérifiés sur `App_GKE`, Groupe 3. Le chemin de la clé API relève uniquement du code : lu à partir de
`Qdrant_GKE/main.tf` et `Qdrant_Common/main.tf` ; il n'a pas été exécuté, et le `401` ainsi que
l'appel non authentifié `/readyz` correspondent au comportement documenté de Qdrant plutôt qu'à une mesure effectuée ici. Si
`/readyz` devait exiger la clé, les sondes échoueraient et le pod ne passerait jamais à l'état Ready —
vérifiez ce point en premier en cas de problème.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version` sur une version spécifique de Qdrant (vérifiez d'abord qu'elle existe à
  l'adresse `qdrant/qdrant`). L'image est **buildée** par Cloud Build (`FROM qdrant/qdrant:<version>`),
  poussée vers Artifact Registry, et le StatefulSet est mis à jour. Qdrant met à jour son format de stockage
  au démarrage et ne prend pas en charge les retours arrière (downgrades), effectuez donc une sauvegarde instantanée (snapshot) au préalable (Lab 17). Confirmez avec
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
- **Description :** `description` ne modifie aucun nom de ressource ni aucun élément interne à Qdrant. *Code uniquement.*

#### Points de vigilance {#watch-out-for-1}

- Conservez la clé hors de l'historique du shell et des tickets ; toute personne la détenant dispose d'un accès complet en lecture/écriture à
  toutes les collections. La clé en lecture seule de Qdrant n'est pas configurée par ce module.
- Les clients d'un Qdrant déjà en cours d'exécution (votre application RAG) commencent à échouer avec l'erreur `401` dès que la clé
  est activée, jusqu'à ce que vous leur transmettiez la clé.
- `application_name` n'est pas update-safe : le modifier renomme l'espace de noms, le StatefulSet et le disque —
  ce qui crée un nouveau Qdrant vide.
- Le paramètre par défaut `application_version = "latest"` suit l'amont (upstream) ; épinglez un tag pour un déploiement
  auquel vous tenez.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Qdrant Vector Database"
description              = "<the default shown on the form>"
enable_api_key           = false     # keep it on if you will do Labs 19-21
application_version      = "latest"  # only if you pinned a tag
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** comprendre pourquoi Qdrant s'exécute avec exactement un réplica, quels champs de dimensionnement de son formulaire sont actifs, et observer l'application d'une nouvelle taille sur le pod.

**Vous allez :** lire les paramètres de réplicas et de ressources du pod en cours d'exécution · augmenter `memory_limit` et constater le remplacement du pod par la nouvelle taille · découvrir l'option VPA.
**Durée :** 20 min · **Coût :** faible (un pod plus grand pendant la durée du lab) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU/la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les demandes de ressources. (par ex., false) |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods à maintenir en permanence. Pour Qdrant, définissez-le à au moins 1 pour éviter les démarrages à froid lors du chargement de l'index. Doit être inférieur ou égal à max_instance_count. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods autorisés à s'exécuter simultanément. Pour Qdrant sans mode distribué, 1 est typique. Doit être supérieur ou égal à min_instance_count. (par ex., 1, 3) |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600). Temps maximal qu'une requête peut prendre. (par ex., 300) |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE. Qdrant n'utilise pas Cloud SQL — cela doit rester à false, sauf si vous exécutez un sidecar personnalisé aux côtés de Qdrant. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur Qdrant dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub et améliorer la fiabilité des tirages dans les environnements de production. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. (par ex., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Oui | Tag de l'image Cloud SQL Auth Proxy. Non applicable — Qdrant n'a pas de base de données Cloud SQL. |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée au conteneur Qdrant. (par ex., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Oui | Limite de mémoire allouée au conteneur Qdrant. Qdrant charge les index vectoriels en mémoire ; dimensionnez cette valeur en fonction de vos collections. (par ex., '1Gi', '4Gi') |

**Ce qui s'applique ici.** Qdrant conserve ses collections sur un disque propre à chaque pod et ce module ne configure pas le mode distribué (cluster) de Qdrant. Il doit donc s'exécuter avec **un seul** réplica : un second pod StatefulSet obtiendrait son propre disque vide, et les clients verraient des collections différentes selon le pod qui a répondu. Conservez `min_instance_count = max_instance_count = 1`. La taille du conteneur provient de **`cpu_limit`** et **`memory_limit`** : le wrapper les transmet dans la configuration de Qdrant, qui construit les ressources du conteneur à partir de celles-ci. Le champ masqué `container_resources` n'est pas transmis (sa description l'indique). Qdrant conserve ses index en mémoire. `memory_limit` est donc le paramètre à dimensionner par rapport à vos collections. Sa modification remplace le pod, ce qui rend Qdrant indisponible pendant la minute ou les deux minutes nécessaires au rechargement de ses collections. `timeout_seconds` définit le délai d'attente du backend de la passerelle, qui n'existe pas tant que vous n'avez pas publié Qdrant (Lab 19). `cloud_sql_proxy_version` et `enable_cloudsql_volume` concernent une base de données que Qdrant ne possède pas — laissez le proxy désactivé. L'image est toujours construite à partir du Dockerfile de la configuration de Qdrant ; `container_image_source` n'est pas relayé et n'a aucun effet.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
memory_limit = "2Gi"    # the pod is replaced with the new size
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le StatefulSet est modifié et son unique pod est remplacé ; Qdrant est brièvement indisponible.
~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
# CPU_LIM 1   MEM_LIM 2Gi
kubectl get hpa -n "$NS"                     # min 1, max 1
```

*Lecture à partir du code (`App_GKE/container_sizes.tf`, `Qdrant_GKE/main.tf`, `Qdrant_Common/main.tf`) ;
non exécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true`. Avec
  `min_instance_count = 1`, cela s'applique : `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` et le HPA
  est supprimé. Ses recommandations (`kubectl describe vpa -n "$NS"`) constituent un bon moyen de dimensionner
  `memory_limit` pour vos véritables collections.
- Surveillez la mémoire lors du chargement des données : `kubectl top pod "$SERVICE-0" -n "$NS"`.

#### Points de vigilance {#watch-out-for-2}

- **N'augmentez pas `max_instance_count` au-delà de 1.** Chaque pod supplémentaire obtient son propre disque et ses propres collections.
- **Dimensionnez la mémoire avant le premier déploiement.** Un Qdrant tué par manque de mémoire (OOM-killed, `reason: OOMKilled`) redémarre et
  recharge ses collections ; augmentez `memory_limit` lors d'une mise à jour, ce qui remplace le pod.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les demandes, elles sont rendues égales aux limites.

#### Rétablir {#revert-2}

```hcl
memory_limit                    = "1Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre la configuration et les secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation GKE Secret Manager, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton transformée en `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour le conteneur Qdrant sous forme de paires clé-valeur. (par ex., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associe le nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création ou la mise à jour d'un secret avant de poursuivre les opérations dépendantes. (par ex., 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service URL
  QDRANT__LOG_LEVEL = "DEBUG"             # a real Qdrant setting; "__" is fine in a PLAIN env var
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod est redémarré (rolling update). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN QDRANT__LOG_LEVEL'
# -> 5 / <the service URL> / lab-secret-value / not-really-secret / DEBUG

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

En l'absence de passerelle (Gateway) et d'adresse externe, l'URL du service résolue par la sentinelle est l'adresse interne au cluster plutôt qu'une adresse publique (*code uniquement*). Un pod qui est `1/1 Running` constitue ici une preuve en soi : un élément `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

*Vérifié sur `App_GKE`, groupe 5 ; non réexécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue toutes les **120 s** environ, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double tiret bas (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échouera.
- **Qdrant est configuré via les variables `QDRANT__SECTION__KEY`.** Définissez-les ici comme des valeurs en clair (`QDRANT__LOG_LEVEL`, comme ci-dessus). Ne remplacez **pas** `QDRANT__STORAGE__STORAGE_PATH` ou `QDRANT__SERVICE__HTTP_PORT` : le module les configure pour correspondre au montage du disque et aux sondes. *Code uniquement.*
- Un **secret** dont le nom contient `__` ne peut pas passer par `secret_environment_variables` — la synchronisation le rejette. C'est pourquoi la propre clé API du module utilise un Secret Kubernetes natif (Lab 3).
- Qdrant ne lit aucune des valeurs `LAB_*` ; elles servent uniquement à démontrer la transmission.
- `secret_rotation_period` ne fait tourner aucun secret — il planifie uniquement des notifications.
- Les valeurs mises en rotation rejoignent le Secret Kubernetes en ~2 minutes mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** comprendre pourquoi Qdrant reste sur un Service `ClusterIP`, l'exposer sur un équilibreur de charge **interne** pour les appelants situés en dehors du cluster (comme Cloud Run) et isoler l'espace de noms (namespace) avec une NetworkPolicy.

**Vous allez :** appeler Qdrant depuis un autre pod par son nom DNS de cluster · basculer vers un équilibreur de charge L4 interne et lire son adresse privée · observer le plan refuser un équilibreur de charge public sans clé · activer la segmentation réseau.
**Durée :** 30 min · **Coût :** un équilibreur de charge interne (règle de transmission) tant qu'il existe · **Prérequis / configuration externe :** le service mesh nécessite Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Nécessite que Cloud Service Mesh ou Anthos Service Mesh soit installé sur le cluster. |
| `service_type` | `"ClusterIP"` | **Non** | Type de Service Kubernetes. Conservez 'ClusterIP' (par défaut) -- Qdrant est une base de données vectorielle consommée par d'autres charges de travail du cluster, et non une application accessible depuis un navigateur ; elle n'est donc délibérément pas exposée à l'extérieur. N'utilisez 'LoadBalancer' que si vous avez explicitement besoin d'un accès API externe. |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. Utilisez 'StatefulSet' (recommandé pour Qdrant) pour une identité de pod stable et des redémarrages ordonnés, ou 'Deployment' pour un fonctionnement sans état avec un stockage adossé à GCS. (par ex. 'Deployment' ou 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Oui | Secondes que Kubernetes attend après SIGTERM avant une fermeture forcée. Augmentez cette valeur pour permettre à Qdrant de vider (flush) les écritures en cours. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation. (par ex. false) |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE sur lequel déployer. Laissez vide pour une découverte automatique. (par ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour le déploiement. Laissez vide pour une génération automatique à partir de application_name et tenant_id. (par ex. 'qdrant-prod'). Un site installé conserve son espace de noms : une modification qui le change est refusée, car cela supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. (par ex. 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend la fin du déploiement progressif Kubernetes. (par ex. 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster GKE cible. (par ex. 'primary') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; la plateforme trouve le cluster par elle-même. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Surcharge pour le CIDR du sous-réseau primaire VPC intégré. |
| `prereq_gke_pod_cidr_override` | `""` | **Non** | Surcharge pour le CIDR de la plage secondaire des pods GKE intégrés. |
| `prereq_gke_service_cidr_override` | `""` | **Non** | Surcharge pour le CIDR de la plage secondaire des services GKE intégrés. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de démarrer le nouveau). Laissez à null pour une déduction automatique : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui s'applique ici.** Qdrant est un composant dorsal (back end) : votre application RAG ou de recherche l'appelle, les utilisateurs le font
rarement. La valeur par défaut `service_type = "ClusterIP"` le rend accessible uniquement à l'intérieur du cluster, à l'adresse
`http://$SERVICE.$NS.svc.cluster.local` (port 80, redirigé vers 6333). Un appelant Cloud Run ne peut pas
résoudre ce nom ; par conséquent, la route documentée consiste à utiliser un équilibreur de charge L4 **interne** : `service_type
= "LoadBalancer"` avec l'annotation `networking.gke.io/load-balancer-type = "Internal"`, qui
obtient une adresse VPC privée accessible via Direct VPC Egress et jamais depuis Internet. Une
vérification au moment du plan dans `Qdrant_GKE/validation.tf` refuse un `LoadBalancer` **sans** cette annotation
(ou toute `LoadBalancer` sous Cloud Deploy) sauf si `enable_api_key = true`. Le module définit
par défaut `termination_grace_period_seconds` à 60 afin que Qdrant puisse vider son journal d'écriture préalable (write-ahead log) lors de l'arrêt.
`deployment_strategy` s'applique uniquement aux Deployments ; Qdrant est un StatefulSet (sa description indique toujours
qu'il n'est pas référencé, mais depuis novembre 2026 le wrapper le transmet).

#### Étape 1 — Configurer {#step-1--configure-4}

Accédez d'abord à Qdrant de la même manière qu'un client interne au cluster :

```bash
kubectl run qd-client -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s "http://$SERVICE.$NS.svc.cluster.local/collections"
```

Exposez-le ensuite de manière privée sur le VPC et isolez l'espace de noms :

```hcl
service_type        = "LoadBalancer"
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }
enable_network_segmentation = true    # default-deny with explicit allow rules
```

Conservez `reserve_static_ip = false` (Groupe 19) : l'adresse réservée est externe et ne peut pas servir de support à un
équilibreur de charge interne.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour** (attention : `service_type` et `enable_network_segmentation` ne peuvent pas être modifiés sans recréer). Le
Service est transformé en équilibreur de charge interne et une NetworkPolicy est créée. `service_annotations`
s'applique lors de la création du Service ; si le Service n'affiche aucune adresse interne après l'apply,
l'annotation n'a pas atteint l'objet existant (voir la section Attention). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS"                     # TYPE LoadBalancer, EXTERNAL-IP 10.x.x.x (private)
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}' | tr ',' '\n' | grep load-balancer-type
gcloud compute forwarding-rules list --project="$PROJECT" --filter="loadBalancingScheme=INTERNAL" \
  --format="table(name,IPAddress,loadBalancingScheme)"
kubectl get networkpolicy -n "$NS"                      # <PREFIX>-namespace-isolation
```

*La route de l'équilibreur de charge interne est une convention de catalogue pour les producteurs GKE desservant des consommateurs
Cloud Run ; elle n'a pas été exécutée sur Qdrant. La protection au moment du plan est uniquement du code (`Qdrant_GKE/validation.tf`). La
NetworkPolicy est vérifiée sur `App_GKE` (Groupe 6).*

#### Explorer plus en détail {#explore-further-4}

- **Prouver le mécanisme de protection :** supprimez l'annotation (`service_annotations = {}`) avec `enable_api_key =
  false`. Le plan échoue : *"A LoadBalancer Service without the networking.gke.io/load-balancer-type =
  Internal annotation … puts Qdrant on the internet unauthenticated."* *Code uniquement.*
- La segmentation étant activée, répétez l'appel `qd-client` depuis un pod situé dans un **autre** espace de noms
  (`-n default`) : la requête expire (timeout). À l'intérieur de `$NS`, cela fonctionne toujours.

#### Attention {#watch-out-for-4}

- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un Service GKE (le
  socle ignore les modifications ultérieures). Si l'annotation interne n'apparaît pas sur le Service en direct,
  supprimez le Service (`kubectl delete svc "$SERVICE" -n "$NS"`) et exécutez à nouveau **Update**
  pour qu'il soit recréé avec l'annotation.
- Un appelant Cloud Run doit se trouver sur le **même VPC** avec Direct VPC Egress.
- `gke_cluster_name` et `namespace_name` relocalisent l'application : un nouvel espace de noms implique un nouveau StatefulSet
  et un **disque neuf et vide**. Ne les fixez qu'aux valeurs que vous voyez aujourd'hui.
- `configure_service_mesh = true` dans un projet géré par RAD échoue avec
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
service_type                = "ClusterIP"
service_annotations         = {}
enable_network_segmentation = false
```

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** prouver que les collections de Qdrant survivent à la suppression d'un pod grâce au disque de blocs propre au pod, et comprendre pourquoi ce disque — et non un compartiment (bucket) ou NFS — est le seul stockage que Qdrant accepte sans réserve.

**Vous allez :** lire le disque, la classe et le fsGroup du StatefulSet en direct · répéter le test de redémarrage et de recherche · lire la vérification du système de fichiers de Qdrant · ajuster les politiques de gestion et de mise à jour des pods.
**Durée :** 20 min · **Coût :** le disque SSD de 20 GiGo du socle de base (déjà présent) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Exécute Qdrant sous forme de StatefulSet avec un PVC de blocs par pod situé à stateful_pvc_mount_path. Par défaut à TRUE : Qdrant est une BASE DE DONNÉES et sa propre vérification du système de fichiers au démarrage REJETTE le stockage basé sur FUSE — 'Filesystem check failed for storage path /qdrant/storage. Details: FUSE filesystems may cause data corruption due to caching issues' (observé à chaque démarrage lorsqu'il est adossé à GCS FUSE). Un PVC de blocs offre de véritables sémantiques POSIX et un verrouillage réel, ce que gcsfuse ne fait pas ; cela correspond à la gestion par le catalogue de tous les autres stockages de données intégrés (Wallos, Grocy, RocketChat). Définir cette valeur à true définit automatiquement enable_gcs_storage_volume = false, afin que les deux ne soient jamais montés en double. Ne définissez false que pour accepter le risque de corruption signalé par le éditeur en échange d'un stockage basé sur un bucket. |
| `stateful_pvc_size` | `"20Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Dimensionnez le PVC pour contenir toutes les collections Qdrant ainsi que la marge nécessaire. (par ex. '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/qdrant/storage"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur Qdrant où le PVC par pod est monté. (par ex. '/qdrant/storage') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. 'standard-rwo' (Balanced PD) est la valeur par défaut pour GKE Autopilot. Utilisez 'premium-rwo' pour des IOPS plus élevées. (par ex. 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un service sans tête (headless service) pour le StatefulSet afin de permettre des identités réseau stables. (par ex. true) |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés et supprimés. 'OrderedReady' est requis pour des redémarrages sécurisés de Qdrant. (par ex. 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour des mises à jour sans interruption. (par ex. 'RollingUpdate' ou 'OnDelete') |
| `stateful_fs_group` | `3000` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Qdrant s'exécute en tant qu'UID 1000/GID 2000 ; le fsGroup 3000 (valeur par défaut du graphique Helm Qdrant) garantit que le PVC est accessible en écriture par le groupe. Définissez à 0 pour laisser fsGroup non défini. (par ex. 3000) |

**Ce qui s'applique ici.** Qdrant démarre en tant que StatefulSet : `stateful_pvc_enabled` prend par défaut la valeur `true`
et le disque est monté sur **`/qdrant/storage`**, qui correspond à l'emplacement vers lequel pointe `QDRANT__STORAGE__STORAGE_PATH`
. La classe est configurée par défaut sur `standard-rwo` (Balanced PD, SSD). **Qdrant vérifie son propre système de fichiers de stockage au démarrage** : sur GCS FUSE, il journalise *"Filesystem check failed for storage path
/qdrant/storage. Details: FUSE filesystems may cause data corruption due to caching issues"*, et
sur NFS *"Details: NFS may cause data corruption due to inconsistent file locking"*. Il enregistre ces messages
au niveau ERROR et démarre malgré tout, de sorte qu'un déploiement sur le mauvais stockage semble sain. Les deux messages ont
été observés en direct dans le rapport de test du 10-09-2026, et sur ce disque de blocs, aucun d'eux n'apparaît. Le `fsGroup` du pod
prend par défaut la valeur `3000` ; l'image en amont s'exécute en tant que root, elle n'en a donc pas besoin. La
description de `stateful_fs_group` prétend que Qdrant s'exécute en tant qu'UID 1000/GID 2000 à partir d'un "graphique Helm Qdrant"
— le rapport a révélé que l'image s'exécutait en tant que `0:0`.

#### Étape 1 — Configurer {#step-1--configure-5}

Le test de persistance ne nécessite aucune modification. Pour tester les paramètres qui peuvent être modifiés en toute sécurité sur un
StatefulSet en cours d'exécution :

```hcl
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Mise à jour**. Le StatefulSet est mis à jour sur place. ~5 minutes. Une mise à jour de StatefulSet
échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur) ; la modification a généralement
été appliquée — exécutez à nouveau **Update** sans modification.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                 # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 20Gi
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.storageClassName}{"\n"}'   # standard-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /qdrant/storage; id; ls /qdrant/storage'
# /dev/… ext4 ~20G; uid=0(root); collections/ among the entries
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"
```

Répétez ensuite la tâche 2, étape 3 (recherche, suppression du pod, nouvelle recherche) et comparez les identifiants et les scores.

*Mesuré sur Qdrant dans le rapport de test du 10-09-2026 :
`/qdrant/storage` sur `/dev/nvme0n2` ext4 sur un PVC Bound de 20 GiGo, l'image s'exécutant en tant que `0:0`, et aucune
erreur de vérification du système de fichiers sur le PVC. L'opération d'écriture, de redémarrage et de lecture du StatefulSet est elle-même vérifiée sur
`Odoo_GKE`, Groupe 7.*

#### Explorer plus en détail {#explore-further-5}

- Examinez la structure : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -R /qdrant/storage/collections | head -40`
  — un répertoire par collection, avec des segments et un journal d'écriture préalable (write-ahead log).

#### Attention {#watch-out-for-5}

- **Ne désactivez jamais le PVC.** Avec `stateful_pvc_enabled = false`, le module monte le
  compartiment `storage` sur `/qdrant/storage` via GCS FUSE, Qdrant journalise l'erreur FUSE à chaque démarrage, et cette
  modification démarre Qdrant sur un **compartiment vide** — vos collections restent sur l'ancien disque.
- **Ne modifiez jamais `stateful_pvc_mount_path`.** Ailleurs que sur `/qdrant/storage`, le disque se monte,
  rien n'y est écrit, et les collections résident sur la couche conteneur pour disparaître au redémarrage.
- `stateful_pvc_storage_class` et `stateful_pvc_size` n'affectent que les **nouveaux** PVC. Sur un projet de lab
  disposant de peu de `SSD_TOTAL_GB`, choisissez `rad-hdd-rwo` (HDD) avant le premier déploiement (Tâche 1).
- La suppression du déploiement ne supprime pas le PVC ; voir la Tâche 6.

#### Rétablir {#revert-5}

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner le total du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, avec une dimension suffisante pour que les déploiements normaux passent toujours.

**Vous allez :** créer une ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur de mémoire en entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` indique le pod Qdrant unique (il n'y a pas de sidecar proxy) bien en dessous de `Hard`.

*Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant que quoi que ce soit ne change.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surtension (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre pourquoi un Qdrant à réplica unique n'a pas de PodDisruptionBudget, et ce que cela implique lors des mises à niveau de nœuds.

**Vous allez :** confirmer qu'aucun PDB n'existe à un réplica, quels que soient les paramètres du PDB · planifier la courte interruption causée par le drainage d'un nœud.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods disponibles lors de perturbations volontaires. (par ex. '1') |
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget Kubernetes pour limiter l'indisponibilité des pods lors de perturbations volontaires. |

**Ce qui s'applique ici.** `enable_pod_disruption_budget` a pour valeur par défaut `true`, mais le module crée
le PDB uniquement lorsque `max_instance_count` est supérieur à 1 — un PDB exigeant un pod disponible sur un
bloquerait chaque drainage de nœud et chaque mise à niveau GKE. Qdrant doit tourner avec un réplica (Lab 4), il n'a donc pas
de PDB, et le drainage d'un nœud ou une mise à niveau Autopilot le redémarre avec une courte interruption pendant qu'il recharge ses
collections. C'est le bon compromis pour une base de données vectorielle à nœud unique ; les clients doivent effectuer de nouvelles tentatives.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
pdb_min_available = "2"      # more than max_instance_count = 1
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le plan l'accepte : la vérification du socle indiquant que `pdb_min_available` est inférieur à
`max_instance_count` est ignorée lorsque `max_instance_count` vaut 1, car aucun PDB n'est créé du tout.
Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                       # No resources found
kubectl get sts "$SERVICE" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*Code uniquement : lecture à partir de `App_GKE/pdb.tf` et `App_GKE/validation.tf` ; le PDB lui-même est vérifié sur `App_GKE` (Groupe 9) avec deux réplicas.*

#### Points de vigilance {#watch-out-for-7}

- N'augmentez pas le nombre de réplicas pour obtenir un PDB : deux pods Qdrant signifient deux ensembles de collections distincts.
- Planifiez la maintenance perturbatrice (mises à niveau, montées de version) pendant une période calme ; l'interruption correspond au
  temps de redémarrage du pod plus le temps mis par Qdrant pour charger ses collections, qui augmente avec leur taille.

#### Rétablir {#revert-7}

```hcl
pdb_min_available = "1"
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** lire les sondes de Qdrant sur le pod, les ajuster, ajouter une alerte personnalisée — et comprendre pourquoi un test de disponibilité (uptime check) nécessite d'abord un point de terminaison public.

**Vous allez :** tester `/readyz` et `/livez` au niveau du pod · lire les sondes du StatefulSet · allonger le budget de démarrage · ajouter une politique d'alerte.
**Durée :** 25 min · **Coût :** nul à faible · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration pour la sonde de vivacité Kubernetes. Utilise /livez (point de terminaison de vivacité dédié de Qdrant). Exemple : &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration pour la sonde de démarrage Kubernetes. Qdrant expose /readyz. Exemple : &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (uptime check). Surveille la disponibilité du service. Exemple : &#123; enabled = true, path = "/readyz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | voir `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Qdrant expose /readyz une fois totalement prêt à servir les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Utilise /livez (point de terminaison de vivacité dédié de Qdrant). Ne remplacez pas par /readyz — Qdrant se signale comme non prêt lors du chargement de grandes collections, ce qui provoquerait des redémarrages de pods superflus. Exemple : &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Ce qui s'applique ici.** Sur Qdrant, **`startup_probe` et `liveness_probe` sont les paramètres actifs** :
le wrapper les transmet dans la configuration de Qdrant, que le socle lit pour la sonde de
démarrage et pour les sondes de vivacité et de disponibilité (readiness), et les reflète dans la vérification de santé de la Gateway lorsqu'il y en a une. `startup_probe_config` et `health_check_config` sont également transmis, mais le
socle les ignore lorsque l'application fournit ses propres sondes. La sonde de démarrage appelle
**`/readyz`** (Qdrant répond 200 une fois ses collections chargées) et la vivacité appelle **`/livez`**.
Une collection volumineuse prend plus de temps à charger, le budget de démarrage est donc le paramètre à ajuster au fur et à mesure que vos données augmentent. Le test de disponibilité (`uptime_check_config`, chemin `/readyz`) est créé uniquement lorsque le
point de terminaison est accessible publiquement — avec le service par défaut `ClusterIP`, il n'y a rien à vérifier
depuis l'extérieur, il est donc ignoré.

#### Étape 1 — Configurer {#step-1--configure-8}

Mesurez d'abord les deux chemins de la manière dont kubelet et un équilibreur de charge les voient (aucune redirection suivie) :

```bash
POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}')
kubectl run probe-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  sh -c "curl -s -o /dev/null -w 'readyz %{http_code}\n' http://$POD_IP:6333/readyz; curl -s -o /dev/null -w 'livez %{http_code}\n' http://$POD_IP:6333/livez"
```

Allongez ensuite le budget de démarrage et ajoutez une alerte :

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

L'objet n'a pas de champs optionnels, chacun doit donc être spécifié ; seul `failure_threshold` diffère
de la valeur par défaut.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod change (`$SERVICE-0` est remplacé) et une politique d'alerte est créée.
~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'
# 30 /readyz /livez
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" --format="value(displayName)"   # empty while private
```

*Le bon fonctionnement de `/readyz` et `/livez` sur Qdrant est attesté par le pod Ready du rapport de test (2026-09-10). Le câblage des sondes, la politique d'alerte et le filtrage du test de disponibilité sont vérifiés sur `App_GKE`
(Groupe 10) ; non réexécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-7}

- La mémoire est la ressource que Qdrant épuise en premier ; l'alerte `lab-memory-limit` est celle qui s'avère
  utile dans ce cas. Chargez quelques milliers de points et observez `kubectl top pod`.
- Une fois Qdrant publié (Lab 19), configurez `uptime_check_config = { enabled = true, path = "/readyz" }`
  et le test est créé par rapport à l'hôte `nip.io`.

#### Points de vigilance {#watch-out-for-8}

- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.
- `/readyz` prouve que Qdrant a chargé, et non qu'une collection particulière est saine ; vérifiez
  `GET /collections/<name>` pour `status: green`.

#### Rétablir {#revert-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
alert_policies = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe (sibling) que l'application rejoint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init (Qdrant n'a pas de job init par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation. Qdrant ne requiert aucune initialisation par défaut ; ne fournissez des jobs que pour le chargement de données personnalisées ou les tâches de migration. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION du job, et non sa FIN (COMPLETION). execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de réessai bornée. Sur Cloud Run, cela ne s'applique pas — les jobs init s'y terminent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Oui | Liste de CronJobs à déployer aux côtés de Qdrant (par exemple, pour les instantanés de collections ou les tâches de maintenance). |
| `additional_services` | `[]` | **Non** | Liste de services Kubernetes supplémentaires à déployer aux côtés de Qdrant (par exemple, sidecars, services d'assistance). La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). Le apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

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
kubectl run nginx-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s "http://$SERVICE-nginx:80" | head -c 60; echo
# <!DOCTYPE html>...      (from a debug pod: the Qdrant image's client tooling was not checked)
```

*Vérifié sur `App_GKE`, Groupe 11 ; non réexécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et réexécutez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` force Terraform à attendre la **fin (completion)**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → chaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Qdrant n'inclut aucun job init (il crée son stockage au démarrage), votre liste se résume donc à cela ; rien d'autre n'est à spécifier.
- Un job ne peut pas partager le disque `/qdrant/storage` de Qdrant : un disque `ReadWriteOnce` déjà monté par le pod en cours d'exécution ne peut pas l'être également par un pod de job. Un job qui initialise des collections doit appeler l'API REST à `http://$SERVICE.$NS.svc.cluster.local` (avec l'en-tête `api-key` si la clé du Lab 3 est activée), avec une boucle de réessai — sur GKE, le job peut démarrer avant que Qdrant ne soit Ready.
- Les jobs ne sont recréés que lorsque leur définition ou le script monté change ; un apply sans changement laisse les jobs terminés tranquilles.
- Les pods connexes (siblings) comptent dans un ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, voir ce que cela fait et ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub et du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (PAT) (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Activer le déclencheur Cloud Build automatisé pour la CI/CD (par exemple, false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Activer Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter chaque image. Les images ne sont refusées que lorsque le cluster les vérifie et que la politique du projet exige des attestations. Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Qdrant.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un token, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière (rollbacks) compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** monter le partage NFS dans Qdrant aux côtés de son stockage, et comprendre pourquoi les propres données de Qdrant doivent rester sur le disque de blocs.

**Vous allez :** activer le NFS au niveau par défaut de `/mnt/nfs` · écrire, redémarrer et lire à travers celui-ci · constater pourquoi Qdrant rejette le NFS pour `/qdrant/storage`.
**Durée :** 20 min · **Coût :** nul si le serveur NFS partagé existe déjà ; sinon, la plateforme le provisionne · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE en tant que volume persistant partagé. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (par ex., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (par ex., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** `enable_nfs` est désactivé par défaut et Qdrant n'en a pas besoin. La vérification du système de fichiers au démarrage de Qdrant mentionne explicitement le NFS — *"NFS may cause data corruption due to inconsistent file locking"*, observé en direct dans le compte rendu de test du 2026-09-10 —, le NFS n'est donc **pas** un emplacement de remplacement pour les collections. Un partage situé à `/mnt/nfs` est uniquement utile comme emplacement de dépôt pour des fichiers tels que des instantanés exportés. Qdrant n'utilise pas Redis, donc rien d'autre ne dépend du NFS ici. La description de `enable_nfs` mentionne "Cloud Filestore" ; le partage est en réalité la machine virtuelle (VM) serveur NFS de la plateforme.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # never /qdrant/storage: the PVC owns that path
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour**. Le modèle de pod reçoit le volume NFS et `$SERVICE-0` est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /qdrant/storage and /mnt/nfs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs      # an NFS filesystem
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"   # none: /qdrant/storage is still the disk
```

*Le montage NFS et ses opérations d'écriture, redémarrage et lecture sont vérifiés sur `App_GKE`
(Groupe 13) ; non réexécutés sur Qdrant. Le message de rejet
du NFS par Qdrant est extrait du compte rendu de test du 2026-09-10.*

#### Pour aller plus loin {#explore-further-10}

- Définissez `nfs_mount_path = "/qdrant/storage"` : le plan échoue — le PVC et le partage NFS ne peuvent pas tous deux monter ce chemin.

#### Points de vigilance {#watch-out-for-11}

- Ne déplacez **pas** les données de Qdrant vers le NFS en désactivant le PVC et en pointant le NFS vers
  `/qdrant/storage` : Qdrant avertit d'un risque de corruption à chaque démarrage et commence avec un partage vide.
- `nfs_instance_name` épingle une VM NFS spécifique au lieu de découvrir automatiquement celle de Services_GCP ;
  `nfs_volume_name` et `nfs_instance_base_name` ne font que renommer des éléments.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

Le fichier marqueur reste sur le partage ; il est supprimé lors de la suppression du déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Buckets Cloud Storage à créer en plus du bucket de stockage Qdrant. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. Le bucket de stockage Qdrant est ajouté automatiquement ; utilisez ceci pour des volumes supplémentaires. |
| `manage_storage_kms_iam` | `false` | **Non** | Lorsque défini sur vrai, crée un trousseau de clés (keyring) KMS CMEK et une clé de chiffrement de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Lorsque défini sur vrai, active le chiffrement CMEK des images de conteneur dans Artifact Registry. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur récentes à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 7) |
| `delete_untagged_images` | `true` | Oui | Supprimer automatiquement les images de conteneur sans étiquette d'Artifact Registry. (par ex., true)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex., 30)  REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en direct : définir 7 jours a laissé la politique du référentiel à 30 jours (valeur de Services_GCP). |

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
  # mount_options REPLACES the defaults, so restate them. Qdrant runs as root,
  # so no uid/gid options are needed here.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne peuvent pas être mis à jour en toute sécurité). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

*Vérifié sur `App_GKE`, Groupe 14 ; non réexécuté sur Qdrant.*

#### Pour aller plus loin {#explore-further-11}

- Un bucket est un endroit tout à fait indiqué pour **copier** des instantanés Qdrant (Lab 17), et rien de plus.
- **Ne montez jamais un bucket sur `/qdrant/storage`.** Qdrant lui-même rejette GCS FUSE pour ses données — le compte rendu de test a capturé l'erreur *"FUSE filesystems may cause data corruption due to caching issues"* à chaque démarrage lorsque c'était la valeur par défaut. Une vérification au moment de la planification refuse également un second volume sur un chemin possédé par le PVC.
- Le propre bucket `storage` du module (`gcs-$SERVICE-storage`) est celui qu'il monterait sur `/qdrant/storage` si le PVC était désactivé ; laissez-le inutilisé.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` ne peut **pas** être mis à jour en toute sécurité et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Le chemin de montage GCS ne doit pas être identique au chemin de montage du PVC (vérification au moment de la planification).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** constater que le module n'injecte jamais de Redis pour Qdrant, ce qui rend sans effet l'unique champ Redis de son formulaire.

**Vous allez :** confirmer l'absence de variables `REDIS_*` dans le pod · comprendre pourquoi `redis_auth` est inerte ici.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Oui | Mot de passe d'authentification Redis. Non applicable à Qdrant. Transmis au module socle par souci de compatibilité. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Qdrant n'utilise pas Redis. Le wrapper transmet `enable_redis = false` au
socle de manière inconditionnelle, et les autres champs Redis sont masqués. Par conséquent, le seul champ présent sur le formulaire,
`redis_auth`, n'a rien à authentifier : le configurer ne change absolument rien.

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier.

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

*Code uniquement : lecture depuis `Qdrant_GKE/main.tf`. L'injection de Redis en elle-même est vérifiée sur `App_GKE`
(Groupe 15).*

#### Points de vigilance {#watch-out-for-13}

- Une valeur saisie dans `redis_auth` est enregistrée dans les paramètres du déploiement, mais n'atteint jamais aucune ressource.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Qdrant et identifier quels champs de ce groupe sont sans effet.

**Vous allez :** confirmer l'absence de base de données, d'utilisateur ou de proxy Cloud SQL · comprendre pourquoi chaque champ de ce groupe est inerte avec Qdrant · constater que les protections du socle ne vous protègent pas ici.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non référencé — Qdrant ne possède pas de base de données SQL. Transmis au socle par souci de compatibilité. (ex. : 32) AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, ce qui exclut tout retour arrière. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job de création de base de données soit relancé manuellement (il est idempotent). Ce comportement est DIFFÉRENT de enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer les plugins MySQL. Non référencé — Qdrant ne possède pas de base de données SQL. (ex. : false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. Non référencé — Qdrant ne possède pas de base de données SQL. |
| `enable_auto_password_rotation` | `false` | Oui | Activer la rotation automatisée du mot de passe de la base de données. Non applicable — Qdrant ne possède pas de base de données SQL. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après un événement de rotation du mot de passe de la base de données. Non applicable — Qdrant ne possède pas de base de données SQL. |
| `db_password_env_var_name` | `""` | Oui | Variable d'environnement supplémentaire pour exposer le mot de passe de la base de données. Non applicable — Qdrant ne possède pas de base de données SQL. |
| `db_name` | `"qdrantdb"` | Oui | Non référencé — Qdrant ne possède pas de base de données SQL. Transmis au module socle par souci de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"qdrantuser"` | Oui | Non référencé — Qdrant ne possède pas de base de données SQL. Transmis au module socle par souci de compatibilité. Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Qdrant est lui-même la base de données : ses collections résident sur `/qdrant/storage`,
et la configuration de Qdrant fixe le type de base de données du socle à `NONE`. Le socle ne crée par conséquent aucune
base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy ni aucun job de base de données. Chaque champ
de ce groupe — `db_name` (`qdrantdb`), `db_user` (`qdrantuser`), `database_password_length`,
la paire de plugins MySQL, la rotation et les alias `db_*_env_var_name` — n'a aucune cible sur laquelle agir. Le
wrapper transmet bien `db_name` et `db_user` au socle, mais uniquement en tant que noms pour une base de données
qui n'est jamais créée.

#### Étape 1 — Configurer {#step-1--configure-14}

Rien à modifier. N'activez **surtout pas** `enable_auto_password_rotation` (ou, dans le Groupe 4,
`enable_cloudsql_volume`) dans le but de provoquer une erreur de plan : sur les autres modules « sans base de données », le socle
les refuse au moment du plan, mais avec Qdrant ces vérifications ne se déclenchent pas.

#### Étape 2 — Appliquer {#step-2--apply-14}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # qdrant only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                        # no db-* jobs
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -i "$PREFIX" | grep -c db-password   # 0
```

*Le parcours « sans base de données » est vérifié sur Homepage_GKE (exécution représentative du 2026-11-18).* *Code uniquement : `Qdrant_GKE` ne transmet pas `database_type` au socle, si bien que les vérifications « différent de NONE » du socle au moment du plan comparent par rapport à sa propre valeur par défaut et ne se déclenchent pas ici.*

#### Points de vigilance {#watch-out-for-14}

- Les paramètres sont acceptés et stockés, mais n'ont aucun effet. Ignorez ce groupe avec Qdrant.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** découvrir comment le socle sauvegarde le disque de Qdrant sans base de données, et protéger à la place les collections avec des snapshots Qdrant ainsi qu'un instantané de disque.

**Vous allez :** trouver le CronJob `files-export` · définir la durée de rétention de ses archives · réaliser un snapshot de collection
Qdrant · effectuer un instantané du disque. **Durée :** 15 min · **Coût :** un instantané de disque (quelques centimes par
Go-mois) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées (ex. : '0 2 * * *' pour une exécution quotidienne à 2 h du matin). Laissez vide pour désactiver. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Activer l'importation automatique d'une sauvegarde lors du déploiement. (ex. : false) |
| `backup_source` | `"gcs"` | Oui | Conserver sur `gcs` : sur GKE, l'importation lit exclusivement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"tar"` | Oui | Format du fichier de sauvegarde. (ex. : 'tar') |
| `backup_file` | `"backup.tar"` | Oui | Nom du fichier de sauvegarde à restaurer, situé dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un simple nom de fichier, et non une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true. (ex. : 'backup.sql', '2024-01-15-dump.sql.gz') |

**Ce qui s'applique ici.** Qdrant ne dispose d'aucune base de données Cloud SQL, le socle ne crée donc pas le CronJob `db-export`.
À la place, il crée le CronJob `$SERVICE-files-export`, sur `backup_schedule`. Chaque exécution
prend un instantané du disque sous-jacent `/qdrant/storage` (`data-$SERVICE-0`) pendant que Qdrant tourne, crée un
disque temporaire à partir de celui-ci et lance le job `$SERVICE-files-archive` qui lit ce disque en lecture seule ;
le job, le disque temporaire et l'instantané sont ensuite supprimés. Le résultat est
`backups/backup-<time>.tar.gz` dans `gcs-$SERVICE-backups` : chaque fichier du disque tel qu'il était à cet
instant (`nfs_files/`) et, pour chaque base de données SQLite, une copie qui a été ouverte et vérifiée
(`sqlite_copies/`). Les fichiers de collection de Qdrant ne sont pas au format SQLite : ils se trouvent dans l'archive tels que
l'instantané les a capturés (cohérence en cas de plantage). Les buckets du site sont copiés dans ce même bucket
(`files/storage/`).

`backup_retention_days` est appliqué par ce job, et non par une règle de cycle de vie du bucket : lorsqu'une nouvelle archive
est terminée, il supprime dans `backups/` les archives antérieures à ce nombre de jours tout en conservant toujours les
trois plus récentes. La copie des buckets dans `files/` n'est jamais purgée.

`enable_backup_import = true` permet de restaurer une telle archive dans un **nouveau** site : déployez le nouveau site avec
`deploy_application = false`, copiez l'archive (ainsi que le dossier `files/`) dans son bucket de sauvegardes,
puis effectuez une mise à jour avec `deploy_application = true`, `enable_backup_import = true` et `backup_file =
"backups/backup-<time>.tar.gz"`. Le pod exécute alors une première étape `files-import` avant
le démarrage de Qdrant, n'écrase jamais de fichiers par décompression et effectue son travail une seule fois. Ne l'activez pas pour un site
déjà en cours d'utilisation : l'étape s'arrête avec une erreur sur un disque contenant déjà des fichiers, et le pod ne démarre pas.
Elle lit exclusivement le bucket de sauvegardes (`backup_source = "gcs"`) ; `backup_format` n'est pas lu par celle-ci,
et `backup_uri` est déclaré sur le formulaire de ce module mais n'est jamais transmis au socle.

*Extrait du code du socle (le [guide App_GKE](../modules/App_GKE.md), Groupe 17, le décrit) ; non exécuté sur Qdrant.*

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour (Update)**. Seul le paramètre de rétention du job de sauvegarde change ; la charge de travail n'est pas touchée. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protection de Qdrant.** La sauvegarde planifiée ci-dessus place déjà ce disque dans le bucket de
sauvegardes ; ce qui suit constitue une seconde copie au moment de votre choix. Qdrant possède sa propre API
de snapshot. Via votre redirection de port (ajoutez `-H "api-key: $QKEY"` si la clé du Lab 3 est active) :

```bash
curl -s -X POST "$URL/collections/lab/snapshots"; echo            # returns the snapshot name
curl -s "$URL/collections/lab/snapshots"; echo                    # lists it
```

Le snapshot est écrit sous `/qdrant/snapshots` *à l'intérieur du conteneur*, ce qui ne se trouve **pas** sur
le disque — il disparaît avec le pod. Téléchargez-le (`GET /collections/lab/snapshots/<name>`) et copiez-le
vers `gs://gcs-$SERVICE-backups`, ou réalisez un instantané de l'ensemble du disque :

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "qdrant-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~qdrant-lab"
```

Un instantané de disque d'un Qdrant en cours d'exécution est cohérent en cas de plantage (crash-consistent) ; Qdrant récupère à partir de son journal des transactions (write-ahead log).
Pour obtenir une copie propre, arrêtez-le d'abord (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), effectuez l'instantané,
puis redimensionnez à 1 réplica. *Code uniquement : l'API de snapshot et son chemin par défaut `/qdrant/snapshots` relèvent
du comportement documenté de Qdrant ; le module ne définit aucun chemin de snapshot, et rien de tout cela n'a été exécuté.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement, et les archives planifiées avec lui : copiez d'abord
  celles que vous souhaitez conserver vers un autre emplacement.
- Les instantanés de disque ne sont **pas** supprimés avec le déploiement — supprimez-les vous-même (Tâche 6).
- Un `kubectl scale` manuel est annulé par la **Mise à jour (Update)** suivante, qui restaure un réplica.

#### Rétablir {#revert-13}

```hcl
backup_retention_days = 7
```

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Qdrant.

**Vous allez :** apprendre pourquoi chaque champ de ce groupe est inerte sur Qdrant.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Non applicable à Qdrant (pas de base de données SQL). (par ex., false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés. Non applicable à Qdrant. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Non applicable à Qdrant. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. Non applicable à Qdrant. (par ex., false) |

**Ce qui s'applique ici.** Le job SQL personnalisé exécute `.sql` fichiers sur la base de données Cloud SQL de l'application.
Qdrant n'en a pas — c'est un magasin de vecteurs, pas une base de données SQL — donc le socle ne crée aucun job,
quels que soient ces champs. *Code uniquement : `Qdrant_GKE` ne transmet pas `database_type` au
socle, de sorte que les vérifications « différent de NONE » du socle lors du plan se comparent à sa propre valeur par défaut et ne
se déclenchent pas ici.*

#### Étape 1 — Configurer {#step-1--configure-16}

Rien à modifier. Pour modifier les données de Qdrant, utilisez son API REST ou la console du tableau de bord sur
`$URL/dashboard`.

#### Étape 2 — Appliquer {#step-2--apply-16}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Points de vigilance {#watch-out-for-16}

- Ne modifiez jamais manuellement les fichiers sous `/qdrant/storage` ; passez par l'API.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** voir le plan refuser de publier un Qdrant non authentifié, puis le publier via un équilibreur de charge mondial Gateway API avec un certificat `nip.io` et, éventuellement, votre propre domaine.

**Vous allez :** essayer d'activer la Gateway sans clé et lire le refus · l'activer avec la clé API · relire la Gateway, le certificat et la sonde de santé · appeler Qdrant en HTTPS avec la clé.
**Durée :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** le composant `enable_api_key = true` du Lab 3 (ou l'IAP du Lab 20) ; un domaine et un enregistrement DNS `A` uniquement si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds GKE. Le tag 'nfsserver' est requis lorsque enable_nfs est à true. (par ex., ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `false` | **No** | Place Qdrant derrière une Gateway publique (nip.io ou vos domaines). Valeur par défaut à false : Qdrant n'a pas d'authentification propre à moins que enable_api_key ne soit activé, donc une Gateway publique permettrait à n'importe qui de l'utiliser. Son activation nécessite enable_iap = true ou enable_api_key = true (vérification au moment du plan). |
| `application_domains` | `[]` | **No** | Liste de domaines personnalisés pour l'application (par ex., ['qdrant.example.com']). |
| `reserve_static_ip` | `false` | Oui | Réserve une IP EXTERNE statique mondiale pour le Service. Valeur par défaut à false : l'adresse statique est externe, elle ne peut donc pas servir de backend à un LoadBalancer interne. |
| `static_ip_name` | `""` | **No** | Nom de l'IP statique réservée. Laissez vide pour une génération automatique. |
| `gateway_backend_stage` | `"dev"` | Oui | Étape Cloud Deploy dont le Service est ciblé par la passerelle HTTPRoute de la Gateway. Uniquement pertinent lorsque enable_cloud_deploy est à true. (par ex., 'dev') |

**Ce qui s'applique ici.** Depuis le 18/11/2026, Qdrant est privé par défaut : `enable_custom_domain` et
`reserve_static_ip` sont à `false` et il n'y a pas de Gateway. Qdrant n'a pas d'authentification propre,
la protection au moment du plan `qdrant_not_public` dans `Qdrant_GKE/validation.tf` refuse donc toute Gateway —
`enable_custom_domain`, `enable_cdn` ou `enable_cloud_armor` — à moins que `enable_api_key` ou
`enable_iap` ne soit à `true`. Lorsque la Gateway est active, le Service devient `ClusterIP` derrière elle et la
sonde de santé de la Gateway reflète la sonde de vivacité (`/livez`). `network_tags` est calculé par le
socle mais aucune ressource ne le lit, il ne change donc rien ; malgré sa description, NFS n'a pas
besoin du tag `nfsserver`.

#### Étape 1 — Configurer {#step-1--configure-17}

Tout d'abord, avec `enable_api_key = false`, essayez :

```hcl
enable_custom_domain = true
```

Le plan échoue : *"Qdrant has no authentication of its own: a public Gateway
(enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone use it. Set enable_iap = true
or enable_api_key = true, or keep the default (no Gateway)."* Publiez-le ensuite avec la clé :

```hcl
enable_api_key       = true          # if Lab 3 left it off
enable_custom_domain = true
application_domains  = []            # nip.io; or ["qdrant.example.com"] for your own domain
reserve_static_ip    = true
```

Si vous disposiez de l'équilibreur de charge interne du Lab 6, définissez `service_type = "ClusterIP"` et
`service_annotations = {}` en même temps.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour** (attention : `enable_custom_domain` n'est pas modifiable sans risque). Une IP statique mondiale, une Gateway, une
ressource HTTPRoute, des stratégies de santé et de backend, ainsi qu'un certificat Certificate Manager sont créés.
Environ 10 minutes, puis émission du certificat. Pour votre propre domaine, créez un enregistrement `A` pointant vers l'IP de la
Gateway (`$GW_IP`) après l'apply.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /livez
export QKEY=$(kubectl get secret "$PREFIX-explicit-secrets" -n "$NS" -o jsonpath='{.data.QDRANT__SERVICE__API_KEY}' | base64 -d)
curl -s -o /dev/null -w "no key:   %{http_code}\n" "https://$HOST/collections"                  # 401
curl -s -H "api-key: $QKEY" "https://$HOST/collections"; echo                                     # your collections
export URL="https://$HOST"     # later labs can use the public address
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé
qu'elle est `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Une Gateway qui continue de répondre
`503` alors que le pod est Ready indique un échec de la sonde de santé — vérifiez que `/livez` renvoie un code 200 littéral au niveau du pod (Lab 10). *La protection est purement du code (`Qdrant_GKE/validation.tf`, testée au moment du plan lors de son ajout, non appliquée). La Gateway, le certificat `nip.io`, les domaines personnalisés et l'IP statique sont
vérifiés sur `App_GKE` (Group 19) ; une Gateway sur Qdrant
servait ses collections dans l'enregistrement de test du 10/09/2026, avant la valeur par défaut privée.*

#### Pour aller plus loin {#explore-further-12}

- **Renommage d'IP statique (non modifiable sans risque) :** `static_ip_name = "lab-gke-ip"` réadresse la
  Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.
- Ouvrez `https://$HOST/dashboard` : l'interface Web demande la clé API.

#### Points de vigilance {#watch-out-for-17}

- La clé est le seul rempart entre Internet et vos vecteurs. Renouvelez-la en désactivant puis
  réactivant `enable_api_key` (génère une nouvelle clé aléatoire), et mettez à jour chaque client.
- Activer ou désactiver la Gateway modifie l'adresse utilisée par les clients ; mettez à jour l'URL Qdrant de votre application RAG.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points résout également mais n'a pas
  de certificat.
- `gateway_backend_stage` n'a d'importance qu'avec Cloud Deploy (Lab 12).

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = false
application_domains  = []
reserve_static_ip    = false
static_ip_name       = ""
```

Redémarrez la redirection de port de la tâche 2 et définissez à nouveau `URL="http://localhost:6333"`. Supprimez l'adresse
mondiale si elle reste réservée (`gcloud compute addresses list --global`).

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer l'IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est obsolète) ; `enable_cdn = false`. L'IAP satisfait à elle seule la protection au moment du plan, de sorte que la Gateway peut être activée ici sans la clé API. Vous pouvez lire ce lab sans la configuration externe — les protections au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer l'Identity-Aware Proxy (IAP) pour l'authentification via Kubernetes Gateway. Requiert que enable_custom_domain ou enable_cdn soit à true. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via l'IAP (par ex., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via l'IAP (par ex., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour l'IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth pour l'IAP. Requis lorsque enable_iap est à true. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → Écran de consentement OAuth** : configurez-le (type *Interne* si votre projet appartient à une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Identifiants → Créer des identifiants → ID client OAuth**, choisissez **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (IAP alone satisfies the Qdrant guard)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Testez-le d'abord **sans** l'ID client/secret : le plan échoue avec *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/dashboard` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à l'interface Web de Qdrant (qui demande également la clé API si celle du Lab 3 est activée). Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par l'IAP.

*Vérifié sur `App_GKE`, Group 20 ; non réexécuté sur Qdrant. Le fait que l'IAP seule satisfasse `qdrant_not_public` relève uniquement du code (`Qdrant_GKE/validation.tf`).*

#### Pour aller plus loin {#explore-further-13}

- Les applications qui appellent l'API de Qdrant via l'adresse publique ne peuvent pas finaliser de connexion Google. Lorsque l'IAP est activée, elles doivent atteindre Qdrant à l'intérieur du cluster (`http://$SERVICE.$NS.svc.cluster.local`) ou envoyer les identifiants IAP. *Code uniquement.*
- Désactiver l'IAP alors que la Gateway reste active et que `enable_api_key = false` fait échouer le plan — la protection requiert l'un ou l'autre.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un Service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir Lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par l'IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/readyz` renvoie à nouveau le code 200 (si la Gateway reste active, conservez `enable_api_key = true`). Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la passerelle (Gateway) avec un certificat `nip.io` même sans le Lab 19) · trouver la règle (policy) attachée au service de backend de la passerelle · observer les sondes d'attaques SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande (out-of-band).
**Durée :** 35 min (propagation des règles ~5 à 10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge mondial (global load balancer) · **Prérequis / configuration externe :** `enable_api_key = true` du Lab 3 (ou IAP) — Cloud Armor crée une passerelle, la protection Qdrant s'applique donc.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE. Nécessite que enable_custom_domain soit à true ou que service_type soit défini sur 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Avec Armor activé, le module crée et attache toujours sa propre `<SERVICE>-waf-policy` ; avec Armor désactivé, aucune règle n'est attachée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN via GCPBackendPolicy. (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas update-safe). Armor a besoin de la passerelle ; par conséquent, si la passerelle du Lab 19 n'est pas activée, une nouvelle est créée et la règle est attachée à son backend. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/readyz"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/readyz?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/readyz?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Vérifié sur `App_GKE`, Groupe 21 ; non rejoué sur Qdrant.*

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/readyz"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- Une application RAG qui charge en masse des vecteurs via l'adresse publique à partir d'une seule IP est comptabilisée par la règle de débit et peut être limitée ; effectuez plutôt le chargement au sein du cluster. Des corps d'upsert volumineux peuvent également déclencher l'inspection des requêtes du WAF. *Code uniquement.*
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est attachée.
- Armor protège uniquement la passerelle. Si vous désactivez la passerelle (section *Explore further* du Lab 19), l'IP du service L4 n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de passerelle de GKE, qui peut le réinitialiser lors d'une réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée ; la passerelle est conservée, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou choisit honnêtement de ne pas construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** augmentation du volume Cloud Logging · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'utilisateur effectuant le déploiement doit disposer du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet niché dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'activation des journaux d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application des périmètres VPC Service Controls. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Lorsque défini sur true, les violations VPC-SC sont enregistrées dans les journaux sans être bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la règle Access Context Manager VPC-SC. |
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

**Update** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'application contient un avertissement lorsque le périmètre est ignoré, et les sorties (Outputs) de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Qdrant.*

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM & Admin → Audit Logs** (IAM et administration > Journaux d'audit), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de configurer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut perturber simultanément le téléchargement d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-17}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspect the workload** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Keep one replica.** Qdrant s'exécute sur un nœud unique avec un disque par pod, conservez donc `min_instance_count = max_instance_count = 1` (Lab 4). D'autres modules effectuent une mise à l'échelle (**scale**) en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais la taille en dessous de 1 réplica, par conséquent `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Task 6).

3. **Update the application version** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; Cloud Build génère une nouvelle image à partir de `qdrant/qdrant:<version>` et `$SERVICE-0` est remplacé (une courte interruption survient pendant le rechargement des collections). Qdrant met à niveau son stockage au démarrage et ne peut pas être rétrogradé ; effectuez d'abord un snapshot (Lab 17) et passez d'une version mineure à la suivante une par une.

4. **Restart pods** pour appliquer des secrets pivotés ou une image redéployée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, and jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspect the collections** — via l'API et le disque sur lequel elles résident :

   ```bash
   curl -s "$URL/collections"; echo                     # add -H "api-key: $QKEY" if the key is on
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /qdrant/storage
   ```

   Surveillez l'espace disque disponible ; une mise à jour avec une valeur `stateful_pvc_size` plus grande l'augmente. Il ne peut pas diminuer.

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Qdrant's startup banner, then request logs
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de logs (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="qdrant"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Monitoring** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → Qdrant Vector Database - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, plus votre alerte du Lab 10) ainsi que **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par réplica (pod).

3. **Load-balancer view** — une fois la Gateway active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les logs de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors des tests de ce module groupe par groupe sur un projet en direct.

- **Le apply a réussi mais il n'y a aucune charge de travail (pas d'espace de noms, pas de réplicas/pods).** Le module découvre le cluster et lit son statut en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions antérieures traitaient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son statut n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica (Pod) non Ready / CrashLoopBackOff :** inspectez les événements et les logs :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un arrêt par la sonde (**probe kill**), et non une insuffisance de mémoire (qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code 200 littéral au niveau du réplica (Lab 10, étape 1).
- **Les collections ont disparu après un redémarrage :** vérifiez que `kubectl exec … -- df -h /qdrant/storage` indique un périphérique de bloc et que `stateful_pvc_mount_path` est `/qdrant/storage` (Lab 7).
- **Le nouveau réplica reste bloqué à `0/1` après un redémarrage ou une mise à jour :** `kubectl describe pod` indique `Multi-Attach error` tandis que l'ancien réplica détient toujours le disque `ReadWriteOnce`. Attendez qu'il se libère.
- **Le réplica redémarre lors du chargement d'une collection volumineuse :** la sonde de démarrage (startup probe) a expiré avant que `/readyz` ne réponde — augmentez `startup_probe.failure_threshold` (Lab 10). Un redémarrage lié à `reason: OOMKilled` signifie plutôt que `memory_limit` est trop petit (Lab 4).
- **`Filesystem check failed for storage path /qdrant/storage` dans le log :** Qdrant ne se trouve pas sur le disque de bloc — le PVC a été désactivé ou le chemin de montage a changé (Lab 7).
- **Le plan échoue avec le message "Qdrant has no authentication of its own" ou "puts Qdrant on the internet unauthenticated" :** la protection dans `Qdrant_GKE/validation.tf` — activez `enable_api_key` (ou IAP pour une Gateway), ou maintenez Qdrant privé (Labs 6, 19).
- **Les clients reçoivent `401` :** la clé d'API est active et le client n'envoie pas l'en-tête `api-key` (Lab 3).
- **Le job d'initialisation (init job) a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un Job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de l'exécuter silencieusement sans effet.
- **Réplica en attente (Pending pod) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota de processeur du projet — réduisez d'autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La Gateway renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica — la vérification d'intégrité de la Gateway nécessite un `200` littéral, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP via l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (création uniquement), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (supprimées silencieusement).
- **La mise à jour du StatefulSet échoue avec "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Apply** sans modification.
- **Échec du build ou de la mise en miroir de l'image :** examinez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / de permission provenant de l'application :** le réplica s'exécute sous le compte de service Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités liées à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : la charge de travail
et l'espace de noms Kubernetes, le StatefulSet, tous les secrets Secret Manager, les buckets GCS, les Jobs Kubernetes,
la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Qdrant n'a pas de
base de données Cloud SQL, il n'y a donc ni base de données ni utilisateur à supprimer. Les ressources gérées par **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que les labs fonctionnels laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez rétracté le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez-le plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 17 | Snapshots de disque `qdrant-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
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

**Notes de suppression spécifiques à Qdrant.** Les collections de Qdrant n'existent que sur le disque
`data-$SERVICE-0`. Téléchargez les snapshots de collection dont vous avez besoin (Lab 17) ou effectuez un snapshot du disque
avant de supprimer quoi que ce soit, et supprimez vos snapshots `qdrant-lab-*` lorsque vous n'en avez plus besoin.
Pointez d'abord toute application utilisant ce Qdrant vers un autre emplacement.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. (ex. : "Qdrant GKE: Deploy Qdrant high-performance vector database on GKE Autopilot.") |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Spécifie les noms des modules dont dépend ce module, dans l'ordre où ils doivent être déployés. (ex. : ["Services_GCP"]) |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour déterminer quels basculements create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP selon un rapport de 1:1. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est celle que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée devrait demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `75` | **Non** | Spécifie le coût du module. (ex. : 50) |
| `require_credit_purchases` | `false` | **Non** | Définir sur true pour exiger l'achat de crédits afin de déployer ce module. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Définir sur true pour permettre au module d'être disponible pour tous les utilisateurs de la plateforme. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment du plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources préalables intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Le compte de service utilisé par terraform pour créer des ressources dans le projet de destination. (ex. : "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à usurper (emprunt d'identité) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (ex. : 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image_source` | `"custom"` | Oui | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement une URI d'image existante, ou 'custom' pour compiler l'image à partir des sources. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_image` | `""` | Oui | URI de l'image. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `6333` | Oui | Port TCP sur lequel le conteneur Qdrant écoute. Pour Qdrant, il s'agit toujours du port 6333 (défini via Qdrant_Common) ; cette variable n'est pas transmise à App_GKE et n'a aucun effet. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Qdrant. Lorsqu'elle est définie, remplace cpu_limit et memory_limit. Exemple : &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du service Kubernetes. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration du build. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage du socket Cloud SQL Auth Proxy. Non référencé — Qdrant n'a pas de base de données Cloud SQL. |
| `iap_support_email` | `""` | Oui | E-mail de support pour l'écran de consentement OAuth IAP. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services (MCS) pour l'application. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_requests` | `""` | Oui | Quota total de requêtes CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_cpu_limits` | `""` | Oui | Quota total de limites CPU pour l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_requests` | `""` | Oui | Quota total de requêtes de mémoire pour l'espace de noms (ex. : '4Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_memory_limits` | `""` | Oui | Quota total de limites de mémoire pour l'espace de noms (ex. : '8Gi'). Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_services` | `""` | Oui | Nombre maximal de services dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC dans l'espace de noms. Non référencé — la définition de cette variable n'a aucun effet. |
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL. Non référencé — Qdrant n'a pas de base de données SQL ; database_type est fixé à NONE par Qdrant_Common. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante. Non référencé — Qdrant n'a pas de base de données SQL. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). Non référencé — Qdrant n'a pas de base de données SQL. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline). Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"qdrantdb"` | Oui | Nom de la base de données pour Cloud SQL. Non référencé — Qdrant n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) dérivent le nom réel de la base de données du NOM DE SERVICE uniquement (database_name_full, avec les traits d'union remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"qdrantuser"` | Oui | Utilisateur de base de données pour Cloud SQL. Non référencé — Qdrant n'a pas de base de données SQL. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux modules socles (Foundations) dérivent l'utilisateur réel du NOM DE SERVICE uniquement (database_user_full, avec les traits d'union remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `enable_postgres_extensions` | `false` | Oui | Activer les extensions PostgreSQL. Non référencé — Qdrant n'a pas de base de données SQL. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Non référencé — Qdrant n'a pas de base de données SQL. |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints Kubernetes. Non référencé — la définition de cette variable n'a aucun effet. |
| `topology_spread_strict` | `false` | Oui | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition de topologie. Non référencé — la définition de cette variable n'a aucun effet. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin vers le répertoire des scripts d'initialisation. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le compartiment (bucket) de sauvegardes. Modifier ceci ne change rien ; il est conservé afin que les configurations existantes puissent toujours être analysées. |
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = IP du serveur NFS (Redis est hébergé conjointement sur la machine virtuelle NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend qu'un job de configuration de la base de données (db-create) se termine avant de s'interrompre, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se figer jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa définition n'a donc aucun effet ici. Par défaut, une liste vide, ce qui génère exactement le même service que ce module a généré auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps (wall-clock budget) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non du démarrage du pod. Sur Autopilot, cette distinction a sonimportance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Router les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs, activer la clé API de Qdrant et prouver qu'elle est appliquée, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Comprendre pourquoi Qdrant s'exécute avec exactement un réplica, identifier les champs de dimensionnement modifiables à chaud, et observer un nouveau dimensionnement appliqué au pod |
| Lab 5 — Environment Variables & Secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ayant l'apparence d'identifiants vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Comprendre pourquoi Qdrant reste sur un Service ClusterIP, l'exposer sur un équilibreur de charge interne pour les appelants Cloud Run, et cloisonner l'espace de noms avec une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Prouver que les collections de Qdrant survivent à la suppression d'un pod sur le disque blocs par défaut, et lire la vérification du système de fichiers au démarrage |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms à l'aide d'une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) restent possibles |
| Lab 9 — Reliability | Comprendre pourquoi un Qdrant à réplica unique ne dispose pas de PodDisruptionBudget, et quel est le rôle des paramètres de répartition avec un seul pod |
| Lab 10 — Observability | Lire les sondes `/readyz` et `/livez` de Qdrant sur le pod, les ajuster, et ajouter une alerte personnalisée (ainsi qu'un test de disponibilité une fois le service rendu public) |
| Lab 11 — Workload Automation | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire joint par l'application via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle associée ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Monter le partage NFS partagé aux côtés du stockage de Qdrant, et comprendre pourquoi Qdrant lui-même rejette NFS pour ses données |
| Lab 14 — Cloud Storage | Monter un bucket dans le pod Qdrant avec GCS Fuse pour les instantanés (snapshots), et voir pourquoi Qdrant rejette GCS FUSE pour ses données |
| Lab 15 — Redis Cache | Constater que le module n'injecte jamais de Redis pour Qdrant, ce qui rend `redis_auth` sans effet |
| Lab 16 — Database Backend | Comprendre la configuration « pas de base de données SQL » de Qdrant et identifier les champs de ce groupe qui sont sans effet |
| Lab 17 — Backup & Maintenance | Découvrir comment le socle sauvegarde le disque de Qdrant sans base de données, et protéger les collections à l'aide d'instantanés Qdrant et d'un instantané de disque |
| Lab 18 — Custom SQL Scripts | Comprendre pourquoi les scripts SQL personnalisés ne peuvent pas s'exécuter sur Qdrant, qui ne possède pas de base de données SQL |
| Lab 19 — Access & Networking | Voir le plan refuser une Gateway publique sans authentification, puis publier Qdrant via une Gateway HTTPS `nip.io` avec la clé API activée |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de la Gateway de Qdrant avec IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor (ce qui crée une Gateway, nécessitant donc la clé API ou IAP), et observer ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'enregistrement des audits du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
