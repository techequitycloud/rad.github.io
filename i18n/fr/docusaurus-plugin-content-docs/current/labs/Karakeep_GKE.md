---
title: "Karakeep sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez Karakeep sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/Karakeep_GKE.md @ ce7fdd13 sha256:709ca45cbafd -->

# Karakeep sur GKE Autopilot — Guide de lab {#karakeep-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Karakeep_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 30 à 50 minutes, la plus grande partie consistant à attendre le premier déploiement et le certificat de la Gateway ; chaque lab fonctionnel 10 à 40 minutes ; l'ensemble des labs de bout en bout environ 7 à 8 heures.

Karakeep (anciennement Hoarder) est une application open source auto-hébergée permettant de « tout mettre en favoris » : liens, notes et images, avec recherche textuelle et étiquetage par IA optionnel. Elle conserve l'ensemble de son état — utilisateurs, favoris, file d'attente de jobs et actifs importés — dans des fichiers **SQLite** (`db.db`, `queue.db`) et des dossiers d'actifs situés dans le répertoire désigné par `DATA_DIR`. La recherche est déléguée à un serveur **Meilisearch** séparé.

Le module **Karakeep on GKE Autopilot** déploie l'image officielle pré-construite
`ghcr.io/karakeep-app/karakeep` (mise en miroir dans Artifact Registry ; `application_version = "latest"`
est associé à la version de Karakeep testée `0.36.0`) sous la forme d'un unique réplica **Deployment** à l'écoute sur le port
**3000**. Le partage **NFS** partagé de la plateforme est monté sur **`/app/data`** et `DATA_DIR` est défini sur
ce même chemin, de sorte que les fichiers SQLite résident sur le partage et survivent au remplacement du pod. Une seconde
charge de travail, **Meilisearch** (`getmeili/meilisearch:v1.41.0`, port 7700), s'exécute sous forme de Deployment
et de Service interne propres ; son adresse est injectée dans Karakeep sous la forme de `MEILI_ADDR`, et les deux partagent un
`MEILI_MASTER_KEY` généré. Un deuxième secret généré, `NEXTAUTH_SECRET`, signe les sessions de Karakeep.
Ces deux secrets sont créés dans Secret Manager et synchronisés dans l'espace de noms. Il n'y a **pas
de base de données Cloud SQL** (`database_type = "NONE"`) et pas de job d'initialisation. L'application est publiée via une
Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`, et `NEXTAUTH_URL` est
défini sur cette URL publique. Les éléments spécifiques à Karakeep (image, port, sondes, les deux secrets) proviennent
de la configuration de l'application Karakeep partagée (`Karakeep_Common`) ; la charge de travail Meilisearch,
`DATA_DIR` et `NEXTAUTH_URL` sont ajoutés par ce module GKE (`karakeep.tf`) ; tout le reste —
la mise en réseau, les jobs, la sécurité et la surveillance — provient du socle App_GKE. Le premier compte d'un
nouveau site est créé avant que le site ne soit public.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités de
gestion de signets de Karakeep. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous
choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (Tâches 1 à 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris
  l'enregistrement du premier compte Karakeep. Tout le monde réalise cette étape.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par
  groupe (Lab 4 = Groupe 4). Ce module regroupe certains paramètres différemment des autres modules GKE :
  l'IAP correspond au Groupe 5, les variables d'environnement partagent le Groupe 6 avec les paramètres du cluster, le
  calendrier des sauvegardes se trouve dans le Groupe 7 et les scripts SQL personnalisés dans le Groupe 9. Il n'y a pas de Groupes 15, 18 ou
  20. Après la base de référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre.
  Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes : configurer →
  apply → vérifier → explorer → revenir en arrière. Les groupes de bases de données n'ont aucune action à effectuer car il n'y a
  pas de base de données ; leurs labs expliquent pourquoi.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

---

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Karakeep avec les paramètres par défaut, se connecter et trouver toutes les ressources créées, y compris la charge de travail Meilisearch | 30 à 50 min | Base de référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que perçoivent les opérateurs sans toucher aux noms de ressources, et configurer Karakeep sur une version exacte de votre choix | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner le pod Karakeep, comprendre pourquoi il doit impérativement rester à un seul réplica, et apprendre quels paramètres de runtime ne prennent effet qu'à la création | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Petit | **Écran de consentement OAuth + client OAuth** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Transmettre à Karakeep ses propres paramètres et secrets, ajuster les délais d'arrêt et de déploiement, et isoler l'espace de noms avec une NetworkPolicy | 30 min | Négligeable (un secret) | Aucun |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer les données SQLite de Karakeep du partage NFS vers un disque par pod sur un déploiement jetable, et comprendre pourquoi les deux chemins doivent être modifiés ensemble | 35 min | Oui (disque de 10 Gio) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec un ResourceQuota qui autorise toujours le pod Meilisearch et un déploiement (rollout) | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un Karakeep à réplica unique ne bénéficie d'aucune PodDisruptionBudget, ce qu'apportent les paramètres de répartition, et pourquoi SQL personnalisé n'a aucune cible sur laquelle s'exécuter | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes via `health_check_config` — la variable dynamique de ce module — et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs ordonnés, un CronJob et un service secondaire supplémentaire à côté du Meilisearch intégré | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prouver que les fichiers SQLite de Karakeep résident sur le partage NFS et survivent au remplacement d'un pod, et comprendre pourquoi NFS transporte également une adresse Redis que Karakeep ne lit jamais | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, prouver qu'une écriture atteint le bucket, et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de Karakeep, et constater que les paramètres de base de données sont acceptés mais sans effet | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Comprendre pourquoi la sauvegarde et l'importation de bases de données n'ont aucune action à effectuer, et apprendre à protéger à la place les données NFS de Karakeep | 15 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Lisez en retour le répartiteur de charge Gateway par lequel Karakeep est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajoutez votre propre domaine | 40 min | Oui (LB global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

---

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Karakeep depuis la plateforme RAD, connectez-vous et localisez toutes les ressources qu'il provisionne dans le cluster et le projet, y compris la charge de travail Meilisearch.
- Montrez où résident les données SQLite de Karakeep et qu'elles reviennent après le remplacement d'un pod.
- Modifiez n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouvez que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket ou la politique déployés.
- Modifiez la variable de sonde qui est réellement active sur ce module et reconnaissez les paramètres qu'elle affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

---

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, le serveur NFS, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module le cas échéant (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Un accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="karakeep"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="deploy/$SERVICE"                # Karakeep runs as a Deployment
export MEILI="$SERVICE-meilisearch"        # the Meilisearch Deployment and Service
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Two helpers used below:
# podenv    - the environment the Karakeep container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`. Certaines commandes de base ci-dessous indiquent `LB_IP` ; la tâche 1 la définit à l'adresse du Gateway.

---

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

