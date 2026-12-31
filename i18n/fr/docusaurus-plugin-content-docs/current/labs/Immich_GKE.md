---
title: "Immich sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer Immich sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/Immich_GKE.md @ ce7fdd13 sha256:407b08c88352 -->

# Immich sur GKE Autopilot — Guide de lab {#immich-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Immich_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 50 à 70 minutes, l'essentiel correspondant à l'attente du build de l'image, de Cloud SQL, du premier déploiement et du certificat de la Gateway ; chaque lab thématique dure de 10 à 40 minutes ; chaque lab de bout en bout prend environ 8 heures.

Immich est une photothèque et vidéothèque open source auto-hébergée — une alternative à Google Photos dotée d'une sauvegarde automatique mobile, d'une recherche intelligente (CLIP), de la reconnaissance faciale et d'albums partagés. Le module **Immich on GKE Autopilot** l'exécute sous forme de **deux charges de travail** sur le cluster GKE Autopilot partagé :

- le **serveur Immich** (Deployment `<service>`, port **2283**) — une image de wrapper légère que Cloud Build compile `FROM ghcr.io/immich-app/immich-server:<tag>` (`application_version = "latest"` résout vers la version testée `v4.0.1`, car Immich ne publie pas de `latest`). Son script de démarrage associe les variables `DB_*` et `REDIS_*` de la plateforme aux noms propres d'Immich (`DB_HOSTNAME`, `DB_USERNAME`, `DB_DATABASE_NAME`, `REDIS_HOSTNAME`) puis lance Immich ; sur un site neuf, il crée d'abord l'administrateur. L'API et les workers de jobs d'arrière-plan s'exécutent dans ce même conteneur.
- le **service de machine learning** (Deployment `<service>-ml`, port **3003**, interne au cluster uniquement) — l'image préconstruite `ghcr.io/immich-app/immich-machine-learning` avec le même tag, réalisant l'inférence sur CPU pour la recherche intelligente et la reconnaissance faciale. Le serveur y accède via `IMMICH_MACHINE_LEARNING_URL = http://<service>-ml:3003`.

Le stockage est réparti en trois parties. La **base de données** est Cloud SQL for PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy ; Cloud SQL ne disposant pas de VectorChord, le module utilise le mécanisme de secours **pgvector** documenté par Immich (`DB_VECTOR_EXTENSION=pgvector`), et le job `db-init` précrée les extensions `vector` et `earthdistance`. La **photothèque et vidéothèque** réside sur le partage NFS mutualisé monté sur **`/usr/src/app/upload`** (`IMMICH_MEDIA_LOCATION`) — Immich ne disposant pas de backend de stockage objet, le module refuse de planifier sans NFS. La **file d'attente de jobs** est le serveur Redis hébergé conjointement sur la machine virtuelle NFS. Une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io` se trouve en amont. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient de la fondation App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités photo d'Immich. Il s'agit de plusieurs labs en un : chacun déploie et vérifie une baseline, puis sélectionne les labs thématiques de son choix dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 à 2).** Déployez une baseline avec les valeurs par défaut et vérifiez-la, notamment en vous connectant en tant que premier administrateur et en vérifiant que le serveur joint le service de machine learning. Tout le monde effectue cette étape.
- **Partie 2 — Labs thématiques.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la baseline, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Le formulaire d'Immich ne comporte pas de groupes 8, 9 ou 15 ; ses sondes se trouvent dans le groupe 14, et Redis partage le groupe 21 avec Cloud Armor. Chaque lab indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers le cycle configurer → apply → vérifier → explorer → restaurer.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Immich avec les valeurs par défaut, se connecter en tant qu'administrateur et répertorier chaque ressource créée | 50 à 70 min | Baseline | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner les pods du serveur et du machine learning, comprendre pourquoi Immich est épinglé à un seul réplica et découvrir quels paramètres d'exécution ne prennent effet qu'à la création | 25 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et la période de grâce, puis restreindre l'espace de noms avec une NetworkPolicy sans interrompre le trafic | 30 min | Non | Le service mesh nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par réplica (pod) et **prouver** la persistance avec une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 (+14) | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification d'état de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prouver que la photothèque sur NFS survit au remplacement d'un pod et comprendre pourquoi le NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, le chiffrer avec CMEK et identifier les paramètres de sonde d'Immich | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des alias de variables d'environnement de base de données et exécuter une rotation automatique du mot de passe de base de données de bout en bout sans perturber Immich | 40 min | Faible (job de rotation + déclencheur) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et identifier les prérequis d'une restauration | 25 min | Faible (bucket de sauvegarde) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Placer l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google, limitée à des utilisateurs ou groupes nommés, avant d'accéder à Immich, et constater que cela coupe l'accès aux applications mobiles | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--redis--cloud-armor-group-21) | 21 | Inspecter le câblage Redis dont dépend Immich et associer un WAF Cloud Armor bloquant les attaques SQLi/XSS | 40 min | Oui (règle Armor) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployez Immich depuis la plateforme RAD, connectez-vous en tant qu'administrateur et localisez chaque ressource provisionnée dans le cluster et le projet — y compris la charge de travail de machine learning distincte.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Expliquer où Immich conserve chaque type d'état (Cloud SQL, la bibliothèque NFS, Redis, le cache du modèle de machine learning) et lesquels peuvent ou ne peuvent pas être perdus lors du remplacement d'un pod.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, la **VM du serveur NFS** — qui héberge à la fois la bibliothèque multimédia et co-héberge Redis, deux éléments indispensables à Immich — et Artifact Registry). Vous n'avez pas besoin de déployer ceci vous-même au préalable : la plateforme détecte automatiquement si ces éléments existent déjà dans le projet cible et les provisionne avant ce module le cas échéant (voir la tâche 1). Si Services_GCP existe déjà, vérifiez que la VM NFS est `RUNNING` avant le déploiement :
  ```bash
  gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
    --format="table(name,zone,status)"
  ```
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre poste de travail, ainsi qu'un petit fichier JPEG à téléverser.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="immich"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # server Deployment / Service / job prefix
export ML="deploy/${SERVICE}-ml"           # the machine-learning Deployment
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Le conteneur du serveur tire son nom de `application_name`, de sorte que `-c "$APP"` le sélectionne dans `kubectl exec` et `kubectl logs`. L'image Immich est basée sur Node.js, les vérifications au sein du pod ci-dessous utilisent donc `node -e`. D'autres variables proviennent du déploiement en cours d'exécution et sont définies dans les tâches 1 et 2 : `HOST` (le nom d'hôte HTTPS public), `URL` et `DB_SECRET`.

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

Ce que les valeurs par défaut vous offrent : un pod de serveur Immich (2 vCPU / 4 GiB) et un pod de machine learning (2 vCPU / 4 GiB), chacun épinglé à un unique réplica (`min_instance_count = max_instance_count = 1`, de sorte que le HPA reste à 1 pod et qu'il n'y a pas de PodDisruptionBudget) ; un Deployment de serveur avec la stratégie de mise à jour `Recreate` (car NFS est monté) ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données PostgreSQL 15 et un utilisateur portant le nom du service, accessibles par l'intermédiaire du conteneur secondaire Cloud SQL Auth Proxy ; le partage NFS monté sur `/usr/src/app/upload` ; Redis sur la VM NFS ; le secret du mot de passe de la base de données et le mot de passe généré du premier administrateur dans Secret Manager (Immich conserve ses clés de signature dans la base de données) ; un bucket `gcs-<service>-data` (créé, non monté — Immich ne l'utilise pas), un bucket `gcs-<service>-backups` et un CronJob nocturne d'export de base de données.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Immich (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'assistant conversationnel **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id` et laissez tout le reste sur ses valeurs par défaut — `enable_nfs`, `enable_redis` et `max_instance_count = 1` sont appliqués par des vérifications au moment de la planification, ne les modifiez donc pas. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne le possède pas, puis construit l'image du serveur Immich avec Cloud Build, crée l'espace de noms, les Kubernetes Secrets synchronisés depuis Secret Manager et les buckets, et exécute les jobs ponctuels : les éléments du socle `nfs-setup` et `db-create`, le job des extensions (`vector`), ainsi que les éléments d'Immich `db-init` (utilisateur, base de données, extensions `vector` et `earthdistance`). Enfin, elle crée le Deployment du serveur, le Deployment de machine learning et la Gateway. Immich exécute ses propres migrations de schéma au premier démarrage, c'est pourquoi la sonde de démarrage (startup probe) autorise 30 échecs de vérification après un délai de 30 secondes. Un premier déploiement prend environ **30 à 45 minutes** (la création de Cloud SQL représente la majeure partie du temps sur un nouveau projet).

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement affiche un succès, réexécutez le bloc de variables shell de la section **Prérequis** afin
   que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez les ressources de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ```

   Attendez-vous à voir les Deployments `$SERVICE` (serveur) et `$SERVICE-ml`, des Services portant les mêmes noms, un HPA allant de 1 à 1 réplica et sans PDB, des jobs terminés incluant `…-nfs-setup`, `…-db-create` et `…-db-init`, le CronJob `…-db-export` et une Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est active, le Service Immich est créé en tant que `ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`. Le Service de machine learning est interne au cluster dans toutes les configurations.

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme valeur de repli lorsque la découverte réseau ne peut pas déterminer la région. |
| `project_id` | *(requis)* | **No** | Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/api/server/ping` ne nécessite pas d'authentification et répond par `{"res":"pong"}`. C'est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness), ainsi que de la vérification de santé de la Gateway, qui requiert un littéral `200` :

   ```bash
   curl -s -w "  %{http_code}\n" "${URL}/api/server/ping"          # {"res":"pong"}  200
   curl -s "${URL}/api/server/version"; echo                       # the running Immich version
   ```

   Vérifiez le corps de la réponse et pas seulement le code d'état : un `200` avec un corps vide ne prouve pas qu'Immich a répondu.

   > Un certificat géré par Google et une Gateway tout juste créés peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que le HTTPS ne réponde, et le certificat peut nécessiter jusqu'à une heure. Entre-temps, accédez au pod par le biais d'un transfert de port : `kubectl port-forward -n "$NS" svc/"$SERVICE" 2283:80`, puis `curl -s http://localhost:2283/api/server/ping`.

