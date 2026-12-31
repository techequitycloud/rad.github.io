---
title: "LobeChat sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployez LobeChat sur GKE Autopilot dans votre propre projet Google Cloud — mise en place guidée, vérification, exploitation, observabilité et suppression."
---

<!-- translated-from: docs/labs/LobeChat_GKE.md @ ce7fdd13 sha256:219e660033ab -->

# LobeChat sur GKE Autopilot — Guide de lab {#lobechat-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LobeChat_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 40 à 55 minutes, dont une grande partie passée à attendre le build de l'image, le premier déploiement et le certificat de la Gateway ; chaque lab de fonctionnalité prend de 5 à 40 minutes ; chaque lab de bout en bout prend environ 7 heures.

LobeChat est une interface de chat open-source pour les grands modèles de langage (OpenAI, Anthropic, Google, modèles locaux et autres). Le module **LobeChat on GKE Autopilot** l'exécute dans son **mode de stockage côté client** par défaut : l'application est **sans état** (stateless). Il n'y a pas de base de données, pas de Redis et pas de volume persistant — les conversations, les paramètres et les clés API de fournisseur de modèle de chaque utilisateur sont conservés dans le **navigateur** de cet utilisateur, et non sur le serveur. Le module construit une image légère de type wrapper avec Cloud Build (`FROM lobehub/lobe-chat:<application_version>`, par défaut 1.143.3 ; il épingle uniquement le tag et définit `PORT=3210`) et l'exécute en tant que **Deployment** Kubernetes sur le cluster GKE Autopilot partagé : un pod (0,5 vCPU / 1 Gio) servant du HTTP sur le port **3210**, mis à l'échelle automatiquement par un HPA jusqu'à 3 pods. Il est publié via une Gateway avec un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`.
Il s'agit d'un wrapper léger : les éléments spécifiques à LobeChat (le Dockerfile du wrapper, le port, les sondes et le choix de `database_type = "NONE"`) proviennent de la configuration de l'application LobeChat partagée, qui ne fournit **aucun secret, aucun job d'initialisation et aucun bucket** ; tout le reste — la mise en réseau, les jobs, la sécurité et la surveillance — provient du socle App_GKE.

Ce lab concerne l'exploitation du **module GKE et de la plateforme Google Cloud**, et non les fonctionnalités de chat de LobeChat. Il s'agit de plusieurs labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris en ouvrant l'interface de chat. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière. Les labs 16 à 18 (base de données, sauvegarde, scripts SQL) n'ont aucune action à effectuer car LobeChat n'a pas de base de données ; leurs labs expliquent pourquoi et montrent les mécanismes de protection.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployez LobeChat avec les valeurs par défaut, ouvrez l'interface de chat et trouvez chaque ressource créée | 30–40 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que les opérateurs voient (tableau de bord, descriptions) sans toucher aux noms des ressources, et comprendre quels champs d'identité sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Augmenter le plafond du HPA, choisir entre VPA et HPA, et comprendre quels paramètres de runtime ne prennent effet qu'à la création — et pourquoi le plancher des réplicas est fixé à 1 sur ce module | 30 min | Oui (plus de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod — y compris les propres `ACCESS_CODE` de LobeChat et une clé de fournisseur côté serveur — et voir des valeurs ayant l'apparence d'identifiants se transformer en Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms de LobeChat avec une NetworkPolicy sans casser le chemin de la Gateway, et ajuster l'arrêt, le déploiement progressif et l'affinité du Service | 25 min | Non | Service mesh / Multi-Cluster Services optionnels, non requis |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en un StatefulSet doté d'un disque persistant par réplica et **prouver** la persistance avec une séquence écriture-redémarrage-lecture (LobeChat n'en a pas besoin lui-même) | 35 min | Oui (un disque de 10 Gio par pod) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner ce que l'espace de noms peut consommer avec une ResourceQuota dimensionnée pour que les mises à jour progressives (rolling updates) fonctionnent toujours | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget, et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod sous charge) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes via `startup_probe` / `liveness_probe` (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service connexe que l'application joint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver que les fichiers survivent à un redémarrage, et constater pourquoi LobeChat n'y écrit rien | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur applicatif non-root et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir exactement quelles variables Redis le module injecte, et pourquoi LobeChat (en mode stockage client) n'utilise pas Redis | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Comprendre la configuration « sans base de données » de LobeChat et les mécanismes de contrôle au moment du plan qui garantissent sa cohérence | 10 min | Non | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Constater pourquoi la sauvegarde de la base de données n'a rien à sauvegarder sur LobeChat, voir que le paramètre de rétention n'a aucun effet, et observer le refus de l'import | 10 min | Non | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Comprendre que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu d'agir silencieusement | 5 min | Non | Aucun |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter l'équilibreur de charge Gateway API et son certificat HTTPS `nip.io` sans configuration requise, le basculer vers votre propre domaine ou le désactiver, et contrôler son IP statique | 40 min | Oui (LB global + IP) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer LobeChat depuis la plateforme RAD, ouvrir son interface de chat et localiser chaque ressource provisionnée dans le cluster et le projet.
- Expliquer où LobeChat conserve ses données en mode stockage client (le navigateur de l'utilisateur) et ce que cela implique pour les sauvegardes, la mise à l'échelle et le contrôle d'accès.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant la charge de travail, le job, le bucket, le secret ou la politique déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Artifact Registry
  et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de le déployer
  vous-même au préalable — la plateforme détecte automatiquement s'il existe déjà
  dans le projet cible et, sinon, le provisionne avant ce module (voir
  la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` nécessite au moins **Développeur Kubernetes Engine** (Kubernetes Engine Developer).
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- Un **accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail. Pour pouvoir réellement tchater, une clé d'API pour au moins un fournisseur de modèle (OpenAI, Anthropic, Google, etc.) — facultatif ; le déploiement peut être vérifié sans clé.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="lobechat"           # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de nom dérivé après la tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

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

