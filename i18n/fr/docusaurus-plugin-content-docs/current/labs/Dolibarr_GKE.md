---
title: "Dolibarr on GKE Autopilot — Lab Guide"
description: "Lab pratique : déployer Dolibarr sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
---

<!-- translated-from: docs/labs/Dolibarr_GKE.md @ 3ab7d334 sha256:ae6aa903d95c -->

# Dolibarr on GKE Autopilot — Lab Guide {#dolibarr-on-gke-autopilot--lab-guide}

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Dolibarr_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** parcours principal (tâches 1 et 2) environ 45 à 60 minutes, dont une grande partie passée à attendre le build de l'image, le premier déploiement, l'installeur de premier démarrage de Dolibarr et le certificat de la Gateway ; chaque lab de fonctionnalité prend 15 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 9 à 10 heures.

Dolibarr est une suite ERP et CRM gratuite et open source : clients et prospects, devis, commandes, factures, produits et stock, projets, RH et comptabilité, le tout dans une application web PHP s'appuyant sur MySQL. Le module **Dolibarr on GKE Autopilot** construit une image de wrapper légère avec Cloud Build (`FROM dolibarr/dolibarr:<tag>` ; le `latest` par défaut est mappé au `24.0.4` épinglé) et l'exécute en tant que Deployment Kubernetes sur le cluster GKE Autopilot partagé, servant Apache sur le port 80. Il se connecte à une base de données MySQL 8.0 sur Cloud SQL via un sidecar Cloud SQL Auth Proxy dans le même pod, monte le partage NFS partagé sur **`/var/www/documents`** — la racine des données de Dolibarr proprement dite, contenant les documents importés, les PDF générés et `install.lock` — et est publié par l'intermédiaire d'une Gateway dotée d'un certificat géré par Google sur un nom d'hôte `<a-b-c-d>.nip.io`.