2. **Connectez-vous en tant qu'administrateur.** Le module a créé le compte avant que le site ne soit accessible, de sorte que personne d'autre ne peut le revendiquer. Lisez le mot de passe (le nom du secret correspond également à la sortie de déploiement `admin_password_secret`) :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~immich AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur, connectez-vous avec l'e-mail indiqué dans `admin_email` (par défaut `admin@example.com`) et ce mot de passe, terminez les écrans d'accueil (onboarding), puis modifiez le mot de passe dans les paramètres du compte.

3. **Téléversez une photo et prouvez où elle a atterri.** Dans l'interface web, cliquez sur **Upload** et choisissez un fichier JPEG. Confirmez ensuite que le fichier se trouve sur le partage NFS et non sur le propre disque du pod :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/src/app/upload        # an NFS filesystem
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | head'
   ```

4. **Vérifiez le câblage du machine learning.** Le serveur appelle le service de ML pour la recherche intelligente et la reconnaissance faciale :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv IMMICH_MACHINE_LEARNING_URL   # http://<SERVICE>-ml:3003
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "fetch(process.env.IMMICH_MACHINE_LEARNING_URL+'/ping').then(r=>r.text()).then(t=>console.log('ml:',t))"
   kubectl logs -n "$NS" "$ML" --tail=20
   ```

   Effectuez ensuite une **recherche intelligente** dans l'interface web pour trouver un élément dans votre photo. La première requête amène le service ML à télécharger ses modèles, elle est donc lente ; les suivantes sont rapides. S'il ne renvoie rien, cherchez `OOMKilled` dans `kubectl describe pod -n "$NS" -l app="$APP",component=ml` — les modèles nécessitent environ 2 à 3 Gio en mémoire résidente, ce qui explique pourquoi `ml_memory_limit` utilise 4 Gio par défaut. *Les vérifications ML sont lues à partir du code du module ; la ligne de base du 2026-08-12 ne les a pas exécutées.*

5. **Observer les ressources provisionnées par la configuration de base.** Exécutez chaque commande et comparez avec la description de la tâche 1 :

   ```bash
   # Workloads, update strategy, HPA fixed at 1, no PDB at one replica
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

   # Containers in the server pod: Immich plus the Cloud SQL Auth Proxy
   kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # What the start-up script resolved (no secret values)
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A5 "Immich config" | head -6

   # Buckets and secrets
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu dans le journal de démarrage : `DB_HOSTNAME : 127.0.0.1` (le proxy sidecar), `DB_DATABASE_NAME` et `DB_USERNAME` égaux au nom du service avec des tirets bas à la place des tirets (et non `immich_db` / `immich_user`), `REDIS_HOSTNAME : <nfs-vm-ip>:6379` et `MEDIA_LOCATION : /usr/src/app/upload`.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un compartiment (bucket) **déjà existants**.
**Durée :** 15 min · **Coût :** aucun en dehors des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs auxquels accorder l'accès au projet Google Cloud et aux alertes de surveillance. (par ex., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Oui | Étiquettes clé-valeur appliquées à toutes les ressources. (ex. : &#123; env = "prod", team = "engineering" }) |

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `… - GKE Dashboard (…)` pour ce service. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié le `App_GKE`, Groupe 2 ; non réexécuté sur Immich.*

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/server/ping" >/dev/null; done`) pour voir les panneaux de requête et de processeur bouger.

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
| `application_name` | `"immich"` | **Non** | Identifiant interne de l'application. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace. (par ex., 'immich', 'immich-prod') |
| `display_name` | `"Immich Photo & Video Management"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme. (par ex., 'Immich Photos') |
| `description` | voir `variables.tf` | Oui | brève description de l'objectif de l'application. (par ex., 'Immich self-hosted photo management') |
| `application_version` | `"latest"` | Oui | Version d'Immich à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée 'v4.0.1', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Le même tag est utilisé pour le serveur et l'image d'apprentissage automatique. Un tag mobile tel que 'release' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `admin_email` | `"admin@example.com"` | **No** | Adresse e-mail de connexion du premier administrateur, créée avec un mot de passe généré (Secret Manager, sortie `admin_password_secret`). Utilisé uniquement tant que le site ne compte encore aucun utilisateur. (par ex., 'admin@example.com') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
display_name = "Immich (lab)"                       # shows up in the dashboard title
description  = "Immich lab deployment"              # documentation only
```