Ce que les valeurs par défaut vous procurent : un pod LobeChat (0,5 vCPU / 1 Gio) dans un Deployment avec la stratégie `RollingUpdate` (rien n'est monté, deux pods peuvent donc se chevaucher brièvement lors d'une mise à jour), un HPA de 1 à 3 pods et un PodDisruptionBudget ; une Gateway dotée d'une IP globale réservée, d'un certificat géré par Google et d'un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`
(`enable_custom_domain = true`) ; ainsi qu'un bucket, `gcs-<service>-backups`, toujours créé par le socle. Il n'y a **pas** de base de données Cloud SQL, d'utilisateur ou de proxy sidecar, pas de Redis, pas de montage NFS, pas de job d'initialisation, pas de CronJob d'export de base de données ni de secret Secret Manager propre à LobeChat.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LobeChat (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous disposez de crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id` et laissez tous les autres paramètres à leur valeur par défaut. Si un autre LobeChat s'exécute déjà sur le même locataire dans ce projet, attribuez à `application_name` (Group 3) une autre valeur, telle que `lobechat-lab`, et mettez à jour `APP` dans vos variables d'environnement pour qu'elles correspondent. Cliquez sur **Deploy Module**, examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de validation, telle que la vérification d'un projet apporté par vos soins, terminez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclut pas, puis compile l'image
   LobeChat avec Cloud Build, crée l'espace de noms, le compte de service Kubernetes lié au
   compte de service Google `gke-sa-…` du locataire, le bucket de sauvegardes, le Deployment et
   la Gateway. Il n'y a aucun job de base de données à attendre. Un premier déploiement prend
   généralement entre **20 et 35 minutes**, en grande partie consacrées à la construction de l'image
   et au certificat.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Lorsque le déploiement affiche un succès, réexécutez le bloc de variables shell de la section **Prérequis** afin
   que `NS`, `SERVICE` et `PREFIX` soient renseignées, puis listez les ressources de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un Deployment `$SERVICE` doté d'un pod dont l'unique conteneur est Ready, d'un HPA
   (`MINPODS 1`, `MAXPODS 3`), d'un PDB `${PREFIX}-pdb`, de **pas** de Jobs ou CronJobs, et d'une Gateway
   `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La passerelle (Gateway) est le seul point d'entrée public : lorsqu'elle est activée, le service LobeChat est créé en tant qu'`ClusterIP` bien que `service_type` ait pour valeur par défaut `LoadBalancer`, de sorte que rien ne peut contourner IAP
   (lab 20) ou Cloud Armor (lab 21).

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **Non** | Région GCP pour le déploiement des ressources (par exemple, 'us-central1'). |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé — vérifiez le code de statut, pas seulement « ça répond ».** LobeChat ne dispose pas d'endpoint de santé dédié dans ce module : les sondes de démarrage, de vivacité (liveness) et de disponibilité (readiness) demandent toutes `/` sur le port
   3210, et la vérification de santé de la passerelle (Gateway) met en miroir la sonde de vivacité, elle demande donc `/` également. kubelet
   accepte n'importe quel code 2xx **ou 3xx** ; la vérification de santé de la passerelle n'accepte qu'un **200** littéral. Mesurez
   les deux côtés sans suivre les redirections :

   ```bash
   # At the pod, around the Gateway (leave this running in a second terminal)
   kubectl port-forward -n "$NS" svc/"$SERVICE" 3210:80
   curl -s -o /dev/null -w "pod  /      %{http_code} -> %{redirect_url}\n" http://localhost:3210/

   # Through the Gateway
   curl -s -o /dev/null -w "gw   /      %{http_code} -> %{redirect_url}\n" "$URL/"
   ```

   L'enregistrement de test du 2026-08-12 indique que `/` répond **307** (une redirection vers la route de chat de LobeChat). Si vous observez la même chose au niveau du pod **et** que la passerelle répond `503` bien après que le
   certificat a été `ACTIVE`, vous faites face à l'échec « la vérification de santé de la passerelle nécessite un 200 littéral » : le pod est Ready, le service backend ne l'est pas. La solution consiste à utiliser un chemin `liveness_probe` qui
   répond directement par 200 (lab 10) — trouvez-en un en essayant des chemins candidats lors du port-forward avec le
   même `curl` et choisissez-en un qui renvoie `200` sans redirection. *La façon dont l'image actuelle et le HealthCheckPolicy (ajouté au socle le 2026-08-17, après la version de référence) produisent réellement une
   erreur 503 n'a pas été mesurée sur LobeChat.*

   > Un certificat géré par Google flambant neuf et un Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement
   > avant que HTTPS ne réponde, et le certificat jusqu'à une heure. Ne diagnostiquez pas le module
   > pendant cette fenêtre — utilisez plutôt le port-forward.

2. **Ouvrez l'application.** Accédez à `$URL` (ou à `http://localhost:3210` via le port-forward). Il n'y a
   **pas de connexion** : en mode stockage client, LobeChat n'a pas de comptes utilisateurs sur le serveur. Pour chatter,
   ouvrez les paramètres, choisissez un fournisseur de modèles et collez **votre propre** clé API — elle est stockée uniquement
   dans votre navigateur et le module n'a généré aucun secret. Envoyez un message pour confirmer que
   le fournisseur répond. *Comportement du produit LobeChat issu de la documentation du module ; non
   testé dans l'enregistrement de test.*

   Deux conséquences à garder à l'esprit pour tous les labs suivants :

   - **Le déploiement ne contient aucune donnée utilisateur.** Effacer le stockage de votre navigateur ou ouvrir l'URL dans
     un autre navigateur démarre sur un LobeChat vide. C'est pourquoi les labs 7, 13, 14 et 17 n'ont
     rien de LobeChat à protéger.
   - **L'URL est ouverte sur Internet.** Quiconque la trouve peut charger l'interface. Cela ne vous coûte
     rien tant que les utilisateurs apportent leurs propres clés, mais dès que vous ajoutez une clé de fournisseur côté serveur
     (lab 5), chaque visiteur la consomme — protégez d'abord l'application avec `ACCESS_CODE` (lab 5) ou IAP
     (lab 20).