Il s'agit d'un wrapper léger : les éléments spécifiques à Dolibarr proviennent de la configuration d'application Dolibarr partagée — le Dockerfile du wrapper, le job `db-init` qui crée la base de données et l'utilisateur MySQL, le job `dolibarr-install` qui installe ou met à niveau les tables de Dolibarr, les variables d'environnement `DOLI_DB_TYPE=mysqli`, `DOLI_INIT_DEMO=0`, `DOLI_PROD=1` et `DOLI_ADMIN_LOGIN=admin`, ainsi que deux secrets générés, le mot de passe administrateur (`DOLI_ADMIN_PASSWORD`) et `DOLI_INSTANCE_UNIQUE_ID`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle App_GKE. Deux éléments sont spécifiques à GKE : Dolibarr lit `DOLI_DB_*` plutôt que les noms `DB_*` du socle, de sorte que les champs `db_*_env_var_name` (Groupe 16) ont pour valeurs par défaut `DOLI_DB_HOST`, `DOLI_DB_NAME`, `DOLI_DB_USER`, `DOLI_DB_PASSWORD` et `DOLI_DB_PORT` ; et le point d'entrée de l'image exporte `DOLI_URL_ROOT` à partir de la valeur `GKE_SERVICE_URL` du socle avant de démarrer le `docker-run.sh` propre à l'image, car l'adresse publique n'est pas connue au moment de la construction de la configuration.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur les fonctionnalités métiers de Dolibarr. Il s'agit de nombreux labs en un : tout le monde déploie et vérifie une base de référence, puis vous choisissez les labs de fonctionnalités qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Socle (tâches 1 et 2).** Déployer une base de référence avec les valeurs par défaut et la vérifier, y compris la première connexion en tant qu'administrateur généré. Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté par groupe (Lab 4 = Groupe 4). Après la base de référence, ils sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, son temps, son coût et ses prérequis, puis vous guide à travers les étapes de configuration, d'apply, de vérification, d'exploration et de retour arrière.
- **Partie 3 — Exploiter, observer, dépanner et supprimer (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été conçu à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu des labs {#lab-menu}

| Lab | Groupe | Objectif (ce que vous serez capable de faire) | Temps | Ajoute un coût ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Dolibarr avec les valeurs par défaut, se connecter en tant qu'administrateur généré et trouver chaque ressource créée | 45 à 60 min | Base de référence | Aucune |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent | 15 min | Non (alerte / tableau de bord uniquement) | Aucune |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Renommer ce que voient les opérateurs sans toucher aux noms des ressources, reconstruire l'image sur une version épinglée de Dolibarr et comprendre quels champs d'identité sont immuables | 20 min | Non | Aucune |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, apprendre quels paramètres d'exécution ne prennent effet qu'à la création et constater que les champs de limites PHP ne modifient rien | 30 min | Oui (plus de pods) | Aucune |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer les valeurs ayant l'apparence de secrets être déplacées automatiquement dans un Secret Kubernetes | 20 min | Négligeable | Aucune (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Isoler l'espace de noms avec une NetworkPolicy, prouver que Dolibarr accède toujours à MySQL et NFS, et affiner les délais d'arrêt et de déploiement | 25 min | Non | Le service mesh / multi-cluster nécessite des fonctionnalités de plateforme (optionnel) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Déplacer `/var/www/documents` du partage NFS vers un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture | 35 min | Oui (un disque de 10 Gio) | Aucune |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Plafonner la consommation de l'espace de noms avec une ResourceQuota dimensionnée pour que les rolling updates fonctionnent toujours | 15 min | Non | Aucune |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible lors des mises à niveau de nœuds grâce à un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucune |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage et de vivacité (qui pilotent également la sonde de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucune |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Ajouter des jobs après le job `db-init` sans le remplacer, un CronJob planifié et un service connexe que l'application atteint via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucune |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et lire la politique ; examiner le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Relire le partage NFS à la racine des données de Dolibarr et prouver qu'un document survit au remplacement d'un pod | 20 min | Non | Aucune |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur du serveur web et le chiffrer avec une clé CMEK | 30 min | Faible (bucket, clé KMS) | Aucune |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Découvrir quelles variables Redis le module injecterait et pourquoi Dolibarr ne les utilise pas | 15 min | Non | Aucune |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Trouver la véritable identité MySQL de Dolibarr et ses alias `DOLI_DB_*`, et faire pivoter le mot de passe de la base de données lors d'un redémarrage planifié | 35 min | Faible (job de rotation) | Aucune |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Programmer le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et suivre la procédure de restauration | 25 min | Faible (bucket de sauvegarde) | Aucune (vous restaurez une sauvegarde que vous effectuez) |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS sur la base de données Dolibarr | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Relire l'équilibreur de charge Gateway API avec son certificat HTTPS `nip.io`, ajouter votre propre domaine et voir comment `DOLI_URL_ROOT` suit l'adresse | 40 min | Oui (équilibreur de charge global + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une connexion Google devant Dolibarr avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attacher un WAF Cloud Armor qui bloque les injections SQL et les attaques XSS et applique une limitation de débit, et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (règle Armor, équilibreur de charge) | Aucune |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Dolibarr depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque ressource provisionnée dans le cluster et le projet.
- Prouver que les documents de Dolibarr résident sur un stockage persistant et survivent au remplacement d'un réplica.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a pris effet en consultant la charge de travail (workload), le job, le bucket, le secret ou la règle déployés.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, Artifact Registry et les comptes de service partagés dont dépend ce module). Vous n'avez pas besoin de déployer ceci vous-même au préalable — la plateforme détecte automatiquement si le module existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, ainsi que `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` complétés.
- Le rôle IAM **Propriétaire du projet** (Project Owner) ou équivalent sur le projet, pour pouvoir lire le cluster, Cloud SQL, Secret Manager et Monitoring. `kubectl` nécessite au moins le rôle **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans celui-ci, la boîte de dialogue de confirmation du déploiement vous demande de prouver que vous le contrôlez (**Obtenir un code de vérification** (**Get verification code**), exécutez les commandes affichées en tant que propriétaire du projet, puis cliquez sur **Vérifier** (**Verify**)) et d'accorder le rôle **Propriétaire** (**Owner**) au compte de service de déploiement RAD. Un projet créé par RAD pour vous ne nécessite ni l'un ni l'autre.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD pour vous, guère plus que le nom du tenant et la région). Toutes les autres saisies — y compris l'ensemble des paramètres des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide de **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `python3` sur votre station de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="dolibarr"           # application_name (Group 3) — change if you chose another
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
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

Réexécutez le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Deux variables supplémentaires proviennent du déploiement en cours et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public) et `URL`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres indiqués par le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sans risque vs avec risque.** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** issue des métadonnées du module. Un champ marqué comme sûr pour la mise à jour (update-safe) peut être modifié sur un déploiement en cours d'exécution. Un champ **sans** ce repère affiche un avertissement avant sa modification, car le changement risque de détruire ou de remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non marqués sont en lecture seule — il s'agit d'une protection de la plateforme pour un déploiement en production, et non d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet personnel.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en montrent délibérément un exemple.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez-le si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause d'un changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` du point de terminaison, ou un cycle écriture-redémarrage-lecture pour le stockage. Lorsque le socle App_GKE a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (vert) sans rien modifier (ils sont signalés dans la section *Attention à* de chaque lab). Une application réussie ne constitue pas une preuve en soi.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

Le socle de base (baseline) correspond aux valeurs par défaut du module. Le Groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc traité ici plutôt que dans un lab dédié.

Ce que les valeurs par défaut vous procurent : un pod Dolibarr (1 vCPU / 2 Go issus de `cpu_limit` / `memory_limit`) avec un sidecar Cloud SQL Auth Proxy, et exactement un réplica (`min_instance_count =
max_instance_count = 1`) ; un Deployment avec la stratégie de mise à jour `Recreate` (car NFS est monté) ; le partage NFS monté sur `/var/www/documents`, qui est la racine des données de Dolibarr ; une passerelle (Gateway) avec une adresse IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; une base de données MySQL 8.0 et un utilisateur nommés d'après le service ; Redis désactivé ; le mot de passe administrateur, les secrets `DOLI_INSTANCE_UNIQUE_ID` et de base de données stockés dans Secret Manager ; les buckets `gcs-<service>-data`, `gcs-<service>-dolibarr-documents` (ajouté par la configuration de Dolibarr ; rien ne le monte — les documents vont vers le partage NFS) et `gcs-<service>-backups` ; ainsi qu'un CronJob d'export de base de données nocturne.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Dolibarr (GKE)** dans la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur l'**assistant conversationnel** si vous possédez des crédits achetés ou si vous êtes un partenaire ou un administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet apporté par vos soins, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'inclus pas, puis compile l'image wrapper de Dolibarr avec Cloud Build (`FROM dolibarr/dolibarr:24.0.4` lorsque `application_version = "latest"`) et la pousse vers Artifact Registry, crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager ainsi que les buckets, et exécute les jobs uniques : `nfs-setup` et `db-create` du socle, suivis de `db-init` de Dolibarr (un job `mysql:8.0-debian` qui crée la base de données et l'utilisateur, accorde à l'utilisateur tous les privilèges sur celle-ci, vérifie que l'utilisateur peut se connecter et réessaie jusqu'à trois fois) et de `dolibarr-install` (qui crée les tables de Dolibarr). Enfin, elle crée le Deployment et la Gateway. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un second apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod, les jobs terminés `…-nfs-setup`, `…-db-create`, `…-db-init` et `…-dolibarr-install`, un CronJob `…-db-export`, ainsi qu'une Gateway `${PREFIX}-gateway`. Le pod affiche `1/2` Ready pendant la minute qui suit son démarrage.

4. Recherchez l'adresse publique. Les sorties (**Outputs**) du déploiement affichent `service_url` ; vous pouvez également la déduire à partir de l'adresse de la Gateway :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   La Gateway constitue le seul point d'entrée public : lorsqu'elle est active, le service Dolibarr est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`, afin qu'aucun élément ne puisse contourner IAP (Lab 20) ou Cloud Armor (Lab 21).

Paramètres du Groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(obligatoire)* | **No** | L'identifiant d'un projet Google Cloud dans lequel le module GCP_Services a été déployé. Tous les noms de ressources, attributions IAM et activages d'API sont limités à ce projet (par ex., 'my-project-123'). |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex., 'us-central1'). Utilisée comme solution de repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |
| `tenant_id` | `"demo"` | **No** | Identifiant de tenant utilisé dans le nommage des ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex., prod, dev, t1) — la limite supérieure est fixée par la limite de 30 caractères des identifiants de compte de service GCP. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/` est la page de connexion de Dolibarr et ne nécessite aucune authentification. C'est le chemin des sondes de vivacité et de disponibilité (readiness) et de la vérification de santé de la Gateway, qui nécessite un `200` littéral :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"              # 200 — the login page
   curl -s "${URL}/" | grep -o '<title>[^<]*</title>'
   ```

   > Un certificat géré par Google flambant neuf et une Gateway peuvent prendre **5 à 15 minutes** après la fin du déploiement avant que HTTPS ne réponde, et le certificat jusqu'à une heure ; le pod lui-même est généralement Ready en une minute. Entre-temps, accédez au pod via un transfert de port (port-forward) :
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Vérifiez les informations transmises à Dolibarr** (noms des secrets uniquement) :

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in DOLI_DB_TYPE DOLI_DB_HOST DOLI_DB_PORT DOLI_DB_NAME DOLI_DB_USER DB_HOST PHP_INI_MEMORY_LIMIT DOLI_PROD DOLI_ADMIN_LOGIN GKE_SERVICE_URL NFS_SERVER_IP REDIS_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DOLI_ADMIN_PASSWORD|DOLI_DB_PASSWORD|DOLI_INSTANCE_UNIQUE_ID)$"'
   # DOLI_URL_ROOT is exported by the entrypoint, so it is in PID 1's environment, not in a new shell:
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'tr "\0" "\n" < /proc/1/environ | grep ^DOLI_URL_ROOT='
   ```

   Attendu : `DOLI_DB_TYPE=mysqli` ; `DOLI_DB_HOST`, `DOLI_DB_NAME`, `DOLI_DB_USER` et
   `DOLI_DB_PORT` présents — il s'agit des copies par le socle de ses valeurs `DB_*` sous les noms définis dans le Groupe 16 — avec le nom et l'utilisateur égaux aux noms préfixés par le tenant créés par le socle (et non `dolibarr`) ; `DB_HOST=127.0.0.1` (le sidecar proxy) ; `PHP_INI_MEMORY_LIMIT=512M`,
   `DOLI_PROD=1`, `DOLI_ADMIN_LOGIN=admin` ; `REDIS_HOST` vide ; les trois secrets présents par leur nom ;
   et `DOLI_URL_ROOT` égal à `GKE_SERVICE_URL`. *`DOLI_URL_ROOT` = `GKE_SERVICE_URL` =
   `service_url` a été vérifié dans le socle de référence du 10-09-2026.*

3. **Connectez-vous.** Lisez le mot de passe administrateur généré, puis ouvrez `$URL` dans un navigateur et connectez-vous en tant que **`admin`** :

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${APP} AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Ouvrez ensuite **Home → Setup** et **Home → Admin tools → About Dolibarr**, qui indique la version en cours d'exécution. *La connexion, la page Setup authentifiée et `/admin/system/dolibarr.php`
   indiquant `Dolibarr 23.0.3` ont été vérifiées dans le socle de référence du 10-09-2026.* Créez un enregistrement tiers pour confirmer que les écritures atteignent la base de données.

4. **Voyez ce que le socle a provisionné et où résident les documents :**

   ```bash
   kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'
   # the Dolibarr container plus cloud-sql-proxy
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/documents        # the NFS share, not the node disk
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -l /var/www/documents/install.lock
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Attendez-vous à `/var/www/documents` sur l'adresse du serveur NFS, `install.lock` présent (l'installateur l'écrit lorsqu'il a terminé), les trois buckets listés dans la Tâche 1, ainsi que les secrets `…-dolibarr-admin-password` et `…-dolibarr-instance-id`. *Dans le socle de référence du 10-09-2026, `/var/www/documents` était le partage NFS contenant `install.lock` appartenant à `www-data` ; avant la correction de cette version, il s'agissait du disque éphémère du nœud.*

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objective:** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**You will:** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent à un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Time:** 15 min · **Cost:** aucun au-delà des objets d'alerte et de tableau de bord · **Prerequisites / external setup:** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Oui | Destinataires des e-mails d'alerte Cloud Monitoring. Une liste non vide active également la surveillance : un canal de notification e-mail par adresse, des alertes d'utilisation processeur et mémoire, et un tableau de bord GKE. N'accorde aucun accès IAM. |
| `resource_labels` | `{}` | Oui | Libellés clé-valeur appliqués à toutes les ressources créées par ce module. À utiliser pour appliquer les politiques organisationnelles de marquage telles que le centre de coûts, l'environnement ou l'équipe propriétaire (par ex. &#123; environment = "dev", team = "platform" &#125;). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux politiques d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur les objets de l'espace de noms (namespace), du Deployment, du compte de service et des buckets. Rien n'est remplacé. ~5 minutes.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `App_GKE Application - GKE Dashboard (…)`. Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) pour observer l'évolution des graphiques de requêtes et de processeur.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement aux alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonctionnalité de surveillance — un test de disponibilité ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objective:** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**You will:** définir un nom d'affichage et une description et trouver où ils apparaissent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Time:** 10 min · **Cost:** aucun · **Prerequisites / external setup:** Le paramètre `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage s'affiche.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"dolibarr"` | **Non** | Identifiant interne de l'application. Utilisé comme nom de base pour le déploiement Kubernetes, le dépôt Artifact Registry et les secrets Secret Manager. Doit être en minuscules, commencer par une lettre et ne contenir aucun espace (par ex. 'dolibarr', 'dolibarr-prod'). |
| `application_display_name` | `"Dolibarr"` | Oui | Nom lisible par l'homme pour l'application. Affiché dans l'interface de la plateforme et les tableaux de bord de surveillance (par ex. 'Dolibarr', 'Dolibarr Production'). |
| `application_description` | `"Dolibarr wiki on GKE Autopilot"` | Oui | Brève description de l'objectif de l'application. Alimente les annotations du déploiement Kubernetes et la documentation de la plateforme (par ex. 'Dolibarr asset management on GKE'). |
| `application_version` | `"latest"` | Oui | Tag d'image pour l'image officielle dolibarr/dolibarr et la version de suivi du déploiement. À modifier pour déployer une version différente (par ex. 'latest', 'version-v24.10'). |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_display_name = "Dolibarr (lab)"                    # shows up in the dashboard title
application_description  = "Dolibarr lab deployment"           # inert on this module — see below
```

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Seul le tableau de bord est mis à jour sur place ; aucune modification de la charge de travail (workload). ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-1}

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Dolibarr (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Attendu : le titre du tableau de bord contient `Dolibarr (lab)` ; la charge de travail (workload) est toujours `$SERVICE`. *Vérifié le `App_GKE` ; non réexécuté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-1}

- **Épinglage de version (Version pin) :** la valeur par défaut `latest` n'est **pas** transmise à Docker Hub en tant que `latest` : la configuration de Dolibarr la mappe vers le tag épinglé `24.0.4` et le transmet au Dockerfile conteneurisé en tant qu'argument de build `DOLIBARR_VERSION` (il ne s'agit délibérément pas de `APP_VERSION`, que le socle injecte et qui écraserait cette valeur). Définissez `application_version` sur un tag exact `dolibarr/dolibarr` et l'image est **reconstruite** avec Cloud Build `FROM dolibarr/dolibarr:<tag>`, puis le pod est remplacé ; confirmez avec `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` et **Home → Admin tools → About Dolibarr**. Le job `dolibarr-install` met d'abord à niveau la base de données ; en cas d'échec, il restaure la base de données et l'ancien pod continue de tourner. Effectuez d'abord une sauvegarde (Lab 17) : le retour à une version antérieure est refusé. L'exemple de tag du formulaire `version-v24.10` n'est pas un format de tag `dolibarr/dolibarr` ; utilisez une version simple telle que le tag épinglé `24.0.4`.
- **`application_description` est sans effet ici.** La configuration de l'application Dolibarr déclare une entrée `description` mais ne l'utilise jamais dans sa configuration, de sorte que le socle en reçoit une vide quel que soit ce que vous saisissez. Son texte par défaut, *"Dolibarr wiki on GKE Autopilot"*, est copié à partir d'un module wiki.

#### Points de vigilance {#watch-out-for-1}

- Un tag qui n'existe pas provoque l'échec de l'étape Cloud Build (`FROM` ne parvient pas à le récupérer) ; la charge de travail (workload) conserve l'image précédente.
- Le socle utilise la stratégie **Recreate** (NFS est monté), de sorte qu'un déploiement de version entraîne une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre.

#### Rétablir {#revert-1}

```hcl
application_display_name = "Dolibarr"
application_description  = "Dolibarr wiki on GKE Autopilot"
application_version      = "latest"     # only if you pinned a tag; rebuilds 24.0.4
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** Contrôler le nombre de pods en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** augmenter les seuils minimal et maximal du HPA et observer l'apparition d'un deuxième pod · allonger le délai d'expiration (timeout) de l'équilibreur de charge · modifier la taille d'un pod et observer son remplacement · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Durée :** 30 min · **Coût :** chaque pod supplémentaire est facturé selon ses demandes (requests) de CPU et de mémoire (Autopilot facture les demandes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | `false` déploie l'infrastructure sous-jacente (base de données, stockage, espace de noms) sans la charge de travail. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical (VPA, Vertical Pod Autoscaling), qui ajuste automatiquement les requêtes de CPU et de mémoire des pods en fonction de l'utilisation observée. Recommandé pour les clusters GKE Autopilot, qui facturent selon la consommation réelle de ressources — des requêtes correctes réduisent les coûts. Laissez à false pour gérer manuellement les requêtes de ressources via container_resources. |
| `container_image_source` | `"custom"` | **Non** | Détermine la source de l'image de conteneur. Utilisez 'prebuilt' pour déployer directement l'image officielle dolibarr/dolibarr, ou 'custom' pour compiler l'image à partir des sources à l'aide de Cloud Build. Par défaut à 'prebuilt' — Dolibarr ne prend en charge que l'image officielle. (ex. : 'prebuilt' ou 'custom') |
| `min_instance_count` | `1` | Oui | HPA `minReplicas`. Le seuil minimal du HPA n'est jamais inférieur à 1 — `0` est considéré comme 1 sur GKE. |
| `max_instance_count` | `1` | Oui | HPA `maxReplicas` ; sert aussi de plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_image` | `""` | Oui | Surcharge de l'URI de l'image de conteneur. Laissez vide pour utiliser l'image officielle dolibarr/dolibarr avec le tag application_version. À surcharger uniquement si vous construisez votre propre image. (ex. : 'dolibarr/dolibarr:latest') |
| `container_port` | `80` | Oui | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application (le gunicorn de l'exemple écoute sur le port 8080). |
| `container_resources` | `null` | Oui | Requêtes et limites de ressources (CPU, mémoire et stockage éphémère optionnel) pour le conteneur. Les limites plafonnent les ressources maximales qu'un conteneur peut consommer ; les requêtes guident la planification et la facturation sur GKE Autopilot. Remplace les valeurs par défaut de l'application. Exemple : &#123; cpu_limit = "1000m", memory_limit = "2Gi", cpu_request = "500m", mem_request = "1Gi" }. |
| `timeout_seconds` | `300` | Oui | Délai d'expiration (timeout) du backend écrit dans le `GCPBackendPolicy` de la Gateway (`timeoutSec`). Prend effet une fois que la Gateway existe (Labs 19 à 21). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole standard HTTP/1.1 (valeur par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `container_build_config` | voir `variables.tf` | Oui | Paramètres de Cloud Build : `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `enable_image_mirroring` | `true` | **Non** | Copie une image externe dans Artifact Registry avant le déploiement (évite les limites de taux de Docker Hub). |
| `enable_cloudsql_volume` | `true` | Oui | Ajoute le sidecar Cloud SQL Auth Proxy ; l'application accède à la base de données sur `127.0.0.1`. Doit être `false` lorsque `database_type = "NONE"` (vérification au moment du plan). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Paramètre du chemin de socket. Sur GKE, le proxy écoute sur le bouclage TCP (loopback) et ce chemin n'est pas monté dans le conteneur de l'application, il n'a donc aucun effet visible. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge qui n'est pas exposée comme attribut Terraform direct. (ex. : &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Oui | Libellés personnalisés appliqués spécifiquement à la ressource Service Kubernetes. Ils s'ajoutent à resource_labels et peuvent être utilisés pour l'imputation des coûts au niveau du service ou le regroupement opérationnel. (ex. : &#123; category = "production", tier = "frontend" }) |
| `cpu_limit` | `"1000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Dolibarr. Spécifiée en millicores (ex. : '1000m' = 1 vCPU) ou en nombres entiers (ex. : '2'). À augmenter pour les sites à fort trafic ou lors de l'utilisation de WooCommerce ou de plugins lourds. (ex. : '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Dolibarr. Spécifiée en Mi ou Gi (ex. : '512Mi', '2Gi'). Dolibarr avec des plugins courants nécessite généralement au moins 512Mi ; à augmenter pour les bibliothèques de médias volumineuses ou les sites à forte concurrence. (ex. : '2Gi', '4Gi') |
| `php_memory_limit` | `"512M"` | Oui | Limite de mémoire PHP pour le processus Dolibarr. À augmenter lors de l'exécution de plugins gourmands en mémoire tels que des constructeurs de pages ou WooCommerce avec de grands catalogues. Doit être inférieure ou égale à memory_limit. (ex. : '256M', '512M') |
| `upload_max_filesize` | `"64M"` | Oui | Taille maximale d'un fichier unique pouvant être téléchargé via le chargeur de médias Dolibarr ou pour les images de produits WooCommerce. Doit être inférieure ou égale à post_max_size. (ex. : '64M', '256M') |
| `post_max_size` | `"64M"` | Oui | Taille maximale d'un corps de requête HTTP POST complète acceptée par PHP. Doit être supérieure ou égale à upload_max_filesize pour autoriser le téléchargement de médias de la taille configurée. (ex. : '64M', '256M') |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Update**. Le HPA est mis à jour sur place et met à l'échelle le Deployment à 2 pods en une minute ou deux. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-2}

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Résultat attendu : le HPA affiche `2/5` et deux pods s'exécutent. Les colonnes de ressources affichent les tailles que vous avez définies (Autopilot peut arrondir une taille à une valeur qu'il autorise) : les pods sont remplacés par la nouvelle taille. *Lu à partir du code (`App_GKE/container_sizes.tf`) ; l'enregistrement lié est plus ancien.* *Vérifié sur `App_GKE`, Groupe 4 ; non réexécuté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : l'application réussit, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` affiche **No resources found**.
- **Image pré-construite :** Dolibarr utilise `container_image_source = "custom"` (le build avec une enveloppe légère). Passer à `"prebuilt"` avec `container_image = "dolibarr/dolibarr:24.0.4"` met plutôt en miroir l'image amont (upstream) et ignore le build. Sur GKE, l'application devrait quand même démarrer — la commande de démarrage du module (`sh -c 'export DOLI_URL_ROOT=…; exec docker-run.sh apache2-foreground'`) appelle directement le script amont, et les noms `DOLI_DB_*` proviennent des alias du Groupe 16 plutôt que de l'enveloppe — mais il s'agit d'un test *uniquement basé sur le code*, non testé. Cette image s'installe au premier démarrage et ne met jamais à jour une base de données existante. Toute autre image doit écouter sur le port 80 et répondre à `GET /` avec le code 200.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'à la **création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes (requests)**. Si vous ne définissez pas de requêtes, elles deviennent égales aux limites.
- `max_instance_count` multiplié par le nombre de connexions à la base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **Deux pods et connexion (sign-in).** Le module ne configure pas de stockage de sessions partagé pour Dolibarr. Par conséquent, le fait qu'un navigateur basculant vers l'autre pod reste connecté ou non n'a pas été testé. `session_affinity = "ClientIP"` (Lab 6, la valeur par défaut) maintient un navigateur sur un seul pod. Les deux pods partagent le partage NFS et la base de données, les documents sont donc visibles depuis l'un ou l'autre.

**Les champs spécifiques à Dolibarr dans ce groupe :**

- `cpu_limit` (par défaut `1000m`) et `memory_limit` (par défaut `2Gi`) dimensionnent le conteneur Dolibarr lorsque `container_resources` est laissé à `null` ; configurez `container_resources` et ils sont ignorés. Tout comme pour `container_resources`, une modification remplace le pod.
- `php_memory_limit`, `upload_max_filesize` et `post_max_size` définissent les limites PHP via les variables `PHP_INI_*` de l'image. Une vérification au moment du plan refuse un `upload_max_filesize` supérieur à `post_max_size`. *Vérifié dans le pod : 512M, 64M et 64M.*

#### Rétablir {#revert-2}

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = null
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le HPA repromut l'échelle à un seul pod.

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre de manière sécurisée la configuration et les secrets au pod — les valeurs en clair sous forme de variables d'environnement, les secrets Secret Manager via la synchronisation Secret Manager de GKE, et les valeurs en clair ressemblant à des identifiants retirées automatiquement de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le calendrier de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement en clair sur le conteneur de l'application. `$(GKE_SERVICE_URL)` dans une valeur est remplacé par l'URL du service. |
| `secret_environment_variables` | `{}` | Oui | Nom de la variable d'environnement → **nom du secret** Secret Manager. La valeur est synchronisée dans le secret de l'espace de noms `<PREFIX>-secrets` et injectée avec `secretKeyRef` ; le compte de service de la charge de travail se voit accorder l'accès à chaque secret nommé. |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Période de notification de rotation sur les secrets gérés par le module (le suffixe `s` est requis). Publie une notification ; cela ne fait pivoter aucun secret par soi-même — voir le lab 16 pour la rotation réelle des mots de passe de base de données. |
| `secret_propagation_delay` | `30` | Oui | Secondes à attendre après la création/mise à jour d'un secret avant que les étapes dépendantes ne s'exécutent. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Éinglez le réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Ensuite, dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/index.php"   # placeholder replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les secrets Kubernetes sont mis à jour et le pod est redémarré (rolling). ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/index.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/index.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : une variable `secretKeyRef` indéchiffrable empêche un pod de démarrer. Dolibarr ignore les variables `LAB_*` ; elles démontrent uniquement la transmission. *Vérifié sur `App_GKE`, groupe 5 ; non rejoué sur Dolibarr.*

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation toutes les **120 s** environ, donc en ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus en **cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom avec un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait pivoter aucun élément — il programme uniquement des notifications.
- Les valeurs ayant subi une rotation atteignent le secret Kubernetes en ~2 minutes, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Backend GKE et cluster (Groupe 6) {#lab-6--gke-backend--cluster-group-6}

> **Objectif :** isoler l'espace de noms Dolibarr à l'aide d'une NetworkPolicy et ajuster les délais d'arrêt et de déploiement, tout en maintenant le fonctionnement du chemin du répartiteur de charge (load balancer).

**Vous allez :** activer la segmentation réseau ; prouver que Dolibarr accède toujours à Cloud SQL et à son partage NFS, et que le chemin public fonctionne toujours ; ajuster le délai de grâce (grace period) et le délai d'expiration du déploiement.
**Durée :** 25 min · **Coût :** aucun · **Prérequis / configuration externe :** Multi-Cluster Services nécessite une flotte enregistrée ; le service mesh nécessite Cloud Service Mesh — tous deux sont optionnels et ne sont pas requis pour ce lab.

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE de la même flotte. Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non affiché dans le formulaire : ce paramètre n'a aucun effet ; l'application s'exécute dans un seul cluster. |
| `configure_service_mesh` | `false` | **Non** | Active l'injection de maillage de services (service mesh) Istio pour l'espace de noms de l'application. Lorsque cette option est activée, le module ajoute le label 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Nécessite l'installation de Cloud Service Mesh ou Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | `LoadBalancer` (IP L4 externe), `ClusterIP` (interne), `NodePort`. Tant qu'une passerelle (Gateway) est utilisée (lab 19, CDN ou Cloud Armor), `LoadBalancer` est créé en tant que `ClusterIP`, faisant de la passerelle la seule entrée publique. |
| `workload_type` | `null` | **Non** | `Deployment` ou `StatefulSet`. Voir le lab 7. |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Crée la NetworkPolicy `<PREFIX>-namespace-isolation` restreignant le trafic entrant et sortant. |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site avec ses disques. Pour le déplacer, créez un nouveau déploiement et restaurez une sauvegarde dedans. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (persistant par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du déploiement Kubernetes : 'RollingUpdate' (zéro interruption, deux pods se chevauchent brièvement) ou 'Recreate' (arrêter complètement l'ancien pod avant de démarrer le nouveau). Laissez vide pour laisser le système déduire : Recreate pour les applications basées sur NFS, RollingUpdate sinon. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Étape 2 — Appliquer {#step-2--apply-4}

Crée une NetworkPolicy ; le modèle de pod change (délai de grâce), ce qui entraîne le redémarrage de Dolibarr (environ une demi-minute sans réponse). 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Dolibarr can still reach the database through the proxy and the NFS share, and the public path still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                   # 200 (the login page)
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  '$m = new mysqli(getenv("DOLI_DB_HOST"), getenv("DOLI_DB_USER"), getenv("DOLI_DB_PASSWORD"), getenv("DOLI_DB_NAME")); echo $m->query("select 1")->fetch_row()[0], PHP_EOL;'   # 1
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /var/www/documents        # still readable over NFS
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

La politique autorise le trafic à l'intérieur de l'espace de noms, depuis les plages du répartiteur de charge et des sondes de santé de Google, le DNS, l'IP privée de l'instance Cloud SQL, le serveur NFS et Redis.

#### Pour aller plus loin {#explore-further-4}

- Démarrez un pod jetable dans un autre espace de noms et essayez d'atteindre directement Dolibarr — la requête doit expirer :
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Lisez les règles de trafic sortant (egress) et notez que la règle Cloud SQL cible l'adresse IP privée réelle de l'instance.

#### Points de vigilance {#watch-out-for-4}

- `gke_cluster_name` et `namespace_name` ne sont pas update-safe : les modifier relocalise l'application (et recrée la passerelle ainsi que son IP réservée). Si vous devez les épingler, épinglez-les aux valeurs dérivées visibles aujourd'hui (`$CLUSTER`, `$NS`).
- `deployment_strategy = "RollingUpdate"` exécute brièvement deux pods Dolibarr sur le même partage NFS et la même base de données lors d'une mise à jour, l'un avec les nouveaux fichiers et l'autre avec les anciens. Le texte du formulaire du champ indique qu'il est *"Non référencé"* (*"Not referenced"*) ; il l'est bien — le wrapper le transmet au module socle. La valeur déduite `Recreate` évite précisément ce chevauchement ; ne la remplacez que si vous l'acceptez. Vérifiez le résultat avec `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Activer `configure_service_mesh` ou `enable_multi_cluster_service` sans la fonctionnalité de plateforme sous-jacente fait échouer l'apply ou n'a aucun effet utile.

#### Rétablir {#revert-4}

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Déplacer la racine de données de Dolibarr, `/var/www/documents`, du partage NFS partagé vers un disque de bloc persistant par pod en basculant la charge de travail vers un StatefulSet, et prouver que les documents survivent au remplacement d'un pod.

**Vous allez :** désactiver le NFS et activer le PVC sur le même chemin · convertir le Deployment en StatefulSet avec un PVC HDD de 10 Gio · importer un document, supprimer le pod et le retrouver dans le pod de remplacement.
**Durée :** 35 min · **Coût :** un disque persistant standard de 10 Gio (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun. **Ce lab démarre avec une racine de données vide** — voir l'étape 2.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **Non** | `true` ajoute un modèle de PVC par pod et sélectionne automatiquement `StatefulSet` (le plan échoue si `workload_type = "Deployment"`). |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — obligatoire lorsqu'il est activé (vérification au moment du plan). |
| `stateful_pvc_mount_path` | `"/var/www/documents"` | **Non** | Chemin du système de fichiers à l'intérieur de chaque conteneur de pod où le PVC par pod est monté. Dolibarr conserve les documents importés, les PDF générés et sa configuration sous /var/www/documents — définissez stateful_pvc_enabled = true pour conserver ces données lors des redémarrages de pods (sélectionne automatiquement un StatefulSet). (par ex., '/var/www/documents') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez vide pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **Non** | Crée `<SERVICE>-headless` (`clusterIP: None`) pour un DNS stable par pod. |
| `stateful_pod_management_policy` | `null` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `null` | Oui | `RollingUpdate` ou `OnDelete`. |
| `stateful_fs_group` | `0` | Oui | Pod `fsGroup` : Kubernetes rend le volume accessible en écriture pour ce GID et l'ajoute aux groupes de chaque conteneur, permettant ainsi à une application sans privilèges (non-root) d'écrire. |

#### Étape 1 — Configurer {#step-1--configure-5}

Le module utilise déjà le bon chemin pour cela : `stateful_pvc_mount_path` a pour valeur par défaut
`/var/www/documents`, soit le même chemin que `nfs_mount_path`. Un chemin ne peut comporter qu'un seul volume — le
plan échoue avec l'erreur *"A container cannot mount two volumes at one path"* si les deux sont actifs — le NFS
doit donc être désactivé lors de la même mise à jour :

```hcl
enable_nfs                     = false                 # free /var/www/documents for the PVC
stateful_pvc_enabled           = true                  # auto-selects a StatefulSet
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/www/documents"  # the default — Dolibarr's data root
stateful_pvc_storage_class     = "rad-hdd-rwo"            # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 33                    # read the web-server group first — see below
```

Vérifiez le groupe avec lequel Apache écrit avant d'appliquer ; la référence du 2026-09-10 indiquait `install.lock`
possédé par `www-data:www-data`, mais l'identifiant numérique n'a pas été enregistré :

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- id www-data
```

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `stateful_pvc_enabled` (et par conséquent le type de charge de travail) n'est pas update-safe. Le
Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte
interruption. ~10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

**Le nouveau disque est vide.** Rien ne copie le partage NFS vers celui-ci, par conséquent les documents, les PDF générés
et `install.lock` qui se trouvaient sur le NFS n'y sont plus. Le partage NFS `install.lock` n'étant plus là, l'installeur
de l'image s'exécute à nouveau au démarrage face à une base de données déjà installée — la même situation que celle
enregistrée par la référence du 2026-09-10 avant sa correction (l'application est revenue et a répondu normalement, mais l'installeur s'était réexécuté). Effectuez ce lab sur un déploiement neuf, ou copiez d'abord le contenu du partage (`kubectl cp` hors de l'ancien pod, puis dans le nouveau) si vous souhaitez le conserver.

#### Étape 3 — Vérifier {#step-3--verify-5}

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 33
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/www/documents          # a block device, not NFS
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -l /var/www/documents/install.lock

# Persistence: attach a document in Dolibarr (for example to a third party), then
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'   # same files
curl -s -o /dev/null -w "%{http_code}\n" "$URL/"   # 200 once the pod is Ready again (~5 min)
```

Ouvrez à nouveau le document dans Dolibarr après le remplacement. *Le StatefulSet, le PVC et
le cycle écriture–redémarrage–lecture ont été vérifiés le `App_GKE`,
Groupe 7 ; les documents de Dolibarr sur un PVC n'ont pas été testés — la référence du 2026-09-10 a prouvé le
même test de survie sur le partage NFS à la place (Lab 13).*

#### Pour aller plus loin {#explore-further-5}

- Laissez `enable_nfs = true` et appliquez : le plan échoue sur le chemin partagé, avant qu'aucun changement ne soit effectué.
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue.
- Augmentez `min_instance_count` et `max_instance_count` à 2 avec cette configuration : le deuxième pod `$SERVICE-1` obtient son **propre**
  PVC vide, de sorte que chaque réplica voit des documents différents et son propre état d'installeur. Le stockage
  par pod n'est pas un stockage partagé — pour plus d'un réplica, le NFS (par défaut) est la bonne configuration.

#### Points de vigilance {#watch-out-for-5}

- `stateful_fs_group` s'applique uniquement à la création sur un StatefulSet : le modifier ultérieurement s'affiche en vert et ne change rien.
- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan.
- La classe par défaut `standard-rwo` utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; un passage à zéro (**scaling to zero**) **conserve** les PVC.
- Le NFS étant désactivé et Redis activé, `redis_host` doit être défini : l'hôte Redis par défaut est le serveur NFS (Lab 15).
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bogue du fournisseur). Le changement a généralement bien eu lieu : relancez **Apply** sans modification, l'opération se termine.

#### Rétablir {#revert-5}

```hcl
enable_nfs                     = true
stateful_pvc_enabled           = null       # back to Deployment
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/www/documents"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = 0
```

Le StatefulSet est remplacé par un Deployment sur le partage NFS (`export WL="deploy/$SERVICE"`) ; le
partage contient toujours ce qui s'y trouvait avant le lab, et tout ce qui a été écrit sur le PVC reste sur le
PVC. **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser de payer :
`kubectl delete pvc data-$SERVICE-0 -n "$NS"`.

---

### Lab 8 — Quota de ressources (Groupe 8) {#lab-8--resource-quota-group-8}

> **Objectif :** Plafonner l'utilisation totale du CPU, de la mémoire et du nombre d'objets par l'espace de noms (namespace), avec des dimensions permettant aux déploiements normaux de s'y intégrer.

**Vous allez :** créer un ResourceQuota avec de la marge · consulter l'utilisation en direct par rapport à celui-ci · constater le rejet par le plan d'une valeur mémoire exprimée en nombre entier brut.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `enable_resource_quota` | `false` | **Non** | Crée le ResourceQuota `app-quota` dans l'espace de noms (namespace). |
| `quota_cpu_requests` | `""` | Oui | Total des demandes (requests) de CPU pour tous les pods (vide = pas de limite). |
| `quota_cpu_limits` | `""` | Oui | Total des limites (limits) de CPU ; ≥ demandes. |
| `quota_memory_requests` | `""` | Oui | Total des demandes de mémoire. **Suffixe binaire requis** — un entier brut représente des octets et est rejeté au moment du plan. |
| `quota_memory_limits` | `""` | Oui | Total des limites de mémoire ; ≥ demandes. Suffixe binaire requis. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

Les plafonds de nombre d'objets (`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) ne figurent pas sur
le formulaire de ce module et le wrapper ne les transmet pas, de sorte que le quota ne couvre que le CPU et la mémoire.

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Un objet ResourceQuota est créé ; les pods ne sont pas affectés. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-6}

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Résultat attendu : `Used` montre le ou les pods en cours d'exécution — application plus sidecar proxy — largement en dessous de `Hard`. *Vérifié le `App_GKE`, Groupe 8 ; non réexécuté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-6}

- Définissez `quota_memory_requests = "8"` : le plan échoue sur la validation de la variable avant tout changement.
- Réduisez le quota juste au-dessus de l'utilisation actuelle (par ex. `quota_cpu_requests` égal à la valeur utilisée) et effectuez une mise à niveau de version ou `kubectl rollout restart "$WL" -n "$NS"`. Avec une stratégie RollingUpdate, le pod de surplus est refusé (`kubectl get events -n "$NS" | grep -i quota` indique `exceeded quota`) ; c'est pourquoi le lab dimensionne le quota à environ deux fois l'état stable.

#### Points de vigilance {#watch-out-for-6}

- Le quota compte **chaque** pod de l'espace de noms (namespace), y compris les Jobs d'initialisation, le CronJob de sauvegarde et les services supplémentaires (Lab 11). Dimensionnez pour le pic, pas pour l'état stable.
- Un quota qui correspond exactement à l'ensemble en cours d'exécution bloque les mises à jour progressives (rolling updates).

#### Rétablir {#revert-6}

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objective:** Maintenir l'application active lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas entre les domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB qui autorise exactement une éviction · ajouter des contraintes de répartition par topologie (topology spread constraints) et les observer sur le manifeste du pod · apprendre quels valeurs de PDB bloquent définitivement les drains.
**Temps :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Oui | Crée un objet Kubernetes PodDisruptionBudget (PDB) qui limite le nombre de pods pouvant être indisponibles simultanément lors de perturbations volontaires, telles que les mises à niveau de nœuds ou la maintenance du cluster. Empêche l'application de devenir totalement hors ligne lors des opérations de mise à jour progressive. Désactivé par défaut car le max_instance_count par défaut est de 1, et un PDB avec min_available égal au nombre de réplicas bloque définitivement les drains de nœuds. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage de pods qui doivent rester opérationnels. Un nombre doit être strictement inférieur à `max_instance_count` (contrôle au moment de la planification). |
| `enable_topology_spread` | `false` | Oui | Ajoute la zone et le nœud `topologySpreadConstraints` à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester dans l'état Pending) ; `false` = `ScheduleAnyway`. |

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-7}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (ce qui déclenche un déploiement progressif ou rollout), et le HPA passe à 2. Comptez environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le lab 7), vous risquez de rencontrer l'erreur « Missing Resource Identity » du fournisseur : relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-7}

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Vérifié sur `App_GKE`, groupe 9 (après une nouvelle tentative suite à un bug du fournisseur) ; non retesté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-7}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` équivaut à `0` — 50 % d'un réplica est arrondi à l'unité supérieure, de sorte qu'un seul pod ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : la planification échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drains de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à se planifier sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-7}

- Un PDB dont le minimum est égal au nombre de réplicas bloque chaque opération de drain et de mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-7}

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

---

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objective:** Ajuster les sondes qui déterminent le moment où un pod est démarré, vivant et prêt, et ajouter une surveillance synthétique et basée sur des métriques.

**You will:** configurer les délais des sondes et les observer sur le pod en cours d'exécution · créer un test de disponibilité (uptime check) sur l'hôte par défaut `nip.io` · ajouter une règle d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions des tests de disponibilité) · **Prérequis / configuration externe :** la ressource `support_users` du lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité (liveness) **et** de disponibilité (readiness) (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la passerelle (Gateway) est active (labs 19 à 21), elle pilote également le `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage (startup) : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Test de disponibilité Cloud Monitoring : `enabled`, `path`, `check_interval` (`"60s"`), `timeout` (`"10s"`). Créé uniquement lorsqu'il existe un hôte public stable (voir la section Attention). |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine quand le conteneur Dolibarr est prêt à recevoir du trafic après son lancement. Kubernetes ne redirigera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. Dolibarr nécessite un failure_threshold généreux pour laisser le temps d'établir la connexion à la base de données et d'effectuer la configuration initiale au premier démarrage. Exemple : &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur Dolibarr en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. Le chemin '/' (page de connexion) confirme que Dolibarr traite les requêtes. Exemple : &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |

#### Étape 1 — Configurer {#step-1--configure-8}

**Quels champs de sonde sont actifs sur ce module.** Les sondes de Dolibarr proviennent de `startup_probe` et
`liveness_probe`, que la configuration de l'application Dolibarr transmet au socle.
`liveness_probe` pilote les sondes de vivacité **et** de disponibilité (readiness), et le 
`HealthCheckPolicy` de la passerelle les reflète. `startup_probe_config` et `health_check_config` sont déclarés et transmis, mais le socle ne les lit pas tant que la configuration de l'application fournit des sondes ; par conséquent, les modifier s'applique en vert sans rien changer sur le pod. Les valeurs par défaut :

- `startup_probe` — **TCP** sur le port 80, toutes les 3 s, 100 échecs autorisés (cinq minutes). Son `path = "/"` est ignoré car le type est TCP.
- `liveness_probe` — **HTTP** `GET /` (la page de connexion), délai initial de **300 s**, délai d'attente (timeout) de 60 s, toutes les 60 s, 3 échecs.

Raccourcissez l'attente de disponibilité une fois votre déploiement installé, et ajoutez la surveillance :

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"         # the login page: public, returns a literal 200
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 30
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # Dolibarr's unauthenticated login page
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

**Update**. Le modèle de pod est modifié (ce qui déclenche un déploiement progressif), un test de disponibilité et une règle d'alerte sont créés. Comptez environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /, initialDelaySeconds 60, timeoutSeconds 10, periodSeconds 30, failureThreshold 5
# startup:            tcpSocket 80, initialDelaySeconds 30, periodSeconds 15, failureThreshold 20
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** (Tests de disponibilité) indique que le test réussit depuis plusieurs régions. *Vérifié sur `App_GKE`, groupe 10 — le câblage de niveau module `liveness_probe` correspond au chemin par défaut du socle ; non retesté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-8}

