---
title: "LangFlow sur GKE Autopilot — Guide de lab"
description: "Lab pratique : déployer LangFlow sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, exploitation, observabilité et démantèlement."
---

<!-- translated-from: docs/labs/LangFlow_GKE.md @ ce7fdd13 sha256:a8ed01a5fc62 -->

# LangFlow sur GKE Autopilot — Guide de lab {#langflow-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/LangFlow_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie à attendre le premier
déploiement ; chaque lab de fonctionnalité 10 à 40 minutes ; chaque lab de bout en bout environ 7 à 8 heures.

LangFlow est un générateur visuel open-source à faible code (low-code) pour agents IA et workflows : vous y assemblez des chaînes de modèles de langage, des pipelines de récupération et des agents en reliant des composants sur un canapé (canvas), puis vous les appelez sous forme d'API. Le module **LangFlow on GKE Autopilot** crée une image de surcouche légère avec Cloud Build (`FROM langflowai/langflow:<version>`, où `latest` correspond à la version épinglée **1.10.2**) et l'exécute sur le port **7860**. Un script de démarrage dans l'image compose l'élément `LANGFLOW_DATABASE_URL` de LangFlow à partir des variables de base de données injectées par le socle (sur GKE, le sidecar Cloud SQL Auth Proxy sur `127.0.0.1`, avec `sslmode=disable`), exécute `langflow migration --fix` pour réconcilier les migrations de la base de données de LangFlow, puis démarre `langflow run`. Les flux, les utilisateurs et les identifiants stockés résident dans une base de données **Cloud SQL for PostgreSQL 15**. L'authentification est activée (`LANGFLOW_AUTO_LOGIN=false`) : le module génère le mot de passe superutilisateur et une clé stable de chiffrement des identifiants (`LANGFLOW_SECRET_KEY`) dans Secret Manager. Les fichiers importés et le cache propre à LangFlow vont dans `LANGFLOW_CONFIG_DIR`, que le module associe à un **disque persistant par pod** sur `/data`, si bien que la charge de travail par défaut est un **StatefulSet**. Les valeurs par défaut du module placent également LangFlow derrière la **Gateway** — un équilibrage de charge HTTPS mondial avec un certificat `nip.io` géré par Google. Il n'y a ni NFS ni Redis par défaut. Tout le reste — réseau, secrets, jobs, sécurité et surveillance — provient du socle App_GKE.