**Noms utilisés par Immich.** Ce module appelle le nom d'affichage `display_name` et la description `description` (les champs `application_display_name` et `application_description` du socle sont ici des champs cachés du Groupe 0 et ne sont pas transmis). Tous deux transitent par la configuration de l'application Immich vers le socle, se comportant ainsi de la manière décrite ci-dessous.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Immich (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Le tableau de bord n'existe que tant que la surveillance est activée (`support_users` du Lab 2). *Vérifié le `App_GKE`, Groupe 3 ; non réexécuté sur Immich.*

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version (version pin) :** définissez `application_version` sur un tag Immich publié exact (avec le `v` initial) qui n'est pas plus ancien que le `v4.0.1` en cours d'exécution. Surveillez **Cloud Build → History** pour observer la création d'un nouveau build de serveur, puis confirmez que les deux images ont évolué ensemble :

  ```bash
  kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
  kubectl get "$ML" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # immich-machine-learning:<the same tag>
  ```

  Le tag du serveur est un argument de build (`IMMICH_VERSION`) et le tag du ML est défini directement, tous deux à partir de la même valeur résolue, de sorte que les deux correspondent toujours.

#### Points de vigilance {#watch-out-for-1}

- **Ne rétrogradez jamais (never downgrade).** Immich met à jour le schéma de sa base de données au démarrage ; une image plus ancienne face à un schéma plus récent peut refuser de démarrer. Effectuez une export de base de données (Lab 17) avant tout changement de version.
- `latest` n'est pas un tag Immich publié — le module le convertit en la version testée `v4.0.1`, de sorte que le site ne change pas de version de lui-même.
- Un changement de version reconstruit l'image du serveur — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- Le serveur utilise la stratégie **Recreate** (NFS est monté), ce qui fait qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.
- `application_name` nomme chaque ressource ; modifier ce paramètre sur un déploiement en cours crée un nouveau déploiement vide à côté de l'ancien.

#### Rétablir {#revert-1}

```hcl
display_name        = "Immich Photo & Video Management"
description         = "Immich - self-hosted photo and video management with smart search and face recognition"
application_version = "latest"     # only if you changed it; triggers another build
```

---


---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Dimensionner les pods du serveur Immich et d'apprentissage automatique, comprendre pourquoi Immich est limité à un seul réplica et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** voir le plan refuser un deuxième réplica · augmenter le délai d'attente (timeout) de l'équilibreur de charge · modifier la taille des deux pods et les voir remplacés · découvrir où se trouve le dimensionnement du ML.
**Durée :** 25 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définir sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical de pods (VPA). Lorsqu'il est activé, le HPA basé sur le processeur/la mémoire est désactivé pour éviter les conflits. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pod. Définir sur 1 ou plus pour garantir qu'Immich est toujours disponible. (par ex., 1) |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pod. Maintenir à 1 : la bibliothèque de médias est un système de fichiers unique hébergé sur NFS et les workers de tâches intégrés d'Immich supposent un rédacteur unique ; la stratégie de déploiement Recreate basée sur NFS s'applique également. |
| `timeout_seconds` | `300` | Oui | Délai d'attente de la requête en secondes (0-3600). (par ex., 300) |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un sidecar Cloud SQL Auth Proxy dans le pod GKE, permettant des connexions sécurisées par socket Unix à Cloud SQL. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur dans Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux de Docker Hub. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |
| `cpu_limit` | `"2000m"` | Oui | Limite de processeur (CPU) pour chaque instance de conteneur. (par ex., '2000m' = 2 vCPU) |
| `memory_limit` | `"4Gi"` | Oui | Limite de mémoire pour chaque instance de conteneur. (par ex., '4Gi') |
| `container_port` | `2283` | Oui | Port TCP sur lequel le serveur Immich écoute à l'intérieur du conteneur. Défaut à 2283 (IMMICH_PORT). |
| `enable_pod_disruption_budget` | `false` | Oui | Crée un PodDisruptionBudget pour garantir une disponibilité minimale des pods lors de la maintenance des nœuds. |
| `pdb_min_available` | `1` | Oui | Nombre minimal de pods qui doivent rester disponibles pendant les perturbations. Utilisé uniquement lorsque enable_pod_disruption_budget est true. (par ex., 1) |
| `ml_cpu_limit` | `"2000m"` | Oui | Limite CPU pour le conteneur de machine learning (recherche intelligente CLIP, reconnaissance faciale — inférence CPU, pas de GPU). (ex. : '2000m') |
| `ml_memory_limit` | `"4Gi"` | Oui | Limite mémoire pour le conteneur de machine learning. Les modèles CLIP + reconnaissance faciale ont besoin d'environ 2 à 3 Gi de mémoire résidente ; 4 Gi est la valeur par défaut sûre. (ex. : '4Gi') |

**Pourquoi un seul réplica.** Toute la bibliothèque forme un unique système de fichiers NFS et les job workers d'Immich s'exécutent au sein du processus serveur, de sorte qu'un deuxième pod serveur constituerait un deuxième rédacteur sur la même bibliothèque. Le module le refuse au moment du plan (`max_instance_count must be 1`). Le Deployment ML est également fixé à un seul réplica par le module. Avec `max_instance_count = 1`, le HPA reste à 1 pod et il n'y a **aucun PodDisruptionBudget** (un budget 1 sur 1 bloquerait indéfiniment les drainages de nœuds), de sorte que `enable_pod_disruption_budget` et `pdb_min_available` n'ont rien à gérer aux valeurs par défaut.

#### Étape 1 — Configurer {#step-1--configure-2}

Essayez d'abord un deuxième réplica pour observer la protection :

```hcl
max_instance_count = 2
```

La mise à jour échoue au plan avec l'erreur : *"max_instance_count must be 1. Immich's media library is a single NFS-backed filesystem and its in-process job workers assume a single writer; multiple replicas race library writes."* Rien ne change. Définissez ensuite ce que ce lab applique réellement :

```hcl
max_instance_count = 1
timeout_seconds    = 600        # LB backend timeout — long uploads of large videos
cpu_limit          = "3000m"    # the server pod is replaced with this size (see Verify)
memory_limit       = "6Gi"
ml_memory_limit    = "6Gi"      # and the ML pod with this one
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le délai d'attente (timeout) du backend est mis à jour sur la règle de la Gateway, et les deux pods sont remplacés par les nouvelles tailles. L'ancien pod serveur s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa,pdb -n "$NS"                                          # an HPA with MINPODS 1, MAXPODS 1; no PDB
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pods
kubectl get pods -n "$NS" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : un HPA fixé à 1 et aucun PDB ; le timeout est de 600 ; et les colonnes de ressources affichent les tailles que vous avez définies (CPU `3` / `6Gi` sur le serveur, CPU `2` / `6Gi` sur le pod ML ; Autopilot peut arrondir une taille à la hausse vers une valeur qu'il autorise) : les deux pods sont remplacés par la nouvelle taille. *La nouvelle taille est lue à partir du code (`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur Immich.*
Le HPA à un seul réplica est lu à partir du code.

**Variables de dimensionnement d'Immich.** Dimensionnez le serveur avec `cpu_limit` et `memory_limit` et le service ML avec `ml_cpu_limit` et `ml_memory_limit`. Les deux premières parviennent au serveur par le biais de la configuration de l'application Immich ; la paire ML est écrite directement dans la définition du service ML de ce module. La variable `container_resources` du module est masquée dans le formulaire et n'est pas utilisée.

#### Pour aller plus loin {#explore-further-2}

- `enable_vertical_pod_autoscaling = true` (avec `min_instance_count = 1`) ajoute un VPA qui redimensionne
  le serveur en le recréant — lisez sa recommandation avec `kubectl get vpa -n "$NS"` avant
  de vous y fier. *Code uniquement sur Immich.*
- `min_instance_count = 0` ne met **pas** Immich en veille : le socle ne rend jamais moins d'un
  réplica.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, aucun diff, aucun
  changement.
- Conservez `ml_memory_limit` à 4 Gio ou plus : en deçà, le pod ML est arrêté par l'OOM-killer lors du chargement des modèles et la recherche intelligente échoue alors que le serveur a l'air en bonne santé.
- `container_port` doit rester `2283` — le paramètre `IMMICH_PORT` d'Immich est fixé à 2283 par le module.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.

#### Rétablir {#revert-2}

```hcl
timeout_seconds = 300
cpu_limit       = "2000m"
memory_limit    = "4Gi"
ml_memory_limit = "4Gi"
```

---


---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application Immich sous forme de paires clé-valeur. (ex. : &#123;LOG_LEVEL='INFO', WEB_API_CORS_ALLOW_ORIGINS='*'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager. (ex. : &#123;OPENAI_API_KEY='my-openai-key'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de rotation pour les secrets gérés par Secret Manager (ex. : '2592000s' pour 30 jours). |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/server/ping"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/server/ping / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/server/ping
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue ici une preuve en soi : une ressource `secretKeyRef` non résoluble empêche un pod de démarrer. Immich ignore les variables `LAB_*` ; elles démontrent seulement la transmission. Les cas d'utilisation réels concernent les propres paramètres d'Immich, par exemple `IMMICH_LOG_LEVEL = "verbose"` lors du débogage. *Vérifié sur `App_GKE`, Groupe 5 ; non réexécuté sur Immich.* Le Groupe 5 a également validé sur Immich lors de la baseline du 2026-08-12.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.
- Ne surchargez pas `DB_VECTOR_EXTENSION`, `IMMICH_MEDIA_LOCATION` ou `IMMICH_PORT` ici : le module les définit délibérément (pgvector, le montage NFS, le port 2283), et `environment_variables` vient s'y superposer.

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

**Vous allez :** ajouter un second port de Service · commuter l'affinité de session · définir le délai de grâce (grace period) et le délai d'attente de déploiement (rollout timeout) · activer la segmentation réseau et prouver que l'application continue de servir et d'atteindre sa base de données et Redis.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le maillage de services (service mesh) requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDR `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du maillage de services Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Type de Service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false et laissez enable_cdn et enable_cloud_armor désactivés. |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état). |
| `termination_grace_period_seconds` | `60` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après un SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (par ex. 60) |
| `enable_network_segmentation` | `false` | **Non** | Active les NetworkPolicies Kubernetes pour la micro-segmentation, restreignant le trafic de pod à pod. |
| `gke_cluster_name` | `""` | **No** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour découvrir automatiquement un cluster géré par Services_GCP. (ex. 'gke-cluster-1') |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources du déploiement. Laissez vide pour un générer un automatiquement à partir de application_name et tenant_id. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car cela supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et y restaurez une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | Mode d'affinité de session : 'ClientIP' pour acheminer les requêtes d'un même client vers le même pod, ou 'None' pour une répartition de type round-robin. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (ex. : 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # one pod anyway; shows the Service field changing
termination_grace_period_seconds = 90       # give in-flight uploads longer to finish
deployment_timeout               = 1800
enable_network_segmentation      = true
```

Immich n'écoute que sur un seul port, ce lab n'ajoute donc pas de port de Service.

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour**. Le Service est mis à jour en place, une NetworkPolicy est créée, et la modification du modèle de pod déclenche un rollout (Recreate, entraînant une courte interruption). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->2283, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 90 Recreate

# The policy did not cut anything off: external traffic, the DB, Redis and the ML service still work
curl -s "$URL/api/server/ping"; echo                                # {"res":"pong"} through the Gateway
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=30 | grep -i -E "error|refused" || echo "no connection errors"
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.IMMICH_MACHINE_LEARNING_URL+'/ping').then(r=>r.text()).then(t=>console.log('ml:',t))"
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('net').connect(+(process.env.REDIS_PORT||6379), process.env.REDIS_HOST.split(':')[0]).on('connect',()=>{console.log('redis reachable');process.exit(0)}).on('error',e=>{console.log(e.message);process.exit(1)})"
```

Connectez-vous ensuite à l'interface web et ouvrez une photo : cette requête lit la base de données et la bibliothèque NFS. La NetworkPolicy autorise le trafic au sein de l'espace de noms (serveur ↔ ML), les plages de l'équilibreur de charge et des sondes de santé, le DNS, le protocole HTTPS vers les API Google, le trafic sortant vers l'adresse IP privée Cloud SQL réelle et vers l'hôte Redis. *Vérifié sur `Odoo_GKE`, Groupe 6 ; non réexécuté sur Immich.* Le Groupe 6 a également validé sur Immich lors de la baseline du 2026-08-12.

#### Pour aller plus loin {#explore-further-4}

- `deployment_strategy` est transmis au socle sur ce module (sa description de formulaire indique
  le contraire). Laissez-le non défini : la valeur inférée `Recreate` est ce qui empêche deux réplicas de partager la bibliothèque ; `RollingUpdate` lancerait brièvement deux instances d'écriture.
- La passerelle étant désactivée (Lab 19), `service_type = "ClusterIP"` supprime entièrement l'IP externe ;
  accédez à l'application avec `kubectl port-forward -n "$NS" svc/"$SERVICE" 2283:80`.

#### Points de vigilance {#watch-out-for-4}

- Activez la segmentation uniquement après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge ; tout le reste (une API tierce sur un port autre que 443, un autre espace de noms) est bloqué. Les données de géocodage inversé et les modèles de machine learning d'Immich sont récupérés en HTTPS sur le port 443.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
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
| `stateful_pvc_enabled` | `null` | **No** | Active les réclamations de volume persistant (PVC) pour StatefulSet. Utilisé uniquement lorsque workload_type vaut 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC provisionné par le StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (par exemple, '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. (par exemple, '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Laissez à null pour utiliser la valeur par défaut du cluster. (par ex., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. |
| `stateful_pod_management_policy` | `null` | Oui | Contrôle l'ordre dans lequel les réplicas sont créés, mis à jour et supprimés dans le StatefulSet. Utilisez 'OrderedReady' pour démarrer et arrêter les réplicas de manière séquentielle. Utilisez 'Parallel' pour démarrer tous les réplicas simultanément. Vaut par défaut 'OrderedReady' lorsque la valeur est null. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet. Utilisez 'RollingUpdate' pour remplacer automatiquement les réplicas un par un. Utilisez 'OnDelete' pour mettre à jour les réplicas uniquement lors d'une suppression manuelle. Vaut par défaut 'RollingUpdate' lorsque la valeur est null. |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du réplica dans le contexte de sécurité du StatefulSet. Kubernetes appliquera un chown sur le point de montage du PVC vers ce GID lors de l'attachement. Définissez sur 0 pour laisser fsGroup non défini. |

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
stateful_fs_group              = 1000            # Immich runs as root; a GID is harmless and shows the field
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s "$URL/api/server/ping"; echo             # still serving
```

Le fichier marqueur prouve que le disque fonctionne ; il ne déplace pas les données d'Immich. La bibliothèque reste sur NFS
car `nfs_mount_path` (et donc `IMMICH_MEDIA_LOCATION`) est inchangé. *Vérifié sur `App_GKE`, Groupe 7 ; non réexécuté sur Immich.*

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *« Un conteneur ne peut pas monter deux volumes sur le même chemin. »*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Immich ne pouvant pas exécuter un deuxième réplica (Lab 4), la nature par réplica d'un PVC n'importe jamais ici — mais notez que le PVC s'ajoute au NFS (**in addition to**). La photothèque reste sur le partage à l'adresse `/usr/src/app/upload` ; un PVC n'est utile que si vous pointez un élément écrit par Immich vers son chemin.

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

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/api/server/ping", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Les paramètres de sonde d'Immich se trouvent dans le Groupe 14.** Sur ce module, les sondes qui atteignent les réplicas sont
`startup_probe` et `liveness_probe` (Groupe 14, présentées dans le tableau du Lab 14) : le wrapper les transmet
dans la configuration de l'application Immich, et le socle construit à partir de celles-ci la sonde de démarrage, la sonde de vivacité et la sonde de disponibilité (readiness) **ainsi que** la vérification de santé de la passerelle. `startup_probe_config`
et `health_check_config` ci-dessus sont transmises mais **non utilisées** — les modifier ne change rien.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/server/ping"
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 10
  failure_threshold     = 45      # up to ~8 minutes: room for a long migration after an upgrade
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/server/ping"   # must return a literal 200 (it does)
  initial_delay_seconds = 30
  timeout_seconds       = 10
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/server/ping"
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

#### Étape 2 — Appliquer {#step-2--apply-6}

**Mise à jour**. Le modèle de réplica change (un déploiement progressif ou rollout), le HealthCheckPolicy est mis à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: path /api/server/ping, periodSeconds 20, failureThreshold 5
# startup:            path /api/server/ping, periodSeconds 10, failureThreshold 45
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/server/ping   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions.
*Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur Immich.* Le fait que les sondes GKE proviennent de `liveness_probe`/`startup_probe` et non
de `health_check_config` se lit dans le code (`App_GKE/modules.tf`).

#### Pour aller plus loin {#explore-further-6}

- Définissez `health_check_config = { enabled = true, path = "/nope" }` et faites un apply : les sondes sur le réplica
  ne changent pas — preuve qu'il ne s'agit pas du paramètre effectif sur ce module.
- Cassez intentionnellement la sonde de vivacité (`liveness_probe.path = "/nope"`) : Immich renvoie 404,
  kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et la passerelle marque
  le backend comme non sain. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-6}

