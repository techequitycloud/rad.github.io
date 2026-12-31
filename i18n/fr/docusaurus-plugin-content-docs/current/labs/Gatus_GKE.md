---
title: "Gatus sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Gatus sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Gatus_GKE.md @ ce7fdd13 sha256:bdf1f206476f -->

# Gatus sur GKE Autopilot — Guide de lab {#gatus-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Gatus_GKE)**

## Vue d’ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 30 à 45 minutes, principalement consacré au build de l'image et au premier déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; l'ensemble du lab de bout en bout environ 8 heures.

Gatus est une page de statut et un moniteur de santé open source écrit en Go : il interroge une liste d'points de terminaison selon son propre calendrier, évalue les conditions sur chaque réponse (code de statut, temps de réponse, contenu du corps) et affiche les résultats sur un tableau de bord public. Le module **Gatus sur GKE Autopilot** construit une image de wrapper légère avec Cloud Build (`FROM ghcr.io/twin/gatus:<tag>`, le tag étant tiré de `application_version` ; la valeur par défaut `latest` résout vers le tag épinglé `v5.36.0`) et l'exécute sous forme de **Deployment** à réplica unique sur le cluster GKE Autopilot partagé, en écoute sur le port **8080**, derrière un Service Kubernetes `LoadBalancer` qui répond en HTTP simple sur le port 80 à une adresse IP externe éphémère. Le wrapper ajoute uniquement le `config.yaml` du module à `/config/config.yaml` et un répertoire `/data` vide ; l'image amont est sans distribution (distroless, **pas de shell**), il n'y a donc pas de script de point d'entrée — et un `kubectl exec` dans le conteneur Gatus ne peut pas exécuter `sh`, `ls` ou `curl`. Ce guide lit plutôt Gatus de l'extérieur : son API, la spécification du pod et un pod de débogage jetable.

Le `config.yaml` préparé définit **un exemple d'point de terminaison** — `https://example.org`, vérifié toutes les 5 minutes pour un code HTTP 200 et une réponse inférieure à 5 000 ms — et stocke l'historique dans SQLite à `/data/data.db`, sur un disque qui lui est propre par défaut. Ce lab commence sans ce disque, l'**historique recommence donc à chaque remplacement du pod**, jusqu'au Lab 7. Gatus force le mode journal WAL de SQLite, que SQLite ne prend pas en charge sur les systèmes de fichiers réseau, le module ne propose donc pas NFS comme solution ; sur GKE, la méthode sûre pour conserver l'historique est un **disque persistant en mode bloc** par pod (Lab 7). Il n'y a pas de base de données, pas de secret, pas de montage de bucket et pas de job d'initialisation ; tout le reste — réseau, identité, sécurité et surveillance — provient du socle App_GKE.

> **Le produit de Gatus est une boucle d'arrière-plan.** Les vérifications s'exécutent sur des minuteurs à l'intérieur du processus, sans requête entrante. Sur GKE, le pod continue de tourner qu'il y ait des visiteurs ou non, ce qui est nécessaire pour un moniteur. Maintenez-le à **exactement un réplica** (`min_instance_count = max_instance_count =
> 1`) : chaque réplica exécute chaque vérification, un second réplica double donc les sondes et les alertes tout en conservant son propre historique séparé.

> **Modifier ce que Gatus surveille implique de reconstruire l'image.** Les points de terminaison, les alertes et le contrôle d'accès résident dans `config.yaml`, intégré à l'image à partir du répertoire `scripts` de la configuration de l'application Gatus ; Gatus ne dispose d'aucune interface de modification ni d'API de rechargement. Le tableau de bord n'a **pas de connexion par défaut** : toute personne qui accède à l'adresse voit chaque point de terminaison et ses résultats.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non l'écriture de vérifications Gatus. C'est de nombreux labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  la preuve que les propres vérifications de Gatus s'exécutent. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers configurer → apply → vérifier → explorer → revenir en arrière (rollback). Plusieurs groupes (13, 15 à 17) configurent des éléments que cette application n'utilise pas — NFS, Redis, une base de données SQL ; ces labs montrent ce que fait le module à la place.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Task 1 | 1 | Déployer Gatus avec les valeurs par défaut, prouver que ses vérifications s'exécutent et trouver chaque ressource créée | 30–45 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Gatus, le maintenir à exactement un réplica et apprendre quels paramètres d'exécution prennent effet uniquement lors de la création | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google devant le tableau de bord public avec IAP | 30–40 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Ajouter des variables d'environnement et des secrets pour `config.yaml`, isoler l'espace de noms avec une NetworkPolicy et ajuster l'exposition du Service ainsi que le calendrier de déploiement (rollout) | 25–30 min | Non | Créer un secret (illustré) |
| [Lab 7](#lab-7--stateful-workloads--backups-group-7) | 7 | Déplacer l'historique des vérifications de Gatus sur un disque bloc par pod et **prouver** qu'il survit au remplacement d'un pod | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un moniteur à réplica unique n'obtient pas de PodDisruptionBudget et ajouter des contraintes de répartition topologique (topology spread constraints) | 20 min | Oui (un deuxième pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes sur `/health` (qui pilotent également la vérification de santé de la Gateway) et ajouter un test de disponibilité (uptime check) qui surveille Gatus de l'extérieur | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--jobs--services-group-11) | 11 | Exécuter des Jobs d'initialisation ordonnés, un CronJob qui lit l'API de statut de Gatus et un service secondaire que Gatus peut surveiller | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; parcourir le build piloté par GitHub qui constitue également la méthode pour livrer un nouveau `config.yaml` | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton (token)** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Voir l'impact des champs NFS sur l'historique SQLite de Gatus et comprendre pourquoi le module désactive le NFS par défaut | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, vérifier le montage depuis la spécification du pod et le chiffrer avec CMEK | 30 min | Petit (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir précisément quelles variables Redis le module injecte — sur une application qui n'utilise pas Redis | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Constatez que Gatus n'a pas de base de données, et pourquoi le champ `database_type` du formulaire est le seul champ de base de données ici qui provisionnerait quelque chose | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup-import-group-17) | 17 | Comprendre pourquoi l'import de sauvegarde n'a rien à traiter et lire le refus au moment du plan | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Gatus sur GKE Autopilot depuis la plateforme RAD, prouver que ses propres tests s'exécutent
  et localiser chaque ressource qu'il provisionne.
- Expliquer pourquoi un moniteur doit exécuter exactement un réplica, où vivent sa configuration
  et son historique de tests, et comment faire en sorte que l'historique survive au remplacement d'un pod.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification
  a pris effet en relisant l'objet déployé — sans shell dans le conteneur Gatus.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module). Vous n’avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s’il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l’autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="gatus"              # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # the baseline workload is a Deployment
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Deux autres variables proviennent du déploiement en cours d'exécution et sont définies dans la tâche 1 : `LB_IP` (l'IP
externe du Service) et `URL`.

Comme l'image Gatus n'a pas de shell, ce guide utilise un pod de débogage éphémère chaque fois qu'il a besoin
d'inspecter l'intérieur du cluster :

```bash
kdebug() { kubectl run "dbg-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl:8.10.1 --command -- sh -c "$1"; }
```

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Sécurité des mises à jour (Update-safe ou non).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ signalé comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce fanion affiche un avertissement avant toute modification, car celle-ci peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement de production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis procédez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel (bring-your-own project).
- **La validation lors du plan fait partie de l'apprentissage.** Si une combinaison n'est pas valide, la mise à jour échoue à l'étape du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs montrent délibérément un tel cas.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis faites **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifier en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture–redémarrage–lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués en vert sans rien modifier (mentionné dans la section *Watch out for* de chaque lab). Un apply réussi (vert) n'est pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

> **Un paramètre à modifier pour ce lab : `stateful_pvc_enabled = false`.** Par défaut, le module conserve l'historique des tests sur disque.
> Le lab démarre sans, afin que le lab 7 puisse montrer la différence. Sur un site que vous utilisez, laissez-le activé.

La base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous offrent : un pod Gatus (limites de 1 vCPU / 512 Mo) dans un **Deployment**, avec
`min_instance_count = max_instance_count = 1` (un HPA épinglé à un réplica) ; un Service `LoadBalancer`
sur le port 80 avec une IP externe **éphémère** (`reserve_static_ip = false`, sans Gateway) ;
pas de disque persistant, l'historique réside donc sur le propre disque du pod ; et un bucket, `gcs-<service>-backups`,
que le socle crée pour chaque déploiement. Il n'y a pas de base de données Cloud SQL, pas de Redis, pas
de montage NFS, pas de secret et pas de job d'initialisation.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Gatus (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut. Si un déploiement Gatus s'exécute déjà sur le même tenant dans ce projet — y compris la variante Cloud Run, qui partage les noms du tenant — définissez `tenant_id` avec une valeur distincte et mettez à jour `TENANT` dans vos variables de shell. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les logs en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis construit l'image
   avec Cloud Build (`FROM ghcr.io/twin/gatus:v5.36.0` pour le `latest` par défaut, plus
   `config.yaml`), crée l'espace de noms, le bucket, le Deployment et le Service. Un premier
   déploiement prend environ **20 à 35 minutes**.

   > Sur un cluster tout neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes ne soient
   > enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ;
   > attendez-vous à deux phases d'apply dans les logs. C'est également cette seconde passe qui récupère l'adresse IP du LoadBalancer
   > pour la sortie `service_url`.