3. **Voyez ce que la version de référence a provisionné.** Exécutez chaque élément et associez-le à la description de la tâche 1 :

   ```bash
   # Workload, autoscaler, disruption budget, update strategy
   kubectl get deploy,hpa,pdb -n "$NS"
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # RollingUpdate

   # Containers in the pod: LobeChat only — no Cloud SQL proxy, no sidecars
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'

   # The probes the pod actually runs
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'   # / /

   # What LobeChat was told (names and plain values from the pod spec; no exec needed)
   kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"="}{.value}{"\n"}{end}'

   # Buckets and secrets
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Attendu : un conteneur ; des chemins de sonde `/` et `/` ; l'environnement transporte les variables de plateforme du socle
   (telles que `GKE_SERVICE_URL` avec votre URL `https://<a-b-c-d>.nip.io`) et,
   parce que le socle les injecte même sans base de données, des entrées `DB_*` vides ou de substitution
   que LobeChat ignore ; un bucket `gcs-$SERVICE-backups` ; et aucun secret d'application.
   *La configuration « sans base de données » (pas de proxy, pas de jobs, substitut `DB_*`) a été vérifiée sur Homepage_GKE
   (exécution représentative du 2026-11-18).*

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
| `resource_labels` | `{}` | Oui | Libellés clés-valeurs appliqués à toutes les ressources. (ex. &#123; environment = "dev", team = "platform" }) |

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `… - GKE Dashboard (…)` pour ce service. Google envoie un e-mail de vérification aux nouvelles adresses de notification. *Vérifié sur `App_GKE`, groupe 2 ; non réexécuté sur LobeChat.*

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
| `application_name` | `"lobechat"` | **Non** | Identifiant interne de l'application. Utilisé dans les noms de déploiement Kubernetes, Artifact Registry et Secret Manager. (par ex. 'lobechat') |
| `application_display_name` | `"LobeChat"` | Oui | Nom convivial (lisible par l'humain) de l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance. (par ex. 'LobeChat') |
| `application_description` | voir `variables.tf` | Oui | Brève description de l'objectif de l'application. (par ex. 'Interface de chat LLM LobeChat sur GKE') |
| `application_version` | `"latest"` | Oui | Tag d'image LobeChat pour le suivi des déploiements. 'latest' désigne la version fixe 1.143.3. (par ex. 'latest', '1.143.3') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "LobeChat (lab)"                    # shows up in the dashboard title
application_description  = "LobeChat lab deployment"           # documentation only
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Mise à jour**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "LobeChat (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Vérifié sur `App_GKE`, groupe 3 ; non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-1}

- **Montée de version :** définissez `application_version = "1.0.1"`. Surveillez **Cloud Build → History** pour un nouveau build, puis confirmez le nouveau tag : `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. Les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pulled).

#### Points de vigilance {#watch-out-for-1}

- Une montée de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La version de référence utilise la stratégie **RollingUpdate** (rien n'est monté), de sorte qu'un déploiement de version démarre le nouveau pod avant que l'ancien ne s'arrête — pas d'interruption, mais pendant un court instant deux versions desservent le trafic.
- Le module transforme `latest` en la version fixe 1.143.3, la dernière de cette image, de sorte que deux builds de celle-ci sont identiques.

#### Rétablir {#revert-1}

```hcl
application_display_name = "LobeChat"
application_description  = "LobeChat — LLM chat UI on GKE Autopilot"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et apprendre quels paramètres d'exécution ne sont appliqués que lors de la création de la charge de travail.

**Vous allez :** augmenter le seuil minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration de l'équilibreur de charge · modifier la taille du pod et voir son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de processeur/mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour un provisionnement d'infrastructure seul. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active le dimensionnement automatique vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot afin de réduire les coûts. |
| `container_image_source` | `"custom"` | **Non** | Détermine la manière dont l'image de conteneur est sourcée. LobeChat est livré sous forme de build CUSTOM léger (FROM lobehub/lobe-chat) de sorte que l'image a une version épinglée et est mise en miroir dans Artifact Registry ; conservez 'custom'. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Doit être d'au moins 1 pour GKE. **Fixé à 1 sur ce module :** le wrapper LobeChat le force à 1 avant que le socle ne le voie (`lobechat.tf`), de sorte que toute autre valeur ne change rien. |
| `max_instance_count` | `3` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. |
| `container_image` | `""` | Oui | URI de l'image de conteneur. Laissez vide pour utiliser l'image LobeChat par défaut. (par ex. 'us-docker.pkg.dev/my-project/my-repo/lobechat:latest') |
| `container_port` | `3210` | Oui | Port TCP sur lequel le serveur Next.js de LobeChat écoute à l'intérieur du conteneur. Par défaut : 3210. |
| `container_resources` | see `variables.tf` | Yes | Limites de ressources en processeur et en mémoire pour le conteneur LobeChat. Le processus Next.js SSR de LobeChat (ainsi que les dépendances de rendu pdfjs-dist/canvas) provoque des erreurs OOM en deçà de 512 Mio (observé : « FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory », CrashLoopBackOff) — 1 Gio est le minimum pour un démarrage stable. |
| `timeout_seconds` | `60` | Oui | Nombre maximal de secondes pendant lesquelles l'équilibreur de charge attend la réponse d'un pod backend. Plage valide : 0–3600. (par exemple, 60) |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' ou 'h2c'. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. Recommandé pour éviter les limites de taux (rate limits) de Docker Hub. |
| `enable_cloudsql_volume` | `false` | Yes | Injecte un sidecar Cloud SQL Auth Proxy. LobeChat n'utilise pas de base de données — laissez à false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Chemin du système de fichiers pour le socket Unix Cloud SQL Auth Proxy. Non utilisé par LobeChat. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (a long streamed answer stays open)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "2Gi"          # never below 1Gi: LobeChat's Next.js server runs out of heap at 512Mi
  cpu_request  = "500m"
  mem_request  = "1Gi"          # mem_request — a misspelt key is silently dropped
}
min_instance_count = 2          # try it: it changes nothing on this module (see Verify)
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place, et le pod est remplacé par la nouvelle taille. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 5  REPLICAS 1
kubectl get pods -n "$NS" -l app="$APP"                               # still one pod

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : `MAXPODS` suit le nouveau plafond mais `MINPODS` reste à **1** — le wrapper LobeChat remplace `min_instance_count` par 1 avant que le socle ne construise le HPA, de sorte que la valeur du formulaire n'arrive jamais (lue depuis `LobeChat_GKE/lobechat.tf` ; *code uniquement*). Les colonnes de ressources affichent les tailles que vous avez définies (`2` CPU / `2Gi` ; Autopilot peut arrondir une taille à la hausse vers une valeur autorisée) : le pod est remplacé par la nouvelle taille. Les requests sont égales aux limites, car la configuration LobeChat ne transmet que `cpu_limit` et `memory_limit`. *Lu depuis le code (`App_GKE/container_sizes.tf`).*

#### Pour aller plus loin {#explore-further-2}

- **Vérifier la protection du plan (plan guard) :** définissez `enable_vertical_pod_autoscaling = true`. Le minimum effectif étant de 1, la protection VPA du socle (qui ne se déclenche que pour un minimum supérieur à 1) ne s'oppose pas à l'opération : l'apply réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa` et `kubectl get hpa -n "$NS"` affiche **No resources found** — le VPA remplace le HPA, de sorte que LobeChat ne monte plus du tout en charge (scale out). *Comportement de la protection vérifié sur `App_GKE` ; non retesté sur LobeChat.*
- **Observer la montée en charge (scale out) du HPA :** le serveur de LobeChat relaie principalement des réponses de modèles en flux (streaming), si bien que l'utilisation du processeur reste faible et qu'un second pod apparaît rarement de lui-même. *Non mesuré.*
- **Image pré-assemblée :** `container_image_source = "prebuilt"` avec un `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image pré-assemblée (par exemple `lobehub/lobe-chat:<tag>`) doit écouter sur `container_port` (3210) et répondre au chemin de la sonde, faute de quoi le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` sont applicables **uniquement à la création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- `min_instance_count` est **fixé à 1** ici ; la seule façon d'exécuter davantage de pods est d'utiliser le plafond du HPA associé à la charge.
- Sur Autopilot, vous payez pour les **requêtes**. Laisser les requêtes non définies les rend égales aux limites.
- Ne définissez jamais `memory_limit` en deçà de `1Gi` : la description de la variable elle-même indique que le serveur Next.js entre dans une boucle de plantage (crash-looping) avec l'erreur *"JavaScript heap out of memory"* à 512 Mio.

#### Rétablir {#revert-2}

```hcl
max_instance_count = 3
timeout_seconds    = 60
container_resources = { cpu_limit = "500m", memory_limit = "1Gi" }
min_instance_count = 1
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques supplémentaires injectées dans le conteneur LobeChat. Utilisez ceci pour des surcharges optionnelles telles que ACCESS_CODE (contrôle d'accès) ou des valeurs par défaut de fournisseurs. (par ex. &#123; LOBECHAT_DEFAULT_THEME = "dark" }) |
| `secret_environment_variables` | `{}` | Oui | Références de secrets Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret Secret Manager. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Yes | Secondes à attendre après la création d'un secret avant de continuer. (ex. : 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/"     # sentinel replaced with the service URL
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
# Values the app sees (needs a shell in the image — not verified on LobeChat; the pod-spec read below does not)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/ / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

Un pod qui est `1/1 Running` constitue en soi une preuve ici : un `secretKeyRef` impossible à résoudre empêche un pod de démarrer. LobeChat ignore les variables `LAB_*` ; elles servent uniquement à démontrer la transmission. *Vérifié sur `App_GKE`, Groupe 5 ; non retesté sur LobeChat.*

**Les paramètres LobeChat auxquels ce groupe est réellement destiné.** LobeChat lit sa configuration côté serveur à partir de variables d'environnement ; c'est donc dans ce groupe que vous configurez l'application elle-même :

```hcl
environment_variables = {
  ACCESS_CODE = "<a-shared-password>"       # LobeChat asks for it before anyone can chat; the name has
}                                           # no credential suffix, so it stays a plain env var — use
                                            # secret_environment_variables if you want it out of the pod spec
secret_environment_variables = {
  OPENAI_API_KEY = "lab-openai-key"         # a provider key held on the SERVER, shared by every user
}
```

`ACCESS_CODE` et les variables de clés de fournisseurs (`OPENAI_API_KEY` et ses équivalents) sont les paramètres propres à LobeChat, nommés dans les commentaires du module et dans la version précédente de ce guide ; *le module ne les définit pas et leur effet n'a pas été testé ici*. Vérifiez les noms de variables par rapport à la version de LobeChat que vous déployez.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.
- Après avoir ajouté `ACCESS_CODE`, ouvrez `$URL` dans une fenêtre de navigation privée : LobeChat doit demander le code avant de vous autoriser à discuter.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- **Une clé de fournisseur côté serveur sur une URL publique est consommée par quiconque la découvre.** Ajoutez `ACCESS_CODE` ou placez l'application derrière IAP (Lab 20), lors de la même mise à jour qui ajoute la clé.
- Les valeurs mises à jour atteignent le Secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'en cas de redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms (namespace) de LobeChat avec une NetworkPolicy et affiner l'arrêt, le délai de déploiement et l'affinité de service, tout en maintenant le fonctionnement du chemin via la Gateway.

**Vous allez :** activer la segmentation réseau ; prouver que LobeChat continue de desservir le trafic via la Gateway et n'est plus accessible depuis d'autres espaces de noms ; affiner le délai de grâce (grace period), le délai d'attente du déploiement (rollout timeout) et l'affinité de session.
**Temps :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le service mesh nécessite Cloud Service Mesh — tous deux optionnels et non requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active Multi-Cluster Services en créant un ServiceExport. Nécessite la fonctionnalité GKE Hub MCS. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de service mesh Istio pour l'espace de noms de l'application. Nécessite Cloud Service Mesh ou Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **No** | Type de charge de travail (workload) Kubernetes. LobeChat est sans état (stateless) ; utilisez 'Deployment'. |
| `termination_grace_period_seconds` | `30` | Oui | Nombre de secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. |
| `enable_network_segmentation` | `false` | **Non** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre réplicas. Recommandé pour les déploiements durcis. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. |
| `namespace_name` | `""` | **Non** | Espace de noms Kubernetes pour les ressources de l'application. Laissez vide pour une génération automatique. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"None"` | Yes | Mode d'affinité de session pour le Service Kubernetes. LobeChat est sans état (stateless) ; utilisez 'None' pour une répartition homogène de la charge. |
| `deployment_timeout` | `1800` | Oui | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. |
| `deployment_strategy` | `null` | **No** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrêt complet de l'ancien Pod avant le démarrage du nouveau). Laissez à null pour une déduction automatique : Recreate pour les applications s'appuyant sur NFS, RollingUpdate dans les autres cas. **Transmis au socle** (depuis le 18/11/2026) — l'ancien texte du formulaire indiquait qu'il n'était pas référencé ; ce n'est plus vrai. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod (pod template) change (délai de grâce), de sorte que LobeChat bascule vers un nouveau pod (RollingUpdate — sans coupure). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# The Gateway path still works (same status code as in Task 2)
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.sessionAffinity}{"\n"}'                         # ClientIP
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages de l'équilibreur de charge de Google et des sondes de santé, ainsi que le trafic DNS, en plus des règles de trafic sortant (egress) pour les services de données pris en charge par le socle. Les appels sortants de LobeChat s'adressent aux fournisseurs de modèles sur Internet ; la question de savoir si la politique les autorise détermine si le chat fonctionne toujours — envoyez un message dans l'interface utilisateur après l'apply. *Vérifié sur `Odoo_GKE`, Groupe 6 (structure de la politique, chemin LB conservé) ; non retesté sur LobeChat.* *Le trafic sortant de LobeChat vers les fournisseurs sous l'effet de la politique n'a pas été testé.*

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre LobeChat directement — la connexion doit expirer (timeout) :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Lisez les règles de trafic sortant (egress) et notez qu'il n'y a pas de règle Cloud SQL : LobeChat n'a pas de base de données.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- La stratégie inférée est `RollingUpdate` pour LobeChat (pas de NFS). C'est sans danger ici car les pods ne partagent rien ; `Recreate` ne ferait qu'ajouter un écart. Vérifiez avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- `session_affinity = "ClientIP"` sur le Service a peu d'effet derrière la Gateway, qui répartit elle-même la charge entre les pods ; de toute façon, LobeChat ne conserve aucune session côté serveur.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Attribuer à chaque réplica son propre disque de blocs persistant en faisant passer la charge de travail à un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en un StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod et relire le marqueur depuis le pod de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | Active les modèles de PVC dans le StatefulSet. LobeChat est sans état (stateless) — laissez à null. |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille de stockage pour chaque PVC du StatefulSet. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. (ex. : '10Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers pour le PVC par pod. Utilisé uniquement lorsque stateful_pvc_enabled est défini sur true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) pour le StatefulSet. Laissez à null pour utiliser les valeurs par défaut du module. |
| `stateful_pod_management_policy` | `null` | Oui | Politique de gestion des pods pour le StatefulSet ('OrderedReady' ou 'Parallel'). |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour pour le StatefulSet ('RollingUpdate' ou 'OnDelete'). |
| `stateful_fs_group` | `0` | Oui | GID défini comme fsGroup au niveau du pod dans le contexte de sécurité du StatefulSet. Définissez sur 0 pour ne pas le définir. |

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
stateful_fs_group              = 1000            # any non-zero GID: kubelet adds it to the pod's processes and group-owns the disk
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata            # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # still serving
```

*Vérifié sur `App_GKE`, Groupe 7 (écriture–redémarrage–lecture) ; non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` avec `enable_nfs = true` (Lab 13) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue en même temps que les paramètres de taille et de chemin associés s'ils sont manquants.
- Si le HPA venait à passer à un deuxième pod, `$SERVICE-1` ne démarre qu'une fois que `-0` est Ready (`OrderedReady`) et obtient son **propre** PVC `data-$SERVICE-1` — le stockage par pod n'est pas du stockage partagé (utilisez NFS, Lab 13, pour cela). Sur LobeChat, la limite basse est fixée à 1 (Lab 4), vous ne pouvez donc pas forcer ce comportement depuis le formulaire.

#### Points de vigilance {#watch-out-for-5}

- **LobeChat n'a pas besoin de cela.** En mode de stockage côté client, il n'écrit rien que vous souhaitiez conserver ; ce lab met en pratique la fonctionnalité du socle sur un pod LobeChat. Les étapes `exec` supposent que l'image intègre `sh`, `df` et `cat` — *non vérifié sur LobeChat*.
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

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner les totaux de processeurs, de mémoire et d'objets que l'espace de noms peut consommer, avec un dimensionnement suffisant pour permettre les déploiements progressifs (rollouts) normaux.

**Vous allez :** créer un objet ResourceQuota avec une marge de sécurité · lire l'utilisation en direct associée · constater que le plan refuse une valeur de mémoire sous forme de nombre entier brut.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms pour limiter la consommation totale de ressources. |
| `quota_cpu_requests` | `""` | Oui | Requêtes CPU totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota. (ex. : '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Limites CPU totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. (ex. : '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods. Laissez vide pour ne pas appliquer de quota. Doit utiliser un suffixe d'unité binaire (ex. : '8Gi', '16384Mi'). |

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

Attendu : `Used` indique le pod LobeChat en cours d'exécution (il n'y a pas de proxy sidecar) bien en deçà de `Hard`. Dimensionnez le quota pour au moins l'équivalent des requêtes de **deux** pods afin qu'un pod de débordement RollingUpdate puisse toujours être admis. *Vérifié sur `App_GKE`, Groupe 8 ; non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par exemple `quota_cpu_requests` égal à la valeur utilisée) et effectuez une modification de version ou un `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surcapacité (surge) est refusé (`kubectl get events -n "$NS" | grep -i quota` affiche `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota comptabilise **chaque** pod de l'espace de noms, y compris les jobs d'initialisation, le CronJob de sauvegarde et les services additionnels (Lab 11). Dimensionnez pour le pic, et non pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les déploiements progressifs (deadlock).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Maintenir l'application accessible pendant les perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition topologique (topology spread constraints) et les observer sur la spécification du pod · découvrir quelles valeurs de PDB bloquent indéfiniment les drainages.
**Durée :** 20 min · **Coût :** un second pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée un PodDisruptionBudget pour limiter l'indisponibilité simultanée des pods lors de perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Oui | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équitable entre les zones. Recommandé pour la production avec min_instance_count > 1. |
| `topology_spread_strict` | `false` | Oui | Lorsque défini sur true, utilise 'DoNotSchedule' si la contrainte de répartition ne peut pas être satisfaite. Utilisé uniquement lorsque enable_topology_spread est true. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # the default
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

