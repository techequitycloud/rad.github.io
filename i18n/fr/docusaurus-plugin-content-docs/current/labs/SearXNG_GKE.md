---
title: "SearXNG sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez SearXNG sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/SearXNG_GKE.md @ 3ab7d334 sha256:eca6ba028c00 -->

# SearXNG sur GKE Autopilot — Guide de lab {#searxng-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/SearXNG_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (Tâches 1 à 2) environ 40 à 60 minutes, dont une grande partie d'attente pour le build de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 7 à 8 heures.

SearXNG est un moteur de méta-recherche auto-hébergé : il transmet une requête à de nombreux moteurs de recherche publics et renvoie les résultats fusionnés sans profiler la personne qui effectue la recherche. Le module **SearXNG on GKE Autopilot** l'exécute en tant que **Deployment** sur le cluster GKE Autopilot partagé, avec un conteneur écoutant sur le port 8080, publié via une **Gateway** dotée d'un certificat géré par Google sur un nom d'hôte HTTPS `<a-b-c-d>.nip.io` (`enable_custom_domain = true`). Il ne possède **aucune base de données** (`database_type = "NONE"`, appliqué par une vérification au moment du plan), aucun sidecar proxy Cloud SQL ni de bucket de stockage propre, et il crée exactement un secret, `SEARXNG_SECRET` — une clé aléatoire de 32 caractères que SearXNG utilise pour signer les cookies et les URL de proxy d'images.

L'image est toujours **compilée** (build) et non téléchargée : un court Dockerfile `FROM searxng/searxng` ajoute une surcharge de paramètres RAD (`settings.rad.yml`) et un wrapper de point d'entrée (entrypoint). Au démarrage, le wrapper écrit le véritable secret dans le fichier de configuration, active les **formats de sortie JSON et CSV** aux côtés de la page HTML, définit le limiteur de détection de bots à partir de `enable_limiter` (désactivé par défaut), pointe SearXNG vers Redis lorsqu'il est configuré, puis délègue au point d'entrée standard. L'API JSON est la raison d'être de ce module — des appelants internes tels qu'eun workflow n8n l'interrogent — et l'image standard la livre désactivée. Tout le reste — mise en réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Le wrapper corrige le plancher de réplicas : le module demande toujours **au moins un pod** (`min_instance_count` est fixé en dur à 1 dans le wrapper), et le HorizontalPodAutoscaler peut ajouter des pods jusqu'à `max_instance_count` (par défaut 3).

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les paramètres du moteur de recherche SearXNG. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployez une base de référence avec les valeurs par défaut et vérifiez-la, y compris une recherche via la page HTML et via l'API JSON. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes : configurer → apply → vérifier → explorer → annuler. Trois groupes (base de données, sauvegarde, SQL personnalisé) n'ont aucune action à effectuer car il n'y a pas de base de données ; leurs labs expliquent pourquoi et présentent les protections.
- **Partie 3 — Exploiter, observer, dépannner, supprimer (Tâches 3 à 6).**

### Ce qui a été testé, et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code de socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer SearXNG avec les valeurs par défaut, exécuter une recherche via la page HTML et l'API JSON, et trouver toutes les ressources créées | 40–60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers les personnes et étiqueter chaque ressource avec des libellés d'attribution des coûts, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Découvrir quels champs d'identité parviennent au déploiement, épingler `application_version` à une version de SearXNG, et apprendre quel nom ne doit jamais changer | 15 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Augmenter le plafond d'autoscaling, comprendre pourquoi le plancher reste à un pod, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 25 min | Uniquement pendant l'exécution de pods supplémentaires | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et voir les valeurs ressemblant à des identifiants être automatiquement déplacées dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, prouver que SearXNG accède toujours aux moteurs de recherche et dessert le trafic via la Gateway, et affiner les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh et le multi-cluster nécessitent des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir le Deployment en StatefulSet avec un disque par pod, et comprendre pourquoi une application sans état n'en tire aucun avantage | 35 min | Un petit disque jusqu'à sa suppression | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Lire le budget de perturbation (disruption budget) généré par un plancher à un pod, et ajouter des contraintes de répartition par zone | 15 min | Non | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/healthz` qui pilotent également la vérification de santé de la Gateway, ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié qui interroge l'API JSON, et un service compagnon que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et comprendre pourquoi SearXNG n'y écrit jamais | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non-root SearXNG, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Connecter SearXNG à Redis, lire le point de terminaison que le point d'entrée écrit dans ses paramètres, et activer le limiteur de détection de bots | 20–30 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de SearXNG et les protections au moment du plan qui garantissent sa cohérence | 10 min | Non | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et ce qu'il faut conserver à la place | 10 min | Non | Aucune |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre pourquoi les scripts SQL personnalisés sont refusés sur SearXNG, qui ne possède pas de base de données SQL | 5 min | Non | Aucune |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Consulter l'équilibreur de charge Gateway par lequel SearXNG est publié par défaut, son certificat `nip.io` et sa vérification de santé, et ajouter votre propre domaine | 40 min | Oui (LB global + IP, déjà dans la base de référence) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant SearXNG avec IAP, et voir son impact sur les appelants d'API | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et limite le taux de requêtes, et découvrir ce que `enable_cdn` fait et ne fait pas | 35 min | Oui (règle Armor) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer SearXNG depuis la plateforme RAD, prouver que le build RAD dessert son API JSON et localiser chaque ressource qu'il provisionne dans le cluster et le projet.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail déployée, le job, le bucket, le secret ou la politique.
- Expliquer quels paramètres de SearXNG sont figés par le wrapper, et pourquoi.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, afin de pouvoir lire le cluster, Secret Manager et Cloud Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que Propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et de donner le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Tout autre paramètre, y compris l'ensemble des paramètres des labs de fonctionnalités ci-dessous, se modifie ensuite à l'aide de **Mettre à jour** (**Update**) sur la page du déploiement après avoir coché **Activer le mode avancé** (**Enable advanced mode**), accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="searxng"            # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # SearXNG runs as a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Réexécutez le bloc de noms dérivés après la tâche 1, une fois l'espace de noms créé. Deux variables supplémentaires proviennent du déploiement en cours d'exécution et sont définies lors de la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour.** Ouvrez le déploiement depuis la page **Déploiements** (**Deployments**), cliquez sur **Mettre à jour** (**Update**), cochez **Activer le mode avancé** (**Enable advanced mode**) pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis validez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour.** Le tableau des paramètres de chaque lab comporte une colonne **Mise à jour sans risque** (**Update-safe**) issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce drapeau affiche un avertissement avant sa modification, car le changement peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Appliquer la mise à jour sécurisée** (**Enforce Update Safe**), les champs non signalés sont en lecture seule : il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites un **Retour arrière** (**Revert**) (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct : `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres sont passés au vert sans rien modifier (cela est signalé dans la section *Attention à* de chaque lab). Une application réussie (verte) ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La version de base correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod SearXNG (limites de 500m CPU / 512 Mio) dans un **Deployment**, avec un HPA permettant d'avoir de un à trois pods ; aucune base de données, aucun proxy Cloud SQL, aucun NFS et aucun Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`) ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un PodDisruptionBudget ; le secret `SEARXNG_SECRET` dans Secret Manager, synchronisé dans l'espace de noms ; et le bucket de sauvegardes du socle `gcs-<service>-backups`, que SearXNG n'utilise jamais.

1. Ouvrez **Solutions → Catalogue de solutions → Modules RAD** (**Solutions → Solution Catalog → RAD modules**) dans la navigation supérieure de la plateforme RAD, ouvrez **SearXNG (GKE)** depuis la liste **Modules de la plateforme** (**Platform Modules**), et choisissez **Formulaire de configuration** (**Configuration Form**) sous *Comment souhaitez-vous configurer ce déploiement ?* (*How would you like to configure this deployment?*) (le formulaire s'ouvre sur l'**Assistant conversationnel** (**Conversational Assistant**) si vous possédez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Déployer le module** (**Deploy Module**). Examinez le coût estimé dans la boîte de dialogue de **Confirmation du déploiement** (**Deployment Confirmation**) et cliquez sur **Soumettre** (**Submit**) (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirmer** (**Confirm**)). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis construit l'image avec Cloud Build (`FROM searxng/searxng:2026.12.26-34c191342` plus la substitution et le point d'entrée RAD), crée le secret, l'espace de noms et le secret Kubernetes synchronisé depuis Secret Manager, puis le Deployment et la Gateway. Il n'y a pas de job de configuration. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique qu'il a réussi, réexécutez le bloc de noms dérivés des **Prérequis** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod `1/1` (sans sidecar proxy), un HPA `1/3`, un PDB `$PREFIX-pdb`, aucun Job et une Gateway `${PREFIX}-gateway`.