- Modifiez `health_check_config.path` en `/nope` et appliquez : les sondes du pod ne changent pas — relisez-les comme décrit ci-dessus. C'est la démonstration d'un champ inerte.
- Provoquez volontairement une panne de la sonde de vivacité (`liveness_probe.path = "/nope"`) : un chemin qui n'existe pas renvoie un code autre que 200, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre une augmentation des redémarrages. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-8}

- Un test de disponibilité n'est créé que lorsque l'adresse dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé comme `<ip>.nip.io` en HTTP), un domaine personnalisé, ou la passerelle avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie du 3xx ou du 204 satisfait le kubelet mais fait échouer la sonde de santé de la passerelle (qui nécessite un code 200 littéral). Le paramètre `/` de Dolibarr renvoyait 200 sur l'IP du pod dans la version de référence du 10-09-2026, car le schéma était installé ; il n'y a donc pas de redirection d'installateur. Conservez ce comportement : ne pointez pas la sonde vers une page nécessitant une authentification, ce qui provoquerait une redirection.
- Un test de disponibilité sur une application à démarrage lent déclenchera des alertes à chaque redémarrage tant que le pod n'aura pas dépassé son délai de disponibilité.

#### Rétablir {#revert-8}

```hcl
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 300
  timeout_seconds       = 60
  period_seconds        = 60
  failure_threshold     = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** Exécuter des jobs de configuration ponctuels dans un ordre contrôlé, un CronJob planifié et un service complémentaire (sibling) que l'application joint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs d'init (avec un remplacement équivalent du `db-init` par défaut) · ajouter un CronJob et l'exécuter à la demande · ajouter un service complémentaire `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Durée :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs Kubernetes `<SERVICE>-<name>`. Champs : `name`, `image`, `command`, `args`, `script_path`, `env_vars`, `secret_env_vars`, `cpu_limit`, `memory_limit`, `timeout_seconds`, `max_retries`, `task_count`, `mount_nfs`, `mount_gcs_volumes`, `depends_on_jobs`, `execute_on_apply`, `needs_db` (par défaut true), `needs_secrets` (par défaut true). Vos jobs s'exécutent en parallèle des jobs intégrés ; un nom identique en remplace un. |