3. Lorsque le déploiement affiche un succès, réexécutez le bloc de variables shell de la section **Prérequis** afin
   que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez les ressources de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,pvc,jobs,cronjobs -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` avec un pod Ready, un Service `LoadBalancer` `$SERVICE` avec une
   adresse IP externe, un HPA avec `MINPODS 1  MAXPODS 1`, pas de PodDisruptionBudget (le module l'ignore
   quand `max_instance_count` vaut 1), pas de PVC, et pas de Jobs ou CronJobs.

4. Recherchez l'adresse publique. Les **sorties** (Outputs) du déploiement affichent `service_url` ; vous pouvez également la lire
   depuis le Service :

   ```bash
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export URL="http://${LB_IP}"
   echo "$URL"
   ```

   Il s'agit de HTTP simple sur une IP éphémère : elle change si le Service est recréé. Le lab 19 ajoute une
   Gateway avec un certificat HTTPS, ou une IP réservée.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé et tableau de bord.** `/health` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness) :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"         # expect: 200
   curl -s "${URL}/" | grep -o "<title>[^<]*</title>"
   ```

   Attendez-vous à `200` et au titre `Health Dashboard | Gatus`. *Le titre et un code 200 sur `/` ont
   été enregistrés sur ce module lors d'un test précédent.* Si `LB_IP` est
   vide, l'équilibreur de charge est toujours en cours de provisionnement ; accédez au pod entre-temps avec
   `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80` et utilisez `http://localhost:8080`.

2. **Prouvez que les propres tests de Gatus s'exécutent** — une page qui se charge prouve seulement que le serveur web
   est opérationnel :

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; \
   [print(e['name'], len(e.get('results') or []), (e.get('results') or [{}])[-1].get('success')) for e in json.load(sys.stdin)]"
   ```

   Attendez-vous à une ligne : `example`, le nombre de résultats jusqu'à présent, et `True`. *Un test précédent a enregistré cette
   API répondant 200 avec l'unique point de terminaison d'exemple et un dernier résultat réussi.* Les résultats arrivent
   toutes les 5 minutes (`interval` de l'exemple).

3. **Sondez le pod de la même manière que kubelet** — depuis l'intérieur du cluster, sur l'IP du pod, sans
   suivre les redirections :

   ```bash
   POD_IP=$(kubectl get pods -n "$NS" -l app="$APP" -o jsonpath='{.items[0].status.podIP}')
   kdebug "curl -s -o /dev/null -w '%{http_code}\n' http://$POD_IP:8080/health"   # 200
   ```

4. **Lisez le câblage** (le conteneur n'a pas de shell, lisez donc la spécification, pas l'environnement) :

   ```bash
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}{.spec.template.spec.containers[0].ports}{"\n"}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}{.spec.strategy.type}{"\n"}'
   ```

   Attendu : l'image provenant de l'Artifact Registry de votre projet, le port de conteneur `8080`, le chemin de vivacité `/health` et la stratégie `RollingUpdate` (déduite, car NFS est désactivé).

5. **L'historique n'est pas encore durable.** Notez le nombre de résultats de l'étape 2, puis remplacez le pod et relancez l'étape 2 :

   ```bash
   kubectl delete pod -n "$NS" -l app="$APP" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   Le compteur repart à un — le fichier SQLite de l'ancien pod a disparu avec lui. Le lab 7 corrige cela.
   *Code uniquement ; les enregistrements de test n'ont pas testé le remplacement d'un pod.*