- Le service de machine learning possède sa propre sonde de démarrage (`/ping` sur le port 3003, définie dans le code
  du module) ; ces variables ne la modifient pas.
- Le test de disponibilité ne sollicite que très légèrement le serveur — Immich exécute déjà un réplica
  en permanence, il n'y a donc pas de mise à l'échelle à zéro (scale-to-zero) à contrer.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.

#### Rétablir {#revert-6}

```hcl
startup_probe       = { enabled = true, path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
liveness_probe      = { enabled = true, path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/api/server/ping" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec remplacement équivalent du job `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un sidecar `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes pour les tâches d'initialisation (par ex., configuration de la base de données). Immich exécute ses propres migrations au démarrage ; utilisez cette option pour des tâches supplémentaires. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT (COMPLETION). execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et cette option vaut ici false par défaut ; un job dépendant est donc créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier — les deux réplicas s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 secondes et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs s'y terminent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Liste des CronJobs à déployer. |
| `additional_services` | `[]` | **Non** | Liste des services Kubernetes supplémentaires à déployer aux côtés d'Immich (par ex., l'interface Web d'Immich). La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Immich_Common/scripts/db-init.sh"
    cpu_limit        = "1000m"
    memory_limit     = "512Mi"
    timeout_seconds  = 600
    max_retries      = 1
    execute_on_apply = true
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    depends_on_jobs  = ["db-init"]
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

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
  "fetch(process.env.NGINX_URL).then(async r=>console.log(r.status,(await r.text()).slice(0,40)))"
# 200 <!DOCTYPE html>...
kubectl get deploy -n "$NS"                                              # $SERVICE-ml is still there
```

Votre liste `additional_services` est **ajoutée** au service de machine learning propre à Immich, de sorte que le déploiement ML est conservé. Notez la valeur `NGINX_URL` : le socle la compose à partir du nom du sibling nu, c'est pourquoi l'URL ML propre d'Immich est définie par le module avec le nom de service `<SERVICE>-ml` complet à la place. *Vérifié sur `App_GKE`, Groupe 11 ; non retesté sur Immich.*

#### Pour aller plus loin {#explore-further-7}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-7}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-7}

```hcl
initialization_jobs = []        # back to Immich's built-in db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** activer Binary Authorization pour cette application, observer son fonctionnement et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter les paramètres du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Temps :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un token d'accès personnel GitHub (Personal Access Token, `repo`, `admin:repo_hook`) ou une installation de l'application GitHub Cloud Build. Binary Authorization ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Activer le déclencheur Cloud Build automatisé pour la CI/CD. |
| `github_repository_url` | `""` | Yes | URL du dépôt GitHub pour la CI/CD automatisée. (par exemple, 'https://github.com/username/repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. |
| `github_app_installation_id` | `""` | Yes | ID d'installation de l'application GitHub. (par exemple, '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration du déclencheur Cloud Build pour le pipeline de CI/CD automatisé. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Requiert enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. La suppression d'une étape de la liste supprime la base de données et les buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est un champ masqué du Groupe 0 sur ce module et n'est **pas transmis**, de sorte que la valeur par défaut du socle, `ALWAYS_ALLOW` (chaque image s'exécute), s'applique toujours.

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update** (le formulaire avertit que l'opération n'est pas update-safe). Attendez-vous à ce que l'attestateur, la note (note) et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation et que le cluster vérifie les images ; les deux sont définis dans `Services_GCP`. Ensuite, chaque pod du cluster — y compris le pod de machine learning d'Immich et tous les siblings `additional_services` — est soumis à la même politique. *Vérifié sur `App_GKE`, Groupe 12 ; non retesté sur Immich.*

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-8}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) est définie dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur spécifié dans la politique, y compris lors des retours arrière.

#### Points de vigilance {#watch-out-for-8}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail de chaque espace de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est rejeté au moment du plan — les releases proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-8}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Prouver que la photothèque d'Immich, sur le partage NFS mutualisé, survit au remplacement d'un pod, et constater que la VM NFS fournit également le Redis d'Immich.

**Vous allez :** renommer le volume NFS · remplacer le pod et relire votre photo téléversée · comparer `NFS_SERVER_IP` à `REDIS_HOST` · voir le plan refuser `enable_nfs = false`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS mutualisé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le NFS mutualisé de la plateforme dans le pod sur nfs_mount_path. REQUIS pour Immich et défini par défaut à true : TOUTE la bibliothèque de photos/vidéos réside sous IMMICH_MEDIA_LOCATION, qui correspond au disque ÉPHÉMÈRE du pod sans NFS — chaque redémarrage de pod effacerait la bibliothèque. Immich n'a AUCUN backend de stockage S3/GCS. Également requis pour le Redis co-hébergé (enable_redis) lorsqu'aucun redis_host externe n'est défini. |
| `nfs_mount_path` | `"/usr/src/app/upload"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Défini par défaut sur l'emplacement de la photothèque d'Immich (IMMICH_MEDIA_LOCATION) afin que la bibliothèque soit stockée sur NFS. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour en découvrir une automatiquement ou en créer une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ne déplacez pas `nfs_mount_path` sur une bibliothèque contenant des photos.** Sur ce module, le chemin de montage
**est** l'emplacement multimédia d'Immich : le wrapper transmet `nfs_mount_path` dans `IMMICH_MEDIA_LOCATION`.
Immich enregistre le chemin de fichier de chaque asset dans la base de données ; par conséquent, déplacer le point de montage sur une bibliothèque déjà alimentée fait pointer la base de données vers les anciens chemins. Ne modifiez ce paramètre que lors d'un déploiement initial.

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_nfs      = true
nfs_mount_path  = "/usr/src/app/upload"   # unchanged — this is the library
nfs_volume_name = "lab-nfs-vol"           # the Kubernetes volume name only
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour**. Le modèle de pod est modifié et le pod serveur est recréé (stratégie Recreate). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