4. Trouvez l'adresse publique. Les **Sorties** (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway est le seul point d'entrée public : lorsqu'elle est active, le service SearXNG est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner l'IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Mise à jour sans risque | Ce qu'il fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** (**No**) | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). |
| `project_id` | *(requis)* | **Non** (**No**) | L'ID du projet GCP où les ressources sont déployées (par ex. 'my-project-123'). |
| `tenant_id` | `"demo"` | **Non** (**No**) | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet : réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tiret (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères des ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}


1. **Health.** `/healthz` est le chemin des sondes de vivacité, de disponibilité (readiness) et de démarrage ainsi que du
   test de santé de la Gateway, qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"     # 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"            # 200 (the search page)
   ```

   *`/healthz` renvoyant 200 sur GKE a été observé dans le baseline du 10-09-2026.*

   > Un certificat géré par Google et une Gateway flambant neufs peuvent prendre **5 à 15 minutes** après
   > la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'à une heure. En attendant, accédez au pod
   > via un port-forward : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:8080`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/healthz`.

2. **Search through the HTML page and the JSON API.** Ouvrez `$URL` dans un navigateur et recherchez
   n'importe quoi. Appelez ensuite l'API que le module a pour rôle de servir :

   ```bash
   curl -s "${URL}/search?q=kubernetes+autopilot&format=json" \
     | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['results']), 'results'); print(d['results'][0]['url'])"
   curl -s -o /dev/null -w "csv: %{http_code}\n" "${URL}/search?q=test&format=csv"   # 200
   ```

   Un certain nombre de résultats et une URL constituent la réussite. Un code **403** sur `format=json` signifie que le pod exécute
   l'image standard et non le build RAD — voir le Lab 4. *Un JSON 200 avec 29 résultats analysés et un CSV 200
   ont été observés dans le baseline du 10-09-2026.* Il n'y a pas de compte de premier démarrage ni
   de mot de passe administrateur : SearXNG n'en a pas, donc quiconque peut atteindre l'URL peut effectuer des recherches. Placez IAP en amont
   (Lab 20) si cela est nécessaire.

3. **Check what SearXNG was told** (noms uniquement pour les secrets) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SEARXNG_BIND_ADDRESS SEARXNG_LIMITER ENABLE_REDIS INSTANCE_NAME REDIS_URL DB_HOST GKE_SERVICE_URL; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -x SEARXNG_SECRET'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -A3 "^search:" /etc/searxng/settings.yml
   ```

   Attendu : `SEARXNG_BIND_ADDRESS=0.0.0.0:8080`, `SEARXNG_LIMITER=false`, `ENABLE_REDIS=false`,
   `INSTANCE_NAME=SearXNG`, `REDIS_URL` et `DB_HOST` vides, `GKE_SERVICE_URL` l'URL HTTPS nip.io,
   le nom `SEARXNG_SECRET` présent, et une liste `formats` contenant `json` et `csv`.

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # just the SearXNG container
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # secret-<service>-searxng-key
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the backups bucket only
   ```

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms, un Deployment et un bucket **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs autorisés à accéder au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources. (par ex., &#123; environment = "dev", team = "platform" }) |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que des canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour en place** sur les objets espace de noms, Deployment, compte de service (service account) et les buckets. Rien n'est remplacé. Environ 5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord GKE. Son titre commence par `GKE Application` et non par `SearXNG Search` : la configuration partagée SearXNG ne fournit aucun nom d'affichage, le socle revient donc à sa valeur par défaut (Lab 3). Les libellés, canaux, alertes et le tableau de bord sont vérifiés sur App_GKE. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "${URL}/healthz" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de processeur (CPU).

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide fait échouer l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20) et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** voir quels champs d'identité atteignent réellement le déploiement, épingler SearXNG à une
> version connue et savoir quel nom ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et les rechercher · épingler `application_version` et
observer un nouveau build et un nouveau déploiement (rollout) · confirmer que les noms de ressources n'ont pas bougé.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** le `support_users` du Lab 2
permet l'existence du tableau de bord ; un tag d'image SearXNG qui existe sur `searxng/searxng`.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"searxng"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager. (par ex., 'searxng') |
| `application_display_name` | `"SearXNG Search"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance. (par ex., 'SearXNG Search') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex., 'Moteur de recherche méta respectueux de la vie privée SearXNG sur GKE') |
| `application_version` | `"latest"` | Oui | Version (release) de SearXNG à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '2026.12.26-34c191342', de sorte qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez l'apply. |

Ce que le code fait avec chacun :

- `application_version` est le tag `searxng/searxng` que le Dockerfile compile `FROM`, et sa modification
  déclenche un nouveau Cloud Build et un rollout. Notez que le socle transmet également la même valeur au
  build en tant que `APP_VERSION`, qui correspond exactement à l'argument de build lu par ce Dockerfile.
- `application_display_name` et `application_description` sont transmis au socle, mais
  App_GKE récupère le nom et la description du tableau de bord à partir de la configuration partagée de l'application,
  or la configuration SearXNG n'en fournit aucun. Sur ce module, ils ne modifient rien ; le
  tableau de bord est titré selon la valeur par défaut du socle, `GKE Application`.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "SearXNG (lab)"
application_version      = "<a-searxng-tag>"   # an exact tag published for searxng/searxng
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le changement de version exécute Cloud Build (~3 à 5 min) et déploie le Deployment ; avec NFS désactivé,
la stratégie est `RollingUpdate`, de sorte que le nouveau pod est prêt (Ready) avant que l'ancien ne s'arrête. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/searxng:<your tag>
kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "GKE"
curl -s "${URL}/search?q=test&format=json" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['results']))"
```

Attendu : le tag de l'image est le vôtre, le rollout se termine, le nom de la charge de travail reste inchangé, le
titre du tableau de bord n'a **pas** pris en compte `SearXNG (lab)`, et l'API JSON répond toujours. Les builds personnalisés
et les rollouts déclenchés par une version sont vérifiés sur App_GKE et ne sont pas relancés sur SearXNG.

#### Pour aller plus loin {#explore-further-1}

- Avec `application_version = "latest"`, l'image est étiquetée avec la version testée
  `2026.12.26-34c191342`, et une recompilation réutilise ce tag. Les pods utilisent
  `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'un redémarrage extrait le build le plus récent ; lisez le
  condensé (digest) en cours d'exécution avec `kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.containerStatuses[0].imageID}'`.
  Un test précédent a enregistré qu'une recompilation sous le tag inchangé `latest` ne relançait pas le Deployment de
  lui-même ; `kubectl rollout restart "$WL" -n "$NS"` le prend en compte.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans
  chaque nom de ressource — espace de noms, Deployment, secret, IP de la Gateway — et une modification crée un nouveau
  déploiement à côté de l'ancien.
- Une version de SearXNG peut renommer les paramètres définis par `settings.rad.yml` ; après un changement de version, exécutez
  à nouveau la vérification JSON de la tâche 2.

#### Rétablir {#revert-1}

```hcl
application_display_name = "SearXNG Search"
application_version      = "latest"     # triggers another build
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le niveau de mise à l'échelle de SearXNG et la taille de chaque pod, et comprendre quels paramètres d'exécution ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter la limite maximale du HPA et allonger le délai d'expiration de l'équilibreur de charge · comprendre pourquoi le minimum reste fixé à un pod · modifier la taille du pod et observer son remplacement · comprendre pourquoi la source de l'image doit rester `custom`.
**Durée :** 25 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement axé uniquement sur l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image du conteneur. 'custom' (valeur par défaut) effectue un build à partir de SearXNG_Common/scripts/Dockerfile, qui est le SEUL mécanisme de livraison pour settings.rad.yml — la surcharge qui active les formats de sortie JSON/CSV, permet de contrôler le limiteur via enable_limiter et injecte $SEARXNG_SECRET. 'prebuilt' déploie l'image standard searxng/searxng, qui livre json/csv DÉSACTIVÉS et le limiteur ACTIVÉ par défaut, de sorte que chaque requête API renvoie une erreur HTTP 403 tandis que l'interface utilisateur HTML continue de fonctionner, et enable_limiter/limiter_pass_ips n'ont aucun effet ; ne le choisissez que si vous n'avez pas besoin de l'API REST. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. |
| `container_port` | `8080` | Oui | Port TCP sur lequel SearXNG écoute à l'intérieur du conteneur. Par défaut, 8080. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources CPU et mémoire pour le conteneur SearXNG. SearXNG est léger ; 500m de CPU et 512Mi de mémoire suffisent pour un trafic modéré. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600 (par ex., 60). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image du conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur d'accompagnement (sidecar) Cloud SQL Auth Proxy. SearXNG n'utilise pas de base de données — laissez à false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par SearXNG. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués à la ressource Service Kubernetes. |