Il n'y a pas de connexion au premier lancement : le tableau de bord est public et en lecture seule. Le lab 5 y ajoute une connexion Google.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet et aux alertes de surveillance. |
| `resource_labels` | `{}` | Yes | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. (par ex., &#123; environment = "dev", team = "platform" }) |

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `Gatus - GKE Dashboard (…)` (nommé d'après `application_display_name`, lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Libellés, canaux de notification et alertes par défaut vérifiés sur `App_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour voir les panneaux de CPU bouger.

#### Points de vigilance {#watch-out-for}

- Les clés/valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé non valide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement pour les alertes. L'accès au tableau de bord est contrôlé par IAP (lab 5), et non par cette liste.
- Ces alertes surveillent le **pod** Gatus. Les alertes de Gatus concernant **vos points de terminaison** sont configurées dans `config.yaml` (Slack, e-mail, PagerDuty et autres), et non ici.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, épingler une version de Gatus et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · épingler `application_version` et observer le déploiement d'un nouveau build · comprendre pourquoi `application_name` est fixe.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** le composant `support_users` du lab 2 crée le tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"gatus"` | **Non** | Identifiant interne de l'application. (ex. : 'gatus', 'gatus-analytics') |
| `application_display_name` | `"Gatus"` | Oui | Nom lisible par l'homme pour l'application. (ex. : 'Gatus', 'Gatus Analytics') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Gatus sur GKE') |
| `application_version` | `"latest"` | Oui | Tag de version appliqué à l'image de conteneur. Utilisez un tag préfixé par postgresql (par ex., « latest », « postgresql-v2.11.3 »). |

**Ce que font les champs Gatus de ce groupe.** Les quatre sont transmis à la configuration de l'application Gatus :

- `application_display_name` devient le nom sur le tableau de bord Cloud Monitoring. Cela ne modifie pas le titre de la page de Gatus elle-même, qui provient de `config.yaml`.
- `application_description` est enregistré dans la configuration de l'application ; sur GKE, il s'agit uniquement d'une documentation.
- `application_version` est le tag `ghcr.io/twin/gatus` avec lequel le wrapper est construit `FROM`, passé en tant qu'argument de build `GATUS_VERSION` (et non `APP_VERSION`, que le socle définit lui-même). `latest` est traduit vers le `v5.36.0` épinglé ; toute autre valeur est utilisée telle quelle, et les tags Gatus comportent un préfixe `v`.
- `application_name` (`gatus`) est la base de chaque nom de ressource — voir *Attention à*.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Gatus (lab)"
application_description  = "Gatus status page - lab"
application_version      = "<an exact ghcr.io/twin/gatus tag, e.g. vX.Y.Z>"
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Le changement de version lance un build Cloud Build du wrapper et met à jour le Deployment ; le titre du tableau de bord se met à jour en place. L'historique des vérifications recommence dans le nouveau pod (sauf si le disque du lab 7 est activé). Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Gatus (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}{.spec.template.spec.containers[0].image}{"\n"}'
# still $SERVICE — names did not move; the image now carries your tag
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Exécutez ensuite à nouveau l'étape 2 de la tâche 2 : le point de terminaison `example` est vérifié sous la nouvelle version. *Changement de version, build et déploiement progressif vérifiés sur `App_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-1}

- Ouvrez le dernier journal de build dans **Cloud Build → History** et trouvez `GATUS_VERSION` parmi les arguments du build. Les images personnalisées sont tirées avec `imagePullPolicy: Always`, si bien qu'une image reconstruite sous un tag réutilisé atteint toujours le pod.

#### Points de vigilance {#watch-out-for-1}

- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Tous deux sont intégrés dans chaque nom de ressource ; un changement crée un nouvel espace de noms, un nouveau Deployment et de nouveaux buckets, et supprime les anciens.
- Un tag qui n'existe pas fait échouer l'étape Cloud Build ; le Deployment conserve l'image précédente.
- Le schéma `config.yaml` intégré est rédigé pour le schéma de configuration 5.x ; lisez les notes de version en amont avant de passer à une version majeure. *Non testé ici.*
- Avec la stratégie `RollingUpdate` déduite, un déploiement exécute brièvement le nouveau pod aux côtés de l'ancien, de sorte que pendant un moment, deux processus Gatus effectuent des vérifications.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Gatus"
application_description  = "Gatus status page and health-check monitor on GKE Autopilot"
application_version      = "latest"     # triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Dimensionner le pod Gatus, comprendre pourquoi un moniteur reste à exactement un réplica, lire la façon dont l'image est construite et apprendre quels paramètres d'exécution ne prennent effet que lors de la création de la charge de travail.

**Vous allez :** lire le HPA épinglé à un réplica · modifier la taille du pod et le voir remplacé · lire la configuration de build et le sélecteur de source d'image · voir le plan refuser VPA avec un minimum supérieur à 1.
**Durée :** 25–30 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'custom' (par défaut) pour construire une image wrapper via Cloud Build, ou 'prebuilt' pour déployer directement l'image Gatus officielle. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Yes | URI de l'image déployée sur GKE. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `8080` | Oui | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Gatus utilise par défaut le port 8080. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur Gatus. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un conteneur sidecar Cloud SQL Auth Proxy dans le pod GKE pour des connexions sécurisées par socket Unix vers Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail stateless (par défaut pour Gatus). |

**Pourquoi un seul réplica.** Chaque processus Gatus exécute chaque contrôle de `config.yaml` sur sa propre minuterie et conserve son propre historique SQLite. Avec `max_instance_count = 2`, le HPA pourrait démarrer un second pod, ce qui doublerait les requêtes envoyées à vos points de terminaison, enverrait chaque alerte deux fois et afficherait l'historique du pod vers lequel le Service vous achemine. Conservez `min_instance_count = max_instance_count
= 1`. Contrairement à Cloud Run, GKE n'arrête pas un pod inactif ; la boucle continue donc de tourner sans aucun visiteur.

**How the Gatus fields here flow.**

- `container_resources` est transmis à la configuration de l'application Gatus, qui transmet `cpu_limit` et `memory_limit` au socle (les valeurs de requêtes et de stockage éphémère sont ajoutées par le wrapper). Une modification de taille remplace le pod — voir l'étape 3.
- `container_image_source = "custom"` (par défaut) compile le wrapper avec Cloud Build ; `"prebuilt"` déploierait `ghcr.io/twin/gatus` directement, **sans les `config.yaml` du module**, de sorte que la configuration propre à l'image amont s'appliquerait. *Non testé sur ce module.* `container_image` remplace l'image dans les deux cas.
- `container_build_config` est fusionné avec les paramètres de build de l'application : vos `build_args` sont ajoutés à `GATUS_VERSION` (et peuvent la remplacer), puis le socle ajoute ensuite `APP_VERSION`.
- `container_port` est transmis à la configuration de l'application et déplace le port du conteneur ainsi que chaque sonde ; il doit correspondre au `web.port` (8080) de Gatus dans `config.yaml`.
- `workload_type` s'applique uniquement sans le disque. Avec le disque (lab 7 et valeur par défaut du module), le module utilise toujours un `StatefulSet`.
- `timeout_seconds` est le délai d'attente (timeout) backend de l'équilibreur de charge Gateway, il n'a donc d'effet qu'une fois que le lab 19 ou le lab 21 active la passerelle (Gateway).
- `enable_cloudsql_volume = true` est refusé lors du plan si `database_type` est `NONE` ; `cloudsql_volume_mount_path` et `container_protocol` n'ont rien sur quoi agir ici.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"          # the pod is replaced with this size (see Verify)
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
service_labels      = { tier = "monitoring" }
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 3 à 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get svc "$SERVICE" -n "$NS" --show-labels | grep -o "tier=monitoring"
```

Attendu : les colonnes de ressources affichent les tailles que vous avez définies (limites de `1` CPU / `1Gi`, requêtes `500m` / `512Mi` ; Autopilot peut arrondir une taille à une valeur autorisée) : le pod est remplacé avec la nouvelle taille.
*Lu depuis le code (`App_GKE/container_sizes.tf`).* `service_labels` ne s'applique qu'à la création sur le Service, le label peut donc être absent bien que l'apply soit validé.

#### Pour aller plus loin {#explore-further-2}

- **Démontrer la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true` avec `min_instance_count
  = 2` — le plan échoue car VPA supprime le HPA. Avec `min_instance_count = 1`, VPA s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et le HPA a disparu ; Gatus exécute toujours un seul réplica.
- `deploy_application = false` conserve tout sauf la charge de travail — et arrête ainsi toute surveillance.

#### Points de vigilance {#watch-out-for-2}

- Do not raise `max_instance_count` (above).
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `container_image_source`'s form text is accurate here; the Cloud Run variant's mentions a
  database mapping that does not exist.

#### Rétablir {#revert-2}

```hcl
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
service_labels      = {}
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède au tableau de bord Gatus — qui ne comporte par ailleurs aucune authentification.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Gatus. |
| `iap_authorized_users` | `[]` | Oui | Utilisateurs individuels ou comptes de service autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Google Groups autorisés via IAP. S'applique uniquement lorsque enable_iap est défini sur true. (par ex., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | E-mail de support affiché sur l'écran de consentement IAP. Recommandé lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Définissez d'abord `HOST` comme à l'étape 3 du Lab 19. Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous voyez le tableau de bord Gatus. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *IAP sur la Gateway vérifié sur `App_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-3}

- IAP couvre également `/api/v1/endpoints/statuses`, de sorte qu'un script ou un widget d'état qui lit l'API a besoin d'une identité autorisée par IAP. Les sondes Kubernetes ne sont pas affectées : elles appellent directement le pod.
- Si le tableau de bord doit être une page d'état **publique**, désactivez IAP ; utilisez le bloc `security` propre à Gatus dans `config.yaml` si une seule partie de celui-ci doit être privée.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-3}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** fournir des variables d'environnement et des secrets de la manière dont `config.yaml` peut les utiliser, isoler l'espace de noms avec une NetworkPolicy sans perturber les vérifications sortantes de Gatus, et ajuster l'exposition du Service et le calendrier des déploiements.

**Vous allez :** ajouter une variable en clair et un secret Secret Manager puis les relire depuis la spécification du pod · observer une variable en clair dont le nom indique des identifiants se transformer en Secret Kubernetes · activer la segmentation réseau et voir quels types de vérification elle autorise encore · ajuster le délai de grâce et le délai d'expiration du déploiement (rollout).
**Durée :** 25 à 30 min · **Coût :** aucun · **Prérequis / configuration externe :** créer un secret (Étape 1). Multi-Cluster Services nécessite une flotte enregistrée et le service mesh nécessite Cloud Service Mesh — tous deux facultatifs et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration non sensible de Gatus (par exemple, &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Gatus est déployée. Laissez vide pour générer automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et y restaurez une sauvegarde. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Variables d'environnement et Gatus.** Gatus récupère ses paramètres depuis `config.yaml`, et non depuis l'environnement. Il développe bien les références `${NAME}` à l'intérieur de `config.yaml` à partir de l'environnement, ce qui permet à un jeton de webhook ou à un mot de passe SMTP d'atteindre un fournisseur d'alertes — mais le fichier figé n'en référence aucune, de sorte que les variables de ce lab atteignent le pod et ne modifient rien tant que `config.yaml` ne les utilise pas (un rebuild). L'exemple du formulaire, `DISABLE_TELEMETRY`, n'est pas un paramètre de Gatus.

**Segmentation réseau et Gatus.** Avec `enable_network_segmentation = true`, la NetworkPolicy du module refuse tout trafic sortant sauf une liste restreinte : DNS (53), **TCP 443 vers n'importe quelle adresse**, le serveur de métadonnées sur le port 80, les pods du même espace de noms, ainsi que le serveur NFS et Redis lorsqu'ils sont configurés. Les vérifications de Gatus constituent du trafic sortant ; par conséquent, avec cette politique, une vérification HTTPS fonctionne, tandis qu'une vérification en HTTP simple (port 80), sur tout autre port TCP ou en ICMP est abandonnée et signalée comme indisponible (down).
*Extrait de `App_GKE/network_policy.tf` ; non testé sur Gatus.*

#### Étape 1 — Configurer {#step-1--configure-3}

```bash
printf 'lab-demo-value' | gcloud secrets create lab-webhook-token --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_LEVEL          = "info"               # plain
  LAB_WEBHOOK_SECRET = "not-a-real-secret"  # credential-named: moved into a Kubernetes Secret
}
secret_environment_variables     = { WEBHOOK_TOKEN = "lab-webhook-token" }   # existing secret by NAME
enable_network_segmentation      = true
termination_grace_period_seconds = 60
deployment_timeout               = 2400
```

#### Étape 2 — Appliquer {#step-2--apply-3}

Crée une NetworkPolicy et la configuration secrète associée. Le modèle de pod change, le pod est donc remplacé (et l'historique redémarre, sauf si le disque du lab 7 est activé). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
# Variables on the pod spec (the container has no shell, so read the spec)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "LAB_|WEBHOOK"
# LAB_LEVEL with a plain value; LAB_WEBHOOK_SECRET and WEBHOOK_TOKEN from a Secret

kubectl get networkpolicy -n "$NS"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60

# The dashboard and Gatus's own HTTPS check still work
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"                       # 200
```

Exécutez ensuite la tâche 2, étape 2, après le prochain intervalle de 5 minutes : la vérification `example` (HTTPS) réussit toujours. *Variables en clair et basées sur des secrets, ainsi que la NetworkPolicy vérifiées sur `App_GKE` et `Odoo_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-4}

- Depuis un autre espace de noms, essayez d'atteindre Gatus directement : la requête doit expirer (timeout) :
  `kubectl run np-test -n default --rm -i --restart=Never --image=curlimages/curl:8.10.1 -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- `session_affinity = "ClientIP"` n'a aucun effet visible avec un seul réplica.
- `service_type = "ClusterIP"` supprime l'adresse IP externe (une page de statut publique nécessite alors la
  Gateway, Lab 19) ; conservez `LoadBalancer` sinon.

#### Points de vigilance {#watch-out-for-4}

- **La segmentation peut faire passer les tests de votre moniteur au rouge.** N'importe quel point de terminaison vérifié par Gatus en HTTP simple,
  sur un port TCP autre que 443 ou par ICMP commencera à échouer dès l'application de la politique — les cibles
  vont bien ; Gatus ne peut simplement plus les atteindre.
- `network_tags` est transmis mais le module socle ne l'applique jamais à rien ; le configurer ne
  change rien.