| `cron_jobs` | `[]` | Oui | CronJobs `<SERVICE>-<name>` : `schedule` (UTC), `image`, `command`, `args`, ressources, `concurrency_policy` (`Forbid`), limites d'historique, `suspend`, `mount_nfs`, `mount_gcs_volumes`, `script_path`. |
| `additional_services` | `[]` | **Non** | Deployments + Services `<SERVICE>-<name>` supplémentaires dans l'espace de noms. L'application obtient `<NAME>_URL = http://<SERVICE>-<name>:<port>` (ou `output_env_var_name`). Les champs incluent `image`, `port`, `env_vars`, `secret_env_vars`, ressources, mise à l'échelle, `persistent_volume`, sondes. La suppression d'une entrée dotée d'un persistent_volume supprime ce disque ainsi que ses données. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Dolibarr Database and User"
    image            = "mysql:8.0-debian"
    script_path      = "../Dolibarr_Common/scripts/db-init.sh"
    execute_on_apply = true
    max_retries      = 3
    timeout_seconds  = 600
  },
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

**Mise à jour**. Nouveaux jobs, CronJob, Deployment + Service pour `nginx`, et déploiement progressif de l'application (elle gagne `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

*Vérifié sur `App_GKE`, Groupe 11 ; `needs_db` / `needs_secrets` joignent le socle sur ce wrapper ; non réexécuté sur Dolibarr.*

#### Pour aller plus loin {#explore-further-9}

- Supprimez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais dans la même seconde : `depends_on_jobs` ordonne la **création** des jobs ; seul `execute_on_apply = true` fait attendre Terraform jusqu'à leur **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non positionnés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-9}

- Les jobs répertoriés dans `initialization_jobs` s'exécutent **en parallèle** des éléments intégrés `db-init` et `dolibarr-install`. Un job portant le même nom **remplace** l'élément intégré, il doit donc effectuer le même travail. `script_path` est résolu par rapport au répertoire du socle, d'où `../Dolibarr_Common/…`.
- Dolibarr ignore `NGINX_URL` ; le service complémentaire sert uniquement à démontrer l'URL injectée.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply inchangé ne touche pas aux jobs terminés.
- Les pods complémentaires comptent pour une ResourceQuota (Lab 8) et sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-9}