Ce qui est actif ici, lu depuis le wrapper :

- `max_instance_count` atteint le HPA. **`min_instance_count` ne l'atteint pas** : le wrapper définit explicitement le minimum du module à `1`, et App_GKE utilise la valeur du module. Le champ du formulaire ne modifie donc rien.
- `container_resources` est injecté dans la configuration partagée et dimensionne le pod ; toute modification entraîne son remplacement (voir *Vérification*).
- `container_image_source` doit rester `custom`. Le Dockerfile de RAD est le seul moyen pour que les formats JSON/CSV, le paramètre du limiteur et la substitution de secret parviennent à SearXNG ; avec `prebuilt`, l'image standard sert la page HTML et refuse `format=json` avec un code 403.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
max_instance_count = 5          # HPA ceiling / cost cap
min_instance_count = 2          # try it: see Verify
timeout_seconds    = 120        # Gateway backend timeout for slow upstream engines
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA et le délai d'expiration du backend sont mis à jour sur place, et le pod est remplacé par la nouvelle taille. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"            # MINPODS 1  MAXPODS 5
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA indique `MAXPODS 5` mais `MINPODS 1` — votre `min_instance_count = 2` ne l'a pas atteint — et les limites du pod sont celles que vous avez définies (`1` de CPU / `1Gi` ; Autopilot peut arrondir une taille à la valeur supérieure autorisée), car le pod est remplacé par sa nouvelle taille. *La nouvelle taille et le minimum fixe sont lus à partir du code et n'ont pas été mesurés.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver le point concernant l'image (en lecture seule) :** `kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /etc/searxng/`
  affiche `settings.rad.yml`, que seul le build RAD contient.
- `enable_vertical_pod_autoscaling = true` supprime le HPA ; avec le minimum fixe de 1, la règle de protection du plan contre un minimum supérieur à 1 ne se déclenche pas.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont **uniquement pris en compte à la création** sur un déploiement en cours d'exécution : apply réussi, aucun diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Si vous ne définissez pas les requêtes, elles seront égales aux limites.
- Les moteurs de recherche interrogés par SearXNG peuvent limiter le taux de requêtes ou le bloquer en cas d'utilisation intensive ; plusieurs pods partagent la même adresse de sortie Cloud NAT, de sorte qu'une mise à l'échelle horizontale ne répartit pas cette charge.

#### Rétablir {#revert-2}

```hcl
min_instance_count  = 1
max_instance_count  = 3
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ressemblant à des identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Modifiable sans redéployer | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | voir `variables.tf` | Oui | Variables d'environnement statiques injectées dans le conteneur SearXNG. (par ex., &#123; INSTANCE_NAME = "My SearXNG", AUTOCOMPLETE = "google" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Calendrier de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création d'un secret avant de continuer. (par ex., 30) |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglelez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/healthz"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/healthz / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/healthz
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "secret-$SERVICE-searxng-key" --project="$PROJECT" --format="yaml(rotation)"
```