LobeChat exécute **un** seul pod (la limite basse est fixée à 1, Lab 4), ce lab montre donc principalement ce qu'un PDB fait sur un unique réplica.

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod intègre les contraintes de répartition (spread constraints), de sorte que LobeChat bascule vers un nouveau pod. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 0
kubectl get pods -n "$NS" -l app="$APP" -o wide            # one pod; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

`ALLOWED DISRUPTIONS 0` est le point clé : avec un seul pod et `minAvailable: 1`, Kubernetes peut ne pas expulser ce pod volontairement, de sorte qu'une purge de nœud (drain) ou une mise à niveau GKE attend qu'il se libère. Le module crée le PDB parce que `max_instance_count` est supérieur à 1, et non parce que plusieurs pods sont en cours d'exécution. *Vérifié sur `App_GKE`, Groupe 9 — contraintes de répartition ; non réexécuté sur LobeChat.* L'arithmétique du PDB relève du comportement de Kubernetes ; *non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `enable_pod_disruption_budget = false` : le PDB est supprimé et une purge de nœud (drain) peut expulser immédiatement le pod unique — une courte interruption plutôt qu'un drainage bloqué. Pour une interface de chat sans état, c'est souvent le meilleur compromis.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant chaque réplica bloquerait définitivement le drainage des nœuds.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas en cours d'exécution bloque toute purge volontaire. Sur LobeChat, c'est l'état par défaut dès que le HPA n'a pas étendu les réplicas.
- La répartition par topologie (topology spread) n'a d'importance qu'avec plus d'un pod ; avec un seul pod, elle est enregistrée dans la spécification du pod et ne change rien.

#### Rétablir {#revert-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** Ajuster les sondes qui déterminent quand un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** configurer les délais des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) ciblant l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Non utilisé sur ce module : les sondes de vivacité et de disponibilité (readiness), ainsi que la vérification de santé de la Gateway qui les reflète, proviennent de l6iveness_probe, que la configuration de l'application LobeChat transmet au socle. Modifier cette valeur ne change rien sur le pod. Configurez l6iveness_probe à la place. |
| `startup_probe_config` | voir `variables.tf` | Oui | Non utilisé sur ce module : la sonde de démarrage (startup probe) provient de startup_probe, que la configuration de l'application LobeChat transmet au socle. Modifier cette valeur ne change rien sur le pod. Configurez startup_probe à la place. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Sonde de démarrage transmise à LobeChat_Common, puis de là au pod. Valeur par défaut : HTTP `/` sur le port 3210, délai initial 10 s, période 10 s, 6 échecs autorisés. |
| `liveness_probe` | voir `variables.tf` | Oui | Sonde de vivacité transmise à LobeChat_Common. Pilote les sondes de vivacité **et** de disponibilité (readiness) du pod ainsi que la vérification de santé de la Gateway (qui nécessite un code 200 explicite). Valeur par défaut : HTTP `/`, délai initial 15 s, période 30 s, 3 échecs. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Sur LobeChat, les sondes sont `startup_probe` et `liveness_probe`.** Le socle récupère la sonde de démarrage, les sondes de vivacité et de disponibilité, ainsi que la vérification de santé de la Gateway qui les reflète, à partir de la configuration de l'application LobeChat, que ce module construit à partir de ces deux variables. `startup_probe_config` et `health_check_config` apparaissent sur le formulaire mais n'y modifient rien. Conservez le chemin `/` à moins d'avoir mesuré (Tâche 2, étape 1) qu'un autre chemin renvoie un code 200 explicite au niveau du pod.

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"     # must answer a literal 200 for the Gateway health check
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"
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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod est modifié (déploiement d'un nouveau rollout), un test de disponibilité et une règle d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (tests de disponibilité) indique que le test réussit depuis plusieurs régions — ou échoue, si `/` renvoie une redirection que le testeur n'accepte pas. *Vérifié sur `App_GKE`, Groupe 10 ; non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-8}