```hcl
initialization_jobs = []          # the module's own db-init comes back
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer Binary Authorization pour cette application, observer son fonctionnement, et comprendre comment sont configurés le pipeline Cloud Build déclenché par GitHub et le pipeline de promotion Cloud Deploy.

**Vous allez :** activer Binary Authorization et consulter le paramètre du cluster ainsi que la politique du projet ; constater que la politique par défaut ne bloque rien ; parcourir les paramètres de CI/CD et de Cloud Deploy.
**Durée :** 20 min pour Binary Authorization ; +40 min pour la CI/CD si vous disposez d'un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (PAT, `repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build GitHub. Binary Authorization ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Crée une connexion Cloud Build GitHub et un déclencheur (trigger) qui compile et déploie à chaque push. Nécessite `github_repository_url` (vérification au moment du plan). |
| `github_repository_url` | `""` | Oui | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Oui | PAT utilisé pour créer la connexion lors du premier apply ; stocké dans Secret Manager (`secret-<SERVICE>-github-token`) et réutilisé. |
| `github_app_installation_id` | `""` | Oui | Installation de l'application Cloud Build GitHub (recommandé pour les organisations). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **Non** | Remplace les déploiements directs par un pipeline Cloud Deploy. Nécessite `enable_cicd_trigger` (vérification au moment du plan). |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Étapes (stages) : `name`, `target_name`, `namespace` (par défaut `<SERVICE>-<stage>`), `cluster`, `project_id`, `region`, `require_approval`, `auto_promote`. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour Binary Authorization. Cela ne bloque rien en soi : la politique par défaut (ALWAYS_ALLOW) laisse s'exécuter toutes les images. Les images sont refusées uniquement lorsque le cluster les vérifie et que la politique du projet exige des attestation (attestations). Les deux sont configurés dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` ne figure pas sur le formulaire de ce module et le wrapper ne le transmet pas, de sorte que
la valeur par défaut du socle, `ALWAYS_ALLOW` (toutes les images s'exécutent), s'applique toujours.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour** (le formulaire avertit : non modifiable en toute sécurité). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La politique du projet reste inchangée. ~5-8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

*Vérifié sur `App_GKE`, Groupe 12 ; non réexécuté sur Dolibarr.*

**Cela ne bloque rien en soi.** Avec la politique par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la politique du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Guide d'exploration de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Dolibarr est un build personnalisé, un déclencheur CI/CD s'y intègre donc naturellement : placez le wrapper `Dockerfile` et `entrypoint.sh` issus du répertoire `scripts/` de la configuration Dolibarr dans votre dépôt (avec vos propres modifications), et chaque push recompile et déploie l'image. Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** compiler et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape (stage) ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-10}

- Une politique plus stricte (`REQUIRE_ATTESTATION`) se configure dans `Services_GCP`, et non ici. Elle s'applique à l'ensemble du projet et refuse toute image qui n'a pas été signée par chaque attestateur de la politique, retours arrière (rollbacks) compris.

#### Points de vigilance {#watch-out-for-10}

- La politique Binary Authorization est un **singleton à l'échelle du projet** : son durcissement affecte toutes les charges de travail (workloads) de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé au moment du plan — les versions (releases) proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms dédiés à chaque étape.

#### Rétablir {#revert-10}

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Prouver que la racine des données de Dolibarr se trouve sur le partage NFS mutualisé et qu'un document survit au remplacement d'un pod — le test exact qui a mis en évidence le défaut de stockage de ce module — et comprendre pourquoi le NFS fournit également Redis.

**Vous allez :** relire le point de montage à l'adresse `/var/www/documents` · importer un document, remplacer le pod et le relire · voir ce que produirait le déplacement du montage.
**Temps :** 20 min · **Coût :** aucun (serveur NFS mutualisé) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre délimité pour l'application `/share/<SERVICE>`) dans le pod et les jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/var/www/documents"` | **Non** | Chemin du système de fichiers à l'intérieur du conteneur où le volume NFS est monté. Doit être « /var/www/documents » : il s'agit de la racine des données de Dolibarr (dolibarr_main_data_root dans le fichier conf.php généré) et du chemin que l'image officielle déclare en tant que VOLUME, contenant les documents importés, les PDF générés, l'arborescence ECM et install.lock. L'ancienne valeur par défaut « /var/lib/dolibarr » correspond à un répertoire dans lequel l'image n'écrit jamais, si bien que le partage restait vide tandis que toutes les données réelles résidaient sur le disque éphémère du conteneur et étaient perdues à chaque redémarrage — ce qui a été vérifié en remplaçant le pod : un document injecté a disparu et install.lock a été régénéré, entraînant ré exécution de l'installateur sur une base de données déjà peuplée. Utilisé uniquement lorsque enable_nfs a la valeur true. (ex. : « /var/www/documents ») |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `nfs_instance_name` | `""` | **Non** | Utilise une machine virtuelle NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-11}

Rien à modifier : le montage par défaut est déjà le bon. Confirmez que le formulaire affiche

```hcl
enable_nfs      = true
nfs_mount_path  = "/var/www/documents"   # Dolibarr's data root — leave it here
nfs_volume_name = "nfs-data-volume"
```

(`job_active_deadline_seconds`, que le lab du socle définit ici, ne figure pas sur le formulaire de ce module et le wrapper ne le transmet pas ; la valeur par défaut du socle de 3 600 secondes s'applique.)

**Pourquoi ce chemin.** Dolibarr écrit les documents importés, les PDF générés et `install.lock` sous sa racine de données, `dolibarr_main_data_root`, que son fichier `conf.php` généré définit sur `/var/www/documents` ; l'image officielle déclare également ce répertoire en tant que `VOLUME`. Le module montait auparavant le partage sur `/var/lib/dolibarr`, un répertoire dans lequel Dolibarr n'écrit jamais.

#### Étape 2 — Appliquer {#step-2--apply-11}

Aucune mise à jour n'est nécessaire ; passez directement à la section Vérification.

#### Étape 3 — Vérifier {#step-3--verify-11}

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /var/www/documents   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /var/www/documents      # an NFS filesystem (server:/share/<SERVICE>)
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls -l /var/www/documents      # the baseline recorded install.lock, users/ and initdb.log here

# Persistence: attach a document in Dolibarr (for example to a third party), then
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/www/documents/install.lock'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'find /var/www/documents -type f -newer /var/www/documents/install.lock | head'   # same files
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'md5sum /var/www/documents/install.lock'                                          # same checksum

kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty: Redis is off by default
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

Un fichier `install.lock` inchangé importe autant que le document : s'il est régénéré, l'installateur s'est exécuté à nouveau sur votre base de données peuplée. *Vérifié dans la référence du 10/09/2026 : avec le partage à l'adresse `/var/www/documents`, un document injecté a survécu au remplacement d'un pod avec un md5 identique et `install.lock` a persisté ; avec l'ancien chemin, un document a disparu et `install.lock` a été régénéré. Les mécanismes du montage NFS sont vérifiés sur `App_GKE`, Groupe 13.*

#### Pour aller plus loin {#explore-further-11}

- **Observer l'ancienne défaillance sans altérer vos données** — à lire, sans appliquer : définir `nfs_mount_path` sur n'importe quel autre répertoire vous donne un partage sain, monté et *vide*, tandis que `/var/www/documents` retombe sur le disque éphémère du pod. Tout semble encore correct dans la tâche 2 ; seule une séquence écriture–redémarrage–lecture révèle la perte.
- Définir `enable_nfs = false` alors que `enable_redis = true` et sans `redis_host` : le plan échoue, car l'hôte Redis par défaut **est** le serveur NFS.
- Avec `enable_nfs = false` (et sans PVC — Lab 7), la stratégie déduite devient `RollingUpdate` et la racine des données de Dolibarr se trouve sur un disque éphémère : les documents sont perdus à chaque redémarrage. Ne l'exécutez pas de cette manière.

#### Points de vigilance {#watch-out-for-11}

- Montez le partage là où l'application **écrit réellement**. Pour Dolibarr, il s'agit de `/var/www/documents`. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Deux réplicas partagent ce même partage et le même `install.lock` ; c'est la disposition multi-pod prise en charge (un PVC par pod du Lab 7 ne l'est pas).

#### Rétablir {#revert-11}

Rien à annuler. Le partage conserve les documents de Dolibarr ; il est supprimé lorsque le déploiement est effacé.