Ce que les valeurs par défaut vous procurent : un pod Karakeep (limites de 1 vCPU / 512 Mo) et exactement un réplica (`min_instance_count = max_instance_count = 1`, de sorte que le HPA reste à 1 pod) ; un **Deployment** avec la stratégie de mise à jour **Recreate** (déduite car NFS est monté, de sorte que l'ancien pod s'arrête avant que le nouveau ne démarre) ; le partage NFS partagé monté à `/app/data`, avec `DATA_DIR=/app/data` ; un deuxième Deployment et un Service ClusterIP `<SERVICE>-meilisearch` (un réplica, 1 vCPU / 512 Mo) ; `NEXTAUTH_SECRET` et `MEILI_MASTER_KEY` dans Secret Manager, synchronisés dans l'espace de noms ; pas de base de données, pas de proxy Cloud SQL et pas de job d'initialisation (`database_type = "NONE"`) ; un Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; ainsi qu'un bucket de sauvegardes `gcs-<service>-backups`.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Karakeep (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis met en miroir l'image Karakeep dans Artifact Registry (il n'y a pas de build), crée l'espace de noms, les deux secrets et leur synchronisation, la charge de travail Meilisearch, le Deployment Karakeep et le Gateway. Karakeep crée lui-même son schéma SQLite au premier démarrage. Un premier déploiement prend environ **15 à 30 minutes**, plus le temps nécessaire au certificat.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement indique un succès, relancez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à deux Deployments, `$SERVICE` et `$MEILI`, chacun avec un pod `1/1` ; un Service pour chacun ; un HPA de 1 à 1 pod, aucun PodDisruptionBudget (un réplica), aucun job, le CronJob `$SERVICE-files-export` (lab 17), et un Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   Le Gateway est le seul point d'entrée public : lorsqu'il est activé, le Service Karakeep est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP (lab 5) ou Cloud Armor (lab 21). Meilisearch est toujours interne.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

---

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/health` est le chemin des sondes de vivacité et de disponibilité (readiness) ainsi que de la sonde de santé du Gateway, qui nécessite un littéral `200`. `/` redirige vers `/signin` :

   ```bash
   curl -s "${URL}/api/health"; echo                               # {"status":"ok","message":"Web app is working"}
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"   # 307 .../signin
   ```

   *Les deux ont été enregistrés via le Gateway lors d'un test précédent (2026-09-12).*

   > Un certificat géré par Google flambant neuf et un Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" deploy/"$SERVICE" 3000:3000`, puis `curl -s http://localhost:3000/api/health`.

2. **Vérifiez ce qui a été attribué à Karakeep :**

   ```bash
   podenv | grep -E "^(DATA_DIR|NEXTAUTH_URL|MEILI_ADDR|NEXTAUTH_SECRET|MEILI_MASTER_KEY|REDIS_HOST)="
   # DATA_DIR=/app/data
   # NEXTAUTH_URL=https://<a-b-c-d>.nip.io           (the foundation resolves the $(GKE_SERVICE_URL) sentinel)
   # MEILI_ADDR=http://<SERVICE>-meilisearch:7700
   # NEXTAUTH_SECRET=<PREFIX>-secrets               (a secretKeyRef: the value is in the Secret)
   # MEILI_MASTER_KEY=<PREFIX>-secrets
   # REDIS_HOST=<the NFS server IP>                  (injected by the foundation; Karakeep ignores it)
   kubectl exec -n "$NS" "$WL" -- sh -c 'echo "$NEXTAUTH_URL"; df -h /app/data; ls -la /app/data'
   # https://<a-b-c-d>.nip.io ; an nfs4 filesystem ; db.db, queue.db and asset folders
   ```

   Une variable basée sur un secret a une valeur `.value` **vide** dans la spécification du pod — elle transite par `valueFrom.secretKeyRef`. Un test précédent avait d'abord mal interprété cela exactement comme « la clé est vide » ; elle ne l'était pas, et les deux pods voient la même clé de 32 caractères.

3. **Connectez-vous** avec l'adresse `admin@example.com` en utilisant le mot de passe généré, puis modifiez-le :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~karakeep.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Les inconnus ne peuvent pas créer de compte. L'administrateur ajoute des personnes dans la page d'administration.

4. **Enregistrez un signet et recherchez-le.** Ajoutez un lien, attendez qu'il soit traité, puis recherchez un mot de son titre. L'enregistrement prouve le chemin d'écriture SQLite sur NFS ; un résultat de recherche prouve que Karakeep atteint Meilisearch avec la clé partagée. *Aucun des deux n'a été exercé dans les enregistrements réutilisés* — un test précédent a prouvé la clé de Meilisearch au niveau de l'API (`/indexes` → 200) sur un index neuf et vide. Lisez la clé de la même manière si la recherche ne renvoie rien :

   ```bash
   KEY=$(kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.MEILI_MASTER_KEY}' | base64 -d)
   incluster -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $KEY" "http://$MEILI:7700/indexes"   # 200
   ```

5. **Consultez ce que la configuration de référence a provisionné :**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   # secret-<PREFIX>-karakeep-nextauth-secret, secret-<PREFIX>-karakeep-meili-master-key
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-<SERVICE>-backups
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*]}{.metadata.name}{"  "}{.spec.volumes[?(@.nfs)].nfs.server}{":"}{.spec.volumes[?(@.nfs)].nfs.path}{"\n"}{end}'
   ```

   Seul le pod Karakeep monte le partage ; le pod Meilisearch n'a pas de volume, son index réside donc sur son propre disque éphémère (voir la tâche 5).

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

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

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
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (lab 5) et par les propres comptes de Karakeep, et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

L'annulation (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance activée).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}


> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et découvrir où ils apparaissent · comprendre pourquoi `application_name` est fixe · épingler `application_version` à une version exacte de Karakeep.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** Le `support_users` du lab 2 permet d'afficher le tableau de bord, ce qui correspond à l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"karakeep"` | **Non** | Identifiant interne de l'application. (ex. : 'karakeep', 'status') |
| `application_display_name` | `"Karakeep"` | Oui | Nom lisible par l'homme pour l'application. (ex. : 'Karakeep') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (ex. : 'Karakeep sur GKE') |
| `application_version` | `"latest"` | Oui | Version (release) de Karakeep à exécuter, sous la forme d'un tag exact de son image. « latest » correspond à la version testée « 0.36.0 », garantissant qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et appliquez les modifications. Un tag mobile tel que « release » suit chaque nouvelle version sans test préalable et n'est pas recommandé. |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Lab Karakeep"                      # shows up in the dashboard title
application_description  = "Lab Karakeep bookmarks"            # documentation only
```

`application_name` nomme l'espace de noms, le Deployment, les secrets et le répertoire NFS ; modifier cette valeur sur un déploiement en cours crée un nouveau Karakeep vide à côté de l'ancien.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Karakeep"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Épingler une version :** définissez `application_version` sur un tag de version exact de Karakeep (`latest` exécute `0.36.0` ; consultez les versions du projet pour en trouver de plus récentes). L'image est mise en miroir à nouveau sous le nouveau tag — aucun build n'est effectué — et le pod est remplacé : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. *Code uniquement sur Karakeep.*

#### Points de vigilance {#watch-out-for-1}

- `application_version = "latest"` désigne la version testée `0.36.0`, de sorte qu'une mise en miroir ultérieure ne récupère pas un Karakeep plus récent. Pour passer à une version plus récente, définissez son tag exact et copiez d'abord `/app/data` (Lab 17) — une base de données migrée peut ne pas s'ouvrir dans une version antérieure.
- La configuration de base utilise la stratégie **Recreate** (NFS étant monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.
- L'image Meilisearch est épinglée dans `karakeep.tf` (`v1.41.0`) et ne suit pas `application_version`.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Karakeep"
application_description  = "Karakeep bookmark manager on GKE Autopilot"
application_version      = "latest"     # only if you pinned it
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler la taille du pod Karakeep et son nombre d'instances, choisir entre la mise à l'échelle horizontale (HPA) et verticale (VPA), et comprendre quels paramètres d'exécution ne sont appliqués qu'au moment de la création de la charge de travail.

**Vous allez :** relire les paramètres d'exécution · augmenter le délai d'expiration (timeout) de l'équilibreur de charge · modifier `container_resources`, le champ de taille ici, et observer le remplacement du pod · comprendre pourquoi Karakeep doit rester à un seul réplica · lire le rôle de `workload_type`.
**Temps :** 20 min · **Coût :** le pod plus grand est facturé en fonction de sa taille jusqu'à ce que vous effectuiez un retour arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure de support. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Active l'autoscaling vertical des pods (VPA). Recommandé pour les clusters GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | `custom` ajoute le script de démarrage qui crée le premier compte d'un nouveau site. `prebuilt` exécute l'image officielle sans ce script : n'importe qui peut alors s'inscrire. |
| `min_instance_count` | `1` | Yes | Nombre minimal de répliques de pods. Définit le champ minReplicas du HPA (par exemple, 1, 2). |
| `max_instance_count` | `1` | Yes | Nombre maximal de réplicas de pods autorisés. Définit le champ maxReplicas du HPA. (ex. : 10, 20) |
| `container_image` | `""` | Oui | URI de l'image déployée sur GKE. Laissez vide pour utiliser la valeur par défaut du module (ghcr.io/karakeep-app/karakeep). (ex. : 'ghcr.io/karakeep-app/karakeep:latest') |
| `container_port` | `3000` | Yes | Port TCP sur lequel l'application écoute à l'intérieur du conteneur. Karakeep utilise 3000 par défaut. |
| `container_resources` | voir `variables.tf` | Oui | Limites CPU/mémoire pour le conteneur Karakeep. Exemple : &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Durée maximale en secondes pendant laquelle l'équilibreur de charge attend la réponse d'un pod de backend. Plage valide : 0–3600. (ex. : 300) |
| `container_protocol` | `"http1"` | Yes | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour HTTP/1.1 ou 'h2c' pour HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Configuration de build. Dockerfile / contexte pour les builds personnalisés. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de débit des registres. |
| `enable_cloudsql_volume` | `false` | Oui | Injecte un conteneur secondaire (sidecar) Cloud SQL Auth Proxy dans le pod GKE. Karakeep utilise une base de données SQLite intégrée et n'a pas besoin de Cloud SQL ; laissez désactivé. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers à l'intérieur du conteneur où le socket Unix du proxy d'authentification Cloud SQL est monté. (p. ex., '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `workload_type` | `"Deployment"` | **Non** | Type de contrôleur de charge de travail Kubernetes. Utilisez 'Deployment' pour les charges de travail sans état (valeur par défaut pour Karakeep). |

**Pourquoi un seul réplica.** Chaque pod Karakeep monte le **même** partage NFS et utilise donc les mêmes `db.db` et `queue.db`. Deux pods équivaudraient à deux rédacteurs écrivant sur un seul fichier SQLite via un système de fichiers réseau, ce qui correspond au type de corruption que ce dépôt a déjà connu ; le module épingle `max_instance_count = 1` pour cette raison (son propre commentaire dans `variables.tf` le mentionne, bien que la description affichée sur le formulaire donne toujours `10, 20` comme exemples). Conservez `min_instance_count = max_instance_count = 1`. Sur GKE, il n'y a pas de mise à l'échelle à zéro : le socle exécute toujours au moins un pod, de sorte que les tâches de fond de Karakeep (exploration, récupération de flux) continuent de s'exécuter lorsque personne ne navigue.

**Quels champs de taille sont actifs.** Sur ce module, `container_resources` est actif : `karakeep.tf` transmet ses `cpu_limit`/`memory_limit` à la configuration de Karakeep ainsi que ses champs de requêtes et de stockage éphémère au socle. Il n'y a pas de champs `cpu_limit`/`memory_limit` distincts sur ce formulaire. Toute modification de la taille entraîne le remplacement du pod. La taille de Meilisearch (1 vCPU / 512 Mio) est fixée dans `karakeep.tf` et ne figure pas sur le formulaire.

**`workload_type`** a pour valeur par défaut `Deployment`. Définir `StatefulSet` n'a de sens qu'en association avec un disque par pod — le Lab 7 détaille cette configuration et le chemin qui doit être déplacé avec lui.

**`container_image_source`** est `prebuilt` : l'image officielle est récupérée (pulled) et mise en miroir, rien n'est construit. `custom` effectuerait un build à partir d'un Dockerfile, mais ce module n'en fournit aucun.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 600            # LB backend timeout
container_resources = {
  cpu_limit    = "1000m"
  memory_limit = "1Gi"           # the pod is replaced with this size (see Verify)
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'expiration (timeout) du backend est mis à jour sur la règle de la Gateway, et le pod est remplacé par la
nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get pod -n "$NS" -l app="$APP",component!=meilisearch -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Résultat attendu : les colonnes de ressources affichent les tailles que vous avez définies (`1` CPU / `1Gi` ; Autopilot peut arrondir une taille à la hausse pour correspondre à celles qu'il autorise) : le pod est remplacé par la nouvelle taille. *À lire dans le code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.* Si le sélecteur d'étiquettes renvoie les deux pods sur votre cluster, lisez plutôt `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}'`.

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne le pod en le recréant — consultez sa recommandation avec `kubectl get vpa -n "$NS"` avant de lui faire confiance. *Code uniquement sur Karakeep.*
- `container_image = "ghcr.io/karakeep-app/karakeep:<tag>"` remplace l'image sélectionnée par la configuration de Karakeep ; laissez ce champ vide et utilisez plutôt `application_version` (Lab 3).