```bash
kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /usr/src/app/upload   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/src/app/upload        # an NFS filesystem (server:/share/<SERVICE>)
kubectl exec -n "$NS" "$WL" -c "$APP" -- printenv IMMICH_MEDIA_LOCATION   # /usr/src/app/upload

# Persistence: the photo you uploaded in Task 2 survives a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | wc -l'
kubectl delete pod -n "$NS" -l app="$APP",role=primary
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /usr/src/app/upload -type f | wc -l'   # same count

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # same IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

Rechargez l'interface web : la chronologie affiche toujours votre photo, servie par un nouveau pod à partir du même partage.
Attendez-vous à une courte période sans pod serveur pendant son remplacement — c'est le comportement attendu de `Recreate` avec un seul réplica. *Vérifié sur `App_GKE`, Groupe 13 ; non retesté sur Immich.* (montage déplacé et cycle écriture–redémarrage–lecture prouvé).

#### Pour aller plus loin {#explore-further-9}

- Définissez `enable_nfs = false` : le plan échoue à deux reprises — *"enable_nfs must be true for Immich. The ENTIRE photo/video library lives at IMMICH_MEDIA_LOCATION …"* — et, comme aucun `redis_host` n'est défini, la protection de l'hôte Redis se déclenche également. Le module refuse de placer la bibliothèque sur le disque éphémère du pod.

#### Points de vigilance {#watch-out-for-9}

- Des valeurs `NFS_SERVER_IP` et `REDIS_HOST` égales signifient que la VM NFS porte une double charge critique : elle héberge la bibliothèque **et** exécute la file d'attente de jobs d'Immich. Une panne de la VM NFS interrompt les deux.
- Le partage se trouve sur la VM NFS mutualisée gérée par Services_GCP, et le job de sauvegarde (Lab 17) copie la bibliothèque qu'il contient dans chaque archive de sauvegarde. Le bucket de sauvegardes est supprimé avec le déploiement, conservez donc une copie d'une archive ailleurs si les photos ont de l'importance.
- `job_active_deadline_seconds` (un champ masqué du Groupe 0) n'est pas transmis par ce module ; la valeur par défaut propre au socle s'applique.

#### Rétablir {#revert-9}

```hcl
nfs_volume_name = "nfs-data-volume"
```

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, le chiffrer à l'aide d'une clé gérée par le client — et trouver les paramètres des sondes Immich situés dans ce groupe.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets Cloud Storage à créer. |
| `gcs_volumes` | `[]` | **Non** | Montages de volume GCS FUSE via le pilote CSI. |
| `manage_storage_kms_iam` | `false` | **No** | Lorsque défini à true, crée un trousseau de clés KMS CMEK et active le chiffrement CMEK sur tous les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur vrai (true), active le chiffrement au repos des images de conteneur avec une clé gérée par le client. |
| `max_images_to_retain` | `7` | Yes | Nombre maximal d'images de conteneur les plus récentes à conserver dans Artifact Registry. Définir à 0 pour désactiver. (ex. : 7) |
| `delete_untagged_images` | `true` | Yes | Lorsque cette valeur est à true, supprime automatiquement les images de conteneur sans tag d'Artifact Registry.  REMARQUE : ceci s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement de type socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à la valeur de Services_GCP, soit 30. |
| `image_retention_days` | `30` | Oui | Nombre de jours après lesquels les images de conteneur peuvent être supprimées. Définissez sur 0 pour désactiver. (par ex., 30)  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement Foundation, Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage, cette valeur n'a donc AUCUN effet dans ce cas — vérifié en conditions réelles : la définition à 7 jours a laissé la politique du dépôt à 30 (valeur de Services_GCP). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage (startup) pour Immich. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité pour Immich. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/server/ping", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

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
  readonly   = false
  # mount_options REPLACES the defaults, so restate them. Immich runs as root,
  # so no uid/gid options are needed for it to write.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP",role=primary -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid 999) ; non retesté sur Immich.*

**Ce bucket n'est pas la bibliothèque d'Immich.** Immich ne possède aucun backend de stockage objet ; il se contente de lire et d'écrire des fichiers sous `IMMICH_MEDIA_LOCATION` (le partage NFS). Un montage GCS est utile pour des éléments que vous copiez manuellement vers ou depuis le stockage — par exemple un dossier de **Bibliothèque externe** (External Library) que vous enregistrez dans les paramètres d'administration d'Immich —, mais ne pointez pas `IMMICH_MEDIA_LOCATION` vers celui-ci : les miniatures et les vidéos encodées d'Immich nécessitent le comportement d'un système de fichiers ordinaire que GCS Fuse ne procure pas. Le bucket `gcs-$SERVICE-data` par défaut est créé mais n'est jamais monté.

**Paramètres des sondes d'Immich.** `startup_probe` et `liveness_probe` se trouvent dans ce groupe sur le formulaire, mais ce sont les paramètres des sondes actives pour le serveur et la vérification de santé de la Gateway — ils sont mis en œuvre dans le Lab 10.

#### Pour aller plus loin {#explore-further-10}

- `kubectl exec -n "$NS" "$WL" -c "$APP" -- id` montre que `uid=0` : l'image du wrapper du module définit `USER root`, ce qui explique pourquoi ce point de montage ne nécessite aucune option de propriété. Une application sans privilèges root nécessiterait des options `uid`/`gid`/mode — le pilote GKE Fuse ne choisit pas de propriétaire inscriptible par défaut.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-10}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-10}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---


---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}


> **Objectif :** exposer la connexion à la base de données d'Immich sous des noms de variables d'environnement supplémentaires, et faire pivoter son mot de passe sans perturber Immich.

**Ce que vous allez faire :** ajouter les alias `LAB_DB_*` ; activer la rotation automatique et exécuter une rotation de bout en bout ; comprendre pourquoi les extensions sont figées par le module.
**Temps :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `db_name` | `"immich_db"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL PostgreSQL. (ex. : 'immich_db') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `db_user` | `"immich_user"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Immich. (ex. : 'immich_user') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Là où l'application dispose d'une base de données, celle-ci et son utilisateur prennent le nom du déploiement. |
| `enable_mysql_plugins` | `false` | Oui | Activer l'installation automatique des plugins MySQL. Uniquement applicable lors de l'utilisation de bases de données MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job automatisé de rotation du mot de passe de la base de données. Nécessite que secret_rotation_period soit défini. |
| `rotation_propagation_delay_sec` | `90` | Yes | Nombre de secondes à attendre après un événement de rotation de mot de passe de base de données avant de redémarrer l'application. (par ex., 90) |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**La base de données d'Immich est figée par le module.** La configuration d'Immich définit le moteur (`POSTGRES_15` — Immich nécessite PostgreSQL 14 ou version ultérieure) et active l'extension `vector` ; `database_type`, `enable_postgres_extensions` et `postgres_extensions` sont des champs masqués du Groupe 0 ici et ne sont **pas transmis** par ce wrapper, il n'y a donc aucune extension à ajouter depuis le formulaire. Le job `db-init` crée en outre `earthdistance` (géocodage inversé) et accorde à l'utilisateur Immich `cloudsqlsuperuser`, de sorte que les migrations propres à Immich puissent gérer les extensions. `db_name` et `db_user` sont **inertes** : la base de données et l'utilisateur portent toujours le nom du service.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

**Comment Immich utilise ces éléments.** Immich ne lit ni `DB_*` ni les alias pour l'hôte, l'utilisateur et le nom : son script de démarrage copie `DB_HOST`, `DB_USER` et `DB_NAME` dans `DB_HOSTNAME`, `DB_USERNAME` et `DB_DATABASE_NAME` (sur GKE `DB_HOST` est `127.0.0.1`, le sidecar Cloud SQL Auth Proxy). Le mot de passe fait exception : Immich lit `DB_PASSWORD` directement, sous le nom injecté par le socle. Les alias sont des copies supplémentaires destinées à d'autres outils ; ils ne modifient rien pour Immich.

#### Étape 2 — Appliquer {#step-2--apply-11}

Crée le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc `<service>-pw-rot-trigger` et redémarre Immich avec les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
# Aliases equal the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Extensions the module installed (read from the jobs; the Immich image has no psql client)
kubectl logs -n "$NS" job/"$SERVICE"-db-init --all-containers | grep -i -E "extension|cloudsqlsuperuser"
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation complète :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart Immich so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/api/server/ping"; echo                                         # {"res":"pong"}
```