- `gke_cluster_name` et `namespace_name` ne peuvent pas être mis à jour en toute sécurité : les modifier déplace l'
  application. Si vous décidez de les fixer, fixez-les aux valeurs dérivées que vous voyez aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "Recreate"` arrête l'ancien pod avant de démarrer le nouveau, de sorte qu'il n'y a
  jamais de moment avec deux processus Gatus exécutant des vérifications ; le `RollingUpdate` déduit
  les fait se chevaucher brièvement. Avec un disque persistant (Lab 7), la charge de travail est un StatefulSet, qui remplace le
  pod sur place.
- Les valeurs des secrets sont lues au **démarrage du pod** ; une nouvelle version de secret nécessite un redémarrage du pod.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Supprimez ensuite votre propre secret : `gcloud secrets delete lab-webhook-token --project="$PROJECT"`.

---

### Lab 7 — Stateful Workloads & Backups (Group 7) {#lab-7--stateful-workloads--backups-group-7}

> **Objectif :** Conserver l'historique des vérifications de Gatus lors des remplacements de pods en le déplaçant sur un disque persistant de bloc par pod, et le prouver avec un test de suppression et de relecture.

**Vous allez :** basculer la charge de travail sur un StatefulSet avec une PVC montée sur `/data` · enregistrer le
nombre d'éléments de l'historique, supprimer le pod et relire le nombre · voir ce que font les deux champs de sauvegarde ici pour
Gatus. **Durée :** 30 min · **Coût :** un disque persistant standard de 10 GiB · **Prérequis / configuration
externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `true` | **Non** | Active les modèles de PersistentVolumeClaim dans la spécification StatefulSet (un véritable périphérique bloc, pas gcsfuse). Gatus impose en dur le mode journal WAL de SQLite pour son magasin d'historique optionnel (aucune option de configuration ne le désactive), et la documentation de SQLite indique clairement que le mode WAL n'est pas pris en charge sur les systèmes de fichiers réseau. Par conséquent, un PVC bloc est la SEULE option de stockage de ce catalogue vérifiée comme sûre pour l'historique durable de Gatus. Par défaut, Gatus s'exécute sans état avec un fichier SQLite éphémère ; définissez cette valeur sur true (avec stateful_pvc_mount_path = /data et stateful_pvc_storage_class = "rad-hdd-rwo" pour un disque dur HDD, et non la valeur par défaut basée sur SSD) uniquement pour conserver l'historique des vérifications entre les redémarrages. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Pour Gatus, il s'agit du répertoire du magasin d'historique SQLite intégré dans config.yaml (storage.path = /data/data.db). (par ex. '/data') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Le magasin d'historique SQLite de Gatus ne nécessite pas d'IOPS SSD et la classe par défaut 'standard-rwo' basée sur SSD consomme le quota strict de SSD régional SSD_TOTAL_GB. Par conséquent, la valeur par défaut est 'rad-hdd-rwo' (HDD, pd-standard, compatible avec les instantanés nécessaires aux sauvegardes nocturnes) — il s'agit toujours d'un véritable périphérique bloc, de sorte que SQLite en mode WAL fonctionne correctement. (par ex. 'standard', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**Pourquoi un disque bloc, et pourquoi `/data`.** Le fichier `config.yaml` préconfiguré définit `storage.type: sqlite` et
`storage.path: /data/data.db`, et Gatus ouvre SQLite en mode WAL, ce que les systèmes de fichiers
réseau ne garantissent pas en matière de verrouillage de fichiers. Un PVC par pod est un véritable périphérique bloc, ce qui en fait le stockage recommandé par le module (voir la description de `stateful_pvc_enabled`) ; `stateful_pvc_mount_path`
utilise déjà par défaut `/data`, le répertoire dans lequel l'application écrit. Si vous renommez le chemin de montage, le PVC
se monte et Gatus continue d'écrire sur le propre disque du pod — modifiez également `config.yaml` (un rebuild).

**Les deux champs de sauvegarde** (`backup_schedule`, `backup_retention_days`). Gatus n'a pas de base de
données Cloud SQL, il n'y a donc pas de CronJob d'export de base de données, et sur la baseline (sans disque), aucun job de sauvegarde
du tout. Avec le disque de ce lab, le socle crée le CronJob `$SERVICE-files-export` sur
`backup_schedule` : son pod prend un instantané du disque (`data-$SERVICE-0`), en crée un
disque temporaire, et le job `$SERVICE-files-archive` écrit `backups/backup-<time>.tar.gz` (les
fichiers et une copie vérifiée de chaque base de données SQLite) sur `gcs-$SERVICE-backups` ; l'instantané, le disque
temporaire et le job sont ensuite supprimés. Une fois qu'une nouvelle archive est complète, le job supprime ses propres
archives plus anciennes que `backup_retention_days` et conserve les trois plus récentes. *Lu dans le
code du socle (`App_GKE/files_backup.tf`) ; non exécuté sur Gatus.*

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
stateful_pvc_enabled      = true
stateful_pvc_size         = "10Gi"
stateful_pvc_mount_path   = "/data"         # where config.yaml writes data.db
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD pd-standard (does not draw the SSD quota)
```

Avant de faire l'apply, notez le nombre d'éléments dans l'historique actuel (tâche 2, étape 2). Il sera perdu une fois — le
pod du Deployment et son disque étant remplacés par ceux du StatefulSet.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update** (avertissement : `workload_type` et `stateful_pvc_enabled` ne sont pas sécurisés pour les mises à jour). Le
Deployment est supprimé et un StatefulSet `$SERVICE` doté d'un seul réplica (`$SERVICE-0`) et d'une PVC est
créé. Environ 5 à 10 minutes. Si l'apply échoue avec l'erreur « Missing Resource
Identity After Update » du fournisseur Kubernetes, relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
export WL="statefulset/$SERVICE"
kubectl get statefulset,pvc -n "$NS"                     # 1/1 ready; PVC Bound, 10Gi, rad-hdd-rwo
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /data

count() { curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; print(sum(len(e.get('results') or []) for e in json.load(sys.stdin)))"; }
sleep 600; count                                          # wait for at least two checks, note the number
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
count                                                     # the same number or higher — not 1
```

Le deuxième décompte ne doit pas repartir de zéro ; c'est la preuve que l'historique réside désormais sur le
disque. *La conversion StatefulSet/PVC et l'écriture, le redémarrage et la lecture sont vérifiés sur `App_GKE` ; sur Gatus, la persistance lors du remplacement d'un réplica
n'a pas été testée dans les enregistrements de test.* Le `LB_IP` ne change pas : le Service survit au
basculement.

#### Pour aller plus loin {#explore-further-5}

- Regardez le disque : `kubectl get pv -o custom-columns=NAME:.metadata.name,CLAIM:.spec.claimRef.name,CLASS:.spec.storageClassName,SIZE:.spec.capacity.storage`.
- `stateful_fs_group` (par défaut `0`) définit le `fsGroup` du réplica, qui détermine l'appartenance au groupe du
  disque monté. *La façon dont cela interagit avec l'utilisateur de l'image Gatus n'a pas été testée.*
- Le StatefulSet remplace son unique réplica en place à chaque mise à jour, de sorte qu'il n'y a jamais de deuxième
  processus Gatus — le chevauchement de déploiement décrit dans le lab 4 ne se produit pas ici.

#### Points de vigilance {#watch-out-for-5}

- **La PVC survit à la charge de travail.** Une réduction d'échelle ou un retour à un Deployment conserve le disque
  (ainsi que son quota) jusqu'à ce que vous supprimiez la PVC.
- `standard-rwo` (SSD) sollicite le quota strict de SSD régionaux ; le `rad-hdd-rwo` par défaut du module est un disque HDD.
- `stateful_pvc_size` peut être augmenté mais pas réduit.

#### Rétablir {#revert-5}

```hcl
stateful_pvc_enabled = false
```

Définissez à nouveau `WL="deploy/$SERVICE"`, puis supprimez la réclamation restante :
`kubectl delete pvc -n "$NS" --all` (ceci supprime l'historique).

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les requêtes de l'espace de noms Gatus et observer le quota bloquer un réplica qui le dépasserait.

**Vous allez :** ajouter un ResourceQuota au niveau de l'espace de noms dimensionné pour Gatus et un déploiement · consulter son utilisation · tester un quota trop restrictif et observer le blocage du déploiement.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '8Gi', '16384Mi'). |

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota  = true
quota_cpu_requests     = "2"
quota_cpu_limits       = "4"
quota_memory_requests  = "2Gi"     # binary suffixes: a bare number means bytes
quota_memory_limits    = "4Gi"
```

Le réplica de base demande et limite à 1 vCPU / 512 Mo. Dimensionnez le quota pour **deux** réplicas : selon la stratégie inférée `RollingUpdate`, le nouveau réplica démarre avant que l'ancien ne s'arrête.

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update** (avertissement : `enable_resource_quota` n'est pas sécurisé pour les mises à jour). Un ResourceQuota est créé ; le
réplica n'est pas redémarré. Environ 2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS" | sed -n '/Resource/,$p'     # Used vs Hard
```

*Création et application du ResourceQuota vérifiées sur `App_GKE` ; non retestées sur Gatus.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_limits = "600Mi"` et effectuez un rollout de la charge de travail (`kubectl rollout restart "$WL" -n "$NS"`) :
  le nouveau réplica ne peut pas être admis aux côtés de l'ancien et `kubectl get events -n "$NS"` affiche
  `exceeded quota`. Définissez `deployment_strategy = "Recreate"` (lab 6) et l'opération passe, car l'ancien
  réplica est supprimé en premier. Rétablissez la limite par la suite.
- Un réplica de débogage (`kdebug`) est également comptabilisé dans le quota.

#### Points de vigilance {#watch-out-for-6}

- Les valeurs de mémoire des quotas nécessitent `Mi`/`Gi` ; la validation au moment du plan rejette un entier brut.
- Les jobs et les services associés (lab 11) sont également comptabilisés.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Comprendre comment les paramètres de fiabilité s'appliquent à un moniteur à réplica unique, et pourquoi le module omet délibérément le PodDisruptionBudget dans ce cas.

**Vous allez :** confirmer l'absence de PDB avec un seul réplica · ajouter des contraintes de répartition topologique et les observer dans la spécification du réplica · consulter le refus au moment du plan pour les scripts SQL personnalisés.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute des scripts SQL personnalisés depuis un bucket GCS sur la base de données de l'application après le provisionnement. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL personnalisés en tant qu'utilisateur root de la base de données. |
| `enable_pod_disruption_budget` | `true` | Yes | Crée un PodDisruptionBudget (PDB) Kubernetes qui limite le nombre de pods pouvant être simultanément indisponibles lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Yes | Nombre minimal ou pourcentage de pods qui doivent rester disponibles lors de perturbations volontaires (par ex., '1', '50%'). |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints Kubernetes pour répartir uniformément les pods entre les zones de nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Contrôle le comportement whenUnsatisfiable de la contrainte de répartition topologique. Lorsque défini sur true, les pods sont rejetés si la contrainte de répartition ne peut pas être satisfaite. |

**Un PDB nécessite deux réplicas — et Gatus doit en avoir un.** Le module ne crée un PDB que lorsque `max_instance_count > 1` ; avec un seul réplica, un PDB de `min_available = 1` autoriserait zéro
éviction et bloquerait chaque mise à niveau de nœud Autopilot. La méthode habituelle pour survivre à un drainage (exécuter deux
réplicas) ne convient pas à Gatus (lab 4 : contrôles et alertes en double). Par conséquent, pour Gatus, une mise à niveau de nœud
se traduit par une brève interruption : le réplica est évacué, replanifié et les vérifications reprennent. Grâce au disque du lab 7, l'historique survit au déplacement.

**Scripts SQL personnalisés** (`enable_custom_sql_scripts` et les trois champs qui suivent) exécutent des fichiers SQL
depuis un bucket vers la base de données Cloud SQL de l'application. Gatus n'en a pas, donc `enable_custom_sql_scripts
= true` est refusé au moment du plan.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_topology_spread = true
topology_spread_strict = false   # ScheduleAnyway: never blocks scheduling
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le modèle de réplica intègre des contraintes de répartition et le réplica est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                  # No resources found (max_instance_count = 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

Avec un seul réplica, les contraintes n'ont rien à répartir ; elles ne sont utiles que pour les applications dotées de plusieurs
réplicas. *PDB et répartition topologique vérifiés sur `App_GKE` ; non retestés sur Gatus.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `enable_custom_sql_scripts = true` avec n'importe quel bucket et chemin : le plan échoue avec
  `enable_custom_sql_scripts = true requires database_type to be set to a valid database engine
  (not "NONE")`. Rien n'est modifié.

#### Points de vigilance {#watch-out-for-7}

- N'augmentez pas `max_instance_count` pour obtenir un PDB ; vous vous retrouveriez avec deux moniteurs.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread    = false
enable_custom_sql_scripts = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les propres sondes de Gatus (qui, sur ce module, pilotent également la vérification de santé de la Gateway) et ajouter un test de disponibilité (uptime check) afin qu'un composant externe à Gatus surveille le moniteur.

**Vous allez :** modifier la sonde de vivacité et la relire sur le pod · activer un test de disponibilité (uptime check) et voir quand le module le crée réellement · ajouter une alerte sur les redémarrages de conteneur.
**Durée :** 30 min · **Coût :** un test de disponibilité Cloud Monitoring (le niveau gratuit couvre ce coût) · **Prérequis / configuration externe :** une IP statique réservée ou la Gateway (Lab 19) avant que le test de disponibilité ne soit créé.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité. Gatus expose /health pour les vérifications de santé. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Sur Gatus, ces deux variables de sonde sont dynamiques.** Sur la plupart des modules GKE, `health_check_config` et
`startup_probe_config` sont inertes. Ici, le wrapper Gatus les associe directement à la configuration de l'application (`liveness_probe = var.health_check_config`, `startup_probe = var.startup_probe_config`
dans `Gatus_GKE/gatus.tf`), et le module socle récupère les sondes de vivacité et de disponibilité du pod — ainsi que le `HealthCheckPolicy`
du Gateway — à partir de cette sonde de vivacité. Par défaut, la sonde teste `/health` sur le port 8080 :
démarrage toutes les 10 s pour un maximum de 30 échecs après 30 s ; vivacité toutes les 30 s, 3 échecs. `/health`
renvoie 200 sans redirection, ce dont a besoin le test de santé du Gateway.

**Qui surveille le surveillant ?** Les propres vérifications de Gatus prouvent que vos points de terminaison fonctionnent, pas que Gatus lui-même fonctionne.
Un test de disponibilité provenant de Cloud Monitoring offre une vue extérieure. Sur GKE, le module n'en crée un que pour
une adresse publique stable : une IP statique réservée (`reserve_static_ip = true`, Lab 19), un domaine ou
le Gateway. Avec l'IP éphemère du socle de base, `enabled = true` est accepté et **aucune vérification n'est
créée** (`App_GKE/monitoring.tf`). Ne demandez pas à Gatus de vérifier sa propre URL à la place : il signalerait alors
sa propre santé de l'intérieur, ce qui ne prouve rien lorsque le pod est arrêté.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20        # visible change from 30
  failure_threshold     = 3
}
reserve_static_ip   = true          # Group 19: gives the uptime check a stable host
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "gatus-restarts"
  metric_type        = "kubernetes.io/container/restart_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 0
  duration_seconds   = 60
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_DELTA"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour** (attention : `uptime_check_config` ne tolère pas la mise à jour). Le pod est remplacé par la nouvelle
sonde ; une IP statique régionale est réservée, donc **l'adresse IP du Service change** — relisez `LB_IP` et
`URL` (tâche 1, étape 4). Le test de disponibilité et la règle d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].livenessProbe.httpGet.path}{" "}{.items[0].spec.containers[0].livenessProbe.periodSeconds}{"\n"}'
# /health 20
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host)"     # host <ip>.nip.io, path /health
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep -i gatus
```

*Réglage des sondes, règles de création des tests de disponibilité et alertes personnalisées vérifiés sur `App_GKE` ; le mappage des sondes ci-dessus est lu dans le code du
wrapper Gatus, et n'a pas été testé sur Gatus.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `path = "/nonexistent"` dans `health_check_config` et mettez à jour : Gatus renvoie 404 à cet endroit, le
  pod est redémarré de manière répétée (`kubectl get pods -n "$NS" -w`) et, avec le Gateway activé, l'équilibreur de charge
  considère le backend comme non sain. Rétablissez la situation immédiatement.
- Supprimez `reserve_static_ip` et confirmez que le test de disponibilité est supprimé lors de la mise à jour suivante.

#### Points de vigilance {#watch-out-for-8}

- Une sonde sur un chemin qui redirige passe avec succès le kubelet (2xx/3xx) mais échoue au test de santé du Gateway
  (200 littéral). `/health` renvoie 200.
- Un paramètre `startup_probe_config` trop agressif redémarre le pod avant qu'il n'ait fini de démarrer ; Gatus
  démarre en quelques secondes, mais conservez les valeurs par défaut, sauf si vous avez une raison de les changer.

#### Rétablir {#revert-8}

```hcl
health_check_config = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
reserve_static_ip   = false     # the Service gets a new ephemeral IP: re-read LB_IP
```

---

### Lab 11 — Jobs & Services (Groupe 11) {#lab-11--jobs--services-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié qui lit l'API de statut de Gatus, et un service colocalisé (sibling) au sein de l'espace de noms que Gatus pourrait surveiller.

**Vous allez :** ajouter une chaîne ordonnée de deux Jobs · ajouter un CronJob et l'exécuter à la demande · ajouter un équivalent `nginx` et y accéder via son URL injectée depuis un pod de débogage.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation. Jobs Kubernetes à exécuter avant le démarrage de l'application. Gatus n'a pas de base de données externe et ne nécessite aucun job d'initialisation par défaut — son magasin d'historique SQLite s'initialise de lui-même au premier démarrage ; cette liste est mise à disposition pour tout job de amorçage (bootstrap) fourni par l'opérateur. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION du job, et non son ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est ici false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y exécutent entièrement avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

Gatus ne comporte **aucun** job d'initialisation (la liste par défaut est vide, et son magasin SQLite
se crée de lui-même au premier démarrage). Par conséquent, la liste ci-dessous ajoute des jobs au lieu d'en remplacer un. Les jobs et
les CronJobs utilisent leurs propres images ; rien ici ne s'exécute à l'intérieur de l'image Gatus dépourvue de shell.

#### Étape 1 — Configurer {#step-1--configure-8}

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
  name     = "lab-status"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -s -o /dev/null -w 'gatus api %{http_code}\\n' http://<SERVICE>/api/v1/endpoints/statuses"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL on the Gatus pod
  image = "nginx:alpine"
  port  = 80
}]
```