#### Points de vigilance {#watch-out-for-2}

- **Ne relevez pas `max_instance_count` au-dessus de 1.** Rien dans le module ne vous en empêche, et un second pod écrirait dans les mêmes fichiers SQLite via NFS.
- `service_annotations` et `service_labels` s'appliquent **uniquement lors de la création** sur un déploiement en cours : apply vert, pas de différence (diff), pas de modification. Effectuez les redimensionnements pendant une période creuse : le pod est remplacé (les données NFS sont conservées).
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- `enable_cloudsql_volume = true` est refusé au moment du plan alors que `database_type = "NONE"` ; `cloudsql_volume_mount_path` n'a aucune action à effectuer.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
```

---

### Lab 5 — Identity-Aware Proxy (Groupe 5) {#lab-5--identity-aware-proxy-group-5}


> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée aboutir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la Gateway active (elle l'est par défaut via `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google avant que les utilisateurs ne puissent accéder à Karakeep. |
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
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Essayez d'abord **sans** l'ID/le secret client : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (le propre `validation.tf` de ce module effectue la même vérification). Renseignez-les ensuite et faites **Update**. Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`* (Groupe 20), qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module. L'enregistrement GKE du 2026-08-12 indique que Karakeep ne déclare aucune variable du Groupe 20 — sur ce module, les champs IAP appartiennent au Groupe 5.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous atteignez la propre page de connexion de Karakeep (l'IAP se place devant la connexion de Karakeep sans la remplacer). Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé de l'IAP.

#### Pour aller plus loin {#explore-further-3}

- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-3}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.
- L'extension de navigateur et les applications mobiles de Karakeep communiquent avec la même URL à l'aide d'une clé API ; derrière l'IAP, elles reçoivent à la place une redirection de connexion Google. *Non testé.*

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

> **Objectif :** donner à Karakeep ses propres paramètres et secrets, isoler l'espace de noms avec une NetworkPolicy, et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin de l'équilibreur de charge et de Meilisearch.

**Vous allez :** modifier un paramètre de Karakeep avec une variable d'environnement simple · injecter un secret Secret Manager · voir une valeur nommée par un jeton devenir un Secret Kubernetes · activer la segmentation réseau et prouver que Karakeep dessert toujours le trafic et accède toujours à Meilisearch · ajuster le délai de grâce et le délai d'expiration du déploiement.
**Temps :** 30 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1. Les Multi-Cluster Services nécessitent un parc (fleet) enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux optionnels et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en texte clair injectées dans le pod au moment de l'exécution. À utiliser pour la configuration non sensible de Karakeep. |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Association du nom de la variable d'environnement au nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Yes | Période de rotation des secrets gérés par Secret Manager. Spécifiée sous forme de durée en secondes avec un suffixe 's'. Définissez sur null pour désactiver les notifications de rotation. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Temps en secondes à attendre après la création d'un secret avant de continuer. Plage valide : 0–300. (par ex., 30) |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE Autopilot cible. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes dans lequel la charge de travail Karakeep est déployée. Laissez vide pour effectuer une génération automatique à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez-y une sauvegarde. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes. (ex. : 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Affinité de session du Service Kubernetes. Utilisez 'None' pour un service sans état ou 'ClientIP' pour épingler les requêtes au même pod. |
| `enable_multi_cluster_service` | `false` | Yes | Enregistre le service auprès de GKE Multi Cluster Services pour le routage inter-cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **No** | Injecte des proxys sidecar Anthos Service Mesh (Istio) dans le pod. |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend la fin de l'exécution du pod avant de le supprimer de force (kill). (ex. : 30) |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes à attendre pour que le déploiement GKE atteigne un état sain avant de signaler un échec. (ex. : 600) |
| `network_tags` | `[]` | Oui | Balises réseau GCE appliquées aux nœuds GKE du cluster. Utilisées pour les règles de pare-feu. Non affichées dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine lui-même les balises de ses machines. |
| `enable_network_segmentation` | `false` | **Non** | Applique des règles Kubernetes NetworkPolicy pour restreindre le trafic de pod à pod au sein de l'espace de noms. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

Ce module place les paramètres des variables d'environnement dans le même groupe que les paramètres du cluster.
`deployment_strategy` est transmis au socle (`Karakeep_GKE/main.tf`) bien que sa
description indique *"Not referenced"* ; laissez-le à `null` pour que le socle continue de déduire `Recreate`
pour le Karakeep adossé à NFS.

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez le réplica
à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LOG_LEVEL       = "debug"                 # Karakeep setting: more detail in the log
  LAB_API_TOKEN   = "not-really-secret"     # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
enable_network_segmentation      = true     # default-deny with explicit allow rules
termination_grace_period_seconds = 60       # let SQLite finish its writes on shutdown
deployment_timeout               = 2400
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Une NetworkPolicy est créée, les Secrets sont mis à jour, et le pod Karakeep unique est
rememplacé (Recreate). Comptez ~5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`* pour la distribution des variables d'environnement et des secrets, et sur `Homepage_GKE` (exécution représentative du 2026-11-18) pour la NetworkPolicy, qui appellent le même code de socle ; ces étapes n'ont pas été réexécutées sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LOG_LEVEL|LAB_)"
# LOG_LEVEL        debug
# LAB_API_KEY      <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN    <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"         # 200: the Gateway path still works
kubectl exec -n "$NS" "$WL" -- sh -c 'wget -q -O - "$MEILI_ADDR/health"'   # {"status":"available"} — same-namespace traffic is allowed
```

La règle autorise le trafic à l'intérieur de l'espace de noms (afin que Karakeep atteigne toujours Meilisearch), les
plages de l'équilibreur de charge et des sondes de santé, le DNS, le port TCP sortant 443, le serveur NFS et le port Redis.
*La présence de `wget`
dans l'image n'a pas non plus été vérifiée — utilisez `incluster` par rapport à `http://$MEILI:7700/health` si ce n'est
pas le cas.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre Karakeep directement — la requête doit
  expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/health`.
- Ajoutez une nouvelle version au secret et observez le Secret Kubernetes se mettre à jour en ~2 minutes ; le
  pod en **cours d'exécution** conserve l'ancienne valeur jusqu'à son redémarrage.

#### Points de vigilance {#watch-out-for-4}

- **Le trafic sortant est limité au port 443** (ainsi qu'au DNS, à NFS et à Redis). Karakeep récupère les pages que
  vous ajoutez aux signets ; toute URL mise en signet sur un autre port (par exemple `http://example.com:8080/`) ne
  peut plus être explorée lorsque la segmentation est active. *Code uniquement.*
- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécuterait brièvement deux pods Karakeep sur les mêmes fichiers
  SQLite lors d'une mise à jour. Le paramètre déduit `Recreate` évite précisément cela.