Conservez les propres entrées `INSTANCE_NAME` et `AUTOCOMPLETE` du module dans `environment_variables` si vous le souhaitez — votre association remplace l'association par défaut. Un pod qui est `1/1 Running` constitue en soi une preuve ici : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.
- Vérifié sur App_GKE (variables d'environnement, sentinelle `$(GKE_SERVICE_URL)`, synchronisation et déplacement automatique dans un Secret) ; non réexécuté sur SearXNG.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter aucun secret — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation parviennent au Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = { INSTANCE_NAME = "SearXNG", AUTOCOMPLETE = "" }
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Puis supprimez le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms (namespace) SearXNG avec une NetworkPolicy et ajuster les délais de terminaison et de déploiement, tout en maintenant le chemin de la Gateway et le trafic de recherche sortant opérationnels.

**Vous allez :** activer la segmentation réseau ; prouver que SearXNG accède toujours aux moteurs de recherche publics et continue de desservir le trafic via la Gateway ; ajuster le délai de grâce (grace period) et le délai d'expiration du déploiement (rollout timeout).
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection d'Istio service mesh pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de Service Kubernetes. (par ex. 'ClusterIP', 'LoadBalancer' ou 'NodePort') |
| `workload_type` | `null` | **Non** | Type de charge de travail Kubernetes. SearXNG est sans état (stateless) ; utilisez 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Oui | Secondes que Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre pods. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel déployer. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"None"` | Oui | Mode d'affinité de session pour le Service Kubernetes. SearXNG est sans état (stateless) ; utilisez 'None' pour une distribution de charge homogène. |
| `deployment_timeout` | `1800` | Oui | Secondes maximales que Terraform attend pour que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight searches finish
deployment_timeout               = 2400
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), donc SearXNG subit un rollout. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works, and SearXNG can still reach the public engines
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"                          # 200
curl -s "${URL}/search?q=test&format=json" | python3 -c "import json,sys; print(len(json.load(sys.stdin)['results']), 'results')"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

Un nombre de résultats supérieur à zéro constitue la preuve de l'egress : chaque résultat provient d'un appel sortant vers un moteur de recherche public. Si le compte tombe à zéro avec la politique activée, lisez les règles d'egress pour l'accès à internet. La NetworkPolicy elle-même est vérifiée sur Odoo_GKE ; la vérification de la recherche n'a pas été exécutée sur SearXNG.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre SearXNG directement — cela devrait expirer (timeout) : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:8080/healthz`.
  Ceci est important pour SearXNG : un appelant n8n ou autre situé dans le cluster dans un autre espace de noms est également bloqué.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas modifiables en toute sécurité : les modifier relocalise l'application (et recrée la Gateway ainsi que son IP réservée). Si vous devez les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- Avec NFS désactivé, la stratégie déduite est `RollingUpdate`, ce qui convient à une application sans état (stateless) ; vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente entraîne l'échec de l'apply ou ne produit aucun effet utile.

#### Revenir en arrière {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** donner à chaque réplica son propre disque de bloc persistant en faisant basculer la charge de travail vers un StatefulSet, et prouver que les données survit au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 Go · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, et relire le marqueur depuis le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Go par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'il fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans le StatefulSet. SearXNG est sans état (stateless) — laissez à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC de StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est à true. (par ex. '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Utilisé uniquement lorsque stateful_pvc_enabled est à true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC de StatefulSet. (par ex. 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser non défini. |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # SearXNG runs as a non-root user; any non-zero GID makes the PVC writable
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire prévient : `workload_type` et `stateful_pvc_enabled` ne sont pas modifiables en toute sécurité. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/healthz"   # still serving
```

#### Pour aller plus loin {#explore-further-5}

- SearXNG n'écrit rien de personnel dans `/srv/appdata` ; le marqueur que vous avez écrit est la seule chose qui s'y trouve. Un disque par pod n'apporte rien à une application sans état, c'est pourquoi le module utilise par défaut un Deployment.
- Avec NFS activé (Lab 13), essayez `stateful_pvc_mount_path = "/mnt/nfs"` : le plan échoue — *"A container cannot mount two volumes at one path."*
- La conversion en StatefulSet, le Service sans tête (headless) et le cycle écriture-remplacement-lecture sont vérifiés sur App_GKE ; ils ne sont pas réexécutés sur SearXNG.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue ainsi que les éléments compagnons de taille/chemin s'ils sont manquants.
- Lorsque le HPA ajoute un second pod `$SERVICE-1`, il ne démarre qu'après que `-0` soit Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas un stockage partagé. (`min_instance_count` ne peut pas forcer cela ici ; le Lab 4 explique pourquoi.)

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement lors de la création sur un StatefulSet : le modifier ultérieurement affiche un apply vert mais ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien eu lieu : relancez **Update** sans modification ; l'opération se termine.

#### Revenir en arrière {#revert-5}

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

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour éviter de continuer à payer : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner la consommation totale de CPU, de mémoire et le nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant aux déploiements normaux de passer sans encombre.

**Vous allez :** créer une ResourceQuota avec de la marge · lire l'utilisation en direct par rapport à celle-ci · voir le plan rejeter une valeur de mémoire sous forme d'entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée un objet ResourceQuota Kubernetes dans l'espace de noms pour limiter la consommation totale de ressources. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas définir de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas définir de quota. (ex. : '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas définir de quota. Doit utiliser un suffixe d'unité binaire (ex. : '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas définir de quota. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '16384Mi'). |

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

Résultat attendu : `Used` affiche le ou les pods SearXNG en cours d'exécution — il n'y a pas de sidecar proxy — bien en deçà de `Hard`. Vérifié sur App_GKE.

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue lors de la validation des variables avant toute modification.
- Servez-vous du quota pour le rapprocher au plus près de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une montée de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de basculement est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates) dans une impasse.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre le budget de perturbation (disruption budget) généré par le plancher d'un pod de SearXNG, et répartir les réplicas entre domaines de défaillance lorsque le HPA en ajoute.

**You will:** lire le PDB par défaut et ses perturbations autorisées · ajouter des contraintes de répartition topologique et les voir sur la spécification du pod · apprendre quelles valeurs de PDB bloquent les drains indéfiniment.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des contraintes TopologySpreadConstraints pour répartir les pods de manière homogène entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Si vrai (true), utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est vrai (true). |

La configuration de base possède déjà un PDB (`enable_pod_disruption_budget = true`, `pdb_min_available = "1"`, et `max_instance_count` supérieur à 1). Avec le plancher fixe d'un pod du wrapper, le HPA exécute généralement exactement un réplica, de sorte que le budget autorise **zéro** perturbation volontaire la plupart du temps.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod intègre les contraintes de répartition (un déploiement progressif est déclenché). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0 (with one pod)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

`ALLOWED DISRUPTIONS 0` signifie qu'un drain de nœud (par exemple une mise à niveau d'Autopilot) doit attendre ce pod. Le PDB et les contraintes de répartition sont vérifiés sur App_GKE ; la lecture du zéro perturbation découle du plancher fixe et n'a pas été mesurée sur SearXNG.

#### Pour aller plus loin {#explore-further-7}

- Générez de la charge jusqu'à ce que le HPA ajoute un second pod (`kubectl get hpa -n "$NS" -w`) ; `ALLOWED
  DISRUPTIONS` devient `1` pendant que deux pods s'exécutent.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement les drains de nœuds.

#### Points de vigilance {#watch-out-for-7}

- Vous ne pouvez pas faire passer le plancher à deux réplicas depuis le formulaire (Lab 4), la correction habituelle pour un budget de perturbation nul n'est donc pas disponible. Pour une application sans état (stateless) comme SearXNG, envisagez `enable_pod_disruption_budget = false` pour que les drains puissent se poursuivre ; le Deployment redémarre le pod sur un autre nœud.

#### Rétablir {#revert-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent quand le pod SearXNG est démarré, vivant et prêt — et que le test de santé de la Gateway met en miroir — et ajouter une surveillance synthétique et basée sur des métriques.

**You will:** configurer les délais des sondes et les observer sur le pod en cours d'exécution ainsi que dans le HealthCheckPolicy · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :** `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage. Exemple : &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Exemple : &#123; enabled = false, path = "/healthz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage transmise à SearXNG_Common. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à SearXNG_Common. |

Quels champs de sonde sont actifs et lus depuis le wrapper : **`startup_probe` et `liveness_probe`**. Ils sont intégrés à la configuration partagée de SearXNG, qu'App_GKE transforme en sondes de démarrage, de vivacité et de disponibilité (readiness) et copie dans le HealthCheckPolicy de la Gateway. `startup_probe_config` et `health_check_config` sont également transmis, mais le socle utilise plutôt les sondes de la configuration. Toutes ont pour valeur par défaut `/healthz`, à laquelle SearXNG répond par un code 200 sur GKE.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 5, timeout_seconds = 4, period_seconds = 8, failure_threshold = 12
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"     # must return a literal 200 for the Gateway
  initial_delay_seconds = 20, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/healthz"      # 200 on GKE; Cloud Run is the platform that intercepts it
  check_interval = "60s"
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

**Update**. Le modèle de pod change (un déploiement progressif est effectué), le HealthCheckPolicy est mis à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Résultat attendu : vivacité et disponibilité (readiness) avec `initialDelaySeconds 20`, `periodSeconds 20`, `failureThreshold 5` ; démarrage avec `periodSeconds 8`, `failureThreshold 12` ; le test de santé sur `/healthz` ; un test de disponibilité sur l'hôte `nip.io` ; votre règle. Les sondes pilotant le HealthCheckPolicy, les tests de disponibilité et les règles d'alerte sont vérifiés sur App_GKE ; le code 200 `/healthz` a été observé sur SearXNG lors d'un test précédent.

#### Pour aller plus loin {#explore-further-8}

- Modifiez plutôt `health_check_config` (disons, `path = "/nope"`) et appliquez : les sondes actives ne changent pas. C'est ainsi que l'on distingue un champ relié d'un champ inerte.
- Provoquez intentionnellement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : SearXNG renvoie 404, le kubelet redémarre le conteneur, et la Gateway marque le backend comme non sain. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Le chemin de la sonde doit renvoyer un code **200** littéral pour le test de santé de la Gateway ; le kubelet seul accepterait également une redirection.
- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable — ici l'hôte `nip.io` de la Gateway, présent dans la configuration de base.

#### Rétablir {#revert-8}

Restaurez les valeurs par défaut de `startup_probe` (`initial_delay_seconds = 10`, `timeout_seconds = 5`, `period_seconds = 10`, `failure_threshold = 6`) et de `liveness_probe` (`initial_delay_seconds = 15`, `timeout_seconds = 5`, `period_seconds = 30`, `failure_threshold = 3`), toutes deux sur `/healthz`, puis :

```hcl
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
```

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié qui utilise l'API JSON de SearXNG, et un service annexe (sibling) que l'application contacte via une URL injectée.

**Vous allez :** ajouter une paire ordonnée de jobs d'init · ajouter un CronJob qui interroge SearXNG et l'exécuter à la demande · ajouter un service annexe `nginx` et l'appeler depuis l'intérieur du conteneur SearXNG.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant l'application. SearXNG ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'init y s'achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Oui | Tâches de cluster planifiées (par ex., pour la gestion périodique du cache). |
| `additional_services` | `[]` | **Non** | Services GKE sidecar ou assistants. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

SearXNG ne comporte **aucun** job d'init, il n'y a donc pas de valeur par défaut à rappeler : tout ce que vous listez constitue l'ensemble complet.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false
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
  name     = "lab-search"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'json %{http_code}\\n' \"http://<SERVICE>.<NS>.svc.cluster.local:8080/search?q=test&format=json\""]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