- Définissez `health_check_config` sur un chemin différent et appliquez à nouveau (re-apply) : les sondes du pod ne changent pas. C'est la variable inerte décrite ci-dessus.
- Cassez intentionnellement la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité (uptime check) n'est créé que lorsque l'point de terminaison (endpoint) possède un hôte public stable. La configuration de base de LobeChat en a un (l'hôte `nip.io` de la Gateway). Lorsque la Gateway est désactivée, elle nécessite un Service LoadBalancer avec `reserve_static_ip = true` ; sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait le kubelet mais fait échouer le test de santé de la Gateway (qui exige un 200 littéral). L'enregistrement du test montre que `/` a répondu **307** sur LobeChat — voir la tâche 2, étape 1.

#### Rétablir {#revert-8}

```hcl
startup_probe  = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10,
                   timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }
liveness_probe = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15,
                   timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous ferez :** l'ajout d'une chaîne ordonnée de jobs d'initialisation (LobeChat n'en fournit aucun) · l'ajout d'un CronJob et son exécution à la demande · l'ajout d'un sibling `nginx` appelé depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes à exécuter avant l'application. LobeChat ne nécessite aucun job d'initialisation. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce job — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une attente de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les jobs d'initialisation s'y achèvent avant la création du Service. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées (par exemple, pour la gestion périodique du cache). |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires. La suppression d'une entrée disposant d'un persistent_volume entraîne la suppression de ce disque ainsi que de ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # LobeChat has no default jobs to restate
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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="NGINX_URL")].value}{"\n"}'   # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(async r=>console.log(r.status,(await r.text()).slice(0,40)))"
# 200 <!DOCTYPE html>...
```

*Vérifié sur `App_GKE`, groupe 11 ; non rejoué sur LobeChat.* L'ajout de `additional_services` modifie le modèle de pod, ce qui entraîne le basculement de LobeChat vers un nouveau pod.

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- LobeChat ne fournissant aucun job d'initialisation, `initialization_jobs` ne contient que les vôtres. Les jobs dotés de `needs_db = true` (la valeur par défaut du socle) n'ont aucune base de données à joindre sur ce module — définissez `needs_db = false`.
- LobeChat ignore `NGINX_URL` ; le sibling sert uniquement à démontrer l'URL injectée. L'appel `node -e` suppose que le Node.js de l'image dispose de `fetch` (Node 18+) — *non vérifié sur cette image*.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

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

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatisés. |
| `github_repository_url` | `""` | Yes | URL HTTPS complète du dépôt GitHub. Requis lorsque enable_cicd_trigger est défini à true. |
| `github_token` | `""` | Yes | Jeton d'accès personnel GitHub (Personal Access Token). Requis lorsque enable_cicd_trigger est défini à true. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. Alternative à github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du déclencheur. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré par Google. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

#### Étape 2 — Appliquer {#step-2--apply-10}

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

*Vérifié sur `App_GKE`, groupe 12 ; non rejoué sur LobeChat.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestation **et** que le cluster examine les images. Ces deux paramètres sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), puis s'appliquent à l'ensemble des pods du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous définiriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez à l'aide de `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, envoyez un commit (push) et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) ainsi qu'un espace de noms par étape ; les promotions vers `prod` nécessitent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestataire de la politique, y compris lors des retours arrière. `Services_GCP` possède son propre attestataire, l'image de cette application est donc refusée tant qu'il ne l'a pas signée également. Ne testez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus `image policy webhook`.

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

> **Objectif :** Monter le partage NFS partagé où l'application écrit, prouver que les fichiers surviennent à un remplacement de pod, et constater que la VM NFS fournit également Redis.

**Vous ferez :** l'activation de NFS et son montage sur un chemin de votre choix · l'écriture, le redémarrage et la lecture · l'observation du changement de stratégie de mise à jour · la définition de la date limite du Job.
**Temps :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS). LobeChat est sans état et ne nécessite pas NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Chemin du système de fichiers pour le montage NFS à l'intérieur du conteneur. Utilisé uniquement lorsque enable_nfs est à true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume pour le montage NFS. (ex. : 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Nom de base pour la machine virtuelle GCE NFS intégrée (inline) lorsqu'aucun serveur existant n'est trouvé. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (avertissement : `enable_nfs` ne tolère pas les mises à jour sans risque). Le modèle de pod intègre le volume NFS et, NFS étant désormais monté, la stratégie de mise à jour déduite passe à `Recreate`, ce qui entraîne une courte interruption pour LobeChat. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# The strategy followed the mount, and the NFS server is the shared VM
kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'      # Recreate
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Vérifié sur `App_GKE`, groupe 13 — montage déplacé et cycle écriture–redémarrage–lecture prouvé ; non rejoué sur LobeChat.* Les étapes `exec` supposent que l'image embarque `sh`, `df` et `cat` — *non vérifié sur LobeChat*.

#### Pour aller plus loin {#explore-further-11}

- Lorsque NFS est actif, `enable_redis = true` (lab 15) possède un hôte par défaut — le serveur NFS exécute également Redis. Lorsque NFS est désactivé et en l'absence de `redis_host`, le même paramètre fait échouer le plan.
- Désactivez à nouveau NFS et la stratégie déduite revient à `RollingUpdate` — vérifiez `.spec.strategy.type`.

#### Points de vigilance {#watch-out-for-11}

- **LobeChat n'écrit rien ici.** En mode de stockage côté client, ses données résident dans le navigateur de chaque utilisateur, de sorte que le partage reste vide à moins d'y déposer des fichiers. N'activez pas NFS en pensant qu'il conservera les discussions.
- Montez le partage là où l'application **écrit réellement**. Un montage au mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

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

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `false` | **Non** | Contrôle si le module provisionne des buckets GCS. LobeChat est sans état et ne requiert généralement aucun stockage persistant. |
| `storage_buckets` | `[]` | **No** | Configurations des buckets Cloud Storage. Utilisé uniquement lorsque create_cloud_storage est à true. |
| `gcs_volumes` | `[]` | **No** | Volumes GCS Fuse à monter à l'intérieur du conteneur. |
| `manage_storage_kms_iam` | `false` | **No** | Crée le trousseau de clés KMS CMEK et accorde le rôle d'chiffreur/déchiffreur au compte de service GCS. |
| `enable_artifact_registry_cmek` | `false` | **No** | Crée une clé KMS pour Artifact Registry et active le chiffrement CMEK des images de conteneurs. |
| `max_images_to_retain` | `7` | Oui | Nombre maximal d'images de conteneur à conserver dans Artifact Registry. Définissez sur 0 pour désactiver. |
| `delete_untagged_images` | `true` | Yes | Supprime automatiquement les images sans tag d'Artifact Registry.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |
| `image_retention_days` | `30` | Yes | Nombre de jours après lesquels les images peuvent être supprimées d'Artifact Registry. Définissez à 0 pour désactiver.  REMARQUE : cela s'applique UNIQUEMENT à un dépôt créé de manière intégrée (inline). Dans un déploiement basé sur un socle (Foundation), Services_GCP fournit un Artifact Registry PARTAGÉ et gère sa politique de nettoyage ; cette valeur n'a donc AUCUN effet dans ce cas (vérifié en conditions réelles : définir 7 jours a laissé la politique du dépôt à 30 jours, la valeur par défaut de Services_GCP). |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
create_cloud_storage = true            # off by default for LobeChat
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the container's non-root user — use the uid you read below
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<APP_UID>", "gid=<APP_UID>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

Recherchez l'uid sous lequel LobeChat s'exécute avant de soumettre (il est défini par l'image en amont, et non par ce module ; *la commande suppose que l'image dispose d'un binaire `id` — non vérifié sur LobeChat*) :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne résistent pas aux mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket** et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, groupe 14 (en tant qu'uid 999) ; non rejoué sur LobeChat.* LobeChat lui-même n'écrit rien dans le bucket.

#### Pour aller plus loin {#explore-further-12}

- Retirez les options `uid`/`gid`/mode et écrivez à nouveau. Sur un Deployment, le montage appartient alors à root et un processus non root obtient typiquement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela a fonctionné lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** Découvrir précisément quelles variables Redis le module injecte, avec et sans mot de passe, et pourquoi LobeChat maintient Redis désactivé.