- `network_tags` est accepté et ne modifie rien sur les nœuds (Autopilot les gère).
- `secret_rotation_period` planifie uniquement des notifications ; il ne fait tourner aucune clé.

#### Rétablir {#revert-4}

```hcl
environment_variables            = {}
secret_environment_variables     = {}
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Déplacer les données de Karakeep du partage NFS vers un disque de blocs par pod sur un déploiement jetable, prouver la persistance avec un cycle écriture-redémarrage-lecture, et comprendre pourquoi le chemin des données et le chemin du disque doivent évoluer ensemble.

**Vous allez :** comprendre pourquoi `DATA_DIR` suit `nfs_mount_path` et non le PVC · convertir vers un StatefulSet avec un PVC HDD de 10 Gio à `/app/data` avec NFS désactivé · enregistrer, supprimer le pod, se reconnecter · lire les deux champs de sauvegarde de ce groupe.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 Gio (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** un déploiement **jetable** — le changement démarre Karakeep sur un disque vide.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression Cron pour le job automatisé de sauvegarde de base de données. Laissez vide pour désactiver. (par exemple, '0 2 * * *' pour une exécution quotidienne à 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels conserver les fichiers de sauvegarde dans le bucket de sauvegarde GCS. (par ex., 7, 30) |
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PersistentVolumeClaim (PersistentVolumeClaim templates) dans la spécification StatefulSet. Karakeep conserve son état via le volume /app/data monté en NFS, de sorte que les modèles de PVC ne sont pas requis. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. (par exemple, 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) en plus du StatefulSet. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les pods sont créés, mis à jour et supprimés dans le StatefulSet. (par exemple, 'OrderedReady' ou 'Parallel') |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez à 0 pour laisser fsGroup non défini. |

**How Karakeep finds its data.** `karakeep.tf` sets `DATA_DIR = var.nfs_mount_path` —
inconditionnellement, que NFS soit activé ou non. Karakeep écrit donc toujours dans `nfs_mount_path`
(`/app/data`), et le PVC n'aide que s'il est monté à ce même chemin. La valeur par défaut du PVC,
`stateful_pvc_mount_path = "/data"`, ne correspond pas. Deux conséquences :

- `stateful_pvc_enabled = true` seul (NFS toujours activé) crée un disque à `/data` dans lequel Karakeep n'écrit
  jamais — les données restent sur le NFS.
- `enable_nfs = false` seul laisse `DATA_DIR=/app/data` sur le disque **éphémère** du pod : l'apply
  est validé, Karakeep démarre à vide et perd tout à son redémarrage suivant (Lab 13).

La combinaison qui fonctionne est NFS désactivé **et** le PVC à `/app/data`. Si NFS est toujours activé, le plan
refuse deux volumes sur un même chemin.

**The two backup fields** dans ce groupe agissent sur la sauvegarde planifiée. Karakeep n'a pas de base de données
Cloud SQL, le socle ne crée donc pas de CronJob `db-export` ; il crée à la place le CronJob
`<service>-files-export`, qui archive le dossier de Karakeep sur le disque partagé le
`backup_schedule` et conserve ses archives pendant `backup_retention_days`. Le Lab 17 aborde ce sujet.

#### Étape 1 — Configurer {#step-1--configure-4}

Sur un déploiement jetable :

```hcl
enable_nfs                 = false          # Group 13: give /app/data to the PVC
workload_type              = "StatefulSet"
stateful_pvc_enabled       = true
stateful_pvc_mount_path    = "/app/data"    # must equal nfs_mount_path, which DATA_DIR follows
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "rad-hdd-rwo"     # HDD: keeps SSD_TOTAL_GB quota free
```

Avec `enable_nfs = false`, la valeur par défaut Redis du socle doit toujours pointer vers un serveur NFS ;
le plan passe car le serveur NFS de Services_GCP est détectable (Lab 13).

#### Étape 2 — Appliquer {#step-2--apply-4}

Le formulaire prévient : `workload_type`, `stateful_pvc_enabled` et `enable_nfs` ne tolèrent pas la mise à jour. Le
Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé sur un disque vide.
~10 minutes. Puis :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`* (Groupe 7) pour le mécanisme du StatefulSet et du PVC ; le déplacement du chemin des données de Karakeep relève *uniquement du code*.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -- sh -c 'echo $DATA_DIR; df -h /app/data; ls /app/data'
# /app/data ; a block device (not nfs4) ; db.db and queue.db created on first start
```

Enregistrez un nouveau compte dans le navigateur (il s'agit d'un nouveau Karakeep vide), puis :

```bash
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
```

Reconnectez-vous avec le même compte : il est toujours présent car `db.db` se trouve sur le disque. Si les
logs du pod affichent `permission denied` sous `/app/data`, le conteneur ne s'exécute pas en root — définissez
`stateful_fs_group` sur son groupe (lisez-le avec `kubectl exec -n "$NS" "$SERVICE-0" -- id`) lors d'un
nouveau déploiement, car `stateful_fs_group` s'applique uniquement à la création.

#### Pour aller plus loin {#explore-further-5}

- Garder NFS activé et définir uniquement `stateful_pvc_mount_path = "/app/data"` : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définir `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue au lieu de supprimer silencieusement le disque.

#### Points de vigilance {#watch-out-for-5}

- **Ne faites ceci que sur un déploiement jetable.** Vos favoris restent sur le partage NFS mais ne sont
  plus montés ; un retour arrière les remonte.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet.
- La classe par défaut `standard-rwo` est basée sur des SSD et le quota régional `SSD_TOTAL_GB` est faible sur
  les projets de lab ; passer à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec le message *"Missing Resource Identity After Update"* (un bogue
  du provider). Le changement a généralement bien pris effet : relancez **Update** sans modification.

#### Rétablir {#revert-5}

```hcl
enable_nfs                 = true
workload_type              = "Deployment"
stateful_pvc_enabled       = null
stateful_pvc_mount_path    = "/data"
stateful_pvc_size          = "10Gi"
stateful_pvc_storage_class = "standard-rwo"
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`) sur le partage NFS
avec les données que vous aviez avant ce lab. **Les PVC ne sont pas supprimés avec le StatefulSet** —
supprimez-le pour arrêter de payer : `kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner la totalité du CPU, de la mémoire et du nombre d'objets que l'espace de noms peut utiliser, avec un dimensionnement permettant au pod Meilisearch et à un déploiement progressif (rollout) de tenir.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites totales de CPU autorisées pour l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (par exemple, '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites totales de mémoire autorisées pour l'ensemble des pods de l'espace de noms. Doit utiliser des suffixes d'unités binaires (par exemple, '8Gi', '16384Mi'). |

Les quatre champs de taille sont transmis au socle ; une valeur vide laisse cette dimension
illimitée. Les limites de nombre d'objets (`pods`, `services`, `persistentvolumeclaims`) ne figurent pas sur le formulaire de ce
module, les valeurs par défaut du socle s'appliquent donc : 20 pods, 10 Services, 5 PVCs.

#### Étape 1 — Configurer {#step-1--configure-5}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # Karakeep (1) + Meilisearch (1) is 2 CPU of requests;
quota_cpu_limits      = "8"       # twice that leaves room for a Job or a rollout
quota_memory_requests = "4Gi"     # binary suffix: "4Gi", never "4"
quota_memory_limits   = "8Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-5}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Hard: requests.cpu 4, limits.cpu 8, requests.memory 4Gi, limits.memory 8Gi, pods 20, services 10, persistentvolumeclaims 5
```

Attendu : `Used` affiche les deux pods — Karakeep et Meilisearch, soit environ 2 CPU / 1 Go au total —
bien en deçà de `Hard`.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Avec `enable_resource_quota = true` et chaque champ de taille vide, seuls les comptes d'objets sont
  appliqués — lisez-les avec `kubectl describe resourcequota app-quota -n "$NS"`.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms — Karakeep, Meilisearch, les Jobs et tout
  `additional_services` supplémentaire (Lab 11). Dimensionnez pour le pic.
- Karakeep utilise **Recreate**, ses propres déploiements progressifs n'ont donc pas besoin de marge de dépassement (surge) ; un Job ou un pod additionnel en a besoin.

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

> **Objectif :** voir ce qui maintient un Karakeep à réplica unique disponible lors de perturbations volontaires, ce qu'ajoutent les paramètres de répartition (spread) et pourquoi les champs SQL personnalisés de ce groupe n'ont aucune cible sur laquelle s'exécuter.

**Vous allez :** confirmer l'absence de PodDisruptionBudget à un réplica · ajouter des contraintes de répartition topologique (topology spread constraints) et les lire sur la spécification du pod · comprendre pourquoi les scripts SQL personnalisés ne s'exécutent jamais ici.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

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

**Ce qui s'applique ici.** Le socle crée un PodDisruptionBudget uniquement lorsque
`max_instance_count` est supérieur à 1 (`App_GKE/pdb.tf`), et Karakeep doit s'exécuter avec un seul réplica (Lab 4),
`enable_pod_disruption_budget` et `pdb_min_available` n'ont donc aucun effet. Une mise à niveau de nœud
évince le seul pod et le Deployment le redémarre sur les mêmes données NFS — une brève interruption.
`enable_topology_spread` et `topology_spread_strict` sont transmis et ajoutent des contraintes au modèle de pod,
mais avec un seul pod, il n'y a rien à répartir.