Ce lab consiste à exploiter le **module GKE et la plateforme Google Cloud**, et non à créer des flux. C'est plusieurs labs en un : tout le monde déploie et vérifie une base de référence (baseline), puis vous choisissez les labs thématiques qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (Tâches 1 à 2).** Déployer la base de référence et la vérifier : santé, connexion et éléments provisionnés. Tout le monde fait cela.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables sur le formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son coût, son temps et ses prérequis, puis vous guide à travers les étapes de configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observabilité, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été assemblé à partir de tests du code du socle partagé et de déploiements précédents de ce catalogue. Chaque étape n'a pas été exécutée à nouveau sur ce module. Chaque étape de *vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer LangFlow avec ses valeurs par défaut, se connecter en tant que superutilisateur généré et identifier chaque ressource créée | 45-60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et attribuer des labels d'imputation des coûts à chaque ressource, puis consulter le tableau de bord et les alertes générées | 15 min | Non (alerte/tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs, épingler la version de LangFlow et apprendre quels champs d'identité sont figés lors du premier déploiement | 15 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Allonger le délai d'attente de l'équilibreur de charge pour les longs flux, et comprendre pourquoi LangFlow reste sur un seul pod avec au moins 2 Gio | 20 min | Oui (pod plus grand) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets de Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms LangFlow avec une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement de la Gateway et des chemins de base de données | 25 min | Non | Le maillage de services nécessite ASM (non disponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspecter le disque par pod où LangFlow écrit ses fichiers importés, et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 25 min | Non (la base de référence en dispose déjà) | Aucun |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec un ResourceQuota, et découvrir les tailles de quota que ce module permet de définir | 15 min | Non | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Comprendre pourquoi un seul pod LangFlow ne bénéficie d'aucune PodDisruptionBudget, et ajouter des contraintes de répartition topologique (topology spread constraints) | 15 min | Non | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes `/health` de LangFlow (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) et une alerte personnalisée | 25 min | Petite (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des Jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire à côté de l'élément `db-init` du module | 30 min | Petite (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Monter le partage NFS partagé, prouver qu'un fichier survit à un redémarrage, et comprendre pourquoi les imports de LangFlow n'y vont pas | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'uid 1000 de LangFlow, et le chiffrer avec CMEK | 30 min | Petite (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir ce que l'activation de Redis injecte, et pourquoi LangFlow ne l'utilise pas | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Ajouter des extensions PostgreSQL, exposer la connexion sous des noms d'alias, et faire pivoter le mot de passe de la base de données sans perturber LangFlow | 40 min | Petite (job de rotation + déclencheur) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier la sauvegarde de la base de données et du disque `/data`, en exécuter une à la demande, et comprendre quand un import est refusé | 25 min | Petite (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la Gateway par défaut (`nip.io` HTTPS, certificat géré, vérification de santé sur `/health`), et éventuellement la déplacer vers votre propre domaine | 30 min | Non (la base de référence en dispose déjà) | Propre domaine optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation du taux de requêtes, et observer le rôle de `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer LangFlow depuis la plateforme RAD, trouver toutes les ressources qu'il provisionne et se connecter en tant que superutilisateur généré.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution, et prouver que chaque modification a priseffet en relisant l'objet Kubernetes, le secret, le bucket ou la règle déployés.
- Distinguer les paramètres actifs pour LangFlow de ceux qui sont inactifs ou réservés à la création.
- Exploiter, observer, dépanner et supprimer le déploiement sans perdre de flux, d'identifiants ou de fichiers importés.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact
  Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin
  de le déployer vous-même au préalable — la plateforme détecte automatiquement s'il
  existe déjà dans le projet cible et, sinon, le provisionne avant ce module
  (voir la tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin` (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et `gcloud auth application-default login` complétés.
- Les droits IAM **Project Owner** (ou équivalent) sur le projet, afin de pouvoir lire les informations du cluster, de Cloud SQL,
  de Secret Manager et de Monitoring. `kubectl` nécessite au moins **Kubernetes Engine Developer**.
- **Vous utilisez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de paramètres (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Tout autre paramètre — y compris chaque réglage des labs de fonctionnalités ci-dessous — se modifie ensuite à l'aide du bouton **Update** sur la page du déploiement, après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="langflow"           # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, secrets, NetworkPolicy)
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc à nom dérivé après la Tâche 1, une fois que l'espace de noms existe. `HOST`, `URL` et les noms des secrets sont définis dans les Tâches 1 et 2.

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

Ce que les valeurs par défaut vous apportent : un pod LangFlow (1 vCPU / 2 Go) dans un **StatefulSet** avec un disque `standard-rwo` de 10 Go à `/data` (`LANGFLOW_CONFIG_DIR`) et `fsGroup 1000` ; `min_instance_count` et
`max_instance_count` tous deux à 1 ; un sidecar Cloud SQL Auth Proxy ; des sondes HTTP sur `/health` ; une base de données PostgreSQL
15 et un utilisateur portant le nom du service ; les secrets `secret-<tenant-prefix>-langflow-password`
(le mot de passe du superutilisateur) et `secret-<tenant-prefix>-langflow-secret-key`
(la clé de chiffrement des identifiants), ainsi que le secret du mot de passe de base de données du socle ; le bucket de sauvegardes
`gcs-<service>-backups` et un CronJob de sauvegarde nocturne (`…-files-export` : la base de données, puis le
disque `/data` ; Lab 17) ; et une Gateway avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io`. La Gateway étant active, le Service est créé en tant que `ClusterIP` avec une affinité de session `ClientIP`. Il
n'y a pas de PodDisruptionBudget (désactivé par défaut), pas de NFS et pas de Redis.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **LangFlow (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment ?* (le formulaire s'ouvre sur l'onglet **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut (définissez éventuellement `langflow_username` dans le groupe 3 — il s'agit du identifiant de connexion du superutilisateur, décidez-en dès maintenant) et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, effectuez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image
   du conteneur wrapper LangFlow avec Cloud Build, crée les secrets, l'espace de noms et les Kubernetes
   Secrets synchronisés depuis Secret Manager, le bucket de sauvegardes, et exécute les jobs de base de données : le
   job `db-create` du socle et le job `db-init` propre à LangFlow (un job `postgres:15-alpine` qui crée
   ou met à jour le rôle et la base de données et accorde les droits sur le schéma). Enfin, elle crée le StatefulSet
   et la Gateway. Lors de son premier démarrage, le conteneur exécute `langflow migration --fix`,
   les migrations de LangFlow et le chargement des composants avant que `/health` ne réponde. Un premier déploiement prend environ
   **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply tenant compte de Kubernetes ; attendez-vous à deux phases d'apply dans les logs.

3. Réexécutez le bloc de nom dérivé de la section **Prerequisites**, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get sts,pods,svc,hpa,pdb,pvc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à un StatefulSet `$SERVICE` avec un pod `$SERVICE-0` (deux conteneurs Ready), un PVC
   `data-$SERVICE-0`, des jobs terminés `…-db-create` et `…-db-init`, les CronJobs `…-files-export`
   (la sauvegarde nocturne) et `…-db-export` (suspendu ; Lab 17), un Service `ClusterIP` et une
   Gateway `${PREFIX}-gateway`.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire de l'adresse de la Gateway :

   ```bash
   export GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

Paramètres du groupe 1 (affichés sur le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-west2'). Utilisé comme secours lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `project_id` | *(requis)* | **Non** | L'ID du projet GCP où les ressources sont déployées. (ex. 'mon-projet-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du locataire utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même locataire dans ce projet — réutilisez-le pour partager les ressources cloud de ce locataire, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par exemple prod, dev, t1) — la limite est fixée par la limite de 30 caractères de l'ID de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Santé.** `/health` est le chemin utilisé par les sondes et la vérification de santé de la Gateway, et il doit
   renvoyer littéralement `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"      # expect: 200
   curl -s "${URL}/health_check"; echo                             # LangFlow's own status, including the database
   ```

   *Le `200` est la réponse saine enregistrée dans la référence (baseline) LangFlow_GKE et dans l'enregistrement
   GKE du 12-08-2026.* Le script de démarrage du module indique que `/health_check` renvoie
   `db: ok` une fois que LangFlow est connecté à sa base de données. Une nouvelle Gateway et un nouveau certificat
   peuvent prendre **5 à 15 minutes** après le déploiement avant que HTTPS ne réponde ; entre-temps, testez depuis l'intérieur du pod :
   `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- python3 -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:7860/health').status)"`.

2. **Lire le journal de démarrage.** Il affiche l'étape de migration avant le démarrage de LangFlow :

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "cloud-entrypoint|Welcome to"
   ```

   Attendez-vous à `[cloud-entrypoint] Running 'langflow migration --fix' …` à chaque démarrage. Il n'effectue
   un véritable travail que lors du premier démarrage d'une base de données et ne fait rien (no-op) par la suite.

3. **Se connecter en tant que superutilisateur.** L'auto-inscription ne crée pas d'administrateur : le module
   définit `LANGFLOW_AUTO_LOGIN=false` et `LANGFLOW_SUPERUSER` sur `langflow_username` (par défaut
   `admin`) et génère le mot de passe :

   ```bash
   export PW_SECRET="secret-${PREFIX}-${APP}-password"
   export KEY_SECRET="secret-${PREFIX}-${APP}-secret-key"
   gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT"
   ```

   Ouvrez `$URL` dans un navigateur et connectez-vous en tant que `admin` avec ce mot de passe. Vous pouvez également vérifier les
   identifiants depuis le shell ; un corps JSON contenant `access_token` signifie qu'ils ont été acceptés :

   ```bash
   LF_PASS=$(gcloud secrets versions access latest --secret="$PW_SECRET" --project="$PROJECT")
   curl -s -X POST "${URL}/api/v1/login" -H 'Content-Type: application/x-www-form-urlencoded' \
     --data-urlencode "username=admin" --data-urlencode "password=${LF_PASS}" | grep -o '"access_token"'
   ```

   *La connexion à l'API n'est pas enregistrée sur la référence ; considérez-la comme votre propre vérification.* **Ne modifiez jamais
   `LANGFLOW_SECRET_KEY`** (`$KEY_SECRET`) : elle chiffre tous les identifiants stockés dans un flux, et une
   clé différente les rendrait indéchiffrables.

4. **Vérifier ce que la référence a provisionné.** Exécutez chaque commande et comparez-la à la description de la tâche 1 :

   ```bash
   # Workload: StatefulSet, one pod, the PVC and its owner
   kubectl get sts,hpa,pvc -n "$NS"
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # langflow + cloud-sql-proxy
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR; df -h /data; id'
   # /data ; an ext4 block device ; uid=1000 gid=0

   # Database: the shared instance, your database and user
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --filter="name~${SERVICE//-/_}"
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" --filter="name~${SERVICE//-/_}"

   # Secrets: Secret Manager and the Kubernetes Secrets synced from it
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE} OR name~${PREFIX}-${APP}" --format="value(name)"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)" | grep -v github | head -1)
   kubectl get secretsync,secret -n "$NS"

   # Edge: Gateway IP, certificate, Service type
   gcloud compute addresses list --global --project="$PROJECT" --filter="name~${SERVICE}"
   gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~${SERVICE}"
   kubectl get svc "$SERVICE" -n "$NS"            # ClusterIP, no external IP: the Gateway is the only door
   ```

   *Le StatefulSet, le PVC ext4 sur `/data`, `fsGroup 1000` et le `LANGFLOW_CONFIG_DIR`
   actif sont enregistrés dans la référence LangFlow_GKE.*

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord GKE pour le déploiement. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

*Vérifié le `App_GKE`*, Groupe 2, qui appelle le même code Foundation ; non réexécuté sur LangFlow. Le Groupe 2 a également validé LangFlow_GKE dans l'enregistrement du 12-08-2026.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) pour voir les panneaux de requêtes et de processeur bouger.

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
| `application_name` | `"langflow"` | **No** | Identifiant interne pour l'application. Utilisé comme nom de base pour le déploiement K8s et les secrets Secret Manager. (par ex., 'langflow') |
| `application_display_name` | `"LangFlow"` | Yes | Nom explicite pour l'application. (par ex., 'LangFlow') |
| `application_description` | voir `variables.tf` | Yes | Brève description de l'objectif de l'application. (par ex., 'LangFlow AI Workflow Builder on GKE') |
| `application_version` | `"latest"` | Yes | Balise de version appliquée à l'image de conteneur. (par ex., '2.1.0', 'latest') |
| `langflow_username` | `"admin"` | Yes | Nom d'utilisateur administrateur LangFlow. Utilisé pour s'authentifier auprès de l'interface utilisateur de LangFlow. (par ex., 'admin') |

**Ce que chaque paramètre fait réellement dans ce module.**

- `application_version` sélectionne le tag `langflowai/langflow` via l'argument de build
  `LANGFLOW_VERSION` : `latest` (par défaut) build le tag épinglé **1.10.2**, toute autre valeur build ce tag.
  Le module utilise délibérément son propre argument de build, de sorte que le `APP_VERSION` du socle ne peut
  pas l'écraser. L'exemple `2.1.0` du formulaire n'est qu'un exemple de format.
- `application_display_name` et `application_description` accèdent aux champs du tableau de bord et
  de la documentation du socle ; ils ne modifient pas la charge de travail.
- `langflow_username` devient `LANGFLOW_SUPERUSER`, le superutilisateur que LangFlow crée au démarrage avec
  le mot de passe généré. Décidez-en dès le premier déploiement : l'impact d'un renommage sur le
  superutilisateur existant n'a pas été testé (*code uniquement*).
- `application_name` fait partie de chaque nom de ressource. Ne le changez jamais après le premier déploiement.

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "LangFlow (lab)"
application_description  = "LangFlow lab deployment"
application_version      = "1.10.2"     # the version latest already maps to: same image, explicit pin
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Le tableau de bord se met à jour en place. La chaîne de version a changé, un build peut donc s'exécuter ; le contenu de l'image est identique. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "langflow"
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_SUPERUSER'      # admin (or your value)
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'                        # still $SERVICE — names did not move
```

*Vérifié le `App_GKE`*, Groupe 3, qui appelle le même code de socle ; non réexécuté sur LangFlow. Le Groupe 3 a également validé sur LangFlow_GKE dans l'enregistrement du 2026-08-12. Le tableau de bord
n'existe que lorsque la surveillance est activée (`support_users` du Lab 2).

#### Pour aller plus loin {#explore-further-1}

- **Mettre à jour LangFlow.** Définissez `application_version` sur une version `langflowai/langflow` plus récente et
  faites un apply. Le script de démarrage exécute `langflow migration --fix` avant que la nouvelle version ne démarre,
  vérifiez donc le journal de démarrage (Tâche 2, étape 2) et `/health_check` ensuite. Effectuez d'abord une sauvegarde
  (Lab 17).
- Les pods utilisent `imagePullPolicy: Always`, une image reconstruite sous un tag réutilisé est donc tout de même récupérée.

#### Points de vigilance {#watch-out-for-1}

- Une modification de version reconstruit l'image ; si le build échoue, la charge de travail conserve l'image précédente.
- **Ne changez jamais `application_name` (ou `tenant_id`) après le premier déploiement.** Un nouveau nom implique
  une nouvelle base de données, de nouveaux secrets et un nouveau disque — un LangFlow vide —, tandis que les anciennes ressources sont
  laissées orphelines ou supprimées.

#### Rétablir {#revert-1}

```hcl
application_display_name = "LangFlow"
application_version      = "latest"     # optional; triggers another build
```

Rétablissez la valeur de `application_description` qui était la sienne avant le lab.

---

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** donner aux flux longs suffisamment de temps au niveau de l'équilibreur de charge, et comprendre pourquoi LangFlow s'exécute sous la forme d'un unique réplica d'au moins 2 GiB.

**Vous allez :** rallonger le délai d'attente (timeout) du backend Gateway et le vérifier · modifier la taille du pod et le voir remplacé · découvrir la limite basse de mémoire et la règle du réplica unique.
**Durée :** 20 min · **Coût :** le pod plus grand est facturé à sa taille jusqu'à ce que vous reveniez en arrière · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Détermine si la charge de travail Kubernetes est déployée. Définissez sur false pour provisionner uniquement l'infrastructure. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA) pour ajuster automatiquement les requêtes de CPU et de mémoire. Recommandé pour GKE Autopilot. |
| `container_image_source` | `"custom"` | **Non** | Détermine l'origine de l'image de conteneur. Utilisez 'prebuilt' pour une URI d'image existante, ou 'custom' pour compiler à partir des sources. |
| `min_instance_count` | `1` | Oui | Nombre minimal de réplicas de pods. Définissez-le à 1 pour garder LangFlow chaud pour l'exécution de workflows d'IA. |
| `max_instance_count` | `1` | Oui | Nombre maximal de réplicas de pods. Sert de plafond de coûts. Doit être >= min_instance_count. |
| `container_image` | `""` | Oui | URI de l'image à déployer sur GKE. Laissez vide pour utiliser l'image compilée par le module. (ex. : 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `7860` | Oui | Port TCP sur lequel l'application LangFlow écoute à l'intérieur du conteneur. Par défaut à 7860. |
| `container_resources` | voir `variables.tf` | Oui | Limites de CPU/mémoire pour le conteneur. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Oui | Durée maximale pendant laquelle l'équilibreur de charge attend la réponse d'un pod backend. À augmenter pour les workflows d'IA longs. Plage valide : 0–3600. |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. (ex. : 'http1' ou 'h2c') |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build pour Cloud Build. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **Non** | Met en miroir l'image de conteneur depuis son registre source vers Artifact Registry avant le déploiement. |
| `enable_cloudsql_volume` | `true` | Oui | Injecte un conteneur sidecar Cloud SQL Auth Proxy pour une connectivité sécurisée à la base de données. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin dans le système de fichiers où le socket Unix Cloud SQL Auth Proxy est monté. (ex. : '/cloudsql') |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. |
| `service_labels` | `{}` | Oui | Labels personnalisés appliqués à la ressource Service Kubernetes. |

**Ce qui s'applique ici.**

- `timeout_seconds` (300 par défaut) est le délai d'attente (timeout) du backend Gateway. Un flux qui appelle un modèle lent
  peut s'exécuter plus longtemps, auquel cas l'équilibreur de charge interrompt la requête. Il est actif sur la
  configuration de base car la Gateway est activée.
- `container_resources` est le champ de taille active de ce module : le wrapper transmet ses `cpu_limit` et
  `memory_limit` dans la configuration de LangFlow (par défaut 1 vCPU / **2 GiB**). **Ne descendez pas en dessous de
  2 GiB** : le commentaire du module signale qu'un pod de 1 GiB a été tué par le gestionnaire de mémoire (OOM-killed) lors du démarrage, pendant qu'il chargeait
  des composants et des projets de démarrage.
- **Conserver `max_instance_count = 1`.** LangFlow conserve l'éditeur de flux et l'état de la session dans le processus,
  et chaque réplica StatefulSet obtient son **propre** disque `/data`, de sorte qu'un second pod répartirait les fichiers
  importés entre les disques. `min_instance_count` vaut 1 par défaut ; GKE ne passe jamais à zéro.
- `enable_cloudsql_volume` (par défaut `true`) est le sidecar Cloud SQL Auth Proxy sur lequel le script de démarrage
  s'appuie (`127.0.0.1`, `sslmode=disable`). Laissez-le activé.

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
timeout_seconds = 900          # 15 minutes for long flows (0–3600)
container_resources = {
  cpu_limit    = "2000m"       # the pod is replaced with this size (see Verify)
  memory_limit = "4Gi"
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le GCPBackendPolicy est mis à jour en place et le pod est remplacé par la nouvelle taille : l'ancien pod s'arrête avant que le nouveau ne démarre, prévoyez donc une courte interruption. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'   # 900
kubectl get hpa -n "$NS"                                             # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : `timeoutSec` 900 ; un seul réplica ; et les limites affichent la taille que vous avez définie (`2` CPU / `4Gi` ; Autopilot peut arrondir une taille à l'une de celles qu'il autorise) : le pod est remplacé par la nouvelle taille. *La nouvelle taille est lue dans le code (`App_GKE/container_sizes.tf`) ; le reste est vérifié sur `App_GKE`, Groupe 4 ; non re-exécuté sur LangFlow.* Le Groupe 4 a validé sur LangFlow_GKE lors de l'enregistrement du 12-08-2026, avec le plancher de 2 GiB en place.

#### Pour aller plus loin {#explore-further-2}

- **Choisir une taille.** Un redimensionnement remplace le pod et conserve le disque (`data-$SERVICE-0`). Observez `kubectl top pods -n "$NS" --containers` lors d'un flux intense au préalable pour voir si vous en avez besoin.
- **Prouver la protection VPA :** configurez `enable_vertical_pod_autoscaling = true` avec `min_instance_count = 2` et lisez l'erreur du plan ; rien ne change.

#### Points de vigilance {#watch-out-for-2}

- Sur Autopilot, vous payez pour les **requêtes** ; sans requête définie, les requêtes sont égales aux limites.
- `max_instance_count` supérieur à 1 crée un second pod doté de son propre disque `/data` vide.

#### Rétablir {#revert-2}

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }
```

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** Transmettre des configurations et des secrets au pod en toute sécurité — valeurs en clair sous forme de variables d'environnement, secrets Secret Manager via la synchronisation Secret Manager de GKE, et valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement simples · observer une valeur nommée comme un token devenir un `secretKeyRef` · lire le calendrier de rotation.
**Temps :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Variables d'environnement statiques injectées dans le conteneur. (p. ex., &#123; LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Références de secret Secret Manager injectées en tant que variables d'environnement. Correspondance entre le nom de la variable d'environnement et le nom du secret. (p. ex., &#123; OPENAI_API_KEY = "langflow-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. (par ex., '2592000s' pour 30 jours) |
| `secret_propagation_delay` | `30` | Oui | Temps d'attente en secondes après la création d'un secret avant de continuer. (par ex. 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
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
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod à l'état `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` non résoluble empêche un pod de démarrer. *Vérifié sur `App_GKE`*, Groupe 5, qui appelle le même code du module socle ; non re-exécuté sur LangFlow.

**Variables propres à LangFlow.** `environment_variables` est fusionné **par-dessus** les paramètres LangFlow du module, de sorte qu'une clé telle que `LANGFLOW_AUTO_LOGIN` ou `LANGFLOW_CONFIG_DIR` remplace ici la valeur du module. Ne touchez pas à ces deux-là : la première désactive l'authentification, la seconde déplace les imports hors du disque persistant. `LANGFLOW_SUPERUSER_PASSWORD` et `LANGFLOW_SECRET_KEY` arrivent sous forme de références de secret (`kubectl get "$WL" -n "$NS" -o yaml | grep -A3 LANGFLOW_SECRET_KEY`).

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes s'effectue environ toutes les **120 s**, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double soulignement (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait aucune rotation — il planifie uniquement des notifications.
- **N'ajoutez jamais de nouvelle version à `$KEY_SECRET`** (`LANGFLOW_SECRET_KEY`) : les identifiants de flux stockés deviendraient indéchiffrables.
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

> **Objectif :** isoler l'espace de noms LangFlow à l'aide d'une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement de la passerelle et des chemins d'accès à la base de données.

**Vous allez :** activer la segmentation réseau · prouver que LangFlow accède toujours à Cloud SQL et que le chemin de la passerelle fonctionne toujours · ajuster la période de grâce et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite un fleet enregistré ; le maillage de services nécessite Cloud Service Mesh (non disponible dans les projets gérés par RAD) — tous deux facultatifs et non utilisés ici.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Active Multi-Cluster Services (MCS) en créant un ServiceExport pour l'application. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes (par exemple, 'ClusterIP', 'LoadBalancer' ou 'NodePort'). |
| `workload_type` | `null` | **No** | Type de charge de travail Kubernetes. Utilisez 'Deployment' pour LangFlow (sans état). |
| `termination_grace_period_seconds` | `30` | Yes | Secondes pendant lesquelles Kubernetes attend après SIGTERM avant de terminer de force le conteneur. Plage valide : 0–3600. (p. ex., 60) |
| `enable_network_segmentation` | `false` | **No** | Crée des ressources NetworkPolicy Kubernetes pour restreindre le trafic entre pods. |
| `gke_cluster_name` | `""` | **Non** | Nom du cluster GKE dans lequel effectuer le déploiement. Laissez vide pour une découverte automatique. (ex. : 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Espace de noms Kubernetes pour l'application. Laissez vide pour une génération automatique. (p. ex., 'langflow-prod'). Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Yes | Mode d'affinité de session pour le service Kubernetes. (p. ex., 'None' ou 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Nombre maximal de secondes pendant lesquelles Terraform attend que le déploiement Kubernetes se termine. (p. ex., 1800) |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (zéro interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrête complètement l'ancien Pod avant de lancer le nouveau). Laissez à null pour déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

**Ce qui s'applique ici.** La base est un StatefulSet, donc `deployment_strategy` (transmis, bien que son texte de formulaire indique "Non référencé") n'a aucun effet ; la propre stratégie de mise à jour du StatefulSet remplace son réplica unique sur place. `session_affinity` prend par défaut la valeur `ClientIP`, ce qui n'importe qu'avec plus d'un pod. `service_type` est remplacé par `ClusterIP` tant que la passerelle est active (Lab 19). `deployment_timeout` limite la durée pendant laquelle l'apply attend le déploiement — le premier démarrage de LangFlow inclut les migrations et le chargement des composants.

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight flow runs finish
deployment_timeout               = 2400
```

#### Étape 2 — Appliquer {#step-2--apply-4}

**Mise à jour** (non compatible avec une mise à jour directe : le formulaire prévient). Une NetworkPolicy est créée ; le modèle de pod change (période de grâce), donc `$SERVICE-0` est remplacé. 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# LangFlow still reaches its database through the proxy, and the Gateway path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"      # 200
curl -s "${URL}/health_check"; echo                             # database status ok
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

*Vérifié sur `Odoo_GKE`*, Groupe 6, la référence PostgreSQL sur GKE, qui appelle le même code du module socle ; non re-exécuté sur LangFlow. La règle autorise le trafic à l'intérieur de l'espace de noms, depuis les plages des équilibreurs de charge et sondes de santé de Google, le DNS, l'adresse IP privée de l'instance Cloud SQL, ainsi que le trafic sortant HTTPS vers les API Google.

#### Pour aller plus loin {#explore-further-4}

- **Fournisseurs de modèles.** Un flux qui appelle une API de modèle externe (OpenAI, Anthropic, etc.) nécessite un trafic sortant HTTPS vers ce fournisseur. Exécutez un tel flux avec la segmentation activée et lisez le résultat ; un appel bloqué échoue à l'intérieur du flux, et non au moment du déploiement. *Non testé sur LangFlow.*
- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre LangFlow directement — la requête doit expirer : `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne tolèrent pas les modifications sans redéploiement : les changer délocalise
  l'application (et recrée la Gateway ainsi que son IP réservée). Si vous deviez les fixer, fixez-les aux
  valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité
  de plateforme sous-jacente fait échouer l'apply ou ne produit aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** comprendre le disque propre au pod sur lequel LangFlow écrit ses uploads, et prouver que ce qui s'y trouve survit au remplacement d'un pod.

**Vous allez :** lire la façon dont le disque, le chemin de montage et `LANGFLOW_CONFIG_DIR` sont liés · écrire, remplacer le pod, relire · voir ce que produirait la désactivation du disque.
**Durée :** 25 min · **Coût :** aucun au-delà du disque de 10 GiB de la base · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **Non** | Provisionne un PersistentVolumeClaim de type bloc et le monte sur stateful_pvc_mount_path (/data), que le wrapper transmet également à LangFlow en tant que LANGFLOW_CONFIG_DIR pour que les fichiers importés y soient écrits directement. Vrai par défaut. Les flux, utilisateurs et identifiants résident dans Cloud SQL et sont en sécurité dans les deux cas — LANGFLOW_SECRET_KEY est fourni sous forme de variable d'environnement, de sorte que la clé de chiffrement survit également à un redémarrage, ce qui a été vérifié plutôt qu'supposé. Ce qui n'est PAS en sécurité sans volume, ce sont les FICHIERS IMPORTÉS : mesuré sur GKE le 13/09/2026, deux importations ont atterri dans /app/data/.cache/langflow sur overlay, et après un remplacement de pod, l'API des fichiers v2 LISTAIT toujours le fichier tandis que son téléchargement renvoyait 404 'File not found'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Taille de stockage pour chaque PVC de StatefulSet. (par ex. '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Chemin du système de fichiers où le PVC par pod est monté. (par ex., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes pour les PVC du StatefulSet. (ex. : 'standard-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée un Service Kubernetes sans tête (headless) aux côtés du StatefulSet pour des entrées DNS de pod stables. |
| `stateful_pod_management_policy` | `null` | Oui | Politique d'ordre de création des pods : 'OrderedReady' ou 'Parallel'. |
| `stateful_update_strategy` | `null` | Oui | Stratégie de mise à jour du StatefulSet : 'RollingUpdate' ou 'OnDelete'. |
| `stateful_fs_group` | `1000` | Oui | fsGroup numérique appliqué au pod afin que le PersistentVolume monté soit inscriptible par le groupe. Doit être 1000, l'uid sous lequel LangFlow s'exécute (confirmé dans le conteneur : uid=1000(user) gid=0(root)). Un PVC fraîchement provisionné se monte avec root comme propriétaire et App_GKE traite 0 comme l'absence totale de fsGroup, ce qui est exactement ce qui a fait planter en boucle Vikunja dès que son PVC a été activé — vérifié ici AVANT d'activer le PVC plutôt qu'après un CrashLoopBackOff. |

**Ce qui s'applique ici.** `stateful_pvc_enabled` a pour valeur par défaut `true`, de sorte que la base de référence est déjà un StatefulSet avec un disque de 10 Go sur `/data`. Le wrapper transmet `stateful_pvc_mount_path` à LangFlow en tant que `LANGFLOW_CONFIG_DIR`, de sorte que l'application écrit **exactement** là où le disque est monté — fichiers importés, cache de LangFlow et journal de migration. Les flux, utilisateurs et identifiants se trouvent dans Cloud SQL et sont en sécurité dans les deux cas. `stateful_fs_group = 1000` correspond à l'uid de LangFlow, de sorte que le disque est inscriptible. (Le texte du formulaire de `workload_type` indique « Utiliser 'Deployment' pour LangFlow (sans état) » ; la valeur par défaut propre au module produit un StatefulSet, et c'est cette configuration qui a été testée.)

#### Étape 1 — Configurer {#step-1--configure-5}

Rien à changer : la base de référence utilise déjà le disque. Déplacez-le éventuellement vers un HDD pour un **nouveau** déploiement (`stateful_pvc_storage_class = "rad-hdd-rwo"`) ; sur un déploiement en cours, cela n'affecte que les nouveaux disques. N'utilisez pas `standard` : un disque de cette classe ne peut pas faire l'objet d'un instantané (snapshot), il ne bénéficie donc d'aucune sauvegarde.

#### Étape 2 — Appliquer {#step-2--apply-5}

Rien à appliquer.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                                          # sts 1/1; pvc data-$SERVICE-0 Bound 10Gi
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR; df -h /data; ls /data'

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"               # 200
```

*Enregistré dans la base de référence LangFlow_GKE : StatefulSet, `/data` sur un PVC ext4, `fsGroup 1000`, `LANGFLOW_CONFIG_DIR` actif, et un fichier importé via l'API de LangFlow écrit sous `/data/<user-id>/` qui a pu être téléchargé avec un contenu identique au byte près après un remplacement de pod (il renvoyait `404` avant le correctif).* Importez un fichier dans l'UI (un composant **File**) et répétez la suppression du pod pour le constater par vous-même.

#### Pour aller plus loin {#explore-further-5}

- **Ce que ferait la désactivation du disque** (*code uniquement*) : `stateful_pvc_enabled = false` transforme la charge de travail en Deployment, mais `LANGFLOW_CONFIG_DIR` reste `/data`, qui se trouve alors sur le disque jetable du pod. Les importations disparaîtraient à chaque redémarrage tandis que LangFlow continuerait de les lister — le défaut exact que le module a corrigé. Laissez-le activé.

#### Points de vigilance {#watch-out-for-5}

- La classe par défaut `standard-rwo` utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab. Le disque est **conservé** lorsque le pod est réduit (scale down) ou que le StatefulSet est supprimé.
- `stateful_fs_group` ne s'applique qu'à la création sur un StatefulSet : le modifier ultérieurement applique un changement vert sans effet réel.
- Une mise à jour de StatefulSet échoue occasionnellement avec le message *"Missing Resource Identity After Update"* (un bogue du fournisseur). Relancez **Update** sans modifier les paramètres.

#### Rétablir {#revert-5}

Supprimez le marqueur : `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/marker.txt`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** plafonner le total du processeur et de la mémoire que l'espace de noms peut utiliser, dimensionné de manière à ce que les jobs de base de données et le remplacement d'un pod tiennent toujours, et voir quelles tailles de quota ce module vous permet de définir.

**Vous allez :** créer un ResourceQuota · lire l'utilisation en direct associée · voir quelles limites proviennent du socle.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée une ResourceQuota Kubernetes dans l'espace de noms de l'application. |
| `quota_cpu_requests` | `""` | Oui | Total des demandes (requests) de CPU autorisées dans l'espace de noms. (par ex., '4', '4000m') |
| `quota_cpu_limits` | `""` | Oui | Total des limites (limits) de CPU autorisées dans l'espace de noms. (par ex., '8', '8000m') |
| `quota_memory_requests` | `""` | Oui | Total des demandes (requests) de mémoire autorisées dans l'espace de noms. (par ex., '4Gi') |
| `quota_memory_limits` | `""` | Oui | Total des limites (limits) de mémoire autorisées dans l'espace de noms. (par ex., '8Gi') |

**Ce qui s'applique ici.** Le wrapper transmet `enable_resource_quota` ainsi que les quatre tailles de CPU/mémoire au socle. `quota_max_pods`, `quota_max_services` et `quota_max_pvcs` sont déclarés mais ne sont pas transmis (le texte de leur formulaire le stipule), de sorte que ces trois-là prennent toujours les valeurs par défaut du socle : 20 pods, 10 Services et 5 PVC.

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # app (1) + proxy sidecar + database jobs, with headroom
quota_cpu_limits      = "8"
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"; LangFlow alone needs 2Gi
quota_memory_limits   = "16Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Attendu : `Used` montre le pod LangFlow et son proxy sidecar bien en deçà de `Hard`, et `pods 20`, `services 10`, `persistentvolumeclaims 5` comme limites strictes, quelles qu'aient été vos saisies dans les trois champs non déclarés. *Vérifié sur `App_GKE`*, Groupe 8, qui appelle le même code du socle ; non réexécuté sur LangFlow.

#### Pour aller plus loin {#explore-further-6}

- Définir `quota_memory_requests = "8"` : le plan échoue sur la validation des variables avant qu'aucun changement ne soit opéré.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms, y compris les jobs de base de données et les pods du CronJob de sauvegarde. Un quota dimensionné exactement au pod en cours d'exécution les bloque.

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** comprendre pourquoi un seul pod LangFlow ne dispose pas de PodDisruptionBudget, et ce que la répartition topologique (topology spread) apporte à la spécification du pod.

**Vous allez :** activer le PDB et confirmer qu'aucun n'est créé avec un seul réplica · ajouter des contraintes de répartition topologique (topology spread constraints) et les lire sur le pod.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Crée un PodDisruptionBudget Kubernetes qui limite l'indisponibilité des pods lors des perturbations volontaires. |
| `pdb_min_available` | `"1"` | Oui | Nombre minimal de pods qui doivent rester disponibles lors de perturbations volontaires. (ex. : '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Ajoute des TopologySpreadConstraints pour répartir les pods de manière équilibrée entre les zones des nœuds GKE. |
| `topology_spread_strict` | `false` | Yes | Si défini sur true, utilise 'DoNotSchedule' si la répartition topologique ne peut pas être respectée. Utilisé uniquement lorsque enable_topology_spread est à true. |

**Ce qui s'applique ici.** `enable_pod_disruption_budget` a pour valeur par défaut `false`, et même lorsqu'il est activé, le socle ignore le PDB tant que `max_instance_count` est à 1 — un budget qui ne conserve qu'un seul pod bloquerait chaque vidage de nœud (drain) et chaque mise à niveau de GKE. LangFlow doit rester à un seul réplica (lab 4), de sorte qu'une mise à niveau de nœud redémarre `$SERVICE-0` ; son disque et sa base de données survivent, et les utilisateurs se reconnectent. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false   # ScheduleAnyway: never blocks a single pod
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le modèle de pod reçoit les contraintes de répartition, ce qui remplace `$SERVICE-0`. Vous pourriez voir l'erreur « Missing Resource Identity » du fournisseur sur le StatefulSet — relancez **Update**. 5 à 10 minutes. |

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb -n "$NS"                                  # No resources found (max_instance_count = 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`*, Groupe 9, qui appelle le même code du socle ; non réexécuté sur LangFlow. L'ignorance du PDB à un réplica est lue à partir du code du socle (`App_GKE/pdb.tf`). |

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque vidage (drain) et mise à niveau de GKE. |
- Le PVC est zonal : un pod StatefulSet ne peut être replanifié que dans la zone où réside son disque, de sorte qu'une répartition stricte par zone ne peut pas le déplacer. |

#### Rétablir {#revert-7}

```hcl
enable_pod_disruption_budget = false
enable_topology_spread       = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent quand LangFlow est démarré, vivant et prêt (ce qui, sur ce module, configure également la vérification de santé de la Gateway) et ajouter une surveillance synthétique et basée sur les métriques. |

**Vous allez :** définir les délais des sondes et les observer sur le pod en cours d'exécution ainsi que dans la HealthCheckPolicy · créer un test de disponibilité (uptime check) ciblant l'hôte `nip.io` · ajouter une règle d'alerte personnalisée.
**Durée :** 25 min · **Coût :** faible (exécutions du test de disponibilité) · **Prérequis / configuration externe :** la ressource `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un. |

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Yes | Configuration de la sonde de vivacité. LangFlow utilise /health. Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | voir `variables.tf` | Yes | Configuration de la sonde de démarrage (startup). Exemple : &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | voir `variables.tf` | **No** | Configuration du test de disponibilité. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |

**Quelles variables sont actives ici.** Ce wrapper associe `startup_probe_config` à la sonde de démarrage et **`health_check_config` à la sonde de vivacité**, et le socle réplique la sonde de vivacité dans la sonde de disponibilité (readiness) et dans le paramètre `HealthCheckPolicy` de la Gateway. Ainsi, sur LangFlow_GKE, ces deux variables sont celles qui sont actives. Toutes deux utilisent par défaut une vérification HTTP de `/health` ; la sonde de démarrage autorise 30 s plus 30 × 10 s pour le premier démarrage lent de LangFlow. |

#### Étape 1 — Configurer {#step-1--configure-8}

```hcl
startup_probe_config = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 10
  failure_threshold     = 45      # up to ~8 minutes for a slow first boot
}
health_check_config = {
  enabled = true, type = "HTTP", path = "/health"   # must return a literal 200
  initial_delay_seconds = 15, timeout_seconds = 6, period_seconds = 20, failure_threshold = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/health"
  check_interval = "60s"          # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "langflow-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Étape 2 — Appliquer {#step-2--apply-8}

**Update**. Le modèle de pod est modifié (`$SERVICE-0` est remplacé), la HealthCheckPolicy est mise à jour, et un test de disponibilité ainsi qu'une règle d'alerte sont créés. Environ 5 à 10 minutes. |

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness: path /health, periodSeconds 20, failureThreshold 5; startup: failureThreshold 45
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~langflow-memory-limit" \
  --format="table(displayName,enabled)"
```

*Vérifié sur `App_GKE`*, Groupe 10, qui appelle le même code du socle ; non réexécuté sur LangFlow. Les sondes `/health` et la réussite de la vérification de santé de la Gateway font partie de la base de référence (`200` dans l'enregistrement du 12-08-2026). Un test de disponibilité est sûr ici car `min_instance_count = 1` maintient le pod en cours d'exécution. |

#### Pour aller plus loin {#explore-further-7}

- Une alerte mémoire est celle qui s'avère utile pour LangFlow : un pod tué par OOM (OOM-killed) affiche `reason: OOMKilled` dans `kubectl describe pod "$SERVICE-0" -n "$NS"`, et la mémoire augmente avec les composants chargés. |

#### Points de vigilance {#watch-out-for-8}

- La vérification de santé de la Gateway nécessite un **code 200 explicite**. Ne pointez pas `health_check_config` vers un chemin qui redirige ou nécessite une connexion (`/` dessert l'application web, les chemins de l'API nécessitent un jeton). |
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées
  sans erreur.

#### Rétablir {#revert-8}

```hcl
startup_probe_config = { enabled = true, path = "/health" }
health_check_config  = { enabled = true, path = "/health" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuelle dans un ordre contrôlé, un CronJob planifié, et un service compagnon que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs à côté de l'élément `db-init` du module · ajouter un CronJob et l'exécuter à la demande · ajouter un service auxiliaire `nginx` et l'appeler depuis l'intérieur du conteneur LangFlow.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun. |

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Jobs Kubernetes à exécuter avant le démarrage de l'application. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND le job (wait_for_completion), et sa valeur par défaut ici est false, de sorte qu'un job dépendant est créé dès que l'objet Job de son prédécesseur existe plutôt qu'après la réussite de ce dernier — les deux pods s'exécutent alors simultanément. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas — les init jobs y s'achèvent avant que le Service ne soit créé. |
| `cron_jobs` | `[]` | Yes | Tâches de cluster planifiées sous forme de CronJobs Kubernetes. |
| `additional_services` | `[]` | **No** | Services GKE sidecar ou auxiliaires déployés aux côtés de LangFlow. La suppression d'une entrée disposant d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

**Ce qui s'applique ici.** Le propre job `db-init` de LangFlow s'exécute toujours ; il crée l'utilisateur et la base de données et octroie à l'utilisateur ses privilèges. Les jobs que vous répertoriez s'exécutent en parallèle. Seul un job personnel nommé `db-init` le remplacerait, n'utilisez donc pas ce nom. |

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

**Mise à jour**. De nouveaux jobs, un CronJob, un Deployment + Service pour `nginx`, et un déploiement progressif (rollout) de l'application (qui gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, Groupe 11, qui appelle le même code du socle ; non réexécuté sur LangFlow. Le maintien de `db-init` est lu à partir de `LangFlow_Common/main.tf` — code uniquement. |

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os,urllib.request; r=urllib.request.urlopen(os.environ['NGINX_URL']); print(r.status, r.read(60))"
# 200 b'<!DOCTYPE html>...'
```

#### Pour aller plus loin {#explore-further-8}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son paramètre `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` amène Terraform à attendre leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en plus** du job intégré `db-init`. Un job portant le même nom **remplace** le job intégré, il doit donc effectuer le même travail.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []      # empty restores LangFlow's own db-init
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
| `enable_cicd_trigger` | `false` | Yes | Active un déclencheur Cloud Build pour les builds et déploiements automatiques depuis GitHub. |
| `github_repository_url` | `""` | Oui | URL HTTPS complète du dépôt GitHub. (ex. : 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Oui | Token d'accès personnel GitHub pour l'authentification Cloud Build. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Configuration avancée du trigger Cloud Build. |
| `enable_cloud_deploy` | `false` | **No** | Bascule la CI/CD vers un pipeline Cloud Deploy géré par Google. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Étapes du pipeline de promotion Cloud Deploy. La suppression d'une étape de la liste entraîne la suppression de la base de données et des buckets associés à cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images ne sont refusées que lorsque le cluster les examine et que la politique du projet exige des attestation (attestations). Ces deux éléments sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` est déclaré par ce module mais n'est jamais transmis (Annexe), de sorte que le mode d'évaluation est celui que définit déjà la politique de Binary Authorization du projet.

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

*Vérifié sur `App_GKE`*, Groupe 12, qui appelle le même code de socle (Foundation) ; non réexécuté sur LangFlow.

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

#### Pour aller plus loin {#explore-further-9}

- Un pipeline CI/CD effectue le build à partir du Dockerfile de votre dépôt, en remplaçant le wrapper du module ; le dépôt doit conserver le script de démarrage (`langflow-entrypoint.sh`), faute de quoi LangFlow perd son URL de base de données et l'étape `migration --fix`.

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

> **Objectif :** monter le partage NFS partagé, prouver qu'un fichier survit au remplacement d'un pod, et comprendre pourquoi les uploads de LangFlow n'y vont pas.

**Vous allez :** activer NFS · écrire, redémarrer, lire · confirmer que `LANGFLOW_CONFIG_DIR` pointe toujours vers le disque · comparer `NFS_SERVER_IP` à `REDIS_HOST`.
**Durée :** 20 min · **Coût :** nul (serveur NFS partagé) · **Prérequis / configuration externe :** un serveur NFS Services_GCP.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `false` | **Non** | Provisionne un dossier réseau partagé (NFS) pour un stockage de fichiers partagé et persistant. Utile pour les uploads de fichiers des workflows LangFlow. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. (ex. : '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Nom d'une VM GCE NFS existante à utiliser. Laissez vide pour une découverte automatique. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour la VM GCE NFS intégrée (inline). (ex. : 'app-nfs') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est trouvé ou créé par la plateforme. |

**Ce qui s'applique ici.** LangFlow écrit les fichiers uploadés dans `LANGFLOW_CONFIG_DIR`, que le wrapper lie à `stateful_pvc_mount_path` (`/data`), et jamais à `nfs_mount_path`. Ainsi, `enable_nfs = true` monte un véritable partage sain sur lequel LangFlow n'écrit pas, malgré la mention « Utile pour les uploads de fichiers des workflows LangFlow » du formulaire. Ce lab montre le montage et le prouve. NFS est également ce qui fournit un hôte Redis par défaut (Lab 15). `job_active_deadline_seconds` est déclaré mais non transmis par ce module.

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Mise à jour** (non sécurisée pour les mises à jour). Le modèle de pod change et `$SERVICE-0` est remplacé par le partage monté. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs /data      # an NFS export, and the disk
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $LANGFLOW_CONFIG_DIR'   # still /data

# Persistence across a pod replacement
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker

kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
# REDIS is empty: enable_redis is off
```

*Vérifié sur `App_GKE`*, Groupe 13, qui appelle le même code de socle (Foundation) ; non réexécuté sur LangFlow. Le fait que les uploads de LangFlow restent sur `/data` se lit dans le wrapper (`langflow.tf` définit `config_dir = var.stateful_pvc_mount_path`) — code uniquement.

#### Points de vigilance {#watch-out-for-11}

- Ne définissez pas `stateful_pvc_mount_path` sur le chemin NFS : un conteneur ne peut pas monter deux volumes au même chemin, et le plan échoue.

#### Rétablir {#revert-11}

```hcl
enable_nfs = false
```

Le fichier marqueur reste sur le partage (`/share/<SERVICE>`) ; il est supprimé lors de la suppression du
déploiement.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non-root et le chiffrer à l'aide d'une clé gérée par le client (CMEK).

**Vous allez :** créer un bucket `assets` avec gestion des versions · le monter sur `/srv/gcs` avec des options de montage de propriété pour l'uid 1000 de LangFlow · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage du bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Détermine si le module provisionne des buckets GCS. |
| `storage_buckets` | voir `variables.tf` | **Non** | Configurations des buckets Cloud Storage pour l'application LangFlow. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse à monter via CSI. |
| `manage_storage_kms_iam` | `false` | **Non** | Si défini sur true, crée des clés KMS CMEK et active le chiffrement CMEK sur les buckets de stockage. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Si défini sur true, active le chiffrement CMEK sur les images de conteneurs dans Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Protection de rétention des images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Yes | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Yes | Même portée que ci-dessus. |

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
  # writable by LangFlow, which runs as uid 1000
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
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

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`*, Groupe 14, qui appelle le même code de socle (Foundation) ; non réexécuté sur LangFlow.

LangFlow n'utilise pas ce bucket de lui-même : ses uploads restent sur `/data` (Lab 7). Un montage GCS sert aux fichiers que vous souhaitez partager avec d'autres outils ; un flux peut les lire par leur chemin.

#### Pour aller plus loin {#explore-further-10}

- Supprimez les options `uid`/`gid`/mode et écrivez à nouveau. Le montage appartiendra alors à root et le processus LangFlow sous uid-1000 obtiendra généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache stat (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` **ne** tolère **pas** la mise à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **ainsi que son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC `/data` (vérification lors du plan).
- Le pod est remplacé pour ajouter le sidecar Fuse ; sur ce StatefulSet, le disque `/data` est conservé.

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé demeure (inutilisée) dans le projet.

---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** voir exactement ce qu'injecte l'activation de Redis, et pourquoi LangFlow ne l'utilise pas.

**Vous allez :** activer Redis avec le serveur NFS comme hôte · lire les variables `REDIS_*` injectées · voir comment un mot de passe les modifie.
**Durée :** 15 min · **Coût :** nul · **Prérequis / configuration externe :** un serveur NFS Services_GCP (qui héberge également Redis).

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Active Redis comme backend de cache. Non requis pour les fonctionnalités principales de LangFlow. |
| `redis_host` | `""` | Yes | Nom d'hôte ou adresse IP du serveur Redis. Requis lorsque enable_redis est défini sur true. (ex. '10.0.0.5') |
| `redis_port` | `"6379"` | Oui | Port TCP du serveur Redis. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si non requis. Définir une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://hote:port) ; une fois qu'il est défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt que comme simple variable d'environnement et ARRÊTE d'injecter REDIS_URL, de sorte que le mot de passe ne se trouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même en y intégrant le mot de passe. |

**Ce qui s'applique ici.** Le formulaire indique que Redis n'est « pas requis pour les fonctionnalités principales de LangFlow », et ce module ne définit aucun des paramètres de cache propres à LangFlow. Par conséquent, LangFlow conserve son cache par défaut et ignore les variables génériques `REDIS_*` injectées par le socle. Ce lab les examine. La règle de validation du plan du module refuse `enable_redis = true` sans `redis_host` ni `enable_nfs`.

#### Étape 1 — Configurer {#step-1--configure-13}

Essayez d'abord `enable_redis = true` seul et lisez l'erreur du plan. Puis :

```hcl
enable_redis = true
enable_nfs   = true                        # the NFS server is the default Redis host
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> a REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le modèle de pod change et `$SERVICE-0` est remplacé. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  <the NFS server IP>
# REDIS_PORT  6379
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL once redis_auth is set)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^LANGFLOW_.*REDIS"'   # 0
```

*Vérifié sur `App_GKE`*, Groupe 15, qui appelle le même code de socle (Foundation) ; non réexécuté sur LangFlow.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
enable_nfs   = false
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** étendre la base de données PostgreSQL de LangFlow avec des extensions, exposer sa connexion sous des noms de variables d'environnement supplémentaires, et faire pivoter son mot de passe sans perturber LangFlow.

**Vous allez :** installer `pg_trgm` et `uuid-ossp` · ajouter des alias `LF_DB_*` · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 40 min · **Coût :** faible (un job Cloud Run et un déclencheur Eventarc pour la rotation) · **Prérequis :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données Cloud SQL. (ex. : 'POSTGRES_15', 'NONE') |
| `application_database_name` | `"langflowdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. (ex. : 'langflowdb') REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles (Foundations) déduisent le vrai nom de la base de données du NOM DE SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"langflowuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour LangFlow. (ex. : 'langflowuser') REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles (Foundations) déduisent le vrai utilisateur du NOM DE SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe de l'utilisateur de base de données généré aléatoirement. Plage valide : 16–64 (par exemple, 32). AVERTISSEMENT : modifier cette valeur sur un déploiement EN COURS D'EXÉCUTION interrompt l'authentification à la base de données. Cela régénère le mot de passe dans Terraform et écrit une nouvelle version dans Secret Manager alors que la base de données détient toujours l'ancienne, et l'ancienne version est détruite, de sorte qu'aucun retour arrière n'est possible. Chaque connexion à la base de données échoue alors jusqu'à ce que le job db-create soit réexécuté manuellement (il est idempotent). Ce n'est PAS le même cheminement que enable_auto_password_rotation, qui déploie un job de rotation et respecte rotation_propagation_delay_sec ; une modification de la longueur ne comporte aucune étape de propagation. Définissez cette valeur une seule fois, lors du premier déploiement. |
| `enable_postgres_extensions` | `false` | Oui | Permet l'installation d'extensions PostgreSQL. S'applique uniquement lorsque database_type est une variante PostgreSQL. |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer. (ex. : ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Oui | Permet l'installation de plugins MySQL. S'applique uniquement lorsque database_type est une variante MySQL. |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer. |
| `enable_auto_password_rotation` | `false` | Oui | Active la rotation automatique du mot de passe de l'utilisateur de la base de données via un CronJob Kubernetes. |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes à attendre après la rotation du mot de passe avant de redémarrer les pods GKE. (ex. : 90) |
| `db_host_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le mot de passe de la base de données. |
| `db_port_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Yes | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

**Ce qui s'applique ici.** `database_type` a pour valeur par défaut `POSTGRES_15` et le wrapper la transmet dans la configuration de LangFlow, de sorte que la valeur du formulaire est celle qui est active. LangFlow n'a pas besoin d'extensions ; ce lab en utilise deux inoffensives pour illustrer le mécanisme. Le script de démarrage construit `LANGFLOW_DATABASE_URL` à partir de `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME` **à chaque démarrage du conteneur**, de sorte qu'un mot de passe ayant subi une rotation est pris en compte par LangFlow dès le redémarrage suivant.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm", "uuid-ossp"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LF_DB_HOST"
db_port_env_var_name           = "LF_DB_PORT"
db_user_env_var_name           = "LF_DB_USER"
db_password_env_var_name       = "LF_DB_PASSWORD"
db_name_env_var_name           = "LF_DB_NAME"
```

#### Étape 2 — Appliquer {#step-2--apply-14}

Crée le job d'extensions `…-db-extensions`, le job de rotation `<service>-pw-rotator`, le déclencheur Eventarc, et remplace `$SERVICE-0` par les variables d'environnement d'alias. 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
kubectl logs -n "$NS" job/"$SERVICE"-db-extensions --all-containers | tail -5     # the CREATE EXTENSION results
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo "$DB_HOST=$LF_DB_HOST $DB_NAME=$LF_DB_NAME $DB_USER=$LF_DB_USER"'
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Exécutez maintenant une rotation de bout en bout (`$DB_SECRET` provient de la tâche 2, étape 4) :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version

# Restart LangFlow so its start-up script rebuilds the database URL, then check it reconnects
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
curl -s "${URL}/health_check"; echo                                        # database status ok
```

*Vérifié sur `Odoo_GKE`*, Groupe 16, la référence PostgreSQL sur GKE, qui appelle le même code de socle ; non réexécuté sur LangFlow. Le groupe 16 a validé sur LangFlow_GKE dans l'enregistrement du 12-08-2026 ; l'étape de rotation n'en faisait pas partie.

#### Points de vigilance {#watch-out-for-13}

- **Redémarrage après une rotation.** Le pod en cours d'exécution conserve le mot de passe avec lequel il a démarré.
- **Faites pivoter uniquement le mot de passe de la base de données.** N'ajoutez jamais de versions à `$KEY_SECRET` (`LANGFLOW_SECRET_KEY`).
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution** : cela écrit un nouveau mot de passe tandis que la base de données conserve l'ancien, et l'ancienne version est détruite.
- `application_database_name` / `application_database_user` ne modifient rien ; la base de données et l'utilisateur sont toujours nommés d'après le service.
- **Ne modifiez pas `database_type`.** `NONE` supprime la base de données attendue par le script de démarrage, et un moteur MySQL ne peut pas être atteint avec l'URL PostgreSQL qu'il construit.

#### Rétablir {#revert-14}

`enable_postgres_extensions = false`, `postgres_extensions = []` (les extensions installées restent dans la
base — sans incidence), `enable_auto_password_rotation = false` (le job et le déclencheur sont supprimés ;
le mot de passe actuel reste valide), et réinitialisez les cinq `db_*_env_var_name` à `""`.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** planifier les sauvegardes de LangFlow (la base de données et le disque `/data`), en effectuer une à la demande et comprendre dans quels cas une import est refusée.

**Vous allez :** modifier le calendrier et la rétention des sauvegardes · exécuter une sauvegarde immédiate et trouver ses deux archives · lire le déroulement d'un import.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** un import nécessite un deuxième déploiement, neuf ; il s'effectue uniquement dans une base de données vide.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Expression cron UTC de planification des sauvegardes. (ex. : '0 2 * * *' pour tous les jours à 2h00) |
| `backup_retention_days` | `7` | Oui | Nombre de jours de conservation des fichiers de sauvegarde. (ex. : 7) |
| `enable_backup_import` | `false` | **Non** | Déclenche un job d'import de base de données ponctuel lors du déploiement. |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'importation lit exclusivement le bucket des sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_file` | `"backup.sql"` | Yes | Nom de fichier de la sauvegarde à importer. (ex. : 'backup.sql') |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde. (ex. : 'sql', 'auto') |

**Ce qu'une sauvegarde couvre.** LangFlow dispose d'une base de données SQL et d'un disque qui lui sont propres, et possède donc une planification unique : le CronJob `$SERVICE-files-export`. Chaque exécution sauvegarde d'abord la base de données Cloud SQL (un job `$SERVICE-files-database`, créé à partir du modèle du CronJob `db-export`) : les flux, les utilisateurs, les clés d'API et les identifiants stockés (chiffrés avec `LANGFLOW_SECRET_KEY`, de sorte qu'une restauration n'est utile qu'avec la même clé). Ce n'est qu'une fois cette étape terminée avec succès qu'elle effectue un instantané (snapshot) du disque `/data` et archive les fichiers importés. Les deux archives portent le même nom : `backups/backup-<time>.tar.gz` (la base de données) et `disk-backups/backup-<time>.tar.gz` (le disque). Le CronJob `$SERVICE-db-export` est conservé, suspendu ; un job créé manuellement à partir de celui-ci sauvegarde uniquement la base de données. Le job supprime ses propres archives de plus de `backup_retention_days` une fois qu'une nouvelle sauvegarde est terminée et conserve les trois plus récentes ; une archive de disque est supprimée lorsque son archive de base de données correspondante l'est. Si la partie disque échoue, l'archive de la base de données de cette exécution est conservée et l'exécution se solde par un échec avec la mention "THE DISK IS NOT IN IT". Consultez le [guide App_GKE](../modules/App_GKE.md), Groupe 17. Contrairement à l'application d'exemple du socle, ce module ne déploie aucun élément `backup.sql` d'exemple.

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. La planification du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
kubectl get cronjob "$SERVICE-db-export" -n "$NS"                                               # SUSPEND True
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now: the database first, then the disk
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=900s
kubectl logs -n "$NS" job/lab-export-now | tail -5
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"        # backup-<time>.tar.gz: the database
gcloud storage ls -l "gs://gcs-$SERVICE-backups/disk-backups/"   # backup-<time>.tar.gz, same time: the disk
kubectl get pvc,volumesnapshot -n "$NS"                          # only data-$SERVICE-0 is left
```

*L'export de la base de données a été vérifié sur `Odoo_GKE`*, le groupe 17, la référence PostgreSQL sur GKE qui fait appel au même code de module socle ; cette exécution est antérieure à la sauvegarde du disque. La sauvegarde d'une base de données avec son disque a été exécutée sur Vaultwarden (environ 2,5 minutes : base de données 35 s, instantané 40 s, archive 75 s ; le pod de l'application n'a pas été redémarré). Aucune des deux n'a été réexécutée sur LangFlow.

#### Étape 4 — Parcourir un import {#step-4--read-through-an-import}

Une restauration s'effectue dans un **nouveau** site. Déployez-le avec `deploy_application = false`, copiez `backups/backup-<time>.tar.gz` et `disk-backups/backup-<time>.tar.gz` dans son bucket de sauvegardes, puis définissez `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_format = "auto"` et `backup_file = "backups/backup-<time>.tar.gz"` (un chemin au sein de `gs://gcs-<service>-backups/`, et non un URI `gs://`). Le job d'import restaure la base de données. La première étape du pod, `files-import`, restaure le disque `/data` à partir de l'archive du même nom, et d'aucune autre. Si cette archive ne se trouve pas dans le bucket, le pod ne démarre pas et l'étape le signale ; un objet vide `disk-backups/backup-<time>.none` lui permet de continuer sans le disque de manière délibérée. La restauration lit uniquement le bucket de sauvegardes, et non Google Drive.

N'activez pas l'import sur ce site en cours d'exécution : le job d'import s'arrête car la base de données contient déjà des tables, et `files-import` ne décompresse jamais par-dessus des fichiers — sur un disque qui contient déjà des fichiers, il s'arrête avec une erreur et le pod ne démarre pas. Configurez à nouveau `enable_backup_import = false` une fois la restauration terminée. *Code uniquement sur LangFlow.*

#### Points de vigilance {#watch-out-for-14}

- Conservez la valeur **`LANGFLOW_SECRET_KEY`** avec vos sauvegardes ; sans elle, les identifiants stockés dans une base de données restaurée ne peuvent pas être déchiffrés.
- Un job créé manuellement à partir de `$SERVICE-db-export` sauvegarde uniquement la base de données ; utilisez `$SERVICE-files-export`.
- Supprimez votre Job manuel ensuite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du Job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à celui-ci.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Exécute des scripts SQL personnalisés à partir d'un bucket GCS sur la base de données de l'application. |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL. Requis lorsque enable_custom_sql_scripts est défini sur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS à partir duquel les scripts SQL sont exécutés. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécute des scripts SQL personnalisés en tant qu'utilisateur racine de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-16}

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

#### Étape 2 — Appliquer {#step-2--apply-16}

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, le groupe 18, qui fait appel au même code de module socle ; non réexécuté sur LangFlow. LangFlow ignore la table `lab_order_check`.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-11}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les avec `01-`, `02-`...
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le Job ne trouve rien.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** comprendre la passerelle (Gateway) que la configuration de référence utilise déjà — HTTPS `nip.io`, un certificat géré, une sonde de santé sur `/health` — et, en option, la migrer vers votre propre domaine.

**Vous allez :** lire la passerelle, le certificat et la sonde de santé · confirmer qu'il n'y a pas de deuxième accès · éventuellement ajouter votre propre domaine.
**Temps :** 30 min (l'émission du certificat pour un nouveau domaine représente la majeure partie) · **Coût :** aucun au-delà de la configuration de référence · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` pour le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE pour les règles de pare-feu VPC. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Provisionne une ressource Ingress Kubernetes pour les noms d'hôtes définis dans application_domains. |
| `application_domains` | `[]` | **Non** | Noms de domaine personnalisés pour l'Ingress de l'application. (ex. : ['langflow.example.com']) |
| `reserve_static_ip` | `true` | Oui | Provisionne une adresse IP externe statique globale pour l'équilibreur de charge. Recommandé pour le mappage DNS en production. |
| `static_ip_name` | `""` | **Non** | Nom de l'adresse IP statique. Laissez vide pour une génération automatique. |

**Ce qui s'applique ici.** `enable_custom_domain` a pour valeur par défaut `true` et `reserve_static_ip` a pour valeur par défaut `true`, de sorte que la configuration de référence dessert déjà LangFlow via une passerelle dotée d'une IP globale réservée et d'un certificat géré par Google pour `<a-b-c-d>.nip.io`. La sonde de santé de la passerelle reflète la sonde de vivacité (`health_check_config`, `/health`).

#### Étape 1 — Configurer {#step-1--configure-17}

Rien à modifier pour `nip.io`. Pour utiliser votre propre domaine :

```hcl
application_domains = ["langflow.example.com"]
```

créez ensuite un enregistrement `A` pour celui-ci pointant vers `$GW_IP`.

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mettez à jour** uniquement si vous avez ajouté un domaine (opération non sécurisée pour les mises à jour : le formulaire émet un avertissement). Un certificat pour le nouveau nom est créé. Comptez environ 5 minutes, plus l'émission du certificat.

#### Étape 3 — Vérifier {#step-3--verify-17}

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health
kubectl get svc "$SERVICE" -n "$NS"                             # ClusterIP, EXTERNAL-IP <none>
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/health"       # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

*Vérifié sur `App_GKE`*, le groupe 19, qui fait appel au même code de module socle ; non réexécuté sur LangFlow. La passerelle desservant `200` sur `/health` fait partie de la configuration de référence de LangFlow.

#### Pour aller plus loin {#explore-further-12}

- **Sans la passerelle** (*code uniquement*) : `enable_custom_domain = false` (avec Cloud Armor et CDN désactivés) fait du Service un équilibreur de charge L4 `LoadBalancer` sur le port 80 en HTTP standard, avec une IP régionale réservée. Les mots de passe et clés API transriteraient alors sur Internet en clair — conservez la passerelle.
- **Renommage d'IP statique (opération non sécurisée pour les mises à jour) :** `static_ip_name = "lab-langflow-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat.

#### Points de vigilance {#watch-out-for-16}

- Utilisez la forme en **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers
  l'IP de la passerelle.
- Une nouvelle passerelle peut renvoyer `404`/`502` pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`.

#### Rétablir {#revert-17}

```hcl
application_domains = []
static_ip_name      = ""
```

Supprimez tous les enregistrements DNS que vous avez créés.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (`enable_custom_domain = true` du lab 19, ou `enable_cloud_armor = true` du lab 21) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les gardes de la phase de plan de l'étape 2 se déclenchent sans celle-ci.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour exiger une authentification par identité Google. Recommandé pour les déploiements LangFlow en production. |
| `iap_authorized_users` | `[]` | Oui | Liste des utilisateurs autorisés pour l'IAP. (ex. : ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes autorisés pour l'IAP. (ex. : ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth 2.0 pour l'IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_oauth_client_secret` | `""` | Yes | Secret client OAuth 2.0 pour IAP. Requis lorsque enable_iap est défini sur true. |
| `iap_support_email` | `""` | Oui | E-mail de support affiché sur l'écran de consentement OAuth lorsque l'IAP est activé. (ex. : 'help@example.com') Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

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

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la page de connexion propre à LangFlow, de sorte que les utilisateurs s'authentifient deux fois. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP.

*Vérifié sur `App_GKE`*, Groupe 20, qui appelle le même code de socle ; non réexécuté sur LangFlow.

**Flows appelés en tant qu'API.** Derrière IAP, chaque requête — y compris les appels d'API vers vos flows avec une clé d'API LangFlow — doit également porter un jeton d'identité Google accepté par IAP. Prévoyez cela avant d'activer IAP pour un déploiement dont les flows sont appelés par d'autres systèmes. *Code uniquement.*

#### Pour aller plus loin {#explore-further-13}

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

`curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"` renvoie à nouveau 200. Supprimez le client OAuth dans la console si vous n'en avez plus besoin.

---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la politique associée au service backend de la Gateway · observer le passage de 200 à 403 des sondes SQLi/XSS · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et le répartiteur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Associe une règle de sécurité Cloud Armor au backend de l'Ingress GKE. |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR admin pour l'accès privilégié. (par ex., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Yes (Oui) | Active Cloud CDN sur le backend de l'Ingress GKE. S'applique uniquement lorsque enable_custom_domain est défini sur true. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (avertissement : `enable_cloud_armor` ne gère pas les mises à jour en toute sécurité). La passerelle de base (Gateway) est déjà active, la règle est donc rattachée à son backend ; l'adresse IP du LB régional est libérée. Environ 10 minutes, plus le temps d'obtention du certificat.

#### Étape 3 — Vérifier {#step-3--verify-19}

*Vérifié sur `App_GKE`*, Groupe 21, qui appelle le même code de socle ; non réexécuté sur LangFlow.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-14}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles WAF.

#### Points de vigilance {#watch-out-for-18}

- Les règles prennent **5 à 10 minutes** pour se propager ; un code 200 immédiat sur une sonde d'attaque n'est pas un échec.
- Les règles WAF inspectent les corps de requête et les paramètres. Une entrée de flow qui contient légitimement du SQL ou du HTML (un prompt sur les bases de données, par exemple) peut être bloquée avec un code 403 — testez vos vrais flows avec Armor activé.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor ne protège que la Gateway. Une IP L4 externe restante sur le Service (section *Pour aller plus loin* du Lab 19) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de la réconciliation du backend — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est détachée et supprimée. La passerelle (Gateway) reste, car `enable_custom_domain` la maintient.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume de Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, le déployeur a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier nécessite `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Applique les périmètres VPC Service Controls autour des API GCP utilisées par ce module. |
| `vpc_cidr_ranges` | `[]` | Oui | Plages CIDR des sous-réseaux VPC pour le niveau d'accès réseau VPC-SC. (par ex., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Oui | Si vrai, les violations VPC-SC sont consignées dans les journaux mais ne sont pas bloquées. |
| `organization_id` | `""` | Oui | ID d'organisation GCP pour la stratégie Access Context Manager de VPC-SC. Découverte automatique si vide. |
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

*Vérifié sur `App_GKE`*, Groupe 22, qui appelle le même code de socle ; non réexécuté sur LangFlow. Le groupe 22 a également validé sur LangFlow_GKE dans l'enregistrement du 12/08/2026.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl delete pod "$SERVICE-0" -n "$NS"   # the restart reads the LangFlow secrets again
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme signalent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-15}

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

2. **Mettez à l'échelle (scale)** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, pas un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le nouvel apply suivant). Le HPA ne réduit jamais la mise à l'échelle en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettez à jour la version de l'application** en modifiant `application_version` via **Update** (mettre à jour) sur la page de détails du déploiement ; une nouvelle image est construite et `$SERVICE-0` est remplacé, prévoyez donc une courte interruption. Le script de démarrage exécute `langflow migration --fix` avant que la nouvelle version ne serve du trafic ; vérifiez `/health_check` ensuite. Conservez `max_instance_count = 1`.

4. **Redémarrez les pods** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérez les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, db-export (suspended), your cron jobs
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

7. **Inspectez la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de LangFlow plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s "${URL}/health_check"; echo
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

8. **Mot de passe superutilisateur perdu ?** Relisez-le à partir de `$PW_SECRET` (tâche 2, étape 3) ; il n'est affiché nulle part ailleurs. **Ne faites jamais pivoter `$KEY_SECRET`.**

---

## Tâche 4 — Observer : journalisation et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LangFlow server log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="langflow"` pour l'application seule, ou `severity>=ERROR` en cas d'échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez le tableau de bord GKE du déploiement dans **Monitoring → Dashboards**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, plus votre alerte du Lab 10) et **Uptime checks** (tests de disponibilité du Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et les nombres de redémarrages par pod.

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
- **OOMKilled au démarrage** (`reason: OOMKilled` dans `kubectl describe pod`) : LangFlow a besoin d'au moins 2 Gio pour charger ses composants. Vérifiez `container_resources.memory_limit`, et augmentez-le si nécessaire ; le pod est remplacé (Lab 4).
- **Échec du démarrage avec `AutogenerateDiffsDetected` / « mismatch between the models and the database » (incohérence entre les modèles et la base de données) :** propre contrôle de migration de LangFlow. Le script de démarrage exécute `langflow migration --fix` en premier ; lisez les lignes `[cloud-entrypoint]` dans `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --previous`.
  Sur la variante Cloud Run, une base de données laissée par un déploiement en échec précédent a nécessité d'être recréée même après `--fix` ; une base de données neuve a seulement besoin du correctif.
- **`/health_check` signale une erreur de base de données :** confirmez que le sidecar `cloud-sql-proxy` est en cours d'exécution, que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez que la NetworkPolicy autorise toujours l'IP Cloud SQL. Ne définissez pas `LANGFLOW_DATABASE_URL` vous-même à moins de vouloir contourner le script de démarrage.
- **Un fichier importé apparaît dans la liste mais son téléchargement renvoie `404` :** le fichier n'est pas sur le disque persistant. Vérifiez que `LANGFLOW_CONFIG_DIR` est égal à `stateful_pvc_mount_path` et que `/data` est un périphérique de bloc (Lab 7).
- **Les identifiants stockés échouent après un redémarrage :** `LANGFLOW_SECRET_KEY` a changé. Restaurez la version précédente de `$KEY_SECRET` et redémarrez.
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` renvoie `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est imputé au budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (lab 8 ; augmentez le quota ou utilisez des suffixes binaires pour la mémoire), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (patientez), ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>`** (uniquement sans la passerelle) : `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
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
| Baseline | Le PVC `data-$SERVICE-0` s'il survit à l'espace de noms | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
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

**Avant la suppression**, exportez ce que vous souhaitez conserver : les flows (**Export** dans l'interface), les deux archives d'une sauvegarde (Lab 17 : la base de données et le disque `/data`) ainsi que la valeur de `$KEY_SECRET`. La base de données, les secrets et le disque sont supprimés avec le déploiement.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

**Déclarés mais non transmis par ce wrapper.** `main.tf` ne les transmet jamais, ils n'ont donc aucun effet dans ce module, quelle que soit la ligne : `quota_max_pods`, `quota_max_services`, `quota_max_pvcs`, `binauthz_evaluation_mode`, `job_active_deadline_seconds`, `job_execution_wait_timeout`, `extra_service_ports`, `network_name`, `sql_instance_name`, `sql_instance_base_name`, `gke_cluster_selection_mode`, `prereq_gke_subnet_cidr`, `prereq_subnet_cidr_override`, `prereq_gke_master_cidr_override`, `explicit_secret_values` et `scripts_dir` (le wrapper fournit ses propres paramètres). Inversement, `health_check_config` et `startup_probe_config` **sont** les paramètres de sonde de vivacité actifs ici (Lab 10), et `deployment_strategy` est transmis bien que sa ligne indique qu'il ne l'est pas.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objet et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant vers la documentation externe de ce module. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Métadonnées uniquement (par ex. ['Services_GCP']). |
| `requires_services` | voir `variables.tf` | **Non** | Correspondance explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette correspondance (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent 1:1 les noms des variables booléennes de Services_GCP. create_redis et create_filestore_nfs doivent rester faux pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Applique une vérification du solde des crédits avant le déploiement. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La suppression d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Garantit que le module Services_GCP est déployé avant ce module. Lorsque le paramètre est défini sur vrai (true), le déploiement échoue au moment du plan avec une erreur explicite si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur faux (false) pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `quota_max_pods` | `""` | Yes | Nombre maximal de pods autorisés dans l'espace de noms. (ex. : '20') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Yes | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. (ex. : '10') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Yes | Nombre maximal de PVC autorisés dans l'espace de noms. (ex. : '5') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `resource_creator_identity` | see `variables.tf` | Yes | Compte de service créateur pour les liaisons IAM. (ex. : 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP à partir de scripts shell (scripts de découverte, mise en miroir des images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur (par ex. 'deployer@my-project.iam.gserviceaccount.com'). |
| `network_name` | `""` | Yes | Nom du réseau VPC. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Stratégie de choix du cluster GKE cible. (ex. : 'explicit', 'round-robin' ou 'primary') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **No** | Nom d'une instance Cloud SQL existante à utiliser. Laissez vide pour une découverte automatique. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Nom de base pour l'instance Cloud SQL intégrée (inline). (ex. : 'app-sql') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Plage CIDR pour le sous-réseau GKE intégré (inline). Ne doit pas chevaucher d'autres sous-réseaux. (ex. : '10.201.0.0/24') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Mode d'application pour Binary Authorization. (ex. : 'ALWAYS_ALLOW', 'REQUIRE_ATTESTATION') Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Yes | Chemin d'accès au répertoire contenant les scripts d'initialisation. Utilise par défaut le répertoire de scripts intégré au module. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend la fin du job de configuration de la base de données (db-create) avant d'avorter, de sorte qu'un job bloqué fait échouer l'apply rapidement au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez-le au moins sur la durée d'exécution propre du job augmentée d'une marge. |
| `prereq_subnet_cidr_override` | `""` | **No** (Non) | Remplacement du sous-réseau VPC intégré. Intégré (inline) uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reprend la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Valeur par défaut : une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré (inline). Intégré (inline) uniquement. |
| `job_active_deadline_seconds` | `3600` | Yes | Budget de temps réel pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives backoff_limit. Déclaré ici pour refléter le socle (Foundation) ; main.tf ne le transmet pas, donc la valeur par défaut propre à App_GKE s'applique - le même schéma inerte que job_execution_wait_timeout. |

## Récapitulatif {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Identité de déploiement | Acheminez les alertes de surveillance vers des personnes et apposez des libellés d'attribution des coûts sur chaque ressource, puis consultez le tableau de bord et les alertes qui s'affichent |
| Lab 3 — Application Identity | Renommez ce que voient les opérateurs, épinglez la version de LangFlow et apprenez quels champs d'identité sont figés lors du premier apply |
| Lab 4 — Runtime & Scaling | Augmentez le délai d'expiration (timeout) de l'équilibreur de charge pour les flux longs, et découvrez pourquoi LangFlow reste sur un seul pod avec au moins 2 GiB |
| Lab 5 — Variables d'environnement et secrets | Injectez une configuration en clair et des secrets Secret Manager dans le pod, et observez les valeurs ayant l'apparence d'identifiants être automatiquement déplacées vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Isolez l'espace de noms LangFlow avec un NetworkPolicy et ajustez le calendrier d'arrêt et de déploiement, tout en maintenant le fonctionnement de la Gateway et des chemins de la base de données |
| Lab 7 — StatefulSet / PVC | Inspectez le disque par pod où LangFlow écrit ses fichiers téléchargés, et **prouvez** la persistance avec une séquence écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonnez ce que l'espace de noms peut consommer avec un ResourceQuota, et découvrez quelles tailles de quota ce module vous permet de définir |
| Lab 9 — Reliability | Comprenez pourquoi un pod LangFlow unique ne dispose pas de PodDisruptionBudget, et ajoutez des contraintes de répartition topologique (topology spread constraints) |
| Lab 10 — Observability | Ajustez les sondes `/health` de LangFlow (qui pilotent également la vérification de santé de la Gateway), et ajoutez un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécutez des Jobs d'initialisation ordonnés, un CronJob planifié et un service compagnon à côté du `db-init` du module |
| Lab 12 — CI/CD | Signez l'image pour Binary Authorization et lisez la politique ; parcourez le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Montez le partage NFS partagé, prouvez qu'un fichier survit à un redémarrage et comprenez pourquoi les téléchargements de LangFlow ne vont pas là-bas |
| Lab 14 — Cloud Storage | Provisionnez un bucket, montez-le dans le pod avec GCS Fuse, écrivez-y en tant qu'uid 1000 de LangFlow et chiffrez-le avec CMEK |
| Lab 15 — Redis Cache | Découvrez ce que l'activation de Redis injecte et pourquoi LangFlow ne l'utilise pas |
| Lab 16 — Database Backend | Ajoutez des extensions PostgreSQL, exposez la connexion sous des noms d'alias et effectuez une rotation du mot de passe de la base de données sans interrompre LangFlow |
| Lab 17 — Backup & Maintenance | Planifiez la sauvegarde de la base de données et du disque `/data`, lancez-en une à la demande et comprenez à quel moment une importation est refusée |
| Lab 18 — Scripts SQL personnalisés | Exécutez vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données de l'application |
| Lab 19 — Access & Networking | Inspectez la Gateway par défaut (HTTPS `nip.io`, certificat géré, vérification de santé sur `/health`) et déplacez-la éventuellement vers votre propre domaine |
| Lab 20 — Identity-Aware Proxy | Exigez une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor et CDN | Attachez un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit, et observez ce que `enable_cdn` fait et ne fait pas |
| Lab 22 — Contrôles de service VPC et journalisation d'audit | Activez la journalisation d'audit du projet ; parcourez un périmètre de contrôles de service VPC en mode simulation (dry-run) |