---

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** Provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur applicatif non root et le chiffrer à l'aide d'une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnement · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer le chiffrement CMEK sur les buckets.
**Temps :** 30 min · **Coût :** faible (stockage dans un bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | voir `variables.tf` | **Non** | Buckets nommés `gcs-<SERVICE>-<name_suffix>` : `location`, `storage_class`, `force_destroy` (par défaut **true**), `versioning_enabled`, `lifecycle_rules`, `public_access_prevention`, `uniform_bucket_level_access`, `cors`. **La suppression d'une entrée détruit ce bucket et ses objets.** |
| `gcs_volumes` | `[]` | **Non** | Montages GCS Fuse : `name`, `bucket_name` (vide = l'entrée `storage_buckets` dont la valeur `name_suffix` est égale à `name`), `mount_path`, `readonly`, `mount_options` (par défaut `implicit-dirs`, `stat-cache-ttl=60s`, `type-cache-ttl=60s`). |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau de clés KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit le chiffrement CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle s'applique uniquement à un registre que ce module crée lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection de rétention d'image — uniquement pour un registre créé par le module ; aucun effet sur le registre Services_GCP mutualisé. |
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
  # writable by Dolibarr's web-server user (www-data) — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-12}

Avant d'appliquer, lisez les identifiants numériques de `www-data` — le propriétaire des fichiers écrits par Dolibarr, tel qu'enregistré dans la référence du 10/09/2026 — et placez-les à la place de `<uid>` / `<gid>` : `kubectl exec -n "$NS" "$WL" -c "$APP" -- id www-data`.

**Mise à jour** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas protégés contre les mises à jour). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le conteneur secondaire (sidecar) Fuse. Environ 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et pas seulement réussir dans le conteneur — la dernière commande le prouve. *Vérifié sur `App_GKE`, Groupe 14 (en tant qu'uid 999) ; non réexécuté sur Dolibarr.*

La liste `storage_buckets` ci-dessus **remplace** l'entrée de bucket `data` par défaut ; redéfinissez `{ name_suffix = "data" }` si vous souhaitez la conserver. Le bucket `dolibarr-documents` propre à la configuration de Dolibarr est ajouté séparément et est conservé. Rien n'y est monté et rien n'y écrit — les documents de Dolibarr vont vers le partage NFS (Lab 13).

Ne montez **pas** de bucket par-dessus `/var/www/documents`. Un montage GCS Fuse ne fournit pas le comportement de verrouillage de fichiers et de renommer attendu par le répertoire de données d'une application PHP, et il entrerait en outre en collision avec le montage NFS au même emplacement.

#### Pour aller plus loin {#explore-further-12}

- Supprimez les options `uid`/`gid`/mode et écrivez à nouveau. Sur un Deployment, le montage appartient alors à root et un processus non root obtient généralement `Permission denied` — le pilote GKE Fuse ne définit pas par défaut un propriétaire accessible en écriture pour les utilisateurs non root. (Sur un StatefulSet avec `stateful_fs_group` défini, le groupe fsGroup le rend inscriptible pour le groupe à la place — c'est ainsi que cela fonctionnait lors des tests.)
- Importez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et listez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-12}

- `storage_buckets` n'est **pas** protégé contre les mises à jour et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre mutualisé possède sa propre politique.
- Un chemin de montage GCS ne doit pas être identique au chemin de montage du PVC (vérification au moment du plan).

#### Rétablir {#revert-12}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux de clés et les clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et observer `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. Redis est **désactivé** par défaut pour Dolibarr, et ce lab inspecte uniquement ce que le module injecte — voir la note ci-dessous quant à l'utilisation effective de Redis par Dolibarr.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Maintien lors d'une mise à jour | Ce qu'elle fait |
|---|---|---|---|
| `enable_redis` | `false` | Oui | Active Redis en tant que backend de cache d'objets pour Dolibarr. Lorsque défini sur true, configure redis_host et redis_port pour pointer vers votre instance Redis. Fortement recommandé pour les déploiements Dolibarr en production afin de réduire la charge de la base de données et d'améliorer les temps de chargement des pages via un cache d'objets persistant. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Dolibarr pour le cache d'objets. Requis lorsque enable_redis est à true. Laissez vide pour utiliser la configuration Redis par défaut. Remplacez par un hôte Redis externe tel qu'une instance Memorystore (par ex., '10.0.0.5', 'redis.example.internal'). |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Dolibarr l'utilise pour se connecter lors des opérations de cache d'objets (par ex., '6379'). |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne requiert pas d'authentification. Pour les déploiements en production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les logs, mais une copie peut être stockée dans l'état Terraform ; restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le Socle injecte : tant qu'il est vide, le Socle injecte REDIS_URL (redis://hote:port) ; une fois défini, le Socle injecte REDIS_AUTH sous forme de SECRET plutôt que de simple variable d'environnement et CESSE d'injecter REDIS_URL, de sorte que le mot de passe ne se retrouve jamais dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc la construire lui-même en y intégrant le mot de passe. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
enable_redis = true                        # off by default for Dolibarr
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Mise à jour**. Le secret explicite est mis à jour et le pod redémarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-13}

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Avec `enable_redis = true` et sans mot de passe, `REDIS_URL=redis://<nfs-ip>:<port>` est présent et `REDIS_AUTH` absent ; la référence initiale ne contient aucun de ces éléments. *Vérifié sur `App_GKE`, Groupe 15 ; non re-exécuté sur Dolibarr.*

**Est-ce que Dolibarr l'utilise ?** Non, du point de vue du module. Le socle injecte les variables `REDIS_*`, mais aucun élément de la configuration de Dolibarr, de son image conteneurisée (wrapper) ou de sa commande de démarrage ne les lit, et la configuration de Dolibarr accepte `enable_redis`, `redis_host` et `redis_port` sans les utiliser. Le texte du formulaire — *"Enables Redis as the Dolibarr object cache backend … persistent object caching"* — décrit le plugin object-cache de WordPress, pas Dolibarr. Activer Redis ici ajoute des variables d'environnement et rien d'autre ; ce lab porte sur l'injection par le socle, et non sur une fonctionnalité de Dolibarr.

#### Pour aller plus loin {#explore-further-13}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent. C'est le comportement par défaut de Dolibarr.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour utiliser un Redis géré.

#### Points de vigilance {#watch-out-for-13}

- Une application qui lit `REDIS_URL` doit la construire elle-même une fois que `redis_auth` est défini, car le module cesse de composer une URL afin de ne pas y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie sans erreur et échoue uniquement au sein de l'application. Lorsque la segmentation réseau (Lab 6) est activée, la NetworkPolicy autorise le trafic sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-13}

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Backend de base de données (Groupe 16) {#lab-16--database-backend-group-16}

> **Objectif :** trouver la véritable identité MySQL de Dolibarr, comprendre les cinq alias `DOLI_DB_*` qui permettent à Dolibarr de se connecter, et faire pivoter le mot de passe de la base de données avec un redémarrage planifié.

**Vous allez :** confirmer quelles variables nomment réellement la base de données · lire les alias et apprendre lequel est ignoré par Dolibarr · activer la rotation automatique et exécuter une rotation de bout en bout.
**Durée :** 35 min · **Coût :** faible (un job Cloud Run de rotation, un service de répartition et un déclencheur Eventarc) ·
**Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Maintien lors d'une mise à jour | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **Non** | Moteur de base de données Cloud SQL à provisionner. Dolibarr prend en charge MySQL. Utilisez 'MYSQL' ou 'MYSQL_8_0' pour des déploiements épinglés à une version, ou 'NONE' pour ignorer le provisionnement de la base de données. |
| `application_database_name` | `"dolibarr"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans Dolibarr en tant que variable d'environnement DB_DATABASE. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'dolibarr', 'dolibarr_production'). REMARQUE : cette valeur ne nomme PAS la base de données. Les deux Socles dérivent le nom réel de la base de données du NOM DU SERVICE seul (database_name_full, avec les tirets remplacés par des underscores), de sorte que la base de données est toujours nommée d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"dolibarr"` | Oui | Nom d'utilisateur de la base de données créé pour l'application Dolibarr. Injecté dans l'application en tant que variable d'environnement DB_USERNAME. Utilisé uniquement lorsque database_type n'est pas 'NONE' (par ex., 'dolibarr', 'dolibarr_svc'). REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux Socles dérivent l'utilisateur réel du NOM DU SERVICE seul (database_user_full, avec les tirets remplacés par des underscores), de sorte que l'utilisateur est toujours nommé d'après le déploiement et jamais d'après cette variable. Conservé par compatibilité et INERTE : le modifier ne crée aucun utilisateur et ne renomme rien. |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16–64). **Le modifier sur un déploiement en cours d'exécution interrompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit réexécuté. |
| `enable_postgres_extensions` | `false` | Oui | Active l'installation des extensions PostgreSQL listées dans postgres_extensions après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante PostgreSQL (par ex., 'POSTGRES', 'POSTGRES_15'). |
| `postgres_extensions` | `[]` | Oui | Liste des extensions PostgreSQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_postgres_extensions est à true et que database_type est une variante PostgreSQL (par ex., ['postgis', 'uuid-ossp', 'pg_trgm']). |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation des plugins MySQL listés dans mysql_plugins après le provisionnement de la base de données. S'applique uniquement lorsque database_type est une variante MySQL (par ex., 'MYSQL', 'MYSQL_8_0'). |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer dans la base de données de l'application. Utilisé uniquement lorsque enable_mysql_plugins est à true et que database_type est une variante MySQL (par ex., ['audit_log', 'validate_password']). |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un job Cloud Run de rotation `<SERVICE>-pw-rotator`, un service de répartition et un déclencheur Eventarc activé par le calendrier de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes pendant lesquelles le système de rotation attend après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `db_host_env_var_name` | `"DOLI_DB_HOST"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'hôte de la base de données en plus de DB_HOST standard (par ex., 'DB_HOSTNAME'). |
| `db_name_env_var_name` | `"DOLI_DB_NAME"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le nom de la base de données en plus de DB_NAME standard (par ex., 'DB_DATABASE'). |
| `db_password_env_var_name` | `"DOLI_DB_PASSWORD"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le secret du mot de passe de la base de données en plus de DB_PASSWORD standard. Défini par les modules d'encapsulation pour les applications qui attendent un nom non standard (par ex., 'DOLI_DB_PASSWORD'). |
| `db_port_env_var_name` | `"DOLI_DB_PORT"` | Oui | Nom de variable d'environnement supplémentaire pour exposer le port de la base de données en plus de DB_PORT standard (par ex., 'DB_PORT_NUMBER'). |
| `db_user_env_var_name` | `"DOLI_DB_USER"` | Oui | Nom de variable d'environnement supplémentaire pour exposer l'utilisateur de la base de données en plus de DB_USER standard (par ex., 'DB_USERNAME'). |

**Vous pouvez ignorer les alias.** Dolibarr lit `DOLI_DB_*`, et non les noms `DB_*` du socle. Le point d'entrée de l'image copie `DB_*` vers les noms `DOLI_DB_*` à chaque démarrage, de sorte que Dolibarr se connecte avec ou sans ces champs. Ils ne comptent qu'avec `container_image_source = "prebuilt"`, qui ne dispose pas d'un tel point d'entrée. `DOLI_DB_PORT` n'est pas un nom lu par Dolibarr (il s'agit de `DOLI_DB_HOST_PORT`).

**Champs qui ne nomment rien.** `application_database_name` et `application_database_user` (par défaut `dolibarr`) ne choisissent pas les noms : le socle nomme toujours la base de données et l'utilisateur d'après le service, et `printenv DOLI_DB_NAME` dans le pod affiche le nom réel. La paire `postgres_extensions` est réservée à PostgreSQL. `mysql_plugins` installe des plugins pour le serveur MySQL ; Dolibarr n'en a pas besoin. `database_type` doit rester MySQL : la configuration de Dolibarr définit `DOLI_DB_TYPE=mysqli` et son job `db-init` utilise le client MySQL, de sorte que bien que le formulaire propose `POSTGRES`, le choisir provisionne une base de données que Dolibarr n'est pas configuré pour utiliser.

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-14}

**Mise à jour**. Crée le job de rotation `<service>-pw-rotator`, un service de répartition, un déclencheur Eventarc et un compte de service dédié au système de rotation. Environ 8 à 15 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

```bash
# The real database identity, and the aliases (the host points at the proxy sidecar)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo "$DOLI_DB_NAME $DOLI_DB_USER $DB_HOST=$DOLI_DB_HOST $DOLI_DB_PORT"; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|DOLI_DB_PASSWORD)$"'
# <service-derived name> <service-derived name> 127.0.0.1=127.0.0.1 3306, plus both password names
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Sur GKE, l'hôte est `127.0.0.1`, le sidecar Cloud SQL Auth Proxy présent dans le pod. *Les alias ont été vérifiés sur `Odoo_GKE` (Groupe 16) et `App_GKE` (Groupe 16) ; la connexion de Dolibarr à travers eux a été vérifiée dans la référence initiale du 10-09-2026, qui a permis de se connecter et de charger les pages d'administration s'appuyant sur la base de données.*

Exécutez maintenant une rotation, puis redémarrez Dolibarr vous-même :

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-${SERVICE}$" --format="value(name)" --limit=1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

sleep 150    # the Kubernetes Secret follows Secret Manager within ~2 minutes
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"     # 200 once the new pod is Ready
```

Ensuite, **connectez-vous** et ouvrez une page s'appuyant sur la base de données : un code HTTP 200 renvoyé par la seule page de connexion ne prouve pas que le nouveau mot de passe est utilisé. L'installateur de Dolibarr écrit également les paramètres de connexion dans son fichier `conf.php` lors de l'installation ; le fait qu'un redémarrage récupère ou non le nouveau mot de passe depuis l'environnement n'a pas été testé. La rotation elle-même a été vérifiée sur PostgreSQL (`Odoo_GKE`, Groupe 16, après correctifs). Sur Cloud SQL pour MySQL, la rotation n'a pas été testée ; le [lab WordPress](Wordpress_GKE.md) décrit le même parcours. Considérez la rotation MySQL comme du *code uniquement* pour Dolibarr.

#### Pour aller plus loin {#explore-further-14}

- Comparez les empreintes (fingerprints) plutôt que les valeurs pour observer le Secret Kubernetes suivre Secret Manager :
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum`
  par rapport à la clé `DB_PASSWORD` du Secret synchronisé (`kubectl get secret -n "$NS"`).
- Définissez `application_database_name = "labdolibarr"` et confirmez que `printenv DOLI_DB_NAME` ne change pas et qu'aucune telle base de données n'apparaît (`gcloud sql databases list --instance="$INSTANCE"`).

#### Points de vigilance {#watch-out-for-14}

- **Redémarrer après une rotation**, puis se connecter. Un pod conserve le mot de passe avec lequel il a démarré ; une fois l'ancien mot de passe désactivé, les opérations sur la base de données échouent jusqu'à ce que le pod redémarre avec le nouveau.
- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit un nouveau mot de passe dans Secret Manager tandis que la base de données conserve l'ancien, et l'ancienne version du secret est détruite — les connexions échouent jusqu'à ce que le job de configuration de la base de données soit réexécuté (Tâche 3). La rotation est la méthode prise en charge pour modifier le mot de passe.
- La rotation ne touche jamais le mot de passe administrateur (`DOLI_ADMIN_PASSWORD`) ni `DOLI_INSTANCE_UNIQUE_ID` (notes de la Tâche 6).

#### Rétablir {#revert-14}

`enable_auto_password_rotation = false`, puis appliquez. Le job de rotation, le service de répartition, le déclencheur et le compte de service de rotation sont supprimés ; la base de données conserve le mot de passe le plus récent, qui correspond à la dernière version du secret.

---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'export de la base de données, effectuer une sauvegarde à la demande et savoir comment la restaurer.

**Vous allez :** modifier le planning CronJob et la rétention des sauvegardes · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · parcourir (ou exécuter) la restauration de cet export.
**Durée :** 25 min · **Coût :** faible (stockage du bucket de sauvegarde) · **Prérequis / configuration externe :** aucun pour l'export. Dolibarr n'inclut **aucun** exemple `backup.sql` (son répertoire de scripts ne contient que `db-init.sh`, le Dockerfile et `entrypoint.sh`), de sorte qu'une restauration utilise un export réalisé ici, et qu'elle **s'effectue par-dessus la base de données active**.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Expression Cron (UTC) du CronJob d'export `<SERVICE>-db-export`. |
| `backup_retention_days` | `7` | Yes | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : après qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne correspond pas à une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **No** | Exécute le Job d'import `<SERVICE>-db-import`, en restaurant `backup_file` **par-dessus la base de données active**. Nécessite une base de données et un `backup_file` (vérifications au plan). |
| `backup_source` | `"gcs"` | Yes | Laisser sur `gcs` : sur GKE, l'import lit uniquement le bucket de sauvegarde. `gdrive` est refusé au plan. |
| `backup_file` | `"backup.sql"` | Yes | Un simple **nom de fichier** dans le bucket de sauvegarde — le module construit lui-même l'URI `gs://`. |
| `backup_format` | `"sql"` | Yes | `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

#### Étape 1 — Configurer {#step-1--configure-15}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Étape 2 — Appliquer {#step-2--apply-15}

**Mise à jour**. Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour en place ; la charge de travail n'est pas modifiée. Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
kubectl logs -n "$NS" job/lab-export-now --all-containers | tail -5
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

*Le planning, la rétention et l'export ont été vérifiés le `App_GKE` (Groupe 17) avec PostgreSQL. L'export MySQL sur GKE n'a pas été testé — code uniquement pour Dolibarr.* Téléchargez le fichier et vérifiez qu'il contient les tables de Dolibarr (préfixées par `llx_`, par exemple `llx_societe` et `llx_user`) avant de vous y fier.

**Restauration (optionnelle, déploiements de lab uniquement).** Copiez le nom de l'export (son chemin à l'intérieur du bucket) et appliquez une seconde mise à jour :

```hcl
enable_backup_import = true            # restore once during this apply
backup_source        = "gcs"
backup_file          = "<path-inside-the-backups-bucket>"   # not a gs:// URI
backup_format        = "sql"           # match the file: sql, gz, tar, tgz …
```

Confirmez ensuite avec `kubectl logs -n "$NS" job/"$SERVICE"-db-import --all-containers`, et définissez `enable_backup_import = false`. Un même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegarde l'empêche. Le chemin d'import a été vérifié sur `App_GKE` avec PostgreSQL ; sur MySQL, il relève du *code uniquement*.

#### Pour aller plus loin {#explore-further-15}

- Essayez `enable_backup_import = true` avec `backup_file = ""` : le plan échoue.
- Déplacez un Dolibarr existant : téléversez une archive `mysqldump` de celui-ci dans le bucket de sauvegarde et restaurez-le comme décrit ci-dessus, puis copiez son répertoire de documents sur le partage NFS (`/var/www/documents`). Restaurer la base de données sans les documents laisse des enregistrements pointant vers des fichiers absents. La restauration d'un dump provenant d'une autre version relève du *code uniquement*.

#### Points de vigilance {#watch-out-for-15}

- Un import ne remplace jamais de lui-même les données d'un site en cours d'exécution : il s'arrête avec le message *"already has … tables, so the backup was not restored"* (« possède déjà des tables…, la sauvegarde n'a donc pas été restaurée »), et la mise à jour échoue. Restaurez dans un nouveau site. Pour remplacer volontairement les données, activez l'autorisation ponctuelle mentionnée par l'erreur ; tout ce qui a été enregistré depuis la sauvegarde sera alors perdu. Un même fichier n'est pas restauré deux fois : une note dans le bucket de sauvegarde l'empêche. Définissez `enable_backup_import = false` une fois la restauration exécutée.
- Un import **s'effectue par-dessus la base de données active**. Effectuez d'abord un export.
- L'export ne contient que la base de données. Les documents de Dolibarr, les PDF générés et `install.lock` résident sur le partage NFS (Lab 13), qu'aucune sauvegarde de module ne couvre — copiez-les séparément si vous en avez besoin.
- `backup_file` est un nom de fichier, pas un URI `gs://`.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-15}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre a de l'importance · les exécuter en tant qu'utilisateur de l'application · lire le journal du Job prouvant le bon ordre.
**Durée :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde à la charge de travail le droit de lecture sur ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Exécute le Job `<SERVICE>-custom-sql-scripts`, en exécutant chaque fichier `.sql` situé sous le préfixe dans l'ordre lexicographique. Nécessite une base de données, un bucket et un chemin (vérifications au plan). |
| `custom_sql_scripts_bucket` | `""` | Yes | Bucket contenant les scripts ; le module accorde `roles/storage.objectViewer` dessus au compte de service de la charge de travail. |
| `custom_sql_scripts_path` | `""` | Yes | Préfixe à l'intérieur du bucket ; une valeur vide est refusée car elle n'exécuterait silencieusement rien. |
| `custom_sql_scripts_use_root` | `false` | Yes | Exécuter en tant qu'utilisateur administrateur (root) de la base de données (pour `CREATE EXTENSION`, les rôles…) au lieu de l'utilisateur de l'application. |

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

**Mise à jour** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le Job de scripts sont créés. Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-16}

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

*L'ordre et les lignes de journal ci-dessus ont été vérifiés sur `App_GKE` (Groupe 18) avec PostgreSQL ; le chemin des scripts SQL personnalisés pour MySQL n'a pas été testé — code uniquement pour Dolibarr.* Les deux scripts sont du SQL simple accepté par MySQL. Vérifiez la table depuis l'application : `kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r '$m=new mysqli(getenv("DOLI_DB_HOST"),getenv("DOLI_DB_USER"),getenv("DOLI_DB_PASSWORD"),getenv("DOLI_DB_NAME")); echo $m->query("select count(*) from lab_order_check")->fetch_row()[0], PHP_EOL;'`.

#### Pour aller plus loin {#explore-further-16}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le Job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez de vrais scripts pour qu'ils puissent être réexécutés sans risque.
- `custom_sql_scripts_use_root = true` s'exécute en tant qu'utilisateur root de l'instance — nécessaire uniquement pour les instructions au niveau du serveur, jamais pour les tables propres à Dolibarr.
- N'utilisez pas de SQL personnalisé pour modifier le schéma `llx_` de Dolibarr ; son installateur et sa procédure de mise à niveau en ont la charge.

#### Points de vigilance {#watch-out-for-16}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant amène le Job à ne rien trouver.

#### Rétablir {#revert-16}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la Tâche 6 le mentionne également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Comprendre l'équilibreur de charge mondial Gateway API par lequel Dolibarr est publié par défaut (son certificat `nip.io`, sa sonde de santé et son IP statique) et le basculer vers votre propre domaine.

**Vous allez :** relire la passerelle (Gateway) déjà créée par le socle · voir sa sonde de santé refléter la sonde de vivacité de Dolibarr · voir `DOLI_URL_ROOT` suivre l'adresse · ajouter votre propre domaine · apprendre ce que fait le renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente la majeure partie) · **Coût :** un équilibreur de charge d'application externe mondial et une adresse IP statique mondiale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la capacité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Balises réseau appliquées aux nœuds et pods GKE. Utilisées pour cibler les règles de pare-feu VPC. La balise par défaut 'nfsserver' est requise pour la connectivité NFS lorsque enable_nfs est vrai. Ajoutez des balises supplémentaires si nécessaire pour des règles de pare-feu personnalisées (par ex., ['allow-ingress', 'nfsserver']). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster décide des balises de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Active la passerelle (`gke-l7-global-external-managed`) avec des écouteurs HTTP et HTTPS et un certificat Certificate Manager. Sans `application_domains`, l'hôte est la forme avec tirets `<a-b-c-d>.nip.io` de l'IP de la passerelle. |
| `application_domains` | `[]` | **Non** | Vos noms d'hôte ; chacun nécessite un enregistrement DNS `A` pointant vers l'IP de la passerelle avant que le certificat ne puisse être émis. |
| `reserve_static_ip` | `true` | Oui | Réserve une IP statique : `<SERVICE>-lb-ip` (régionale) pour un LoadBalancer simple, `<SERVICE>-gateway-ip` (mondiale) pour la passerelle. |
| `static_ip_name` | `""` | **Non** | Remplace le nom de la ressource IP. Le renommage libère l'ancienne adresse et en réserve une **nouvelle** — l'IP et l'hôte `nip.io` changent. |

#### Étape 1 — Configurer {#step-1--configure-17}

Le socle active déjà la passerelle (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), commencez donc directement par l'étape 3 pour la relire. Pour ajouter votre propre domaine :

```hcl
enable_custom_domain = true
application_domains  = ["erp.example.com"]    # your domain
reserve_static_ip    = true
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Mise à jour (Update)**. Un certificat Certificate Manager pour votre domaine est ajouté à la mappe de certificats de la passerelle ; l'IP de la passerelle ne change pas. Après l'apply, créez un enregistrement `A` pour le domaine pointant vers l'IP de la passerelle (`$GW_IP`). **`DOLI_URL_ROOT` suit l'URL du service** : le paramètre `GKE_SERVICE_URL` du socle devient `https://erp.example.com`, de sorte que le pod redémarre et que la commande de démarrage exporte la nouvelle valeur sous forme de `DOLI_URL_ROOT` avant de passer le relais à l'image — naviguez vers le nouvel hôte une fois que le DNS est résolu. Le fait que l'installation `conf.php` de Dolibarr prenne en compte la nouvelle racine lors de ce redémarrage n'a pas été testé ; vérifiez les liens sur la page de connexion.

#### Étape 3 — Vérifier {#step-3--verify-17}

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"                              # 200 — the login page
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL; tr "\0" "\n" < /proc/1/environ | grep ^DOLI_URL_ROOT='
# both https://<a-b-c-d>.nip.io (or your domain)
```

Une passerelle fraîchement créée peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement 10 à 60 minutes. Ne diagnostiquez pas le module pendant cette fenêtre. *Vérifié sur `App_GKE`, Groupe 19 ; non réexécuté sur Dolibarr.* Le socle Dolibarr du 10-09-2026 a enregistré `DOLI_URL_ROOT` comme `http://<ip>.nip.io` — la forme en clair avec des points de l'adresse du LoadBalancer L4 —, ce chemin de passerelle n'est donc pas revendiqué comme ayant été mesuré sur Dolibarr lui-même.

#### Explorer plus loin {#explore-further-17}

- **Confirmer l'absence de seconde porte.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la passerelle est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods autour d'IAP ou de Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la passerelle, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne sont pas derrière la passerelle — évitez-le avec IAP ou Cloud Armor.
- **Désactiver la passerelle** (`enable_custom_domain = false`) : la passerelle, le certificat et l'IP mondiale sont supprimés, une adresse `$SERVICE-lb-ip` régionale est réservée, le Service devient un `LoadBalancer`, et `DOLI_URL_ROOT` devient `http://<ip>.nip.io` (avec des points, HTTP en clair) — la forme enregistrée dans le socle. Lisez la nouvelle adresse avec `kubectl get svc "$SERVICE" -n "$NS"`. Réactivez-la ensuite.
- **Renommage de l'IP statique (non modifiable sans risque) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat. Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` n'affiche aucune nouvelle balise, NFS est toujours monté).

#### À surveiller {#watch-out-for-17}

- Activer ou désactiver la passerelle modifie l'adresse publique : activée, l'IP du LB régional est libérée ; désactivée, une nouvelle IP régionale est réservée. Mettez à jour les enregistrements DNS et les favoris en conséquence.
- Utilisez la forme avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; la forme avec des points se résout également mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la passerelle.

#### Revenir en arrière {#revert-17}

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host; DOLI_URL_ROOT follows
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Si vous avez renommé l'IP statique, le retour en arrière réadresse à nouveau la passerelle (nouvelle IP, nouvel hôte `nip.io`, nouveau certificat) — relisez `HOST` et `URL` (Tâche 1, étape 4). Supprimez tout enregistrement DNS que vous avez créé.

---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes nommés, avant quiconque n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la passerelle · voir une requête anonyme redirigée vers la connexion Google et une session de navigateur autorisée réussir.
**Temps :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (Console uniquement — la création programmatique est dépréciée) ; la passerelle active (valeur par défaut du socle, `enable_custom_domain = true`) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les vérifications au moment du plan (plan-time guards) de l'étape 2 se déclenchent sans cela.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans risque | Ce qu'il fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Ajoute `iap` au `GCPBackendPolicy` et accorde `roles/iap.httpsResourceAccessor` au niveau du **projet** aux identités listées (ainsi qu'à l'identité qui effectue le déploiement). |
| `iap_authorized_users` | `[]` | Oui | `user:…` ou `serviceAccount:…` (un e-mail simple se voit ajouter `user:`). |
| `iap_authorized_groups` | `[]` | Oui | `group:…`. Au moins un utilisateur ou groupe est requis (vérification au moment du plan). |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth. Requis (vérification au moment du plan). |
| `iap_oauth_client_secret` | `""` | Oui | Stocké en tant que Secret Kubernetes `<SERVICE>-iap-oauth`. Requis (vérification au moment du plan). |
| `iap_support_email` | `""` | Oui | Contact de support pour l'écran de consentement. Requis (vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs et services → Écran de consentement OAuth** : configurez-le (tapez *Interne* si votre projet se trouve dans une organisation, sinon *Externe*), avec votre e-mail de support.
2. **APIs et services → Identifiants → Créer des identifiants → ID client OAuth**, tapez **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant le nouvel ID client).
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