Connectez-vous ensuite à l'interface Web : la chronologie ne se charge que si Immich parvient à interroger la base de données avec le nouveau mot de passe. *Vérifié sur `Odoo_GKE`, Groupe 16 ; non réexécuté sur Immich.* Immich lui-même a validé le Groupe 16 et **survécu à une rotation de mot de passe** lors de la référence du 12/08/2026.

#### Pour aller plus loin {#explore-further-11}

- `kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 "Immich config"` indique la base de données et l'utilisateur réels : le nom du service avec des traits de soulignement à la place des tirets, et non `immich_db` / `immich_user`.

#### Points de vigilance {#watch-out-for-11}

- **Redémarrage après une rotation.** Immich lit `DB_PASSWORD` une seule fois, au démarrage. Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les nouvelles connexions à la base de données provenant de ce pod peuvent échouer jusqu'à son redémarrage.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours.** Cela écrit un nouveau mot de passe dans
  Secret Manager alors que la base de données conserve l'ancien, et l'ancienne version du secret est détruite —
  les connexions à la base échouent jusqu'à la réexécution du job de configuration de la base. La rotation (ci-dessus) constitue la
  méthode officielle pour renouveler le mot de passe.
- `enable_mysql_plugins` / `mysql_plugins` n'ont aucun effet : Immich utilise exclusivement PostgreSQL.

#### Rétablir {#revert-11}

`enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ; le mot de passe actuel reste valide), tous les cinq `db_*_env_var_name` reviennent à `""`.

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Programmer l'export de la base de données, effectuer une sauvegarde à la demande et savoir en restaurer une.

**Ce que vous allez faire :** modifier la planification et la rétention du CronJob de sauvegarde · lancer un export immédiat et retrouver le fichier dans le bucket de sauvegarde · comprendre ce qu'implique une restauration.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration (étape 4) nécessite un second déploiement.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées de la base de données et du stockage NFS. (ex. : '0 2 * * *') |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Exécute le job d'import `<SERVICE>-db-import`, en restaurant `backup_file` dans une base de données **vide**. L'opération est refusée si la base de données contient déjà des tables. Nécessite une base de données et un `backup_file` (vérifications au moment de la planification). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql' ou 'tar') |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Planification, rétention et export vérifiés sur `App_GKE`, Groupe 17 ; non réexécutés sur Immich.*

#### Étape 4 — Une restauration, si vous en avez besoin {#step-4--a-restore-if-you-need-one}

Une sauvegarde réalisée par ce module contient la base de données (utilisateurs, albums, enregistrements d'assets, visages et embeddings de recherche intelligente) **ainsi que** les photos et vidéos présentes sur le disque partagé. Une sauvegarde ne peut être restaurée que dans une base de données **vide** ; sur un site qui contient déjà des données, l'import s'arrête et ne modifie rien. Par conséquent, effectuez la restauration dans un nouveau déploiement et conservez l'ancien jusqu'à ce que vous ayez vérifié le résultat.

1. Recherchez le fichier de sauvegarde le plus récent : `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Créez un second déploiement avec **un autre `application_name`**, le `application_version` de l'ancien site et `deploy_application = false`. Cela crée la base de données vide et le bucket de sauvegardes, mais ne démarre pas Immich.
3. Copiez le fichier d'un bucket à l'autre. `<NEW_SERVICE>` est le nom de service du nouveau
   déploiement :
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Mettez à jour le nouveau déploiement. Le job `<NEW_SERVICE>-db-import` restaure la sauvegarde avant qu'Immich ne démarre :

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Connectez-vous avec un compte de l'**ancien** site, puis ouvrez un album et une photo en taille réelle. Les mots de passe de l'ancien site s'appliquent, de même que celui de l'administrateur ; le mot de passe figurant dans le secret du nouveau site ne s'applique pas.
6. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour. Les données restaurées sont conservées.

*Ces étapes sont déduites du code ; la restauration n'a pas été exécutée sur Immich.*

#### Pour aller plus loin {#explore-further-12}

- Téléchargez l'export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) et listez son contenu (`tar tzf <file>`) : `database.sql`, ainsi que la photothèque sous `nfs_files/`.
- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.

#### Points de vigilance {#watch-out-for-12}

- Un import ne remplace jamais les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* et la mise à jour échoue. Définissez `enable_backup_import = false` et effectuez une nouvelle mise à jour.
- `backup_file` est un nom de fichier, et non un URI `gs://` ; `backup_uri` est ignoré.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.
- **La photothèque est entièrement sauvegardée.** Chaque archive contient l'ensemble des photos et des vidéos. Avec une grande photothèque, une sauvegarde prend donc du temps et le bucket de sauvegardes grandit de `backup_retention_days`.

#### Rétablir {#revert-12}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. |
| `custom_sql_scripts_bucket` | `""` | Yes | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://). |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe du chemin dans le bucket GCS pour les scripts SQL. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. |

#### Étape 1 — Configurer {#step-1--configure-13}

Préparez deux scripts où `02` échoue s'il s'exécute avant `01` :

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*Vérifié sur `App_GKE`, Groupe 18 ; non rejoué sur Immich.*

#### Pour aller plus loin {#explore-further-13}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-13}

- Immich gère son propre schéma et le migre à chaque démarrage. Utilisez des scripts personnalisés pour tout le reste (une vue de reporting, un rôle en lecture seule), mais jamais pour modifier les tables d'Immich.

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-13}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** activer la Gateway avec `enable_custom_domain = true` et sans domaine · observer le certificat géré devenir ACTIVE et consulter `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la Gateway refléter votre sonde de vivacité · comprendre l'effet du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. La balise par défaut 'nfsserver' est requise pour la connectivité NFS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Activer la configuration d'un domaine personnalisé via l'API Kubernetes Gateway avec des certificats SSL. |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application. (ex. : ['immich.example.com']) |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration prévisible des points de terminaison. Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour la générer automatiquement à partir du préfixe de ressource. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut d'Immich : le socle s'exécute déjà derrière la passerelle (Gateway)** (tâche 1, étape 4). Par conséquent, les appliquer ne change rien. Utilisez ce lab pour inspecter la passerelle, puis déplacez-la vers votre propre domaine (`application_domains = ["photos.example.com"]`, et après l'apply, un enregistrement `A` pointant vers l'IP de la passerelle) ou, dans *Explore further*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-14}

Uniquement si vous définissez un domaine : **Update** (attention : `enable_custom_domain` ne gère pas les mises à jour sans risque). Les objets ci-dessous existent déjà à partir du socle : une IP globale `$SERVICE-gateway-ip`, une passerelle (Gateway) `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, et les objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. ~10 minutes, puis jusqu'à une heure pour un nouveau certificat.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/server/ping

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -w "  %{http_code}\n" "https://$HOST/api/server/ping"                  # {"res":"pong"}  200
curl -s "https://$HOST/" | grep -o "<title>[^<]*</title>"                       # the Immich web app
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

Une nouvelle passerelle (Gateway) peut retourner `404`/`502` ou refuser le chiffrement TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette période. *Vérifié sur `App_GKE`, Groupe 19 ; non rejoué sur Immich.*

#### Pour aller plus loin {#explore-further-14}

- **Confirmez qu'il n'y a pas de deuxième porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la passerelle (Gateway) est active, un paramètre `LoadBalancer` est créé en tant que `ClusterIP`, de sorte que rien n'atteint les pods contournant Cloud Armor. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la passerelle — évitez-le avec Cloud Armor.
- **Désactivez la passerelle (Gateway)** avec `enable_custom_domain = false` : le Service devient un vrai `LoadBalancer` doté de sa propre IP, desservi en HTTP simple. Immich déduit ses liens Web de la requête entrante, mais les **applications mobiles** stockent l'URL du serveur que vous avez saisie — changez l'adresse et chaque téléphone devra être reconfiguré. Décidez de l'adresse avant de connecter les téléphones.
- **Renommage de l'IP statique (non sécurisé pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucun nouveau tag, NFS est toujours monté) : les tags sont calculés mais ne sont pas appliqués sur GKE.