**Les scripts SQL personnalisés** s'exécutent sur la base de données Cloud SQL de l'application. Karakeep n'en a pas. Avec
`enable_custom_sql_scripts = true`, le plan exige toujours un paramètre
`custom_sql_scripts_bucket` non vide, mais comme aucune instance Cloud SQL n'est trouvée, le Job des scripts n'est jamais
créé et l'apply indique un succès. Laissez-le désactivé.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le modèle de pod intègre les contraintes, le pod unique est donc remplacé (Recreate).
~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`* (Groupe 9), qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
kubectl get jobs -n "$NS"                                   # no …-custom-sql-scripts
```

L'omission du PDB à un réplica et le Job SQL manquant se déduisent du code (`App_GKE/pdb.tf`,
`App_GKE/jobs.tf`) — *code uniquement* sur Karakeep.

#### Points de vigilance {#watch-out-for-7}

- Augmenter les réplicas pour obtenir un PDB n'est pas une option ici (Lab 4) : deux pods partageraient un seul fichier
  SQLite.
- Un apply validé avec `enable_custom_sql_scripts = true` signifie que rien ne s'est exécuté.

#### Rétablir {#revert-7}

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt — via la variable réellement active sur ce module —, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** modifier les délais des sondes de vivacité et de disponibilité via `health_check_config` et le constater sur le pod en cours d'exécution **ainsi que** dans la vérification de santé de la Gateway · comprendre pourquoi la sonde de démarrage peut rester sur `/` · créer un test de disponibilité · ajouter une politique d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :** le `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité (Liveness Probe). Karakeep redirige / vers /signin, la sonde utilise donc /api/health, son point de terminaison dédié sur le port 3000. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. REMARQUE : ce module ne déclare AUCUNE variable liveness_probe — karakeep.tf associe liveness_probe = var.health_check_config, c'est donc CETTE variable qui est active et App_GKE la réplique dans le HealthCheckPolicy de la Gateway, lequel exige un code 200 LITTÉRAL. C'est l'inverse du câblage habituel, où health_check_config est inerte et seule liveness_probe compte ; vérifiez le wrapper avant de supposer l'un ou l'autre. Mesuré à l'IP du pod : / -> 307 (vers /signin), /signin -> 200, /api/trpc/users.whoami -> 401, /api/health -> 200. Sonder / laissait la Gateway renvoyer indéfiniment 503 derrière un pod 1/1 Running. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (Startup Probe). Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité (Uptime Check). Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quels paramètres de sonde sont actifs — l'inverse de la plupart des modules GKE.** Ce module ne déclare
**aucune** variable `liveness_probe`. `karakeep.tf` associe `liveness_probe = var.health_check_config` et
`startup_probe = var.startup_probe_config` à la configuration de Karakeep, et le socle
lit ses sondes depuis cette configuration. Par conséquent, sur Karakeep :

- **`health_check_config` est active.** Elle pilote les sondes de vivacité *et* de disponibilité du kubelet et,
  comme le socle la réplique dans le `HealthCheckPolicy` de la Gateway, la vérification de santé
  du répartiteur de charge également — laquelle nécessite un code **200** littéral. Sa valeur par défaut est `/api/health`.
- **`startup_probe_config` est active** et a pour valeur par défaut `/`. Karakeep répond à `/` par un **307** vers
  `/signin` ; le kubelet accepte n'importe quel code 2xx ou 3xx, la sonde de démarrage réussit donc. Seule la vérification de la Gateway
  nécessite un 200 littéral, et celle-ci suit `health_check_config`.

Pointé `health_check_config` à nouveau vers `/` : c'est exactement l'anomalie qu'un test précédent a identifiée et corrigée : le
pod reste `1/1 Running` avec 0 redémarrage tandis que la Gateway renvoie 503 indéfiniment.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20              # visible change (default 30)
  failure_threshold     = 4
}
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"             # 307 is fine for kubelet
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 36              # up to ~6 minutes for a slow first start
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"          # a literal 200; "/" would report a redirect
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod change (le pod unique est remplacé), le `HealthCheckPolicy` est
mis à jour, et un test de disponibilité ainsi qu'une politique d'alerte sont créés. ~5–8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module. Le câblage `health_check_config` → sonde → `HealthCheckPolicy` sur Karakeep même a été observé lors d'un test précédent (12-09-2026).

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.periodSeconds}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# 20  /api/health  /
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Pour aller plus loin {#explore-further-7}

- Exécuter la sonde de la même manière que le kubelet, depuis l'intérieur de l'espace de noms, sans suivre les redirections :
  `POD_IP=$(kubectl get pod -n "$NS" -l app="$APP",component!=meilisearch -o jsonpath='{.items[0].status.podIP}'); incluster -s -o /dev/null -w '%{http_code}\n' "http://$POD_IP:3000/"` → `307`, et de même pour `/api/health` → `200`.
- Meilisearch n'a pas de sondes propres (`startup_probe`/`liveness_probe` sont `null` dans
  `karakeep.tf`) ; `kubectl get deploy "$MEILI" -n "$NS" -o yaml | grep -i probe` illustre
  la gestion par le socle.

#### Points de vigilance {#watch-out-for-8}

- **Modifiez `health_check_config`, et non un `liveness_probe` que vous ne trouverez pas dans ce formulaire.** Les conseils
  rédigés pour d'autres modules GKE (« `health_check_config` est inerte, modifiez `liveness_probe` ») sont
  inversés ici.
- Ne pointez `health_check_config` que vers un chemin qui renvoie un code 200 littéral. Une redirection ou un 204 maintient
  le kubelet satisfait pendant que la Gateway renvoie 503.