Remplacez `<SERVICE>` et `<NS>` par vos valeurs (elles portent le même nom). Le CronJob appelle SearXNG à l'intérieur du cluster, de la même manière qu'un workflow n8n le ferait dans le cluster.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement de SearXNG (qui reçoit `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl get cronjob "$SERVICE-lab-search" -n "$NS"                      # SCHEDULE 0 3 * * *
kubectl create job lab-search-manual --from=cronjob/"$SERVICE"-lab-search -n "$NS"
kubectl wait --for=condition=complete job/lab-search-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-search-manual                             # json 200

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'        # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status)"
```

Attendu : `lab-dependent` démarre après l'achèvement de `lab-base`, les logs de l'exécution manuelle affichent `json 200`, et SearXNG atteint le service annexe avec le code 200 (l'image de SearXNG est en Python, `python3` est donc disponible).
L'ordre, les CronJobs et les services annexes sont vérifiés sur App_GKE ; ils ne sont pas réexécutés sur SearXNG.

#### Pour aller plus loin {#explore-further-9}

- Avec la segmentation réseau du lab 6 activée, le CronJob joint toujours SearXNG — il s'exécute dans le même espace de noms.
- Définissez `suspend = true` sur le CronJob et vérifiez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs ne sont recréés que lorsque leur définition change ; un apply sans modification laisse les jobs achevés tranquilles.
- Les pods annexes comptent pour une ResourceQuota (lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-search-manual -n "$NS"`).

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer ce que cette fonctionnalité fait ou ne fait pas, et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et relire le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un Personal Access Token GitHub (`repo`, `admin:repo_hook`) ou l'installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active un déclencheur Cloud Build pour les builds et déploiements automatisés. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est à true. |
| `github_token` | `""` | Oui | Personal Access Token GitHub. Requis lorsque enable_cicd_trigger est à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration avancée des déclencheurs. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré par Google Cloud. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **No** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les contrôle et que la politique du projet exige des attestations. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

Le mode d'application reste sur la valeur du socle `ALWAYS_ALLOW` : ce wrapper déclare `binauthz_evaluation_mode` uniquement en tant que variable de plateforme cachée et ne la transmet pas.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Update** (le formulaire prévient : pas update-safe). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations **et** que le cluster contrôle les images. Les deux sont définis dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière compris.
- Binary Authorization sur le cluster est vérifié sur App_GKE ; les chemins GitHub et Cloud Deploy nécessitent une configuration externe et sont *en mode code uniquement* pour ce module.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur de CI/CD est refusé au moment du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms par étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers survèseront au remplacement d'un pod, et comprendre que la VM NFS fournit également Redis.

**Vous allez :** déplacer le point de montage vers un nouveau chemin et un nouveau nom de volume · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` et `REDIS_HOST` · définir la limite de temps du job.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Monte le partage NFS partagé (desservi par la VM NFS `Services_GCP`) dans le pod. SearXNG est sans état (stateless) et ne requiert pas de NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom de volume pour le montage NFS (par ex., 'nfs-data-volume'). |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une auto-découverte. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Apply** (mise à jour). Le modèle de pod change et le pod est recréé (stratégie Recreate). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# The NFS server IP the module injected (REDIS_HOST stays empty while enable_redis is false)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

SearXNG lui-même n'écrit rien sur le partage — le marqueur est le seul fichier présent. Le montage NFS et le cycle écriture–redémarrage–lecture sont vérifiés sur App_GKE.

#### Pour aller plus loin {#explore-further-11}

- Définir `enable_nfs = false` alors que `enable_redis = true` et aucun `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS. Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que le NFS est critique (load-bearing) même si le partage est vide.
- Avec le partage monté, la stratégie inférée est `Recreate` ; avec `enable_nfs = false` (la valeur par défaut de SearXNG) c'est `RollingUpdate` — vérifiez `.spec.strategy.type` avant et après.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une vérification écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez plutôt un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-11}

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lorsque le déploiement est supprimé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root, et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Détermine si le module provisionne des buckets GCS. SearXNG est sans état (stateless) et ne nécessite généralement pas de stockage persistant. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée un trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur (encrypter/decrypter) au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneur. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez à 0 pour désactiver. |
| `delete_untagged_images` | `true` | Oui | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage ; cette valeur n'a donc AUCUN effet ici — vérifié en direct : définir 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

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
  # writable by SearXNG's non-root user. Read the ids first:
  #   kubectl exec -n "$NS" "$WL" -c "$APP" -- id
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Apply** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. SearXNG n'utilise pas le bucket ; il vous appartient. Les montages GCS Fuse avec options de propriété et CMEK sont vérifiés sur App_GKE.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et réécrivez. Sur un Deployment, le montage appartiendra alors à root et le processus SearXNG non root obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` configuré, le fsGroup le rend inscriptible par le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **n'est pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** connecter SearXNG à Redis, lire l'adresse de terminaison écrite par le point d'entrée dans ses paramètres, et activer le limiteur de détection de bots avec une liste autorisée pour les appelants de confiance.

**Vous allez :** activer Redis et lire les variables injectées · trouver la ligne Valkey dans les journaux du point d'entrée · activer le limiteur et observer le plan refuser l'exécution sans Redis.
**Durée :** 20 à 30 min · **Coût :** aucun (la machine virtuelle NFS partagée héberge également Redis) · **Prérequis / configuration externe :** un serveur NFS `Services_GCP` dans le projet, ou votre propre hôte Redis.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis pour la limitation du taux (rate limiting) et la détection de bots de SearXNG. Recommandé pour les déploiements exposés publiquement. Lorsqu'elle est à true et qu'aucun redis_host n'est fourni, utilise par défaut 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut 127.0.0.1 lorsque enable_redis est à true. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis écoute. (ex. : '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification du serveur Redis. Laissez vide si Redis ne nécessite pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `enable_limiter` | `false` | Oui | Active le limiteur de détection de bots de SearXNG (limitation du taux et protection contre les abus). Nécessite enable_redis. Laissez à false pour une instance privée accessible uniquement par API : le limiteur traite les appels JSON de serveur à serveur sans en-tête comme des bots et les bloque. Définissez à true sur toute instance accessible depuis l'internet public, et exonérez vos appelants avec limiter_pass_ips. |
| `limiter_pass_ips` | `[]` | Oui | Plages CIDR source exonérées de la détection de bots du limiteur, pour les appelants de serveur à serveur de confiance tels que n8n. S'applique uniquement lorsque enable_limiter est à true ; tout ce qui n'est pas listé reste soumis à la limitation du taux. (ex. : ['10.0.0.0/8']) |
| `limiter_trusted_proxies` | `[]` | Oui | Plages CIDR de proxy inverse dont l'en-tête X-Forwarded-For doit être approuvé par le détecteur de bots lors de la résolution d'une IP client. Laissez vide à moins qu'un proxy sous votre contrôle ne soit placé devant le service : nommer une plage large permet à un appelant d'usurper une adresse source autorisée et de contourner entièrement limiter_pass_ips. (ex. : ['130.211.0.0/22']) |

Fonctionnement des composants, lu à partir du code :

- SearXNG lit son adresse de terminaison Redis (qu'il appelle Valkey) **uniquement** à partir de son fichier de paramètres. Le point d'entrée prend `REDIS_URL`, réécrit le schéma en `valkey://`, ajoute `/0` si aucun numéro de base de données n'est fourni, et l'écrit dans `settings.yml` au démarrage.
- Avec `enable_redis = true` et sans mot de passe, le socle injecte `REDIS_HOST`, `REDIS_PORT` et `REDIS_URL` pointant vers `redis_host`, ou vers la machine virtuelle NFS partagée lorsque `redis_host` est vide. Le wrapper définit également un `REDIS_URL` avec un repli `127.0.0.1`, mais la valeur du socle est fusionnée après et l'emporte dès qu'un hôte est connu. **La mention « par défaut à 127.0.0.1 (sidecar) » dans la description des variables ne correspond pas à la réalité :** il n'y a pas de sidecar Redis, et le plan refuse `enable_redis = true` à moins que `redis_host` ne soit défini, que `enable_nfs` ne soit activé, ou qu'un serveur NFS ne soit détectable.
- Lorsque `redis_auth` est défini, le socle cesse d'injecter `REDIS_URL`, et la configuration SearXNG partagée fournit un `REDIS_URL` contenant le mot de passe sous forme de référence Secret Manager. Cette URL est construite à partir de `redis_host` ou `127.0.0.1` — **et non** de l'adresse NFS — de sorte qu'un mot de passe nécessite un `redis_host` explicite.
- `enable_limiter` devient `SEARXNG_LIMITER` ; le point d'entrée l'écrit dans `settings.yml` et refuse de démarrer si le limiteur est activé sans Redis. Le wrapper fait en outre échouer le **plan** lorsque `enable_limiter = true` et `enable_redis = false`.
- Avec le limiteur activé, `limiter_pass_ips` et `limiter_trusted_proxies` sont écrits dans `limiter.toml` sous les formes `pass_ip` et `trusted_proxies` ; `link_token` reste désactivé afin de ne pas forcer les clients API à passer par un aller-retour dans le navigateur.

#### Étape 1 — Configurer {#step-1--configure-13}

Soumettez d'abord le limiteur seul pour observer la garde :

```hcl
enable_limiter = true
enable_redis   = false
```

Puis la combinaison fonctionnelle :

```hcl
enable_redis     = true
redis_host       = ""                 # empty: the shared NFS VM, which co-hosts Redis
enable_limiter   = true
limiter_pass_ips = ["10.0.0.0/8"]     # in-cluster and VPC callers, e.g. n8n
```

#### Étape 2 — Appliquer {#step-2--apply-13}

La première soumission échoue au stade du **plan** avec `enable_limiter = true requires enable_redis = true` ; rien n'est modifié. La seconde redémarre le pod (~5 min).

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' \
  | grep -E "REDIS|SEARXNG_LIMITER"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="value(networkInterfaces[0].networkIP)"
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "searxng-rad-entrypoint"
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /etc/searxng/limiter.toml
```

Attendu : `REDIS_HOST` égal à l'IP de la machine virtuelle NFS, `REDIS_URL=redis://<that IP>:6379`, `SEARXNG_LIMITER=true`, `SEARXNG_LIMITER_PASS_IPS=10.0.0.0/8` ; les lignes du point d'entrée `valkey url set to valkey://<that IP>:6379/0` et `limiter ON; …` ; et un `limiter.toml` avec votre `pass_ip`. L'injection Redis du socle est vérifiée sur App_GKE ; **le limiteur en lui-même n'a jamais été testé en conditions réelles** sur ce module, son comportement doit donc être interprété comme ce que le code prédit.

#### Pour aller plus loin {#explore-further-13}

- **Ce que le limiteur observe.** Via la passerelle (Gateway), la connexion de SearXNG provient de l'interface front-end de Google, et l'adresse réelle du client arrive dans `X-Forwarded-For`, à laquelle le front-end l'**ajoute**. Lorsque `limiter_trusted_proxies` est vide, SearXNG utilise l'adresse de connexion, de sorte que les appelants publics lui apparaissent identiques. Faire confiance aux plages du front-end amène SearXNG à lire `X-Forwarded-For` ; les mesures de ce dépôt ont montré qu'il prend l'entrée la plus à **gauche**, qu'un appelant peut définir. Les appels provenant de l'intérieur du cluster (le CronJob du lab 11) arrivent directement, de sorte que `limiter_pass_ips = ["10.0.0.0/8"]` est l'élément qui a le plus de chances de fonctionner comme prévu. Rien de tout cela n'a été mesuré sur SearXNG.
- Avec un mot de passe : définissez `redis_auth` **et** un `redis_host` explicite, appliquez, puis lisez à nouveau `REDIS_URL` — il s'agit désormais d'une référence à un Secret Kubernetes.

#### Points de vigilance {#watch-out-for-13}

- **Ne définissez jamais `limiter_trusted_proxies` sur une plage large** telle que `0.0.0.0/0` : cela indique au détecteur de bots de faire confiance à un `X-Forwarded-For` fourni par l'appelant, permettant ainsi à n'importe qui de revendiquer une adresse figurant sur la liste des autorisés.
- Avec le limiteur activé, les appels API sans en-tête sont traités comme des bots à moins que leur source ne corresponde à `limiter_pass_ips`.

#### Rétablir {#revert-13}

```hcl
enable_limiter          = false
limiter_pass_ips        = []
limiter_trusted_proxies = []
enable_redis            = false
redis_host              = ""
redis_auth              = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de SearXNG et les gardes au moment du plan qui garantissent sa cohérence.

**Vous allez :** confirmer depuis le pod en cours d'exécution qu'il n'y a pas de base de données · observer le plan refuser un type de base de données, des extensions et une rotation de mot de passe.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Type de base de données Cloud SQL. SearXNG n'utilise pas de base de données — ce paramètre doit rester 'NONE'. |
| `application_database_name` | `"searxngdb"` | Oui | Nom de la base de données. Ne s'applique pas à SearXNG. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservée par compatibilité et INERTE : la modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"searxnguser"` | Oui | Utilisateur de la base de données. Ne s'applique pas à SearXNG. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERT : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de base de données généré aléatoirement. Non utilisé par SearXNG. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données conserve l'ancienne, et l'ancienne version est détruite, ce qui rend tout retour arrière impossible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job de création de la base de données (db-create) soit relancé manuellement (il est idempotent). Ceci N'EST PAS le même mécanisme que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Active les extensions PostgreSQL. Ne s'applique pas à SearXNG. |
| `postgres_extensions` | `[]` | Oui | Extensions PostgreSQL à installer. Ne s'applique pas à SearXNG. |
| `enable_mysql_plugins` | `false` | Oui | Active les plugins MySQL. Ne s'applique pas à SearXNG. |
| `mysql_plugins` | `[]` | Oui | Plugins MySQL à installer. Ne s'applique pas à SearXNG. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique des secrets. Ne s'applique pas à la clé de session de SearXNG. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation d'un secret avant de redémarrer les pods. (ex. : 90) |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant l'utilisateur de la base de données. |

`database_type = "NONE"` est appliqué par le module : sa propre vérification au moment du plan refuse toute autre valeur (« SearXNG does not use a database »), de sorte que les paramètres d'extension, de plugin, de rotation et d'alias de ce groupe n'ont aucun effet. `application_database_name` et `application_database_user` ne modifient rien sur aucun module — la base de données serait nommée d'après le service.

#### Étape 1 — Configurer {#step-1--configure-14}

Soumettez chacun de ces éléments individuellement et lisez l'erreur du plan :

```hcl
database_type = "POSTGRES"                   # refused by SearXNG's own check
```

```hcl
enable_auto_password_rotation = true         # refused: requires a database
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Chaque soumission échoue au stade du **plan** ; rien n'est modifié.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "DB_HOST=[$DB_HOST] DB_NAME=[$DB_NAME]"'
```

Attendu : uniquement le conteneur SearXNG, et des variables de base de données vides ou inutilisées. La configuration sans base de données est vérifiée sur Homepage_GKE (exécution représentative du 18/11/2026).

#### Points de vigilance {#watch-out-for-14}

- Rien à rétablir : les soumissions refusées n'ont rien modifié.

#### Rétablir {#revert-14}

Rien à rétablir.

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données n'a rien à sauvegarder ici, et ce qu'il y a à conserver à la place.

**Vous allez :** observer le plan refuser une restauration · identifier ce qui rend un déploiement SearXNG reproductible.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression cron pour les jobs de sauvegarde. SearXNG est sans état (stateless) ; cela s'applique uniquement si des sauvegardes sont configurées. |
| `backup_retention_days` | `7` | Yes | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'importation unique lors du déploiement. Non applicable à SearXNG. |
| `backup_source` | `"gcs"` | Yes | Type de source de sauvegarde. Non applicable à SearXNG. |
| `backup_format` | `"sql"` | Yes | Format de fichier de sauvegarde. Non applicable à SearXNG. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à restaurer dans le bucket de sauvegardes de ce déploiement (gs://gcs-&lt;service>-backups/). Un nom de fichier simple, pas une URI gs:// : le module construit l'URI lui-même. Téléchargez le fichier dans ce bucket avant d'activer l'importation. Utilisé uniquement lorsque enable_backup_import est à true (par ex., 'backup.sql', '2024-01-15-dump.sql.gz'). |

SearXNG n'a pas de base de données, pas de disque propre, pas de disque partagé et pas de bucket. Le module socle ne crée donc aucun job de sauvegarde (ni `db-export` ni `files-export`) : `backup_schedule` et `backup_retention_days` n'ont rien à exécuter, et le bucket de sauvegardes `gcs-$SERVICE-backups` reste vide. `enable_backup_import = true` est refusé au moment du plan, car il n'y a rien à restaurer.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_backup_import = true
```

#### Étape 2 — Appliquer {#step-2--apply-15}

Le plan échoue avec le message `enable_backup_import = true, but this site has no database, no disk
of its own, no shared disk and no bucket of its own: there is nothing to restore into`. Rien ne change. *Lu à partir du code du module socle (`App_GKE/validation.tf`, règle 6) ; non exécuté sur SearXNG.*

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                     # no …-db-export, no …-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

Il n'y a rien de SearXNG à restaurer. Ce qui rend un déploiement SearXNG reproductible, c'est sa configuration (les valeurs du formulaire, `environment_variables` et le secret `SEARXNG_SECRET`), que vous pouvez relire avec `gcloud secrets versions access latest --secret="secret-$SERVICE-searxng-key"`.

#### Points de vigilance {#watch-out-for-15}

- L'historique de recherche et les préférences résident dans les navigateurs des utilisateurs (cookies), pas sur le serveur.

#### Rétablir {#revert-15}

Définissez `enable_backup_import = false` si vous l'avez modifié.

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre pourquoi les scripts SQL personnalisés sont refusés sur SearXNG, qui ne possède pas de base de données SQL.

**Vous allez :** soumettre les paramètres et lire la vérification de sécurité au moment du plan.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à SearXNG (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket GCS pour les scripts SQL. Non applicable à SearXNG. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Non applicable à SearXNG. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécute les scripts SQL en tant qu'utilisateur de base de données root. Non applicable à SearXNG. |

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

Le plan échoue avec `enable_custom_sql_scripts = true requires database_type to be set to a valid
database engine (not "NONE")`. Rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-16}

`kubectl get jobs -n "$NS"` ne montre aucun Job `custom-sql-scripts`.

#### Points de vigilance {#watch-out-for-16}

- Rien à annuler.

#### Rétablir {#revert-16}

`enable_custom_sql_scripts = false`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** relire l'équilibreur de charge Gateway API par l'intermédiaire duquel SearXNG est publié par défaut, son certificat `nip.io` et sa sonde de santé, et l'exposer sur votre propre domaine.

**Vous allez :** inspecter la passerelle (Gateway), la route, le certificat et la sonde de santé créés par la configuration de base · ajouter votre propre domaine · comprendre l'effet d'un renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel du temps) · **Coût :** un équilibreur de charge d'application externe mondial et une IP statique mondiale — déjà inclus dans la configuration de base · **Prérequis / configuration externe :** un domaine et la possibilité de créer un enregistrement `A` DNS, si vous utilisez votre propre domaine.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Tags réseau appliqués aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster choisit les tags de ses machines. |
| `enable_custom_domain` | `true` | **No** | Fournit un Ingress Kubernetes pour le routage de domaines personnalisés. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est à true (par ex., ['search.example.com']). |
| `reserve_static_ip` | `true` | Yes | Fournit une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

La configuration de base dispose déjà de `enable_custom_domain = true`, `application_domains = []` et `reserve_static_ip = true`, qui fournissent une passerelle sur une IP mondiale réservée avec un certificat pour `<a-b-c-d>.nip.io`.

#### Étape 1 — Configurer {#step-1--configure-17}

Lisez d'abord la configuration de base (Étape 3). Ensuite, pour utiliser votre propre domaine :

```hcl
application_domains = ["search.example.com"]
```

Après l'apply, créez un enregistrement `A` pointant vers l'IP de la passerelle.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update**. Un certificat pour votre domaine est ajouté à la mappe de certificats. Comptez environ 5 minutes, puis jusqu'une heure pour que le certificat soit valide une fois que le DNS pointe vers la passerelle.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # nip.io ACTIVE; your domain PROVISIONING -> ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /healthz
kubectl get svc "$SERVICE" -n "$NS"                            # ClusterIP, no external IP
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'
curl -s -o /dev/null -w "%{http_code}\n" "https://search.example.com/healthz"   # once ACTIVE
```

Résultat attendu : les objets Gateway, un certificat nip.io `ACTIVE`, une sonde de santé sur `/healthz`, un Service `ClusterIP`, et — une fois le DNS et le certificat prêts — le code 200 sur votre domaine. Le chemin de la passerelle, le certificat nip.io et le domaine personnalisé sont vérifiés sur App_GKE ; la passerelle par défaut sur SearXNG n'a pas fait l'objet d'une mesure séparée.

#### Pour aller plus loin {#explore-further-14}

- **Désactivation de la passerelle (non update-safe) :** `enable_custom_domain = false` supprime la passerelle et le certificat et transforme le Service en un `LoadBalancer` L4 régional sur `$SERVICE-lb-ip`, desservant du HTTP en clair sur le port de service 8080. Vous perdez HTTPS, IAP (Lab 20) et Cloud Armor (Lab 21).
- **Renommage de l'IP statique (non update-safe) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-17}

- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste à l'état `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la passerelle.
- `network_tags` est décrit comme ciblant les règles de pare-feu ; sa modification n'a aucun effet visible sur le pod ou les nœuds.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous avez créé.

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à SearXNG.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway, déjà présente dans le socle de base ; `enable_cdn = false`. Vous pouvez lire ce lab sans configuration externe — la vérification au plan-time de l'étape 2 se déclenche sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy pour exiger une authentification par identité Google avant d'accéder à SearXNG. Recommandé pour les déploiements internes. |
| `iap_authorized_users` | `[]` | Oui | Liste d'autorisation des utilisateurs IAP. Accorde l'accès aux utilisateurs via IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Liste d'autorisation des groupes IAP. Accorde l'accès aux groupes via IAP. (ex. : ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | Adresse e-mail du support affichée sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services → Écran de consentement OAuth) : configurez-le (type *Interne* si votre projet est dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services → Identifiants → Créer des identifiants → ID client OAuth), type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
3. Copiez l'ID client et le secret.

#### Étape 2 — Configurer {#step-2--configure}

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID client et le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided."* Renseignez-les ensuite et cliquez sur **Update** (Mettre à jour). ~5–10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/search?q=test&format=json"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `$URL` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez la page de recherche SearXNG. L'IAP sur la Gateway est vérifié sur App_GKE et n'est pas réexécuté sur SearXNG.

#### Pour aller plus loin {#explore-further-15}

- Essayez d'activer `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### Points de vigilance {#watch-out-for-18}

- **L'IAP bloque les appelants d'API** qui ne peuvent pas se connecter — un workflow n8n appelant l'API JSON via l'URL publique reçoit la redirection de connexion. Pointez les appelants internes au cluster vers l'adresse de cluster du Service (`http://$SERVICE.$NS.svc.cluster.local:8080`), qui ne passe pas par l'IAP.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le comportement de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le Lab 19) · trouver la règle associée au service backend de la Gateway · voir les sondes SQLi/XSS passer de 200 à 403 · activer Cloud CDN hors bande (out-of-band).
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une règle Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend GKE Ingress pour la protection WAF et DDoS. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur le backend GKE Ingress. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (avertissement : `enable_cloud_armor` n'est pas update-safe). Le socle de base SearXNG possède déjà la Gateway. Si vous l'avez désactivée (Lab 19), elle est créée maintenant avec un certificat `nip.io` et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/search?q=test&format=json"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez CDN vous-même (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-16}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/healthz"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- Le WAF lit les requêtes de recherche comme n'importe quelle autre requête : une recherche légitime contenant du texte ressemblant à du SQL ou à un script peut être refusée avec un code 403. Vérifiez les logs de la règle avant d'assouplir une règle.
- Cloud Armor, le blocage basé sur le débit et le commutateur CDN hors bande sont vérifiés sur App_GKE et ne sont pas réexécutés sur SearXNG.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (section *Explore further* du Lab 19) n'est pas protégée.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée ; la Gateway reste présente, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet, et comprendre comment le module crée (ou refuse honnêtement de créer) un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle Administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement lorsqu'elles sont vides. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont enregistrées mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie VPC-SC. Découvert automatiquement lorsqu'il est vide. |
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

**Update** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"     # a pod start reads SEARXNG_SECRET through the sync; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est passé plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

La journalisation d'audit et le chemin d'omission de VPC-SC sont vérifiés sur App_GKE.

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM & Admin → Audit Logs** (IAM et administration > Journaux d'audit), consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux de simulation (dry-run) peut interrompre simultanément les tirages d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}


1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler et budget de perturbation (disruption budget) :

   ```bash
   kubectl get deploy,pods,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Mettre à l'échelle** en modifiant `max_instance_count` et en cliquant sur **Update** (Mettre à jour) ; la limite inférieure reste fixée à un pod
   (Lab 4). Un `kubectl scale` manuel est supplanté par le HPA.

3. **Mettre à jour SearXNG** en modifiant `application_version` via **Update** (Mettre à jour) ; une nouvelle image est construite et les
   pods basculent (`RollingUpdate`, sans interruption). Répétez ensuite la vérification JSON de la tâche 2. Si la version reste inchangée,
   une reconstruction peut nécessiter `kubectl rollout restart "$WL" -n "$NS"` pour atteindre les pods (Lab 3).

4. **Redémarrer les pods** pour prendre en compte un secret pivoté ou une image republiée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Inspecter les secrets et le stockage :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Surveiller la réputation des sorties.** Chaque recherche transite par le Cloud NAT du projet. Si un
   moteur amont commence à refuser SearXNG, cela se traduit par moins de résultats, et non par une erreur dans la sonde de
   santé du pod.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}


1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # SearXNG's log, incl. upstream engine errors
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="searxng"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards** et le tableau de bord
   GKE créé par le module (intitulé `GKE Application …`, voir Lab 3), et examinez **Alerting →
   Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité, Lab 10).

3. **Vue de l'équilibreur de charge** — **Network services → Load balancing** (Services réseau > Équilibrage de charge) affiche le taux de requêtes, la latence et
   la santé du backend pour la passerelle (Gateway), et les décisions Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge
   (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance les plus probables sur ce module.

- **`format=json` renvoie 403 alors que la page HTML fonctionne :** le pod exécute l'image
  SearXNG standard. Vérifiez que `container_image_source` est `custom` et que `/etc/searxng/settings.rad.yml` existe
  dans le pod (Lab 4). C'était le défaut corrigé lors d'un test précédent.
- **Les recherches ne renvoient aucun résultat :** SearXNG est actif mais ne peut pas joindre les moteurs. Vérifiez le trafic sortant — le
  NetworkPolicy (Lab 6) et Cloud NAT — et lisez le journal du pod pour identifier les erreurs propres à chaque moteur.
- **Pod non Ready / CrashLoopBackOff :**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  Une ligne de journal `FATAL: the limiter is enabled but REDIS_URL is unset` signifie que le limiteur est activé sans
  Redis (Lab 15). `exitCode 137` avec `reason: Error` est un **arrêt par la sonde**, et non un dépassement de mémoire (OOM).
- **Redis configuré mais SearXNG ne peut pas se connecter :** avec `redis_auth` défini et sans `redis_host`, l'URL
  comportant le mot de passe pointe vers `127.0.0.1`, où rien n'écoute (Lab 15).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour
  le certificat. Si le problème persiste, testez `/healthz` sur le pod — la passerelle nécessite un code HTTP 200 littéral.
  `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la
  réponse HTTP à travers l'équilibreur de charge.
- **Un paramètre a été appliqué ("applied") mais rien n'a changé :** `min_instance_count`, `application_display_name`,
  `application_description`, `health_check_config`, `startup_probe_config` et
  `binauthz_evaluation_mode` n'atteignent pas le déploiement sur ce module ; `service_annotations` et
  `service_labels` s'appliquent uniquement lors de la création.
- **Échec de la construction de l'image :** consultez **Cloud Build → History** (Cloud Build > Historique) ; la charge de travail conserve son image précédente.

Consultez la section *Configuration Pitfalls* (Pièges de configuration) du guide de configuration pour connaître les spécificités de chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}


Sur la page **Deployments** (Déploiements), ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete** (Supprimer)). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (à partir de la même boîte de dialogue **Delete** (Supprimer)) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé — la charge de travail Kubernetes et l'espace de noms, le secret `SEARXNG_SECRET`, le bucket de sauvegardes, la passerelle, le certificat et l'adresse IP statique, toute stratégie Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici. SearXNG ne stocke aucune donnée utilisateur, il n'y a donc rien à sauvegarder au préalable.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaims (et leurs disques) si vous avez rétabli le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-search-manual` | Supprimé avec l'espace de noms |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; détruisez les versions de clés dans **Security → Key Management** (Sécurité > Gestion des clés) si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** (API et services > Identifiants) |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; stratégie de projet | Partagés avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels commutateurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement partagé Services_GCP pour le projet cible. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la VM NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, jamais quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsqu'il est défini sur true, le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image SearXNG par défaut. (par ex. 'us-docker.pkg.dev/my-project/my-repo/searxng:latest') |
| `container_build_config` | voir `variables.tf` | Oui | Dockerfile/Context pour les builds personnalisés. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_uri` | `""` | **Non** | Non utilisé : l'importation lit backup_file, un nom de fichier simple dans le bucket de sauvegardes. Définir ceci ne change rien ; la variable est conservée pour que les configurations existantes puissent toujours être analysées. |
| `resource_creator_identity` | voir `variables.tf` | Oui | E-mail du SA (compte de service) créateur utilisé pour les liaisons IAM. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service à emprunter (impersonate) lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts. Utilise par défaut le répertoire de scripts intégré du module lorsqu'il est vide. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `ingress_settings` | `"all"` | Oui | Paramètres d'Ingress. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Oui | Paramètre de sortie (egress) VPC. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `display_name` | `"SearXNG Search"` | Oui | Nom lisible par l'homme pour le déploiement SearXNG. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement SearXNG. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | CIDR pour le sous-réseau GKE intégré (inline) lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de se bloquer jusqu'à l'expiration du délai global du build. Réglez cette valeur au moins sur la propre durée d'exécution du job plus une marge. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transféré par ce module, donc le définir n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps réel (wall-clock) pour un Job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction importe : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même modèle inerte que job_execution_wait_timeout. |

## Vue d'ensemble {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Identité de l'application | Voir quels champs d'identité parviennent au déploiement, épingler `application_version` à une version de SearXNG et apprendre quel nom ne doit jamais changer |
| Lab 4 — Runtime et mise à l'échelle | Augmenter le plafond de mise à l'échelle automatique, comprendre pourquoi le plancher reste à un pod et apprendre quels paramètres de runtime prennent effet uniquement à la création |
| Lab 5 — Variables d'environnement et secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes |
| Lab 6 — Backend GKE et cluster | Verrouiller l'espace de noms avec une NetworkPolicy, prouver que SearXNG atteint toujours les moteurs de recherche et dessert le trafic via la Gateway, et affiner les délais d'arrêt et de déploiement (rollout) |
| Lab 7 — StatefulSet / PVC | Convertir le Deployment en StatefulSet avec un disque par pod, et voir pourquoi une application sans état (stateless) n'en tire aucun avantage |
| Lab 8 — Quota de ressources | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota dimensionné pour que les mises à jour progressives (rolling updates) fonctionnent toujours |
| Lab 9 — Fiabilité | Lire le budget de perturbation (disruption budget) généré par un plancher à un pod et ajouter des contraintes de répartition par zone |
| Lab 10 — Observabilité | Ajuster les sondes `/healthz` qui pilotent également la vérification de santé de la Gateway, ajouter un test de disponibilité (uptime check) et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié qui interroge l'API JSON et un service compagnon que l'application atteint par une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — Stockage NFS | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage et voir pourquoi SearXNG n'écrit jamais là-bas |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non-root SearXNG et le chiffrer avec CMEK |
| Lab 15 — Cache Redis | Connecter SearXNG à Redis, lire l'endpoint que le point d'entrée écrit dans ses paramètres et activer le limiteur de détection des bots |
| Lab 16 — Backend de base de données | Comprendre la configuration « sans base de données » de SearXNG et les gardes au moment du plan qui la maintiennent cohérente |
| Lab 17 — Sauvegarde et maintenance | Voir pourquoi la sauvegarde de la base de données n'a rien à sauvegarder ici, et ce qu'il y a à conserver à la place |
| Lab 18 — Scripts SQL personnalisés | Voir pourquoi les scripts SQL personnalisés sont refusés sur SearXNG, qui ne possède pas de base de données SQL |
| Lab 19 — Accès et mise en réseau | Relire l'équilibreur de charge Gateway par lequel SearXNG est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajouter votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google devant SearXNG avec IAP et voir l'impact sur les appelants d'API |
| Lab 21 — Cloud Armor et CDN | Joindre un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et limite le débit, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls et journalisation d'audit | Activer la journalisation d'audit du projet ; examiner un périmètre VPC Service Controls en mode simulation (dry-run) |