**Vous ferez :** la modification du port Redis · la configuration de `redis_auth` pour observer la disparition de `REDIS_URL` et l'apparition de `REDIS_AUTH` sous forme de secret.
**Temps :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** Redis est **désactivé** par défaut pour LobeChat et doit le rester ; n'effectuez ce lab que pour lire les variables, et rétablissez la configuration immédiatement après. **Remarque :** avec `enable_nfs = false` (valeur par défaut de LobeChat) et en l'absence de `redis_host`, `enable_redis = true` est refusé lors du plan, car l'hôte Redis par défaut est le serveur NFS — définissez `enable_nfs = true` (lab 13) pour toute la durée du lab.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Injecte `REDIS_HOST`, `REDIS_PORT` et (sans mot de passe) `REDIS_URL`. Nécessite un hôte : `redis_host`, ou NFS (vérification au moment du plan). LobeChat en mode de stockage côté client ne lit aucune de ces variables — laissez à false. (L'ancien texte du formulaire décrivait la limitation de débit, la détection de bots et un sidecar `127.0.0.1` ; rien de tout cela n'existe dans ce module.) |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis. Laissez vide pour utiliser la valeur par défaut du socle, à savoir le Redis du serveur NFS partagé (lequel nécessite `enable_nfs = true`) ; l'ancien texte du formulaire indique 127.0.0.1, que le socle n'utilise pas. (par ex., '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute (par ex. '6379'). |
| `redis_auth` | `""` | Yes | Mot de passe d'authentification pour le serveur Redis. Laisse vide si Redis ne requiert pas d'authentification. Traité comme sensible. Définir une valeur MODIFIE également ce que le module socle injecte : tant qu'il est vide, le module socle injecte REDIS_URL (redis://host:port) ; une fois défini, le module socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne soit jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true                        # off by default for LobeChat
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le Secret des secrets explicites est mis à jour et le pod est redémarré (et, NFS étant désormais monté, la stratégie de mise à jour déduite devient `Recreate`). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` et sans mot de passe, `REDIS_URL=redis://<nfs-ip>:<port>` est présent et `REDIS_AUTH` est absent ; la configuration de base de LobeChat ne comporte aucun de ces éléments. *Vérifié sur `App_GKE`, groupe 15 ; non rejoué sur LobeChat.*

**Est-ce que LobeChat l'utilise ?** Non. En mode de stockage client, le serveur LobeChat ne conserve aucun état, et rien dans le module ne lui indique d'utiliser Redis ; les variables resteraient non lues dans l'environnement du pod. *D'après le code du module (`LobeChat_Common` ne définit aucun paramètre Redis) ; non testé sur LobeChat.*

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le comportement par défaut de LobeChat.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis managé — toujours sans effet sur LobeChat.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et l'échec ne se produit qu'au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** comprendre la configuration « sans base de données » de LobeChat et les mécanismes de contrôle qui garantissent sa cohérence.

**Vous allez :** confirmer qu'il n'y a pas de base de données, d'utilisateur ou de proxy Cloud SQL · voir le plan refuser la rotation et le proxy · apprendre quels champs de ce groupe n'ont aucun effet sur LobeChat.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Type de base de données Cloud SQL. LobeChat n'utilise pas de base de données — cela doit rester 'NONE'. |
| `application_database_name` | `"lobechatdb"` | Yes | Nom de la base de données. Non applicable à LobeChat. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"lobechatuser"` | Yes | Utilisateur de la base de données. Non applicable à LobeChat. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **No** | Longueur du mot de passe de la base de données généré aléatoirement. Non utilisé par LobeChat. Plage valide : 16–64. AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS d'exécution rompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours la précédente, et l'ancienne version est détruite, il n'y a donc pas de retour arrière. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit relancé manuellement (il est idempotent). Ce n'est PAS le même chemin que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de longueur ne comporte aucune étape de propagation. Définissez-la une seule fois, lors du premier apply. |
| `enable_postgres_extensions` | `false` | Yes | Active les extensions PostgreSQL. Non applicable à LobeChat. |
| `postgres_extensions` | `[]` | Yes | Extensions PostgreSQL à installer. Non applicable à LobeChat. |
| `enable_mysql_plugins` | `false` | Yes | Active les plugins MySQL. Non applicable à LobeChat. |
| `mysql_plugins` | `[]` | Yes | Plugins MySQL à installer. Non applicable à LobeChat. |
| `enable_auto_password_rotation` | `false` | Yes | Active la rotation automatique des secrets. Non applicable à la clé de session de LobeChat. |
| `rotation_propagation_delay_sec` | `90` | Oui | Secondes à attendre après une rotation de secret avant de redémarrer les pods (par ex., 90). |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type = "NONE"` est la valeur par défaut de LobeChat et **doit** le rester : le module ajoute sa propre vérification au moment du plan qui refuse toute autre valeur (*"LobeChat does not use a database"*), car le mode de stockage client conserve les discussions dans le navigateur et le mode de base de données serveur optionnel de LobeChat n'est pas câblé par ce module. Avec `database_type = "NONE"`, le socle ne crée aucune
base de données, aucun utilisateur, aucun secret de mot de passe, aucun sidecar proxy et aucun job de base de données. Ainsi,
`application_database_name`, `application_database_user` et `database_password_length` ne
changent rien ; les paires `postgres_extensions` et `mysql_plugins` n'ont aucune base de données sur laquelle agir ; les
alias `db_*_env_var_name` n'ont aucune connexion à associer par alias ; et `rotation_propagation_delay_sec` n'est
lu que par la rotation.

#### Étape 1 — Configurer {#step-1--configure-14}

Soumettez, un par un, chacun de ces éléments et lisez l'erreur du plan :

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Chacun échoue au plan avec un message nommant `database_type` `"NONE"` ; rien ne change.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*Vérifié sur Homepage_GKE (exécution représentative du 2026-11-18), la référence pour la configuration « sans base de données » sur GKE ; non réexécuté sur LobeChat.* Les deux mécanismes de contrôle se trouvent dans la validation du socle (`App_GKE/validation.tf`).

#### Points de vigilance {#watch-out-for-14}

- **Ne modifiez pas `database_type`.** Un moteur Cloud SQL créerait une base de données que LobeChat ne lit jamais, ajouterait un sidecar proxy et des jobs de base de données, et activerait la rotation et les sauvegardes pour rien.

#### Rétablir {#revert-14}

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** comprendre pourquoi la sauvegarde de base de données du socle n'a rien à sauvegarder sur LobeChat, et ce que le groupe contrôle toujours.

**Vous allez :** confirmer qu'il n'y a pas de CronJob d'export · voir que `backup_retention_days` n'a
rien sur quoi agir · voir le plan refuser un import. **Temps :** 10 min · **Coût :** aucun ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron pour les jobs de sauvegarde. LobeChat est sans état ; cela s'applique uniquement si des sauvegardes sont configurées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde dans le bucket GCS de sauvegarde. |
| `enable_backup_import` | `false` | **No** | Déclenche un job d'import unique pendant le déploiement. Non applicable à LobeChat. |
| `backup_source` | `"gcs"` | Yes | Type de source de sauvegarde. Non applicable à LobeChat. |
| `backup_format` | `"sql"` | Yes | Format de fichier de sauvegarde. Non applicable à LobeChat. |
| `backup_uri` | `""` | **No** | Inutilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket des sauvegardes. |