#### Points de vigilance {#watch-out-for-14}

- Activer ou désactiver la passerelle (Gateway) modifie l'adresse publique. Mettez à jour les enregistrements DNS, les favoris et les applications mobiles en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Le téléchargement de vidéos volumineuses passe par l'équilibreur de charge : augmentez `timeout_seconds` (Lab 4) si les transferts échouent sur une liaison lente.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-14}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Ce sont les valeurs par défaut du module, la passerelle (Gateway) reste donc active. Si vous avez désactivé `enable_custom_domain` pendant le lab, le réactiver recrée la passerelle — relisez `HOST` et `URL` (tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Intégrer une connexion Google, limitée à des utilisateurs ou des groupes nommés, en amont d'Immich.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Activer Identity-Aware Proxy (IAP) pour l'authentification via Kubernetes Gateway. Nécessite que enable_custom_domain soit défini sur true. |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP. (ex. : ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP. (ex. : ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. |

**Ce dont IAP a besoin ici.** La Gateway, que ce module possède par défaut, et un client OAuth personnel. L'e-mail du support appartient à l'écran de consentement de ce client, il n'y a donc pas de champ dédié dans le formulaire.

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (APIs et services > Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (APIs et services > Identifiants > Créer des identifiants > ID client OAuth), choisissez le type **Web application** (Application Web). Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (avec le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec le message *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, et rien n'est modifié. Une liste vide d'utilisateurs et de groupes est également refusée. Renseignez ensuite tous les champs et effectuez un **Update**.
Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `$URL` dans un navigateur en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion propre d'Immich. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé.

*Vérifié sur `App_GKE`, Groupe 20 ; non rejoué sur Immich.*

#### Points de vigilance {#watch-out-for-15}

- Le droit de passer l'IAP est accordé au niveau du **projet**, ce qui ouvre également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- IAP protège uniquement le chemin de la **Gateway**. `service_type = "NodePort"` ne se trouve pas derrière l'IAP.
- Les **applications mobiles** Immich ne peuvent pas finaliser une connexion Google en amont de l'API, ce qui bloque la sauvegarde mobile via IAP. La page de connexion propre d'Immich (et ses paramètres OAuth/OIDC, sous **Administration → Settings**) constitue la méthode habituelle pour contrôler l'accès.

#### Rétablir {#revert-15}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

---


---

### Lab 21 — Redis & Cloud Armor (Groupe 21) {#lab-21--redis--cloud-armor-group-21}

> **Objectif :** Comprendre précisément comment Immich récupère sa file d'attente de jobs Redis et placer un WAF Cloud Armor en amont de l'application.

**Vous allez :** lire les variables Redis injectées et voir ce que le script de démarrage d'Immich en fait · voir l'apply refuser `enable_redis = false` · activer Cloud Armor et observer les sondes SQLi/XSS passer du code 200 au code 403.
**Durée :** 40 min (propagation de la règle Armor ~5-10 min) · **Coût :** une stratégie Cloud Armor (frais mensuels et par règle) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Yes | Liste des plages CIDR IP autorisées pour l'accès administratif. (ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Active Cloud CDN sur l'équilibreur de charge. |
| `enable_redis` | `true` | Oui | Active Redis (compatible Valkey) pour la file d'attente de jobs et le système de publication/abonnement d'Immich — OBLIGATOIRE ; le serveur refuse de démarrer sans lui. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, la plateforme injecte l'IP Redis co-hébergée sur le serveur NFS. Transmis tel quel au module socle (ne jamais conditionner à redis_host). |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser par défaut l'IP du serveur NFS. (ex. : '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'authentification n'est pas requise. Traité comme une donnée sensible. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL construite par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

Le formulaire d'Immich regroupe Redis et Cloud Armor dans le même groupe. La partie A concerne Redis, la partie B concerne Cloud Armor.

#### Partie A — Redis : inspection, pas de modification {#part-a--redis-inspect-do-not-change}

**Pourquoi cette partie ne modifie rien.** Immich conserve sa file d'attente de jobs (miniatures, extraction de métadonnées, embeddings pour la recherche intelligente, détection des visages) dans Redis et **refuse de démarrer sans lui**. Par défaut, il utilise le serveur Redis de la VM NFS, qui n'a pas de mot de passe et écoute sur le port 6379. Modifier `redis_port` ou configurer `redis_auth` pour pointer vers ce serveur arrêterait Immich, cette partie se contente donc de lire le câblage.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <nfs-vm-ip>     REDIS_PORT  6379     REDIS_URL  redis://<nfs-vm-ip>:6379
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "REDIS_HOSTNAME"
# REDIS_HOSTNAME  : <nfs-vm-ip>:6379
```

Immich lit `REDIS_HOSTNAME`, `REDIS_PORT` et `REDIS_PASSWORD`, et non les noms de la plateforme. Le script de démarrage sépare `REDIS_HOST` (qui peut arriver sous la forme `host` ou `host:port`) en `REDIS_HOSTNAME` et `REDIS_PORT`, et copie `REDIS_AUTH` dans `REDIS_PASSWORD` lorsqu'il est défini.

Essayez ensuite de désactiver Redis :

```hcl
enable_redis = false
```

Le plan échoue avec l'erreur *« Immich requires Redis (job queue and pub/sub) — the server refuses to start without it … »*. Rétablissez la valeur `true`. *Le comportement des variables injectées (notamment `redis_auth` remplaçant `REDIS_URL` par un secret `REDIS_AUTH`) est vérifié sur `App_GKE`, Groupe 15 ; la protection (guard) est lue à partir de `validation.tf` dans ce module.*

**Pointer Immich vers un serveur Redis géré.** Pour utiliser Memorystore, définissez `redis_host` sur l'adresse IP privée de l'instance (`gcloud redis instances list --region="$REGION"`), `redis_port` sur son port et, si l'authentification est activée, `redis_auth` sur son mot de passe — le tout ensemble, en une seule mise à jour. La file d'attente d'Immich est reconstruite à partir de la base de données sur le nouveau serveur ; les jobs en cours sur l'ancien sont perdus et replacés dans la file d'attente lorsque vous les relancez depuis **Administration → Jobs**.

#### Part B — Cloud Armor & CDN {#part-b--cloud-armor--cdn}

##### Étape 1 — Configurer {#step-1--configure-15}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = false                  # see below
```

##### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (attention : `enable_cloud_armor` ne gère pas les mises à jour sans interruption). La passerelle (Gateway) de référence existe déjà, seule la politique est donc créée et associée. Environ 10 minutes.

##### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"

curl -s -o /dev/null -w "normal: %{http_code}\n" "$URL/api/server/ping"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "$URL/api/server/ping?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "$URL/api/server/ping?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Vérifié sur `App_GKE`, Groupe 21 ; non re-exécuté sur Immich.*

##### Pour aller plus loin {#explore-further-15}

- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.
- **Importer une photo avec Armor activé.** Les règles WAF gérées n'inspectent les corps de requêtes que partiellement ; si un import légitime ou un appel API se voit refuser avec une erreur `403`, recherchez-la dans les journaux du load balancer (`jsonPayload.enforcedSecurityPolicy`) avant de rejeter la faute sur Immich.

##### Points de vigilance {#watch-out-for-16}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- **La règle basée sur le taux peut bannir un téléphone effectuant sa première sauvegarde.** La sauvegarde automatique mobile d'une grande photothèque envoie de nombreuses requêtes en peu de temps depuis une même adresse IP. Ajoutez ce réseau à `admin_ip_ranges`, ou désactivez Armor pour une bibliothèque personnelle.
- `enable_cdn` n'active pas la mise en cache sur GKE (la politique de backend de la passerelle ne comporte pas de champ CDN) ; elle force uniquement le chemin de la passerelle. L'API et les miniatures d'Immich étant propres à chaque utilisateur, un CDN en amont présente de toute façon peu d'utilité.

##### Rétablir {#revert-16}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
```

La politique est dissociée et supprimée. La passerelle (Gateway) est conservée, car `enable_custom_domain = true` la maintient en place.

---


---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Active l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR de sous-réseau VPC pour le niveau d'accès réseau VPC-SC. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la politique Access Context Manager de VPC-SC. |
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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a restart re-reads the synced secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Vérifié sur `App_GKE`, Groupe 22 ; non re-exécuté sur Immich.*

#### Pour aller plus loin {#explore-further-16}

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

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que le NFS est monté, attendez-vous donc à une courte interruption).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancez un job de configuration de base de données** (par exemple après un changement manuel de mot de passe) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspectez la base de données** — l'instance partagée utilise une adresse IP privée, vérifiez-la donc du point de vue de l'application elle-même plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -A3 "Immich config"
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Immich server and job workers
   kubectl logs -n "$NS" "$ML" --tail=50                      # machine-learning service
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="immich"` pour le serveur uniquement, ou `severity>=ERROR` en cas d'échec.

2. **Monitoring** — une fois `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → Immich Photo & Video Management - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la Gateway active (labs 19 à 21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs backend, et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lorsque ce module a été testé groupe par groupe sur un projet réel.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '…' a été découvert… mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` est un **arrêt par la sonde** (probe kill), et non un manque de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un 200 littéral au niveau du pod (tâche 2, étape 3).
- **Immich ne parvient pas à joindre sa base de données :** vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les pods (Lab 16).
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

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). Delete lance `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé pour l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des enregistrements de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail et l'espace de noms Kubernetes, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS, les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont pas supprimées ici.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

### Notes propres à Immich pour les tâches 3 à 6 {#immich-specific-notes-for-tasks-36}

- **Jour 2 : la bibliothèque se trouve dans la sauvegarde.** L'export nocturne (Lab 17) contient la base de données ainsi que les photos, stockées sur la VM NFS partagée sous `/share/<SERVICE>`. Si les photos ont de l'importance, copiez également une archive en dehors du bucket de sauvegardes, qui accompagne le déploiement ; la suppression de ce déploiement ne supprime pas la VM NFS, mais la suppression de Services_GCP le fait.
- **Jour 2 : mises à jour.** Modifiez `application_version` (Lab 3) ; le serveur et le module ML sont mis à jour conjointement. Effectuez d'abord un export et ne procédez jamais à un retour arrière vers une version antérieure (downgrade).
- **Jour 2 : jobs.** La génération des miniatures, la recherche intelligente et la détection des visages s'exécutent sous forme de jobs mis en file d'attente à l'intérieur du pod du serveur. Après un import massif, **Administration → Jobs** indique la vidange des files d'attente ; un job manquant peut y être relancé.
- **Dépannage : le pod du serveur boucle sur les plantages (crash-loop) juste après le démarrage.** Lisez les premières lignes de `kubectl logs -n "$NS" "$WL" -c "$APP" --previous`. `[cloud-entrypoint] ERROR: REDIS_HOSTNAME is
  empty` indique que Redis n'a pas été injecté (vérifiez `enable_redis` et la VM NFS). Une erreur de base de données mentionnant `vector` indique que l'extension est absente — relancez le job `db-init` (Tâche 3, étape 6). `[admin-first] ERROR` indique que le point d'entrée (entrypoint) n'a pas pu s'assurer de la présence d'un administrateur sur le site ; les lignes suivantes affichent les propres journaux d'Immich.
- **Dépannage : la recherche intelligente ou la reconnaissance faciale ne font rien.** Vérifiez le pod ML : `kubectl get pods -n "$NS"` pour les redémarrages, `kubectl describe pod` pour `OOMKilled`, ainsi que l'appel du serveur vers le composant ML à la Tâche 2, étape 4. La première recherche effectuée après tout redémarrage du pod ML entraîne le retéléchargement des modèles, leur cache étant situé sur le disque propre du pod.
- **Dépannage : photos manquantes après un redémarrage.** Vérifiez que `df -h /usr/src/app/upload` dans le pod du serveur indique bien NFS. Le module interdit `enable_nfs = false`, par conséquent une bibliothèque vide signifie généralement que la VM NFS a été remplacée ou que son chemin de partage a changé.
- **Suppression (Tear down) : les photos survivent au déploiement.** Le répertoire de la bibliothèque sur la VM NFS partagée n'est pas supprimé par l'action **Delete** ; supprimez `/share/<SERVICE>` sur la VM NFS si vous souhaitez l'effacer.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Ces éléments ne s'affichent jamais sur le formulaire ; la plateforme les définit. **Dans ce module, la plupart d'entre eux ne sont pas transmis au socle.** Parmi les lignes ci-dessous, seuls les métadonnées `module_*`, `credit_cost`, `require_credit_purchases`, `enable_purge`, `public_access`, `resource_creator_identity`, `impersonation_service_account` et `backup_file` y parviennent. Toutes les autres lignes sont déclarées et validées mais demeurent inertes — y compris `application_display_name`, `application_description`, `database_type`, `container_image_source`, `container_resources`, `container_protocol`, `binauthz_evaluation_mode`, `enable_postgres_extensions`, `postgres_extensions`, `extra_service_ports`, `job_active_deadline_seconds` et `job_execution_wait_timeout`. Les valeurs réelles proviennent de la configuration de l'application Immich (par exemple `POSTGRES_15`, un build personnalisé, l'extension `vector`) ou des valeurs par défaut du socle. Les descriptions ci-dessous correspondent au texte générique du socle.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affiché dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `300` | **No** | Nombre de crédits de la plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `application_database_name` | `"gkeappdb"` | Oui | **Inerte** : la base de données porte toujours le nom de `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Oui | **Inerte** : l'utilisateur porte toujours le nom de `SERVICE`. |
| `application_description` | voir `variables.tf` | Oui | Description en texte libre pour la plateforme et la documentation. |
| `application_display_name` | `"App_GKE Application"` | Oui | Nom explicite utilisé dans le titre du tableau de bord de surveillance et la description de l'adresse IP statique. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket (socket path). Sur GKE, le proxy écoute sur le TCP de boucle locale (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_image` | `""` | Yes | URI d'image pour `prebuilt`, ou image source lors de la mise en miroir. |
| `container_image_source` | `"custom"` | Yes | `custom` build avec Cloud Build ; `prebuilt` déploie `container_image` tel quel (le plan échoue s'il est vide). |
| `container_protocol` | `"http1"` | Yes | `h2c` annonce `appProtocol: kubernetes.io/h2c` sur le port de service pour que les backends de la Gateway parlent HTTP/2 en clair (gRPC). |
| `container_resources` | see `variables.tf` | Yes | Limites plus `cpu_request` optionnel, `mem_request` (remarque : `mem_request`, et non `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Par défaut, les requests sont égales aux limits. |
| `database_type` | `"POSTGRES"` | **No** | `POSTGRES`, `MYSQL`, une version épinglée telle que `POSTGRES_17`, ou `NONE`. `NONE` nécessite également `enable_cloudsql_volume = false` (vérification lors du plan). Modifier le moteur ultérieurement pointera l'application vers une base de données différente et vide. |
| `enable_postgres_extensions` | `false` | Yes | Permet l'installation des extensions PostgreSQL listées dans postgres_extensions une fois la base de données provisionnée. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_17'). Non référencé dans les ressources de déploiement — utilisé uniquement pour la validation des entrées (vérifie que database_type est une variante PostgreSQL lorsque défini sur true). La liste des extensions et le fanion d'activation sont injectés depuis la configuration du module d'application lorsque ce module socle est appelé par un wrapper tel que Django_GKE ; définir cette variable lors du déploiement d'App_GKE de manière autonome n'a aucun effet. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `network_name` | `""` | Yes | VPC à utiliser ; requis uniquement lorsque plusieurs réseaux Services_GCP existent. |
| `postgres_extensions` | `[]` | Yes | Liste des extensions PostgreSQL à installer dans la base de données de l'application après le provisionnement. Nécessite enable_postgres_extensions = true et un database_type PostgreSQL. Extensions courantes : 'postgis' (géospatial), 'uuid-ossp' (génération d'UUID), 'pg_trgm' (recherche textuelle par trigrammes), 'pgcrypto' (fonctions cryptographiques). Non référencé — la liste des extensions est déduite de la configuration du module d'application (local.selected_module.postgres_extensions) en cas d'appel depuis un module wrapper, et non directement depuis cette variable. Définir cette variable lors du déploiement autonome d'App_GKE n'a aucun effet sur le déploiement. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `sql_instance_name` | `""` | **No** (Non) | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Identité de l'application | Renommer ce que voient les opérateurs (tableau de bord, descriptions) sans toucher aux noms de ressources, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner les pods de serveur et de machine learning, comprendre pourquoi Immich est épinglé à un seul réplica, et découvrir quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Façonner le service Kubernetes (ports, affinité), la stratégie de déploiement progressif et le délai de grâce, et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet avec un disque persistant par pod et **prouvez** la persistance avec un enchaînement écriture-redémarrage-lecture |
| Lab 10 — Observabilité | Ajustez les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la sonde de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Prouver que la photothèque sur NFS survit à un remplacement de pod, et comprendre pourquoi NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, le chiffrer avec CMEK et trouver les paramètres des sondes Immich |
| Lab 16 — Database Backend | Ajouter des alias de variables d'environnement de base de données et exécuter une rotation automatique du mot de passe de bout en bout sans perturber Immich |
| Lab 17 — Backup & Maintenance | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et voir ce qu'une restauration nécessite |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Accès et réseau | Placez l'application derrière l'équilibreur de charge Gateway API avec un certificat HTTPS `nip.io` sans configuration (ou votre propre domaine) et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant qu'quiconque n'accède à Immich, et constater que cela bloque les applications mobiles |
| Lab 21 — Redis & Cloud Armor | Inspecter le câblage Redis dont dépend Immich, et associer un WAF Cloud Armor qui bloque les injections SQL et les failles XSS |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