Essayez d'abord **sans** l'ID client/secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* (Lorsque enable_iap est vrai, iap_oauth_client_id et iap_oauth_client_secret doivent tous deux être fournis...) — ainsi que la vérification associée pour une identité autorisée. Renseignez-les ensuite et faites un **Update**. Environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion Google, vous arrivez sur la propre page de connexion de Dolibarr — IAP est une seconde porte, et non un remplacement des comptes Dolibarr. Un utilisateur ne figurant pas sur la liste voit une page d'accès refusé d'IAP. *Les vérifications au moment du plan ont été vérifiées sur `App_GKE` (Groupe 20) et la redirection 302 vers la connexion Google sur `Odoo_GKE` (Groupe 20) ; non réexécuté sur Dolibarr.*

#### Explorer plus loin {#explore-further-18}

- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### À surveiller {#watch-out-for-18}

- IAP protège uniquement le chemin de la **passerelle**. Lorsque la passerelle est active, un Service `LoadBalancer` est créé sous la forme `ClusterIP`, il n'y a donc pas de seconde adresse (voir Lab 19 *Explorer plus loin*) ; `service_type = "NodePort"` n'est pas converti et n'est pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il ouvre donc également d'autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste autorisée vide est refusée au moment du plan plutôt que de bloquer tout le monde.
- La sonde de santé de la passerelle contourne IAP, de sorte que `/` maintient le backend en bonne santé tandis que les utilisateurs doivent se connecter.

#### Revenir en arrière {#revert-18}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/` renvoie à nouveau 200. Supprimez le client OAuth dans la Console si vous n'en avez plus besoin.

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor devant l'application pour bloquer les attaques courantes et limiter le taux de requêtes des clients, et observer précisément ce que fait `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor sur la Gateway déjà présente dans le socle · trouver la règle associée au service de backend de la Gateway · observer le passage des sondes SQLi/XSS de 200 à 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles : environ 5 à 10 min) · **Coût :** une règle Cloud Armor (frais mensuels et par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la règle `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000 à 1003 ; blocage basé sur le taux à 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via le `GCPBackendPolicy`. Active la Gateway. Requiert `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment de la planification). |
| `admin_ip_ranges` | `[]` | Oui | CIDR autorisés à la priorité 100, avant les règles du WAF. Également utilisés comme niveau d'accès administrateur VPC-SC (Lab 22). |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune règle n'est associée. |
| `enable_cdn` | `false` | Oui | Active uniquement le chemin de la Gateway. Le `GCPBackendPolicy` ne comporte pas de champ CDN, le service de backend conserve donc `enableCDN: false` tant que vous n'activez pas le CDN vous-même. Exclusif avec IAP. |

#### Étape 1 — Configurer {#step-1--configure-18}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-18}

**Mise à jour** (attention : `enable_cloud_armor` ne supporte pas la modification sans recréer). La règle est créée et associée au backend de la Gateway existant ; l'adresse ne change pas. Environ 10 minutes.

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
# (Dolibarr answers "/" with its login page — any non-403 means the WAF let it through)
```

*Vérifié sur `Odoo_GKE`, Groupe 21 — XSS/SQLi en 403 après environ 7 min ; non rejoué sur Dolibarr.*

Activez le CDN vous-même (le module ne peut pas le faire), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-19}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — dès que la règle basée sur le taux se déclenche, les réponses passent à `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors 200, car la priorité 100 vous autorise avant les règles du WAF.

#### Points de vigilance {#watch-out-for-19}

- Les règles prennent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de règle — seule la règle propre au module est systématiquement associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le Service (Lab 19 *Pour aller plus loin*) n'est pas protégée.
- La mise en cache CDN devant un ERP peut servir la page d'un utilisateur à un autre si les réponses de Dolibarr peuvent être mises en cache ; laissez le CDN désactivé tant que vous n'avez pas vérifié les en-têtes de cache.
- Un paramètre CDN que vous ajoutez hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Annuler {#revert-19}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La règle est dissociée et supprimée. La Gateway est conservée, car `enable_custom_domain` est toujours `true`.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module construit — ou refuse honnêtement de construire — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit des accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Durée :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'auteur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet niché dans un dossier requiert `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. La journalisation d'audit ne nécessite rien d'externe.

#### Paramètres de ce groupe {#settings-in-this-group-20}

| Variable | Valeur par défaut | Modifiable sans recréer | Ce qu'elle fait |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard doté de niveaux d'accès pour le VPC, les IP admin, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'auteur du déploiement manque de permissions. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès au réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne sont pas propres. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets nichés dans des dossiers ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements sensibles en matière de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

**Mise à jour** (avertissement sur `enable_audit_logging`). Environ 3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-20}

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Vérifié sur `App_GKE`, Groupe 22 ; non rejoué sur Dolibarr.*

Si vous avez également demandé VPC-SC, le journal d'apply contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre — le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et violations en mode simulation sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-20}