- `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; la réponse HTTP
  via la passerelle constitue le signal.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur et la valeur par défaut est utilisée.

#### Rétablir {#revert-8}

```hcl
health_check_config  = { enabled = true, path = "/api/health" }
startup_probe_config = { enabled = true, path = "/" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe supplémentaire que l'application atteint via une URL injectée — en plus du service Meilisearch que le module ajoute déjà.

**Vous allez :** ajouter une chaîne ordonnée de jobs (Karakeep n'en a aucun par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et vérifier que Meilisearch est conservé.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (Init Jobs). Jobs Kubernetes à exécuter avant le démarrage de l'application. Karakeep crée automatiquement son schéma SQLite intégré au premier démarrage ; aucun job d'initialisation n'est requis. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation y s'achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par ex., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

**Meilisearch est un sibling fourni par le module.** `karakeep.tf` construit la liste qu'il transmet au
socle sous la forme de `concat([meilisearch], var.additional_services)`. Tout ce que vous ajoutez est donc ajouté à la suite
et Meilisearch est toujours conservé. Le socle nomme le Deployment et le Service de chaque sibling
`<SERVICE>-<name>` et, lorsque `output_env_var_name` est défini, injecte son URL dans Karakeep (c'est
ainsi que `MEILI_ADDR` est défini). Un sibling que vous ajoutez sans `output_env_var_name` reçoit une variable par défaut
portant son nom (`NGINX_URL` ci-dessous). Choisissez un `name` autre que `meilisearch`.

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
initialization_jobs = [
  {                                   # Karakeep has no default job, so nothing needs restating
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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx` et un rollout de Karakeep (il intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`* pour les jobs et les CronJobs, et sur `N8N_AI` (exécuté le 18-11-2026 de manière représentative) pour un sibling fourni par le module conservé aux côtés de ceux ajoutés par l'utilisateur ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-meilisearch, $SERVICE-nginx
podenv | grep -E "^(MEILI_ADDR|NGINX_URL)="                              # both present
incluster -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"   # 200
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.

#### Points de vigilance {#watch-out-for-9}

- La configuration de Karakeep reconstruit chaque job à partir d'une liste fixe de champs (name, image, command, args, env, resources, retries, mounts, dependencies, `execute_on_apply`, `script_path`) ; toute autre clé est ignorée. Attribuez à chaque job son propre `image`.
- Un job ne peut pas ouvrir en toute sécurité les fichiers SQLite de Karakeep : `mount_nfs = true` lui donnerait le partage, mais un second rédacteur sur `db.db` représente le risque que le lab 4 écarte.
- Les init jobs s'exécutent en même temps que Karakeep ; sur GKE, ils ne bloquent pas le Deployment.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []           # Meilisearch stays: the module adds it itself
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}


> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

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
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` est un champ masqué que ce module déclare mais ne transmet jamais au
socle (annexe), de sorte que le mode est toujours celui par défaut du socle, à savoir `ALWAYS_ALLOW`.

#### Étape 2 — Appliquer {#step-2--apply-9}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images ne sont refusées que lorsque la politique du projet exige des attestations et que le cluster vérifie les images ; ces deux éléments sont définis dans `Services_GCP`. Ensuite, chaque pod du cluster — y compris le sibling Meilisearch — est soumis à la même politique.

Le déclencheur CI/CD construit une image à partir du Dockerfile de **votre** dépôt. Karakeep est déployé à partir d'une image amont préconstruite et ce module ne fournit aucun Dockerfile, le pipeline n'a donc de sens que si vous maintenez votre propre image Karakeep.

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

> **Objectif :** Prouver que les fichiers SQLite de Karakeep résident sur le partage NFS et survivent au remplacement d'un pod, comprendre pourquoi la règle est d'avoir un seul rédacteur et reconnaître l'adresse Redis apportée par le serveur NFS.

**Vous allez :** lire le point de montage et `DATA_DIR` · consigner les fichiers de base de données, remplacer le pod, comparer · comparer `NFS_SERVER_IP` et `REDIS_HOST` · découvrir ce que ferait réellement `enable_nfs = false`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Provisionne un dossier réseau partagé (NFS) et le monte dans le pod GKE pour assurer la persistance des états. Requis pour Karakeep afin que la base de données SQLite intégrée sous /app/data survive aux redémarrages et aux replanifications des pods. |
| `nfs_mount_path` | `"/app/data"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Pour Karakeep, il doit s'agir de /app/data, le répertoire de données inscriptible qui héberge la base de données SQLite et les fichiers importés. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la VM GCE NFS intégrée (inline). L'ID de déploiement est ajouté pour garantir l'unicité. (par ex., 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est recherché ou créé par la plateforme. |

Ce groupe est déjà utilisé : le socle de base monte le partage sur `/app/data` et `karakeep.tf` définit
`DATA_DIR` à la même valeur, de sorte que les deux ne peuvent pas être en désaccord. La base SQLite de Karakeep utilise son mode
journal par défaut `DELETE` (le mode WAL est optionnel via `DB_WAL_MODE`, que le module ne définit jamais), ce
qui évite le fichier de mémoire partagée du mode WAL qu'un système de fichiers réseau ne peut pas fournir. Ce que NFS ne peut toujours pas
rendre sûr, ce sont **deux rédacteurs** : conservez un seul pod (lab 4) et la stratégie déduite de `Recreate` arrête l'ancien
pod avant que le nouveau ne démarre.

#### Étape 1 — Configurer {#step-1--configure-10}

Rien à modifier pour l'exercice principal. Lisez le socle de base à l'étape 3.

#### Étape 2 — Appliquer {#step-2--apply-10}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Observé sur Karakeep lors d'un test précédent (12-09-2026) : `DATA_DIR=/app/data`, `db.db` et `queue.db` sur le partage `nfs4`, tous deux survivant au remplacement d'un pod avec des tailles identiques.*

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'          # Recreate
kubectl exec -n "$NS" "$WL" -- sh -c 'echo $DATA_DIR; df -h /app/data; ls -l /app/data/db.db /app/data/queue.db'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -- ls -l /app/data/db.db /app/data/queue.db      # the same files, still there
```

Connectez-vous ensuite : votre compte et vos favoris sont toujours là.

```bash
# NFS also carries a Redis address
kubectl exec -n "$NS" "$WL" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
```

Karakeep ne lit pas `REDIS_HOST` ; sa file d'attente est le dossier `queue.db` SQLite. La variable est présente
parce que l'élément `enable_redis` du socle a pour valeur par défaut `true` et que ce module ne transmet pas sa propre
valeur `enable_redis` (annexe).

#### Pour aller plus loin {#explore-further-10}

- Modifier `nfs_mount_path` sur un déploiement **jetable** (par exemple `/srv/karakeep`) : le point de montage et
  `DATA_DIR` se déplacent ensemble, et Karakeep démarre à vide sur le nouveau chemin — les anciens fichiers restent sur le
  partage sous l'ancien chemin. *Code uniquement.*

#### Points de vigilance {#watch-out-for-11}

- **Ne définissez jamais `enable_nfs = false` seul.** `DATA_DIR` reste `/app/data`, ce qui devient alors le
  disque éphémère du pod : l'apply réussit, Karakeep démarre à vide et tout ce qui est écrit est perdu
  au redémarrage suivant. La seule alternative prise en charge est le disque par pod au même chemin
  (lab 7). Sans NFS, le plan passe toujours uniquement parce que le serveur NFS de Services_GCP est
  découvrable pour la valeur par défaut Redis du socle.
- `nfs_mount_path` est signalé comme pouvant être mis à jour en toute sécurité, mais sa modification déplace Karakeep vers un répertoire vide.
- `job_active_deadline_seconds` (un champ masqué) est déclaré sur ce module mais n'est pas transmis.

#### Rétablir {#revert-11}

Rien à rétablir, sauf si vous avez modifié `nfs_mount_path` ; remettez-le à `"/app/data"`.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket applicatif, le monter dans le pod avec le pilote CSI GCS Fuse, prouver qu'une écriture atteint le bucket et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec le versioning activé · le monter sur `/srv/gcs` · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne les buckets GCS définis dans storage_buckets. |
| `storage_buckets` | `[]` | **Non** | Configurations des buckets Cloud Storage. Karakeep ne nécessite pas de bucket supplémentaire ; conservez la valeur par défaut. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte des buckets GCS via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque cette valeur est à true, crée un trousseau de clés KMS CMEK et accorde au compte de service GCS le rôle de chiffreur/déchiffreur Cloud KMS. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, crée une clé KMS Artifact Registry et active le chiffrement au repos des images de conteneurs. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées d'Artifact Registry. Définissez sur 0 pour désactiver. (par ex., 30) REMARQUE : cela s'applique UNIQUEMENT à un référentiel créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa propre politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition de 7 jours a laissé la politique du dépôt à la valeur 30 de Services_GCP. |

Karakeep lui-même n'écrit rien dans un bucket — ses données sont sur NFS (lab 13) et la configuration
de Karakeep ne déclare aucun bucket qui lui soit propre. Ce lab illustre le mécanisme sur un chemin secondaire.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"              # NOT /app/data
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. Add uid=/gid= matching
  # the Karakeep process (kubectl exec ... -- id) if it is not root.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été relancée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -- sh -c 'id; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-11}

- Si l'écriture échoue avec `Permission denied`, le processus n'est pas root : ajoutez `uid=`/`gid=` pour
  l'utilisateur `id` affiché. Le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non-root.
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- **Ne montez jamais de bucket sur `/app/data`.** Les fichiers SQLite de Karakeep se trouveraient alors sur GCS Fuse,
  lequel ne fournit aucun des verrouillages dont SQLite a besoin.
- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de Karakeep, et constater que les paramètres de base de données sont acceptés mais sans effet.

**Vous allez :** confirmer l'absence de base de données Cloud SQL, d'utilisateur ou de proxy · voir quels champs de ce groupe n'ont aucun effet sur Karakeep.
**Durée :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Karakeep utilise une base de données SQLite intégrée et ne nécessite pas Cloud SQL — laissez sur NONE. |
| `application_database_name` | `"karakeep"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Inutilisé — Karakeep utilise SQLite intégré. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles déduisent le nom réel de la base de données à partir du seul NOM DE SERVICE (database_name_full, les tirets étant remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"karakeep"` | Oui | Nom de l'utilisateur de base de données créé pour l'application. Inutilisé — Karakeep utilise SQLite intégré. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles déduisent l'utilisateur réel à partir du seul NOM DE SERVICE (database_user_full, les tirets étant remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur en caractères du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16 à 64 caractères (par ex. 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Toutes les connexions à la base de données échouent alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même parcours que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; un changement de longueur ne comporte aucune étape de propagation. Définissez-le une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Yes | Active l'installation des extensions PostgreSQL listées dans postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application (par ex. ['uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Yes | Active l'installation de plugins MySQL. Non applicable à Karakeep (pas de base de données externe). |
| `mysql_plugins` | `[]` | Yes | Liste des plugins MySQL. Non applicable à Karakeep (pas de base de données externe). |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique du mot de passe de l'utilisateur de la base de données. |
| `rotation_propagation_delay_sec` | `90` | Yes | Temps en secondes à attendre après l'écriture d'un nouveau mot de passe de base de données dans Secret Manager avant de redémarrer les pods GKE (par ex. 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** Karakeep stocke tout dans SQLite sur le partage NFS ; `database_type`
vaut par défaut `"NONE"` et ses options de formulaire n'en proposent aucune autre. Le socle ne trouve donc pas
d'instance Cloud SQL et ne crée ni base de données, ni utilisateur, ni secret de mot de passe, ni sidecar proxy, ni job de base de données.
Tous les autres champs de ce groupe sont transmis et lus uniquement lorsqu'une base de données existe.
`application_database_name` et `application_database_user` parviennent également à la configuration
de Karakeep, qui les ignore (il définit ses propres noms de bases de données vides).

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_auto_password_rotation = true     # accepted; nothing to rotate
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour (Update).** L'apply réussit et rien n'est créé. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `Homepage_GKE` (exécuté le 18-11-2026 à titre représentatif)*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[*].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"   # none
```

Le résultat « pas de rotation » est lu dans le code (`App_Common/modules/app_secrets/rotation.tf`, qui
nécessite également une base de données) — *code uniquement*.

#### Points de vigilance {#watch-out-for-13}

- Un apply vert ici signifie que rien n'a été fait, et non que la rotation est active.
- `enable_cloudsql_volume = true` (Groupe 4) est refusé au moment du plan alors que `database_type = "NONE"`.
- Ne modifiez pas `database_password_length` en espérant un effet ; il n'y a pas de mot de passe.

#### Rétablir {#revert-13}

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objective:** voir comment le socle sauvegarde les données de Karakeep sur le partage NFS sans base de données, et comment en faire une copie vous-même.

**Vous allez :** confirmer le CronJob `files-export` · lire le rôle des champs d'import ici · copier le répertoire de données de Karakeep vers le bucket de sauvegardes.
**Durée :** 15 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. |
| `backup_format` | `"sql"` | Yes | Format du fichier de sauvegarde (par ex. 'sql', 'tar', 'gz', 'auto'). |

Karakeep n'a pas de base de données Cloud SQL, aucun CronJob `db-export` n'est donc créé. Un site qui en est dépourvu obtient
plutôt le CronJob `$SERVICE-files-export`, sur `backup_schedule` (Groupe 7) : son pod monte
le dossier de Karakeep sur le disque partagé en lecture seule et écrit `backups/backup-<time>.tar.gz` dans
`gcs-$SERVICE-backups` pendant que Karakeep s'exécute. L'archive contient chaque fichier du dossier
(`nfs_files/`) tel qu'il a été lu, et pour chaque base de données SQLite (`db.db`, `queue.db`) une copie qui a
été ouverte et vérifiée (`sqlite_copies/`) ; une copie non intègre invalide la sauvegarde.
`backup_retention_days` (Groupe 7) est appliqué par ce job : une fois qu'une nouvelle archive est complète, il
supprime ses propres archives plus anciennes que cette valeur et conserve les trois plus récentes. Ce n'est pas une règle de
cycle de vie (lifecycle) du bucket.

`enable_backup_import = true` restaure une telle archive, et ce uniquement sur un site **neuf** : déployez-le
avec `deploy_application = false`, copiez l'archive dans son bucket de sauvegardes, puis définissez
`deploy_application = true`, `enable_backup_import = true` et
`backup_file = "backups/backup-<time>.tar.gz"`. Le pod reçoit une première étape `files-import` qui s'exécute
avant Karakeep, n'écrase jamais de fichiers par décompression et effectue son travail une seule fois. `backup_source` doit rester
`"gcs"`. *Lu à partir du code du socle (`App_GKE/files_backup.tf`) ; non exécuté sur ce module.*

#### Étape 1 — Configurer {#step-1--configure-13}

Rien à modifier. Laissez `enable_backup_import = false` : sur un site en cours d'exécution, l'étape de restauration s'arrête
avec une erreur car le dossier contient déjà des fichiers, et le pod ne démarre pas.

#### Étape 2 — Appliquer {#step-2--apply-13}

Aucun.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Lu à partir du code du socle ; cette étape n'a pas été exécutée sur ce module.*

```bash
kubectl get cronjobs,jobs -n "$NS"                          # …-files-export; no …-db-export, no …-db-import
gcloud storage ls "gs://gcs-$SERVICE-backups/"               # the bucket exists
```

**Une copie par vos soins.** Tout — `db.db`, `queue.db` et les dossiers d'assets — se trouve sous
`/app/data`. En dehors de la sauvegarde planifiée, vous pouvez arrêter Karakeep, copier le répertoire hors de celui-ci, et
le redémarrer :

```bash
kubectl scale "$WL" -n "$NS" --replicas=0
# copy from a throwaway pod that mounts the same share (server and path from Task 2, step 5)
kubectl scale "$WL" -n "$NS" --replicas=1
```

Karakeep propose également un export de favoris dans ses propres paramètres. *Code uniquement — aucun des deux n'a été exécuté
pour ce guide.*

#### Points de vigilance {#watch-out-for-14}

- Une copie effectuée manuellement pendant que Karakeep s'exécute risque de capturer SQLite en cours d'écriture ; arrêtez-le d'abord.
  La sauvegarde planifiée archive quant à elle une copie vérifiée de chaque base de données SQLite.
- Le bucket de sauvegardes est supprimé avec le déploiement ; conservez les copies importantes ailleurs.
- Un dimensionnement (scaling) manuel est écrasé par la **Mise à jour (Update)** suivante, qui redéfinit un réplica unique.

#### Rétablir {#revert-14}

Rien à annuler.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}


> **Objectif :** Lire la configuration du répartiteur de charge (load balancer) global Gateway API par lequel Karakeep est publié par défaut — avec son certificat `nip.io` sans configuration — puis ajouter votre propre domaine et contrôler son IP statique.

**Vous allez :** lire la passerelle (Gateway), le certificat et la sonde de santé (health check) présents par défaut dans la configuration de base · voir la sonde de santé miroir `health_check_config` · confirmer que `NEXTAUTH_URL` suit l'URL publique · apprendre ce que font un changement de domaine et un renommage d'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global (global external Application Load Balancer) et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour acheminer le trafic en utilisant les noms d'hôtes spécifiés dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaines personnalisés à associer à l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (ex. : ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour les déploiements de production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-14}

La configuration de base s'exécute déjà avec ces valeurs — commencez par l'étape 3 pour les consulter :

```hcl
enable_custom_domain = true      # Gateway + managed certificate (the default)
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true      # the default
```

Pour utiliser votre propre domaine à la place, configurez `application_domains = ["app.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la Gateway.

#### Étape 2 — Appliquer {#step-2--apply-14}

Rien à appliquer pour la relecture. Avec votre propre domaine : **Update** ; un certificat pour le domaine est ajouté et reste `PROVISIONING` jusqu'à ce que le DNS pointe vers l'adresse IP de la Gateway. Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat. Les objets du socle sont une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, une HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; la Gateway desservant Karakeep (503 → 200 après la correction de la sonde) a été observée lors d'un test précédent (12-09-2026).

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors health_check_config (the live probe variable on this module)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/api/health"; echo                                      # {"status":"ok",...}
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"     # 307 .../signin
podenv | grep -E "^(GKE_SERVICE_URL|NEXTAUTH_URL)="                          # both https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'émission du certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module durant cette période.

#### Pour aller plus loin {#explore-further-12}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- Une fois la Gateway active, ajoutez `uptime_check_config = { enabled = true, path = "/api/health" }` (Lab 10) : la vérification sonde `https://<a-b-c-d>.nip.io/api/health`.
- Avec votre propre domaine, `NEXTAUTH_URL` devient `https://<your-domain>` après le redémarrage du pod ; les redirections de connexion utilisent alors cet hôte. Karakeep fonctionne sans valeur correcte, mais les redirections de déconnexion peuvent pointer vers la mauvaise adresse.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.

#### Points de vigilance {#watch-out-for-15}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-15}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
```

Supprimez tout enregistrement DNS que vous avez créé. (Si vous aviez désactivé la Gateway, le fait de la réactiver crée une nouvelle IP globale et un nouvel hôte `nip.io` — réexécutez la tâche 1, étape 4.)

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}


> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la politique associée au service backend de la Gateway · voir les sondes d'attaque SQLi/XSS passer de 200 à 403 · activer le CDN hors bande.
**Temps :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin. IP autorisées pour l'accès privilégié. (ex. : ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (avertissement : `enable_cloud_armor` ne gère pas les mises à jour en toute sécurité). La règle est créée et attachée au backend de la Gateway. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; une règle Cloud Armor a également été créée sur Karakeep dans l'enregistrement GKE du 12-08-2026.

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
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/health?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-13}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — dès que la règle basée sur le débit se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.
- Karakeep est une application connectée dotée de pages par utilisateur ; mettre ses réponses en cache en périphérie (edge) est rarement ce que vous souhaitez.
- Le WAF inspecte les URL de favoris que vous soumettez ; un lien enregistré dont la chaîne de requête ressemble à du SQL ou à un script peut se voir refuser l'accès avec une erreur 403. *Non testé.*

#### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La stratégie est détachée et supprimée ; la Gateway reste, car `enable_custom_domain = true` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}


> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. Découvertes automatiquement si le champ est vide. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID de l'organisation GCP pour la règle Access Context Manager de VPC-SC. Découvert automatiquement à partir du projet si le champ est vide. |
| `enable_audit_logging` | `false` | **No** | Active Cloud Audit Logs de manière détaillée pour tous les services GCP pris en charge dans le projet. |

#### Étape 1 — Configurer {#step-1--configure-16}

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

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; le groupe 22 a également validé Karakeep dans l'enregistrement GKE du 12-08-2026.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-14}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-17}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-17}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en service (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspectez les charges de travail** — Karakeep et son homologue Meilisearch :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Ne mettez pas Karakeep à l'échelle (scale out).** `max_instance_count` doit rester à 1 (Lab 4) : chaque pod écrirait les mêmes fichiers SQLite sur le partage NFS. Sur GKE, le socle conserve toujours au moins un pod, il n'y a donc pas de mise à l'échelle à zéro (scale-to-zero) ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; l'image est récupérée et mise en miroir (pas de build) et le pod est remplacé avec **Recreate**, attendez-vous donc à une brève interruption. Définissez le tag exact de la version de Karakeep souhaitée ; `latest` correspond à la version testée `0.36.0` (Lab 3).

4. **Redémarrez les pods** pour appliquer les secrets pivotés ou une nouvelle image sous le même tag :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"
   kubectl get jobs,cronjobs -n "$NS"                       # …-files-export, and the jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Il n'y a pas de base de données à inspecter.** L'état de Karakeep réside dans les fichiers SQLite situés sous `/app/data` sur le partage NFS ; protégez-le comme dans le Lab 17.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Logs** — Karakeep et Meilisearch consignent leurs journaux indépendamment :

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50                    # Karakeep (web and background workers)
   kubectl logs -n "$NS" deploy/"$MEILI" --tail=50          # Meilisearch
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et les nombres de redémarrages par pod — vérifiez la charge de travail Meilisearch ainsi que Karakeep : un sidecar de recherche en difficulté n'apparaît pas sur les propres panneaux de Karakeep.

3. **Vue de l'équilibreur de charge** — **Network services → Load balancing** affiche le taux de requêtes, la latence et l'intégrité du backend de la Gateway, et les décisions de Cloud Armor apparaissent dans les logs de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance enregistrés pour ce module.

- **La Gateway renvoie 503 alors que le pod est `1/1 Running` avec 0 redémarrage.** Il s'agit du défaut corrigé par un test précédent : la vérification d'intégrité de la Gateway nécessite un littéral `200`, et Karakeep répond par `/` avec un `307`. Vérifiez ce que la vérification utilise — `kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}'` — et que `health_check_config.path` est bien `/api/health` (Lab 10). Sinon, patientez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte aucune information utile ; fiez-vous à la réponse HTTP traversant la Gateway.
- **L'apply a réussi mais il n'y a aucune charge de travail (aucun espace de noms, aucun pod).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, le plan **échoue** désormais avec le message *"Cluster '…' was discovered … but its status could not be read"* ainsi que la commande exacte `gcloud … --impersonate-service-account` pour reproduire le problème. Corrigez l'autorisation d'emprunt d'identité, ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à un **arrêt par la sonde** (probe kill), et non à un dépassement de mémoire (out-of-memory, qui indique `OOMKilled`). Un pod bloqué `ContainerCreating` avec une erreur de montage NFS signifie que le serveur NFS Services_GCP n'est pas encore en cours d'exécution.
- **Votre compte et vos favoris ont disparu après un redémarrage, et seul le premier administrateur avec le mot de passe généré peut se connecter.** Vérifiez vers quoi pointe `kubectl exec -n "$NS" "$WL" -- sh -c 'echo $DATA_DIR; df -h $DATA_DIR'` et ce qui y est monté : `DATA_DIR`. S'il ne s'agit pas d'un système de fichiers `nfs4` (et non du disque du Lab 7), Karakeep écrit sur le disque éphémère du pod — généralement après `enable_nfs = false` (Lab 13). Les anciennes données sont toujours présentes sur le partage.
- **Erreurs SQLite (`database is locked`, `malformed`) dans les logs :** confirmez qu'un seul pod Karakeep
  existe (`kubectl get pods -n "$NS" -l app="$APP"`) et que la stratégie est `Recreate`.
- **L'application charge mais la recherche ne renvoie rien.** Vérifiez le pod Meilisearch et `MEILI_ADDR`
  (tâche 2, étapes 2 et 4). Meilisearch conserve son index sur son **propre disque éphémère** (il n'a pas
  de volume). Par conséquent, après le redémarrage de son pod, l'index est vide tandis que les favoris de Karakeep sont intacts.
  Les paramètres d'administration de Karakeep proposent une réindexation de tous les favoris. *Non pratiqué dans le cadre de ce guide.*
- **`MEILI_MASTER_KEY` semble vide dans la spécification du pod :** c'est normal — il s'agit d'un `secretKeyRef`, donc
  `.value` est vide dans un jsonpath. Lisez `valueFrom` avant d'en déduire qu'un secret est manquant.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` en indiquent la raison — `exceeded quota` (Lab 8), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter), ou `FailedScaleUp` (quota de CPU du projet — réduisez la taille d'autres applications).
- **Un paramètre a été « applied », mais rien n'a changé :** consultez la section *Attention* du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `enable_redis` (non transmis), `cloud_armor_policy_name`, les champs de la base de données, les paramètres de rétention du registre (sans effet sur un socle), ainsi que les clés d'objet mal orthographiées (ignorées silencieusement).
- **L'échec de la mise à jour du StatefulSet avec l'erreur « Missing Resource Identity After Update »** (uniquement après le Lab 7) : un bug du fournisseur. Relancez **Update** sans modifier les paramètres.
- **Échec de la mise en miroir des images :** consultez **Cloud Build → History** ; la charge de travail conserve son image précédente.
- **Erreurs 403 / d'autorisation provenant de l'application :** le pod s'exécute en tant que compte de service (SA) Kubernetes lié via Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du Guide de configuration pour connaître les pièges spécifiques à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple suite à des modifications manuelles en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue de **suppression**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cette action supprime tout ce que le module a créé : les charges de travail Karakeep et Meilisearch,
l'espace de noms, les deux secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la
passerelle (Gateway) et l'IP statique, la règle Cloud Armor et les objets de surveillance. Les ressources détenues par
**Services_GCP** (le VPC, le cluster GKE, le serveur NFS, le registre) sont gérées séparément et ne sont pas
supprimées ici. Le répertoire propre de Karakeep sur le partage (`/share/<SERVICE>`, contenant `db.db`,
`queue.db` et les ressources) est supprimé avec le déploiement. Par conséquent, **exportez d'abord tout ce que vous souhaitez conserver**
(Lab 17).

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 | Le PersistentVolumeClaim (et son disque) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-le, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les chez votre fournisseur DNS |
| Lab 5 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lors de la suppression de la Gateway |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"     # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son répartiteur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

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
| `enable_redis` | `true` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). Définissez `false` pour les applications qui n'utilisent pas Redis. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laisser vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements en production utilisant Memorystore avec l'authentification activée, définir cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie pouvant être stockée dans l'état Terraform, restreignez l'accès à cet état. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que simple variable d'environnement, et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |
| `redis_host` | `""` | Oui | Hôte Redis ; vide = l'IP du serveur NFS (Redis est hébergé conjointement sur la VM NFS de Services_GCP). |
| `redis_port` | `"6379"` | Oui | Port ; validé en tant que nombre au moment du plan. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que voient les opérateurs sans toucher aux noms de ressources, et configurez Karakeep sur une version exacte de votre choix |
| Lab 4 — Runtime & Scaling | Dimensionnez le pod Karakeep, comprenez pourquoi il doit rester à exactement un réplica, et découvrez quels paramètres d'exécution (runtime) ne prennent effet qu'à la création |
| Lab 5 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 6 — GKE Backend & Cluster | Transmettez à Karakeep ses propres paramètres et secrets, ajustez les délais d'arrêt et de déploiement (rollout), et isolez l'espace de noms à l'aide d'une NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Déplacez les données de Karakeep du partage NFS vers un disque propre à chaque pod sur un déploiement jetable, et comprenez pourquoi les deux chemins doivent changer ensemble |
| Lab 8 — Resource Quota | Plafonnez ce que l'espace de noms peut consommer avec un ResourceQuota qui autorise tout de même le pod Meilisearch et un déploiement (rollout) |
| Lab 9 — Reliability | Découvrez pourquoi un Karakeep à réplica unique ne dispose d'aucune PodDisruptionBudget, ce qu'ajoutent les paramètres de répartition (spread), et pourquoi le SQL personnalisé n'a aucune cible sur laquelle s'exécuter |
| Lab 10 — Observability | Ajustez les sondes via `health_check_config` — la variable active sur ce module — et ajoutez un test de disponibilité ainsi qu'une alerte personnalisée |
| Lab 11 — Workload Automation | Exécutez des jobs ordonnés, un CronJob et un service auxiliaire supplémentaire aux côtés du Meilisearch intégré |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Prouvez que les fichiers SQLite de Karakeep résident sur le partage NFS et survivent au remplacement d'un pod, et comprenez pourquoi NFS transporte également une adresse Redis que Karakeep ne lit jamais |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, prouvez qu'une écriture atteint le bucket et chiffrez-le avec CMEK |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données » de Karakeep, et constatez que les paramètres de base de données sont acceptés mais sans effet |
| Lab 17 — Backup & Maintenance | Découvrez pourquoi la sauvegarde et l'importation de la base de données n'ont aucune cible, et comment protéger à la place les données NFS de Karakeep |
| Lab 19 — Access & Networking | Relisez la configuration de l'équilibreur de charge Gateway par lequel Karakeep est publié par défaut, son certificat `nip.io` et sa sonde de santé, et ajoutez votre propre domaine |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