Remplacez `<SERVICE>` par la valeur de `$SERVICE` : le Service Gatus répond sur le port 80 à l'intérieur de
l'espace de noms.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment et un Service pour `nginx`, ainsi qu'un déploiement progressif de Gatus (qui
acquiert `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl create job lab-status-manual --from=cronjob/"$SERVICE"-lab-status -n "$NS"
kubectl wait --for=condition=complete job/lab-status-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-status-manual                              # gatus api 200

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[?(@.name=="NGINX_URL")]}{.value}{"\n"}{end}'
# http://<SERVICE>-nginx:80
kdebug "curl -s -o /dev/null -w '%{http_code}\n' http://$SERVICE-nginx:80/"                   # 200
```

Pour que Gatus vérifie effectivement le service colocalisé, vous ajouteriez un point de terminaison avec `url: "${NGINX_URL}"` dans
`config.yaml` et effectuerez un nouveau build (Lab 12). Notez qu'il s'agit d'une vérification qui maintient le propre espace de noms de Gatus
occupé, et non le monde extérieur ; les cibles réelles se trouvent à l'extérieur du cluster. *Jobs ordonnés, CronJobs et
services colocalisés vérifiés sur `App_GKE` ; non
réexécutés sur Gatus.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs ne sont recréés que lorsque leur définition change ; un apply sans modification laisse les jobs terminés intacts.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-status-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet · constater que la politique par défaut ne bloque rien · parcourir le déclencheur CI/CD, qui est également le moyen par lequel un `config.yaml` modifié atteint Gatus.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (`repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build qui compile et déploie automatiquement l'application lorsque du code est poussé vers le dépôt GitHub configuré. |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (PAT) utilisé pour authentifier Cloud Build auprès du dépôt GitHub. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub Cloud Build. Préféré pour les dépôts au niveau de l'organisation. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée pour le déclencheur Cloud Build. Utilisé uniquement lorsque enable_cicd_trigger est à true. |
| `enable_cloud_deploy` | `false` | **Non** | Bascule le pipeline CI/CD vers un pipeline Google Cloud Deploy géré. Nécessite que enable_cicd_trigger soit défini sur true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes Cloud Deploy (Cloud Deploy Stages). Définit le pipeline de promotion. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true    # the mode is the foundation default, ALWAYS_ALLOW
```

Le mode d'évaluation ne peut pas être choisi sur ce module : `binauthz_evaluation_mode` est déclaré dans
le Groupe 0 mais n'est pas transmis, de sorte que la valeur par défaut du socle `ALWAYS_ALLOW` (chaque image s'exécute) s'applique toujours.

#### Étape 2 — Appliquer {#step-2--apply-9}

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

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, toutes les images s'exécutent. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Ces deux éléments sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis ils s'appliquent à chaque pod du cluster. *Binary Authorization sur GKE vérifié sur `App_GKE` ; non réexécuté sur Gatus.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Les vérifications de Gatus se trouvent dans `config.yaml`, intégrées à l'image. Conserver une copie du contexte de build de Gatus (les éléments `Dockerfile` et `config.yaml` du répertoire `scripts` de l'application) dans votre propre dépôt et y pointer le déclencheur transforme l'ajout d'une vérification en un simple « commit et push ».
Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez (push) un commit qui ajoute un point de terminaison à `config.yaml`, et observez **Cloud Build → History** builder et déployer une nouvelle image ; le nouveau point de terminaison apparaît alors dans `/api/v1/endpoints/statuses` (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de déploiement (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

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

> **Objectif :** Comprendre l'impact des champs NFS sur Gatus, et pourquoi le module désactive NFS et recommande plutôt un disque en mode bloc.

**Vous allez :** lire la mise en garde du module · voir où le partage serait monté · (éventuellement) le monter et confirmer que le fichier SQLite de Gatus y est déplacé.
**Temps :** 10 min de lecture ; +15 min pour l'étape facultative · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** un serveur NFS Services_GCP, pour l'étape facultative.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE. MISE EN GARDE pour Gatus : son stockage d'historique SQLite optionnel impose le mode journal WAL (aucune option de configuration ne le désactive), et la documentation officielle de SQLite prévient que le mode WAL n'est pas pris en charge sur les systèmes de fichiers réseau. Préférez stateful_pvc_enabled (un véritable périphérique en mode bloc) pour un historique persistant sur GKE ; n'utilisez NFS ici que si vous acceptez le risque de corruption ou si vous désactivez complètement le stockage d'historique SQLite. |
| `nfs_mount_path` | `"/data"` | **No** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Utilisé uniquement lorsque enable_nfs est défini sur true. Par défaut /data pour correspondre au chemin de stockage intégré de Gatus (/data/data.db) — consultez l'avertissement concernant enable_nfs ci-dessus avant d'activer. (par ex., '/data') |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

**Gatus et NFS.** `enable_nfs` est désactivé par défaut. `nfs_mount_path` a pour valeur par défaut `/data`, le répertoire contenant `data.db`, ce qui fait que l'activation de NFS placerait l'historique SQLite de Gatus sur le partage — et Gatus ouvre SQLite en mode WAL, que la documentation de SQLite qualifie de non pris en charge sur les systèmes de fichiers réseau (la description du module `enable_nfs` le mentionne explicitement). Le module recommande par conséquent le disque en mode bloc par pod du Lab 7 pour un historique persistant. Lorsque NFS est activé, la stratégie de déploiement déduite devient également `Recreate` (pour qu'deux pods ne partagent jamais le fichier), et l'adresse du serveur NFS devient l'hôte Redis par défaut — que Gatus n'utilise pas. `job_active_deadline_seconds` apparaît dans ce groupe sur d'autres modules ; sur Gatus, il n'est pas transmis et n'a aucun effet.

#### Étape 1 — Configurer (optionnel, déploiement jetable uniquement) {#step-1--configure-optional-throwaway-deployment-only}

```hcl
enable_nfs     = true
nfs_mount_path = "/data"     # Gatus's history directory
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod intègre le volume NFS et le pod est recréé (stratégie `Recreate`).
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}{range .spec.template.spec.volumes[*]}{.name}{"\t"}{.nfs.server}{"\t"}{.nfs.path}{"\n"}{end}'
# Recreate, and nfs-data-volume  <nfs-ip>  /share/<SERVICE>
```

Exécutez ensuite l'étape 2 de la tâche 2 : Gatus démarre et enregistre les résultats, mais sur un système de fichiers dont le verrouillage en mode WAL ne peut pas être garanti. *Montage NFS vérifié sur `App_GKE` ; Gatus sur NFS n'a pas été testé.*

#### Points de vigilance {#watch-out-for-11}

- Un démarrage sans erreur ne prouve pas la sécurité : les problèmes de verrouillage SQLite se manifestent en cas de forte concurrence ou après un arrêt non propre, et non au premier démarrage.
- Si vous activez également le disque du Lab 7 au même chemin `/data`, Kubernetes rejette la présence de deux volumes sur un même chemin de montage — utilisez l'un ou l'autre.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

L'historique écrit lorsque NFS était activé reste sur le partage et n'est pas recopié.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket supplémentaire, le monter dans le pod Gatus à l'aide du pilote CSI GCS Fuse, prouver que le montage est effectif, et chiffrer les buckets du module à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versionage activé · le monter sur `/srv/gcs` · prouver le montage à partir de la spécification du pod et du bucket · activer CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Gatus ne nécessite pas de stockage de fichiers ; conservez la valeur par défaut à moins d'avoir besoin de buckets supplémentaires. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

Gatus ne lit ni n'écrit jamais directement dans un bucket : sa configuration est intégrée et son historique repose sur SQLite dans `/data`. Le montage d'un bucket n'est utile que si vous modifiez `config.yaml` pour l'utiliser. Le seul bucket que le module crée toujours est `gcs-<service>-backups`, destiné à la sauvegarde du socle, qui n'a rien à sauvegarder sur la configuration de base (Lab 17).

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = true                    # Gatus has no reason to write here
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas sécurisés pour les mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.readOnly}{"\n"}{end}'
# /srv/gcs  true
```

Le conteneur Gatus ne dispose d'aucun shell, vous ne pouvez donc pas lister le point de montage de l'intérieur ; la spécification du pod et le bucket constituent la preuve. *Création de bucket, montages GCS Fuse et CMEK vérifiés sur `App_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-11}

- Notez que `gcs-$SERVICE-backups` existe sans aucun objet : `gcloud storage ls "gs://gcs-$SERVICE-backups/"`.
- Un montage inscriptible pour un processus non root nécessite des options explicites `uid`/`gid`/mode, car le pilote GKE Fuse n'attribue pas par défaut la propriété à un utilisateur inscriptible.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache si vous le configurez.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Ne montez jamais un bucket sur `/data` : SQLite sur GCS Fuse n'est pas sécurisé, et un chemin de montage GCS ne doit pas être égal au chemin de montage de la PVC (vérification au moment de la planification).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Voir exactement quelles variables Redis le module injecte, sur une application qui n'utilise pas Redis — et pourquoi le bon réglage pour Gatus est désactivé.

**Vous allez :** activer Redis et lire les variables injectées depuis la spécification du pod · modifier le port et voir le suivi · confirmer que le champ du mot de passe sur ce module n'a aucun effet.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** un hôte Redis — le serveur NFS partagé (Lab 13) ou une IP privée Memorystore.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |

Gatus n'utilise pas Redis ; rien dans `config.yaml` ne lit ces variables, et `enable_redis`
utilise par défaut `false`. Lorsqu'il est activé et que `redis_host` est vide, l'hôte par défaut est l'adresse du serveur NFS. Le plan nécessite donc un `redis_host`, `enable_nfs = true` explicite, ou un serveur NFS qu'il peut découvrir dans le projet. Le champ du mot de passe
(`redis_auth`) est déclaré par ce module mais **n'est pas transmis** au socle, donc sa modification
ne change rien.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_redis = true
redis_host   = "10.0.0.10"     # any private address; Gatus never connects to it
redis_port   = "6380"
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le modèle de pod change et le pod est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.0.0.10
# REDIS_PORT  6380
# REDIS_URL   redis://10.0.0.10:6380
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"     # 200: Gatus ignores them
```

*Injection des variables Redis vérifiée sur `App_GKE` ;
non réexécutée sur Gatus.*

#### Points de vigilance {#watch-out-for-13}

- Avec la segmentation réseau (Lab 6) activée, la NetworkPolicy ouvre également l'accès sortant (egress) vers l'hôte Redis.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** Voir que Gatus s'exécute sans base de données et comprendre pourquoi `database_type` est le seul champ de ce groupe qui provisionnerait encore quelque chose.

**You will :** constater l'absence de configuration de base de données dans le socle de base · comprendre ce que chaque champ ferait ici · voir les refus lors du plan.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Moteur de base de données. Gatus n'a pas de base de données externe (son stockage d'historique optionnel est un fichier SQLite local), cette valeur prend donc la valeur par défaut NONE. (par ex., 'NONE') |
| `application_database_name` | `"gatus"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (par ex., 'gatus') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux modules socles (Foundations) déduisent le nom réel de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : modifier cette valeur ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gatus"` | Yes | Nom d'utilisateur de la base de données créé pour l'application (par exemple, 'gatus'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent le véritable utilisateur du NOM DE SERVICE seul (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Yes | Permet l'installation de plugins MySQL. Non applicable à Gatus (PostgreSQL uniquement). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL. Non applicable à Gatus (PostgreSQL uniquement). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Gatus n'a pas de base de données SQL.** Son historique réside dans SQLite à l'intérieur du pod (Lab 7), et ses paramètres se trouvent dans `config.yaml`. Le socle de base ne crée aucune base de données Cloud SQL, aucun utilisateur, aucun secret de mot de passe et aucun proxy Cloud SQL.

**`database_type` est actif sur GKE — conservez-le à `NONE`.** Le wrapper Gatus fusionne le champ `database_type` du formulaire dans la configuration de l'application (`Gatus_GKE/gatus.tf:58`) et le transmet également au socle. Par conséquent, choisir `POSTGRES` créerait une base de données, un utilisateur et un secret de mot de passe, et injecterait des variables `DB_*` que Gatus ne lit jamais. (Sur la variante Cloud Run, le même champ est ignoré.) Les autres champs de ce groupe — noms, longueur du mot de passe, extensions, plugins, rotation et les alias `db_*_env_var_name` — n'agissent que lorsqu'une base de données existe. Par conséquent, sur `NONE`, ils ne font rien.

#### Step 1 — Vérifier que le socle de base n'a pas de base de données {#step-1--verify-the-baseline-has-no-database}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[*]}{.name}{"\n"}{end}'    # only the gatus container: no cloud-sql-proxy
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^DB_'   # 0
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"            # no db-password secret
```

*Comportement sans base de données sur GKE : vérifié sur Homepage_GKE (exécution représentative du 18-11-2026).*

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_auto_password_rotation = true` ou `enable_postgres_extensions = true` et exécutez
  **Update** — rien ne change, car il n'y a pas de base de données sur laquelle agir.

#### Points de vigilance {#watch-out-for-14}

- Ne définissez pas `database_type = "POSTGRES"` « par sécurité » : cela facture une base de données que personne n'utilise.

#### Rétablir {#revert-14}

Rien à annuler si vous avez seulement lu ; sinon, restaurez `database_type = "NONE"`.

---

### Lab 17 — Backup Import (Group 17) {#lab-17--backup-import-group-17}

> **Objectif :** Comprendre pourquoi l'importation de sauvegarde n'a aucune action possible pour Gatus et lire le refus au moment du plan.

**Vous allez :** essayer d'activer l'importation et lire l'erreur · noter ce qui sauvegarde ou non Gatus.
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

L'importation restaure une sauvegarde : un dump SQL dans la base de données Cloud SQL de l'application ou, pour un site sans base de données, la sauvegarde des fichiers sur son disque. Sur le socle de base, Gatus n'a ni base de données, ni disque, ni bucket propre. Par conséquent, `enable_backup_import = true` est refusé au moment du plan, et les champs restants ne sont pas utilisés. L'état propre de Gatus est son historique SQLite sur `/data` ; avec le disque du Lab 7, le CronJob `files-export` l'archive (Lab 7), et une restauration s'effectue alors dans un **nouveau** site avec `backup_file = "backups/backup-<time>.tar.gz"`. La configuration ne nécessite aucune autre sauvegarde que votre copie de `config.yaml`.

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_backup_import = true
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Update**. Sur le socle de base, le plan échoue avec le message `enable_backup_import = true,
but this site has no database, no disk of its own, no shared disk and no bucket of its own:
there is nothing to restore into`. Rien n'est modifié.

*Lu à partir du code du socle (`App_GKE/validation.tf`, règle 6) ; non exécuté sur Gatus.*

#### Rétablir {#revert-15}

```hcl
enable_backup_import = false
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `false` | **No** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôte spécifiés dans application_domains. Désactivé par défaut (false) — le service_type par défaut = "LoadBalancer" fournit déjà à la page de statut de Gatus une IP externe accessible sans qu'aucun nom d'hôte personnalisé ne soit nécessaire ; activez cette option uniquement si vous souhaitez y acheminer un véritable nom de domaine. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `false` | Yes | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. La configuration config.yaml de Gatus est statique et autonome (aucune URL auto-réféérentielle, aucun émetteur OIDC, ni aucune URL d'ressource absolue intégrée au démarrage). Par conséquent, cette option est désactivée par défaut (false) pour éviter de consommer le quota IN_USE_ADDRESSES du projet, souvent restreint ; activez-la (true) si vous avez besoin d'une IP stable pour l'inclusion dans une liste blanche DNS/pare-feu. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine à la place, configurez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Attendez-vous à une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. L'adresse `$SERVICE-lb-ip` régionale est **libérée** (la Gateway possède désormais l'adresse stable). ~10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors the liveness probe (health_check_config on Gatus)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/" | grep -o "<title>[^<]*</title>"      # Health Dashboard | Gatus
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/v1/endpoints/statuses"   # 200
```

Une nouvelle passerelle (Gateway) peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. Gatus n'a pas besoin de connaître sa propre URL publique, donc rien ne change dans l'application lorsque l'adresse change. *Passerelle (Gateway), certificat `nip.io` et `HealthCheckPolicy` vérifiés le `App_GKE` ; non réexécuté sur Gatus.*

#### Pour aller plus loin {#explore-further-13}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Avec la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/health" }` (Lab 10) : le test sonde désormais `https://<a-b-c-d>.nip.io/health`.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag"]` et confirmez que rien ne change : la variable est transmise, mais le socle ne l'applique à rien.

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = false
application_domains  = []
static_ip_name       = ""
network_tags         = []
```

La passerelle (Gateway), le certificat et l'adresse IP globale sont supprimés et le Service revient à une adresse IP externe éphémère. Relisez `LB_IP` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (avertissement : `enable_cloud_armor` ne supporte pas les mises à jour). Si la Gateway n'était pas déjà active (Lab 19 annulé), elle est créée maintenant avec un certificat `nip.io`, et l'IP du LB régional est libérée. ~10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-15}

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

*Cloud Armor sur la passerelle (Gateway) vérifié le `App_GKE` ; non réexécuté sur Gatus.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-17}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; si aucune autre fonctionnalité des groupes 19 à 21 ne conserve la Gateway, celle-ci est supprimée et une IP de LB régionale est à nouveau réservée (relisez `LB_IP`).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads its image and any secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Journalisation d'audit et rapport d'omission VPC-SC vérifiés le `App_GKE` ; non réexécuté sur Gatus.*

Si vous avez également demandé VPC-SC, le journal de l'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement passé plutôt que ce que vous avez demandé. Les propres contrôles sortants de Gatus quittent le VPC via Cloud NAT et ne sont pas affectés par un périmètre, qui régit l'accès aux API Google. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations du mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-18}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez la charge de travail** (workload) — contrôleur, pod, autoscaler et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory
   ```

2. **Modifiez ce que Gatus surveille.** Modifiez `config.yaml` dans le contexte de build et relancez le build — via le déclencheur CI/CD (Lab 12), ou en modifiant `application_version` (chaque modification déclenche un nouveau build et un nouveau déploiement). Confirmez ensuite la liste des points de terminaison :

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; print([e['name'] for e in json.load(sys.stdin)])"
   ```

   Transmettez les identifiants auxquels `config.yaml` fait référence sous le nom de `${NAME}` via `secret_environment_variables`
   (Lab 6), jamais dans le fichier.

3. **Conservez un seul réplica.** Laissez `min_instance_count = max_instance_count = 1` (Lab 4). Il n'y a pas
   d'état stationnaire qui maintient Gatus en cours de surveillance : définir `deploy_application = false` ou mettre à l'échelle le déploiement à zéro arrête chaque contrôle.

4. **Redémarrez le pod** pour prendre en compte une nouvelle version de secret ou une image poussée à nouveau :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

   Sans le disque du Lab 7, cela réinitialise également l'historique des contrôles.

5. **Vérifiez que les résultats continuent d'arriver** — le tableau de bord s'affiche même si les contrôles ont cessé :

   ```bash
   curl -s "${URL}/api/v1/endpoints/statuses" | python3 -c "import json,sys; \
   [print(e['name'], (e.get('results') or [{}])[-1].get('timestamp')) for e in json.load(sys.stdin)]"
   ```

   L'horodatage du dernier contrôle de chaque point de terminaison ne doit pas être plus ancien que son intervalle.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — Gatus journalise chaque résultat de contrôle sur stdout :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="gatus"
   ```

   Ajoutez `severity>=ERROR` pour les échecs.

2. **Surveillance (Monitoring)** — avec `support_users` défini (Lab 2), ouvrez le tableau de bord nommé d'après
   `application_display_name` dans **Monitoring → Dashboards**, et examinez **Alerting → Policies**
   et **Uptime checks** (Lab 10). Ceux-ci surveillent le pod Gatus ; les propres alertes de Gatus concernant vos
   points de terminaison sont configurées dans `config.yaml`.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load
   balancing** affiche le taux de requêtes, la latence et l'intégrité du backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge.

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

- **Le conteneur Gatus n'a pas de shell.** `kubectl exec … -- sh` échoue avec une erreur « exécutable introuvable » ; il s'agit de l'image distroless, et non d'une anomalie. Utilisez le pod `kdebug` des Prérequis, ou
  `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- **Pod non Ready / CrashLoopBackOff :**

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  Un `config.yaml` que Gatus ne peut pas analyser l'arrête au démarrage, et la raison se trouve sur la dernière ligne des journaux.
  `exitCode 137` avec `reason: Error` est un arrêt par une sonde, et non un dépassement de mémoire (out-of-memory, `OOMKilled`). Rappelez-vous que les
  sondes proviennent de `health_check_config` et `startup_probe_config` sur ce module (Lab 10).
- **Le tableau de bord se charge mais les contrôles semblent obsolètes ou échouent :** vérifiez les derniers horodatages des résultats (Tâche 3, étape 5). Si chaque contrôle échoue en même temps, examinez la segmentation du réseau (Lab 6 : seule la sortie TCP 443 est autorisée) avant de rejeter la faute sur les cibles.
- **Réinitialisation de l'historique après une mise à jour :** comportement attendu sans le disque du Lab 7 — chaque remplacement de pod démarre un nouveau fichier SQLite.
- **Alertes en double ou comptes de requêtes doublés sur vos points de terminaison :** plus d'un pod Gatus est en cours d'exécution — un `max_instance_count` augmenté, ou une mise à jour glissante (rolling update) en cours. `kubectl get pods -n "$NS"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses
  (`IN_USE_ADDRESSES`) est épuisé.
- **La sortie `service_url` indique une adresse `…svc.cluster.local` au sein du cluster après un seul apply local :** l'adresse IP du LoadBalancer n'a pas encore été attribuée. Un second apply ou un rafraîchissement renvoie `http://<ip>` (enregistré sur ce module lors d'un test précédent) ; le pipeline de la plateforme s'en charge lui-même.
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat ; `/health` renvoie un code 200 littéral, une non-correspondance de la sonde de santé (health check) est donc peu probable.
- **La mise à jour du StatefulSet échoue avec l'erreur « Missing Resource Identity After Update » :** un bogue du fournisseur — exécutez à nouveau **Update** sans modifier les paramètres.
- **Le build de l'image a échoué :** consultez **Cloud Build → History** ; un mauvais tag `application_version` fait échouer
  l'étape `FROM`. La charge de travail conserve son image précédente.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de la **corbeille** (**Delete**). La suppression (Delete) exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela amène RAD à oublier le déploiement). Cela supprime tout ce que le module a créé — l'espace de noms et la charge de travail, le Service et toute adresse IP statique ou passerelle (Gateway), les buckets, les Kubernetes Jobs, la politique Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-webhook-token` (créé en dehors du module) | `gcloud secrets delete lab-webhook-token --project="$PROJECT"` |
| Lab 7 | PersistentVolumeClaim (et son disque) si vous avez fait un retour arrière (rollback) du StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-le, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-status-manual` | Supprimé avec l'espace de noms |
| Lab 13 | Fichiers d'historique sur le partage NFS | Supprimés lorsque le répertoire du partage est nettoyé par Services_GCP ; sinon, conservez-les |
| Lab 14 | Trousseau de clés KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---

Ces variables du Groupe 0 sont déclarées par le module Gatus mais **ne sont pas transmises** au socle,
de sorte que leur modification ne change rien : `requires_services`, `require_services_gcp_module`,
`shared_users` (la plateforme l'impose, pas Terraform), `technical_support_users`,
`sql_instance_name`, `sql_instance_base_name`, `network_name`, `gke_cluster_selection_mode`,
`prereq_gke_subnet_cidr`, `prereq_gke_master_cidr_override`, `prereq_subnet_cidr_override`,
`binauthz_evaluation_mode`, `explicit_secret_values`, `scripts_dir`, `job_execution_wait_timeout`,
`job_active_deadline_seconds`, `redis_auth` et `extra_service_ports`.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Métadonnées uniquement. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour l'instance Cloud SQL intégrée (inline). |
| `resource_creator_identity` | voir `variables.tf` | Oui | Compte de service du créateur (Creator SA). Attributions IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Stratégie de choix du cluster cible. Non référencé. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré. Non référencé. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour la politique Binary Authorization. Non référencé. |
| `explicit_secret_values` | `{}` | Yes | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Non référencé. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod Gatus, maintenez-le à exactement un réplica, et apprenez quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exigez une connexion Google en amont du tableau de bord public avec IAP |
| Lab 6 — GKE Backend & Cluster | Ajoutez des variables d'environnement et des secrets pour `config.yaml`, isolez l'espace de noms avec un objet NetworkPolicy, et ajustez l'exposition du Service et le calendrier de déploiement (rollout) |
| Lab 7 — Stateful Workloads & Backups | Déplacez l'historique des vérifications de Gatus sur un disque de bloc par pod et **prouvez** qu'il survit au remplacement d'un pod |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Comprenez pourquoi un moniteur à réplica unique n'obtient pas de PodDisruptionBudget, et ajoutez des contraintes de répartition par topologie (topology spread constraints) |
| Lab 10 — Observability | Ajustez les sondes sur `/health` (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité qui surveille Gatus depuis l'extérieur |
| Lab 11 — Jobs & Services | Exécutez des jobs d'initialisation ordonnés, un CronJob qui lit l'API de statut de Gatus, et un service jumeau que Gatus peut surveiller |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la règle ; parcourez le build piloté par GitHub qui constitue également la méthode pour livrer un nouveau `config.yaml` |
| Lab 13 — NFS Storage | Voyez ce que les champs NFS feraient sur l'historique SQLite de Gatus, et pourquoi le module désactive NFS par défaut |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, prouvez le montage à partir de la spécification du pod, et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Voyez exactement quelles variables Redis le module injecte — sur une application qui n'utilise pas Redis |
| Lab 16 — Database Backend | Constatez que Gatus n'a pas de base de données, et pourquoi le champ `database_type` du formulaire est le seul champ de base de données ici qui provisionnerait quelque chose |
| Lab 17 — Backup Import | Voyez pourquoi l'import de sauvegarde n'a rien sur quoi agir, et prenez connaissance du refus au moment du plan (plan-time refusal) |
| Lab 19 — Accès et réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