**Ce qui s'applique ici.** Le CronJob d'export, sa planification et l'import fonctionnent tous sur une base de données Cloud SQL ou, pour un site sans base de données, sur un disque qui lui est propre, le disque partagé ou ses buckets. Avec `database_type = "NONE"`, le socle ne trouve aucune instance et ne crée ni `db-export` ni le CronJob `files-export`. Par conséquent, `backup_schedule` ne change rien, même si le formulaire affiche un `0
2 * * *` nocturne. Le bucket de sauvegardes `gcs-$SERVICE-backups` est tout de même créé, et `backup_retention_days` n'a aucun effet : il ne s'agit pas d'une règle de cycle de vie du bucket, mais de la durée après laquelle un job de sauvegarde supprime ses propres archives, et ce site ne comporte aucun job de sauvegarde. `enable_backup_import = true` est refusé au moment du plan ; `backup_source`, `backup_file` et `backup_format` ne sont lus que par un import.
**`backup_uri` est déclaré sur le formulaire de ce module, mais n'est jamais transmis au socle** — il est inerte, peu importe ce que vous y saisissez.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Ce site n'a pas de job de sauvegarde, la valeur n'a donc aucun effet sur lequel agir ; la charge de travail n'est pas modifiée. ~2 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Soumettez maintenant `enable_backup_import = true` et lisez l'erreur du plan :
*"enable_backup_import = true, but this site has no
database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore
into."* Rien n'est modifié. *Extrait du code du socle (`App_GKE/validation.tf`, règle 6) ; non exécuté sur LobeChat.*

**Protection des données de LobeChat.** Il n'y a rien sur le serveur à sauvegarder. Les discussions et les paramètres de chaque utilisateur résident dans le navigateur de cet utilisateur ; les paramètres natifs de LobeChat permettent d'exporter et d'importer ces données dans un fichier, ce qui constitue la sauvegarde. *Comportement du produit LobeChat, non testé ici.*

#### Points de vigilance {#watch-out-for-15}

- Le bucket de sauvegardes est supprimé avec le déploiement et, sur ce module, il ne contient rien, sauf si vous y déposez quelque chose.

#### Rétablir {#revert-15}

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** comprendre que les scripts SQL personnalisés nécessitent une base de données et que le module les refuse au lieu de ne rien faire silencieusement.

**Vous allez :** soumettre la fonctionnalité et lire le refus au moment de la génération du plan (plan-time).
**Durée :** 5 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS. Non applicable à LobeChat (pas de base de données). |
| `custom_sql_scripts_bucket` | `""` | Oui | Bucket GCS pour les scripts SQL. Non applicable à LobeChat. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin pour les scripts SQL dans le bucket GCS. Non applicable à LobeChat. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute les scripts SQL en tant qu'utilisateur racine de la base de données. Non applicable à LobeChat. |

Les scripts SQL personnalisés s'exécutent sur la base de données Cloud SQL de l'application. LobeChat n'en a pas, et sa propre vérification au moment du plan refuse tout `database_type` autre que `"NONE"`.

#### Étape 1 — Configurer {#step-1--configure-16}

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour**. Le plan échoue : *"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not "NONE")."* Rien n'est modifié. `custom_sql_scripts_use_root` est lu uniquement par ce job.

#### Étape 3 — Vérifier {#step-3--verify-16}

La dernière opération du déploiement affiche l'échec du plan, et LobeChat continue de desservir le trafic
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` renvoie le même code qu'à la tâche 2). *Vérifié sur Homepage_GKE (exécuté de référence le 2026-11-18), la configuration de référence pour le cas « sans base de données » sur GKE ; non réexécuté sur LobeChat.*

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` zéro configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** inspecter la Gateway que le socle exécute déjà (`enable_custom_domain = true`, sans domaine) · observer le certificat géré devenir ACTIVE et naviguer sur `https://<a-b-c-d>.nip.io` · voir le test de santé de la Gateway refléter votre sonde de vivacité · apprendre ce que fait le renommage de l'IP statique.
**Durée :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge applicatif externe mondial et une IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Balises réseau appliquées aux nœuds et pods GKE pour le ciblage des règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les balises de ses machines. |
| `enable_custom_domain` | `true` | **No** | Provisionne un Ingress Kubernetes pour le routage de domaine personnalisé. Requis pour la terminaison SSL personnalisée. |
| `application_domains` | `[]` | **No** | Noms de domaine personnalisés pour l'Ingress de l'application. Utilisé uniquement lorsque enable_custom_domain est défini sur true. (par ex., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisionne une IP externe statique mondiale pour l'équilibreur de charge. Recommandé pour un mappage DNS stable. |
| `static_ip_name` | `""` | **No** | Nom de la ressource d'adresse IP statique. Laissez vide pour une génération automatique. |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**Ce sont les valeurs par défaut de LobeChat : la ligne de base s'exécute déjà derrière la Gateway** (Tâche 1, étape 4). Par conséquent, les appliquer ne change rien. Utilisez ce lab pour inspecter la Gateway, puis déplacez-la vers votre propre domaine (`application_domains = ["lobechat.example.com"]` et, après l'apply, un enregistrement `A` pointant vers l'IP de la Gateway) ou, dans la section *Explore further*, désactivez-la.

#### Étape 2 — Appliquer {#step-2--apply-17}

Seulement si vous définissez un domaine : **Update** (attention : `enable_custom_domain` n'est pas sécurisé pour les mises à jour). Les objets ci-dessous existent déjà à partir du socle : une IP globale `$SERVICE-gateway-ip`, une Gateway `$PREFIX-gateway`, un HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy` et des objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. Le `$SERVICE-lb-ip` régional est **libéré** (la Gateway possède désormais l'adresse stable). Comptez environ 10 minutes, puis jusqu'à une heure pour le certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors the liveness probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"     # the code you measured in Task 2
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].env[?(@.name=="GKE_SERVICE_URL")].value}{"\n"}'   # https://<a-b-c-d>.nip.io
```

Une nouvelle Gateway peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et l'obtention du certificat prend généralement de 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Vérifié sur `App_GKE`, Groupe 19 ; non réexécuté sur LobeChat.* Le paramètre `requestPath` de la règle de contrôle de santé (healthcheckpolicy) doit indiquer `/` — le chemin dont le code d'état détermine si la Gateway dessert LobeChat (Tâche 2, étape 1).

#### Pour aller plus loin {#explore-further-14}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la Gateway est active, un paramètre `LoadBalancer` est créé comme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la Gateway, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la Gateway — évitez-le avec IAP ou Cloud Armor.
- **Désactivez la Gateway** avec `enable_custom_domain = false` : le Service devient un véritable `LoadBalancer` doté de sa propre adresse IP et d'un trafic HTTP en clair. LobeChat n'a aucun état côté serveur lié à l'URL, rien n'est donc rompu à l'exception des favoris — mais ses données dans le navigateur sont spécifiques à une **origine (origin)**, de sorte que les utilisateurs sur la nouvelle adresse démarrent avec un LobeChat vide.
- **Renommage d'IP statique (non sûr pour les mises à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la Gateway — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag). La variable est calculée mais jamais consommée par le socle.

#### Points de vigilance {#watch-out-for-16}

- Activer ou désactiver la Gateway modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme **avec tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la Gateway.

#### Rétablir {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Il s'agit de la référence (baseline). Si vous avez désactivé la Gateway, la réactiver crée une nouvelle IP globale, un hôte `nip.io` et un certificat : réexécutez la tâche 1, étape 4 pour actualiser `HOST` et `URL`. Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active Identity-Aware Proxy pour exiger une authentification d'identité Google avant d'accéder à LobeChat. Recommandé pour les déploiements internes. |
| `iap_authorized_users` | `[]` | Yes | Liste d'autorisation des utilisateurs IAP. Accorde l'accès aux utilisateurs via IAP. (par ex., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Liste d'autorisation des groupes IAP. Accorde l'accès aux groupes via IAP. (par ex., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | ID client OAuth 2.0 pour le service backend IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Yes | Adresse e-mail du support affichée sur l'écran de consentement OAuth. Requis lorsque enable_iap est défini sur true. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous accédez à l'interface utilisateur de LobeChat. Un utilisateur ne figurant pas sur la liste voit une page de refus d'accès IAP. IAP constitue la barrière naturelle pour LobeChat, qui ne possède pas ses propres comptes. *Vérifié sur `App_GKE`, Groupe 20 (les trois protections au moment du plan ; le parcours dans le navigateur est [EXT]) ; non réexécuté sur LobeChat.*

#### Pour aller plus loin {#explore-further-15}

- Associez l'IAP à une clé de fournisseur côté serveur (Lab 5) : seuls vos utilisateurs désignés pourront alors l'utiliser.
- Essayez `enable_cdn = true` avec l'IAP activée : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."* (Cloud CDN et IAP ne peuvent pas être activés ensemble.)

#### Points de vigilance {#watch-out-for-17}

- L'IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est activée, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de seconde adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière l'IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisations vide est refusée lors du plan plutôt que de bloquer tout le monde.

#### Rétablir {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** (Non) | Attache une règle de sécurité Cloud Armor au backend de l'Ingress GKE pour la protection WAF et DDoS. |
| `admin_ip_ranges` | `[]` | Yes (Oui) | Plages CIDR administrateur autorisées pour l'accès privilégié. (par ex. ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Update** (attention : `enable_cloud_armor` n'est pas sécurisé pour les mises à jour). La Gateway du socle est réutilisée ; la stratégie (policy) est créée et attachée à son service backend. Environ 10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — XSS/SQLi 403 après ~7 min ; non réexécuté sur LobeChat.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-16}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.
- Les réponses des chats sont des réponses streamées ; la mise en cache CDN n'a rien à y gagner et les règles WAF peuvent correspondre à du texte de prompt qui ressemble à du code ou à du SQL. Si un message légitime est refusé avec `403`, il s'agit du WAF, et non de LobeChat.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée. La Gateway reste, car `enable_custom_domain = true` constitue la référence (baseline).

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes (Oui) | Applique l'application du périmètre VPC Service Controls pour ce déploiement. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès au réseau VPC-SC. Découverte automatique si vide. |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Yes (Oui) | ID d'organisation GCP pour la politique VPC-SC. Découvert automatiquement s'il est vide. |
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

**Mise à jour** (avertissement sur `enable_audit_logging`). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null   # any request; data-access entries appear within a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non réexécuté sur LobeChat.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-17}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service définies par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violations avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **à l'échelle du projet** : elles affectent la journalisation (et le coût) pour chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux en mode simulation (dry-run) peut bloquer simultanément les récupérations d'images, le proxy Cloud SQL et les lectures Secret Manager.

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

2. **Mettez à l'échelle** en modifiant `max_instance_count` (le minimum est fixé à 1 sur ce module, Lab 4) et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou par le prochain apply). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, de sorte que `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (Mettre à jour) sur la page des détails du déploiement ; une nouvelle image est build et le pod est remplacé avec un RollingUpdate (sans interruption).

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # only jobs you added (Lab 11) — LobeChat has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Rien à réexécuter ni à inspecter sur une base de données** — LobeChat n'en a pas. La vérification utile du Jour 2 est
   celle de la tâche 2, étape 1 : le code d'état du chemin de la sonde au niveau du pod et via la Gateway.

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LobeChat (Next.js) server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="gkeapp"` pour l'application uniquement, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` défini (Lab 2), ouvrez le tableau de bord GKE pour ce service sous **Monitoring → Dashboards**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par pod.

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
- **CrashLoopBackOff avec `JavaScript heap out of memory` dans les logs de `--previous` :** `container_resources.memory_limit` est inférieur au seuil minimal de LobeChat. 1 GiB est le minimum documenté (Lab 4).
- **Pod Ready, Gateway 503 :** le chemin de la sonde ne renvoie pas un code 200 littéral (tâche 2, étape 1). Pointez `liveness_probe` vers un chemin qui le fait (Lab 10).
- **L'interface se charge mais chaque message échoue :** un problème de clé de fournisseur dans le navigateur, ou — avec la segmentation réseau activée (Lab 6) — la NetworkPolicy qui bloque le trafic sortant (egress) vers le fournisseur. Testez le trafic sortant depuis le pod avant de rejeter la faute sur le module.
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

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de **Corbeille** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, les buckets GCS, les Kubernetes Jobs, la Gateway et les IP statiques, la politique Cloud Armor
et les objets de surveillance. Les ressources appartenant à **Services_GCP** (le VPC, le cluster GKE, le serveur NFS,
le registre) sont gérées séparément et ne sont pas supprimées ici. LobeChat ne conserve aucune donnée côté serveur,
donc rien de ce qui appartient à vos utilisateurs n'est perdu : leurs conversations restent dans leurs navigateurs.