- Dans **IAM et administration → Journaux d'audit** (IAM & Admin → Audit Logs), consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de définir `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-20}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation peut perturber immédiatement les récupérations d'images, le proxy Cloud SQL et les lectures dans Secret Manager.

#### Annuler {#revert-20}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

## Tâche 3 — Exploiter et maintenir en fonctionnement (jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, réplicas (pods), autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page des détails du déploiement. Le module gère la spécification de la charge de travail et le HPA. La mise à l'échelle relève donc d'une modification de configuration et non d'une édition manuelle `kubectl scale` (toute modification manuelle est écrasée par le HPA ou le apply suivant). Le HPA ne réduit jamais le nombre de réplicas en dessous de 1, donc `min_instance_count = 0` ne met pas l'application en sommeil. Pour libérer de la capacité dans le cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page des détails du déploiement. L'image du wrapper est reconstruite `FROM dolibarr/dolibarr:<tag>` avec Cloud Build et le réplica (pod) est remplacé après que le job `dolibarr-install` a mis à niveau la base de données (Recreate tant que NFS est monté, attendez-vous donc à une courte interruption). Sauvegardez d'abord la base de données et les documents (Lab 17).

4. **Redémarrer les réplicas (pods)** pour prendre en compte les secrets renouvelés ou une image repoussée :

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Gérer les secrets, le stockage et les jobs :**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Relancer un job de configuration de la base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une IP privée, vérifiez-la donc depuis la propre vue de l'application plutôt qu'en vous connectant depuis votre poste de travail :

   ```bash
   curl -s -o /dev/null -w "HTTP %{http_code}\n" "$URL/"     # the login page; sign in to prove database reads
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # start, then Apache; for upgrades read job/$SERVICE-dolibarr-install
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="dolibarr"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` configuré (Lab 2), ouvrez **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du CPU et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le CPU, la mémoire et le nombre de redémarrages par réplica (pod).

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19 à 21), **Network services → Load balancing** affiche le taux de requêtes, la latence et l'état des backends. Les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Résoudre les problèmes et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les modes de défaillance observés lors du test du socle App_GKE groupe par groupe sur un projet en direct, et ceux propres à Dolibarr.

- **Le apply a réussi mais il n'y a aucune charge de travail (pas d'espace de noms, pas de réplicas).** Le module découvre le cluster et lit son statut en empruntant l'identité (impersonation) de `resource_creator_identity`. Si cet emprunt d'identité est refusé, la lecture du statut échoue. Les versions précédentes considéraient cela comme « pas de cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **fait désormais échouer le plan (plan)** avec la mention *"Cluster '...' was discovered ... but its status could not be read"* et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Réplica (pod) non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à une **interruption par sonde (probe kill)**, et non à un dépassement de mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie littéralement un code 200 au niveau du réplica (Tâche 2, étape 3).
- **Dolibarr affiche une erreur de base de données, ou le journal tourne en boucle sur *Waiting that SQL database is up* :** vérifiez que les alias `DOLI_DB_*` sont présents (Tâche 2 ; Lab 16) — sans eux, Dolibarr essaie l'hôte `mysql`. Confirmez ensuite que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Après une rotation de mot de passe, redémarrez les réplicas (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint sa date limite (3,600 s — `job_active_deadline_seconds` n'est pas transmis par ce wrapper) indique `DeadlineExceeded` — sur un cluster Autopilot froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendances de plus de quatre niveaux fait échouer le plan au lieu de s'exécuter silencieusement en arrière-plan.
- **Réplica (pod) en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (Lab 8 ; augmentez le quota ou utilisez des suffixes de mémoire binaires), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (attendez), ou `FailedScaleUp` (quota CPU du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'adresse IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du réplica — la vérification de santé de la passerelle nécessite un code littéral `200`, tandis que le kubelet accepte les redirections. `gcloud compute backend-services get-health` indiquant `EMPTY` n'est pas informatif ; fiez-vous à la réponse HTTP transitant par l'équilibreur de charge.
- **Un paramètre a été « appliqué » mais rien n'a changé :** consultez la section *Watch out for* (Attention à) du lab — `stateful_fs_group`, `service_annotations`/`service_labels` (uniquement à la création), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle), et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec « Missing Resource Identity After Update » :** un bug du fournisseur. Réexécutez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution a réussi les deux fois.
- **Échec de la mise en miroir des images :** consultez **Cloud Build → History** (une balise `application_version` inexistante en est généralement la cause) ; la charge de travail conserve son image précédente.
- **Les liens ou redirections pointent vers un emplacement inaccessible :** lisez `DOLI_URL_ROOT` depuis l'environnement du PID 1 (Tâche 2). Cette valeur doit être égale à `GKE_SERVICE_URL`, l'adresse publique ; une valeur vide indique que le point d'entrée n'a trouvé aucune URL de service.
- **Erreur 503 de la passerelle pendant environ une demi-minute lors d'un redémarrage :** comportement attendu — avec `Recreate`, l'ancien réplica s'arrête avant que le nouveau ne démarre.
- **Erreurs 403 / d'autorisation provenant de l'application :** le réplica s'exécute en tant que compte de service (SA) Kubernetes lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce compte de service l'accès `secretAccessor` (le module le fait pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Configuration Pitfalls* du guide de configuration pour connaître les pièges spécifiques à chaque paramètre.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône de corbeille (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé : la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la Gateway et les IP statiques, la politique Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne
sont pas supprimées ici.

**Ce que laissent derrière eux les labs de fonctionnalités — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré le StatefulSet avant de supprimer | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clé dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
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

Une IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibrage de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes propres à Dolibarr pour les tâches 3 à 6 {#dolibarr-specific-notes-for-tasks-36}

- **Le mot de passe administrateur se trouve dans Secret Manager.** `DOLI_ADMIN_PASSWORD`
  (`secret-<tenant><hash>-dolibarr-admin-password`) est généré une seule fois et transmis à l'installateur
  lorsqu'il crée le compte `admin`. Une fois que vous changez le mot de passe dans Dolibarr, le secret ne
  correspond plus — le compte réside dans la base de données, et une restauration de sauvegarde rétablit quel que
  soit le mot de passe contenu dans la sauvegarde.
- **Ne modifiez pas `DOLI_INSTANCE_UNIQUE_ID`.** Il est généré une seule fois
  (`secret-<tenant><hash>-dolibarr-instance-id`) ; la rotation des mots de passe (Lab 16) ne le touche jamais.
  Dolibarr utilise une clé d'instance de ce type pour protéger les valeurs stockées, traitez-la donc comme une
  clé de chiffrement : ce qu'une valeur modifiée casserait n'a pas été testé.
- **Le premier déploiement semble lent.** Le job `dolibarr-install` crée environ 400 tables avant que le pod
  ne démarre ; suivez-le avec `kubectl logs -n "$NS" job/$SERVICE-dolibarr-install -f`.
- **`install.lock` maintient l'installateur web fermé.** Il se trouve sur le partage NFS à
  l'emplacement `/var/www/documents/install.lock` ; le point d'entrée et le job d'installation le réécrivent s'il est absent.
- **Quelle base de données a été utilisée.** La première ligne de log du pod est `[dolibarr] database … on 127.0.0.1:3306`.
- **Suppression (tear-down).** La suppression du déploiement supprime la base de données, les buckets (`force_destroy`) et
  les données du partage NFS. Exportez la base de données (Lab 17) et copiez `/var/www/documents` au préalable si vous avez
  besoin du contenu.

## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif et les fonctionnalités du module. Utilisé pour la documentation et l'affichage dans l'interface. À modifier uniquement lors de la personnalisation du module pour votre organisation. |
| `module_documentation` | voir `variables.tf` | **Non** | URL pointant vers la documentation externe de ce module. Affichée dans l'interface de la plateforme comme référence d'aide. Métadonnées uniquement. |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. |
| `requires_services` | voir `variables.tf` | **Non** | Catalogue explicite des ressources provisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables de Services_GCP. La plateforme lit cette table (et non module_services, qui est une liste lisible par l'humain pour l'interface de confirmation de déploiement) pour décider quels basculeurs create_* de Services_GCP doivent être activés lors du provisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent fidèlement les noms de variables booléennes de Services_GCP (1:1). create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que reçoit tout déploiement automatisé ; passer à Cloud Memorystore/Filestore managé est une optimisation manuelle post-déploiement, en aucun cas quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est true, les utilisateurs doivent disposer de crédits suffisants pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Contrôle si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment de la phase plan avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées (inline). **Non transmis par ce wrapper — aucun effet ici.** |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module indépendamment du paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs responsables de fournir le support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources. Doit disposer des autorisations IAM nécessaires dans le projet cible. Remplacez-la par un compte de service spécifique au projet pour les déploiements de production. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont l'identité doit être empruntée lors de l'appel aux API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requis pour les déploiements inter-projets où l'exécuteur Terraform ne dispose pas d'autorisations directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécuteur. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les Secret Secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Pointe par défaut vers le répertoire de scripts intégré du module si laissé vide. À remplacer lors de la fourniture de scripts personnalisés à partir d'un module wrapper. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Requis lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection de cluster. Stratégie de choix du cluster cible. (par ex., 'explicit', 'round-robin' ou 'primary') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex., '20') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex., '10') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est à true et que workload_type est défini sur 'StatefulSet'. (par ex., '5') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_name` | `""` | **Non** | Nom d'une instance Cloud SQL existante à utiliser. Lorsqu'il est défini, le déploiement cible directement cette instance au lieu d'en découvrir une automatiquement. Laissez vide pour découvrir automatiquement une instance gérée par Services_GCP ou utiliser l'instance intégrée (inline) créée par ce déploiement. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base de l'instance Cloud SQL intégrée (inline) créée lorsqu'aucune instance existante n'est trouvée. L'ID de déploiement est ajouté pour garantir l'unicité entre les déploiements. (par ex., 'app-sql') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré (inline) créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex., '10.201.0.0/24') Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | Mode d'application pour la politique Binary Authorization. Utilisez 'ALWAYS_ALLOW' (par défaut) pour l'installation initiale, 'REQUIRE_ATTESTATION' pour imposer des images signées, ou 'ALWAYS_DENY' pour un verrouillage. Utilisé uniquement lorsque enable_binary_authorization est à true et que Services_GCP n'a pas préconfiguré la politique. Non référencé — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant de s'interrompre, afin qu'un job bloqué fasse échouer l'apply rapidement au lieu de se bloquer jusqu'au délai d'expiration externe du build. Définissez-le au moins sur le temps d'exécution propre du job plus une marge. **Non transmis par ce wrapper — aucun effet ici.** |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré (inline). Intégré uniquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de conventions ; déclaré mais NON transmis par ce module, donc sa modification n'a aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | Plan de contrôle `/28` du cluster intégré (inline). Intégré uniquement. **Non transmis par ce wrapper — aucun effet ici.** |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps (wall-clock) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB (JOB CREATION) - et non du démarrage du pod. Sur Autopilot, cette distinction a de l'importance : le cluster passe à zéro, donc le premier job après une période d'inactivité attend qu'un nœud soit provisionné et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le module socle (Foundation) ; main.tf ne le transmet pas, c'est donc la valeur par défaut propre à App_GKE qui s'applique — le même schéma inerte que job_execution_wait_timeout. **Non transmis par ce wrapper — aucun effet ici.** |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes qui apparaissent |
| Lab 3 — Application Identity | Renommer ce que voient les opérateurs sans modifier les noms des ressources, reconstruire l'image à une version épinglée de Dolibarr, et comprendre quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, identifier les paramètres d'exécution qui ne prennent effet qu'à la création, et constater que les champs de limites PHP ne modifient rien |
| Lab 5 — Environment Variables & Secrets | Injecter de la configuration en clair et des secrets Secret Manager dans le pod, et observer le déplacement automatique des valeurs ressemblant à des identifiants vers un Secret Kubernetes |
| Lab 6 — GKE Backend & Cluster | Verrouiller l'espace de noms avec une NetworkPolicy, vérifier que Dolibarr accède toujours à MySQL et NFS, et affiner les délais d'arrêt et de déploiement |
| Lab 7 — StatefulSet / PVC | Déplacer `/var/www/documents` du partage NFS vers un disque persistant par pod et **prouver** la persistance avec un cycle écriture-redémarrage-lecture |
| Lab 8 — Resource Quota | Plafonner la consommation de l'espace de noms avec un ResourceQuota dimensionné pour que les mises à jour progressives continuent de fonctionner |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds avec un PodDisruptionBudget et répartir les répliques entre les zones |
| Lab 10 — Observability | Ajuster les sondes de démarrage et de vivacité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Ajouter des jobs après le job `db-init` sans le déplacer, un CronJob planifié et un service auxiliaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la règle ; parcourir le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Relire le partage NFS à la racine des données de Dolibarr et prouver qu'un document survit au remplacement d'un pod |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur du serveur web, et le chiffrer avec CMEK |
| Lab 15 — Redis Cache | Consulter les variables Redis que le module injecterait et comprendre pourquoi Dolibarr ne les utilise pas |
| Lab 16 — Database Backend | Trouver la véritable identité MySQL de Dolibarr et ses alias `DOLI_DB_*`, puis faire pivoter le mot de passe de la base de données avec un redémarrage planifié |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande et parcourir sa restauration |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données Dolibarr |
| Lab 19 — Access & Networking | Relire l'équilibreur de charge Gateway API avec son certificat HTTPS `nip.io`, ajouter votre propre domaine et voir comment `DOLI_URL_ROOT` suit l'adresse |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de Dolibarr avec IAP |
| Lab 21 — Cloud Armor & CDN | Attacher un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voir ce que fait (ou ne fait pas) `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit des logs du projet ; parcourir un périmètre VPC Service Controls en mode simulation (dry-run) |