**Ce que laissent les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secrets `lab-gke-api-key` et tout secret de clé de fournisseur que vous avez créé (en dehors du module) | `gcloud secrets delete <name> --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Job manuel `lab-cron-manual` | Supprimé avec l'espace de noms ; supprimez plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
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

### Notes spécifiques à LobeChat pour les tâches 3 à 6 {#lobechat-specific-notes-for-tasks-36}

- **Mise à niveau de LobeChat.** La valeur par défaut `application_version = "latest"` désigne la version fixe
  1.143.3, la dernière de cette image. Pour exécuter une autre version, définissez un tag exact (Lab 3) ; un RollingUpdate remplace le pod sans interruption. Il n'y a pas de schéma ni de migration à gérer
  en mode de stockage côté client.
- **Les utilisateurs ont « perdu leurs chats ».** Leurs données se trouvent dans leur navigateur, associées à l'origine du site. Un nouveau
  nom d'hôte (désactivation ou activation de la Gateway, un nouveau `static_ip_name`, votre propre domaine) constitue une nouvelle
  origine, de sorte que LobeChat s'ouvre vide à cet endroit ; les anciennes données se trouvent toujours dans le navigateur sous l'ancienne
  adresse. Fixez l'adresse publique avant de communiquer l'URL.
- **Logs.** Le conteneur LobeChat journalise la sortie du serveur Next.js ; les conversations elles-mêmes ne sont pas
  journalisées sur le serveur.
- **La suppression (Tear-down)** ne supprime rien que vos utilisateurs regretteraient, mais supprimez vous-même tout secret de clé de fournisseur côté serveur
  que vous avez créé (Lab 5).


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **No** (Non) | La description du module. |
| `module_documentation` | voir `variables.tf` | **Non** | L'URL de la documentation du module. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Spécifie les services du module. |
| `credit_cost` | `40` | **No** (Non) | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `container_build_config` | voir `variables.tf` | Yes (Oui) | Dockerfile/Context pour les builds personnalisés. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `resource_creator_identity` | voir `variables.tf` | Yes (Oui) | E-mail du SA (compte de service) créateur utilisé pour les liaisons IAM. (par ex., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | E-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell. Laissez vide pour utiliser les propres identifiants de l'exécuteur. |
| `gke_cluster_selection_mode` | `"primary"` | Yes (Oui) | Stratégie de choix du cluster cible. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application de Binary Authorization. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Yes (Oui) | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes (Oui) | Chemin d'accès au répertoire contenant les scripts. Utilise par défaut le répertoire de scripts intégré au module s'il est vide. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `ingress_settings` | `"all"` | Yes (Oui) | Paramètres d'entrée (Ingress). Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes (Oui) | Paramètre de trafic sortant (egress) du VPC. Non référencé dans GKE — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `display_name` | `"LobeChat"` | Oui | Nom lisible par l'humain pour le déploiement LobeChat. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `description` | voir `variables.tf` | Oui | Brève description du déploiement LobeChat. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** (Non) | CIDR pour le sous-réseau GKE intégré lorsqu'un VPC existe mais qu'aucun cluster GKE n'est présent. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Yes (Oui) | Nombre maximal de pods autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes (Oui) | Nombre maximal de services Kubernetes autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes (Oui) | Nombre maximal de PVC autorisés dans l'espace de noms. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `backup_file` | `"backup.sql"` | Yes (Oui) | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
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
| Lab 4 — Runtime & Scaling | Augmentez le plafond du HPA, choisissez entre VPA et HPA, et découvrez quels paramètres de runtime ne prennent effet qu'à la création — et pourquoi le plancher de réplicas est fixé à 1 sur ce module |
| Lab 5 — Environment Variables & Secrets | Injectez des configurations en clair et des secrets Secret Manager dans le pod — y compris le propre `ACCESS_CODE` de LobeChat et une clé de fournisseur côté serveur — et observez des valeurs ayant l'apparence d'identifiants être migrées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isolez l'espace de noms de LobeChat à l'aide d'une NetworkPolicy sans casser le chemin de la Gateway, et ajustez l'arrêt, le rollout et l'affinité du Service |
| Lab 7 — StatefulSet / PVC | Convertissez la charge de travail en un StatefulSet doté d'un disque persistant par pod et **prouvez** la persistance avec un cycle écriture-redémarrage-lecture (LobeChat lui-même n'en a pas besoin) |
| Lab 8 — Quota de ressources | Plafonnez la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates continuent de fonctionner |
| Lab 9 — Reliability | Maintenez l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget, et répartissez les réplicas entre les zones |
| Lab 10 — Observability | Ajustez les sondes via `startup_probe` / `liveness_probe` (qui pilotent également la vérification de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Automatisation des charges de travail | Exécutez des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Montez le partage NFS mutualisé, prouvez que les fichiers survivent à un redémarrage, et comprenez pourquoi LobeChat n'écrit rien à cet endroit |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'utilisateur applicatif non root et chiffrez-le avec une clé CMEK |
| Lab 15 — Redis Cache | Découvrez précisément quelles variables Redis le module injecte, et pourquoi LobeChat (mode de stockage côté client) maintient Redis désactivé |
| Lab 16 — Database Backend | Comprenez la configuration « sans base de données » de LobeChat et les mécanismes de protection au moment du plan qui garantissent sa cohérence |
| Lab 17 — Backup & Maintenance | Constatez que la sauvegarde de base de données n'a rien à sauvegarder sur LobeChat, que le paramètre de rétention n'a aucun effet, et que l'importation est refusée |
| Lab 18 — Custom SQL Scripts | Constatez que les scripts SQL personnalisés nécessitent une base de données, et que le module les refuse au lieu de ne rien faire en silence |
| Lab 19 — Access & Networking | Inspectez l'équilibreur de charge Gateway API et son certificat HTTPS `nip.io` sans configuration, déplacez-le vers votre propre domaine ou désactivez-le, et contrôlez son IP statique |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
