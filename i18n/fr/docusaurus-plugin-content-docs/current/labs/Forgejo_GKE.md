---
description: "Lab pratique : déployez Forgejo sur GKE Autopilot dans votre propre projet Google Cloud — configuration guidée, vérification, opérations, observabilité et suppression."
title: "Forgejo sur GKE Autopilot — Guide du lab"
---
<!-- translated-from: docs/labs/Forgejo_GKE.md @ ce7fdd13 sha256:f7628b4faf17 -->

# Forgejo sur GKE Autopilot — Guide du lab {#forgejo-on-gke-autopilot--lab-guide}

📖 **[Guide de configuration](https://docs.radmodules.dev/docs/modules/Forgejo_GKE)**

## Vue d'ensemble {#overview}

**Temps estimé :** chemin principal (tâches 1 à 2) environ 45 à 60 minutes, dont la majeure partie passée à attendre le premier déploiement et le certificat ; chaque lab de fonctionnalité prend 10 à 40 minutes ; l'ensemble des labs de bout en bout prend environ 8 à 9 heures.

Forgejo est un service Git hébergé en interne — gestion de dépôts, tickets (issues), pull requests, paquets et CI — et un fork communautaire de Gitea. Le module **Forgejo on GKE Autopilot** l'exécute sous forme de Deployment Kubernetes sur le port 3000 derrière l'équilibreur de charge mondial Gateway API, adossé à Cloud SQL pour PostgreSQL 15 via un sidecar Cloud SQL Auth Proxy sur `127.0.0.1`, ainsi qu'au partage NFS monté sur `/mnt/nfs`, qui héberge les dépôts Git et le reste du répertoire de données de Forgejo. Il s'agit d'une fine surcouche : les composants spécifiques à Forgejo proviennent de la configuration partagée de l'application Forgejo — une image légère construite `FROM codeberg.org/forgejo/forgejo` dont le script de démarrage configure les paramètres `GITEA__database__*` de Forgejo à partir des variables de base de données de la plateforme, et définit `ROOT_URL` ainsi que `DOMAIN` à partir de l'URL du service avant de passer le relais au point d'entrée (entrypoint) propre de l'image ; les paramètres d'environnement `GITEA__*` qui fixent `APP_DATA_PATH` et la racine des dépôts sur le partage, et verrouillent l'installeur web ; un script de démarrage qui crée le premier administrateur et désactive les inscriptions ; des secrets générés `SECRET_KEY` et `INTERNAL_TOKEN` ; et un job `db-init`. Tout le reste — réseau, secrets, jobs, sauvegardes, sécurité et surveillance — provient du socle (Foundation) App_GKE.

Ce lab porte sur l'exploitation du **module GKE et de la plateforme Google Cloud**, et non sur Forgejo en soi.
Il regroupe de nombreux labs en un seul : tout le monde déploie et vérifie un socle de référence, puis vous choisissez les labs de fonctionnalité qui vous intéressent dans le menu ci-dessous.

### Comment ce lab est organisé {#how-this-lab-is-organised}

- **Partie 1 — Cœur (tâches 1 à 2).** Déployez une configuration de référence avec les valeurs par défaut et vérifiez-la (notamment en vous connectant en tant qu'administrateur de Forgejo). Tout le monde réalise cette partie.
- **Partie 2 — Labs de fonctionnalités.** Un lab par groupe de variables du formulaire de déploiement, numéroté selon le groupe (lab 4 = groupe 4). Il n'y a pas de lab 8 : ce module ne propose pas le groupe de quotas de ressources. Après la référence, les labs sont indépendants les uns des autres et peuvent être exécutés dans n'importe quel ordre. Chacun indique son objectif, sa durée, son coût et ses prérequis, puis vous guide à travers les étapes suivantes : configuration → apply → vérification → exploration → retour arrière.
- **Partie 3 — Exploitation, observation, dépannage et suppression (tâches 3 à 6).**

### Ce qui a été testé et comment {#what-was-tested-and-how}

Ce lab a été élaboré à partir de tests du code du socle partagé et de déploiements antérieurs de ce catalogue. Chaque étape n'a pas forcément été réexécutée sur ce module. Chaque étape de *Vérification* indique sur quoi elle repose :

- *Vérifié sur* un autre module : l'étape y a été exécutée, et ce module utilise le même code de socle.
- *Code uniquement* : l'étape décrit ce que fait le code et n'a pas été exécutée.

### Menu du lab {#lab-menu}

| Lab | Groupe | Objectif (ce que vous saurez faire) | Durée | Coût supplémentaire ? | Configuration externe |
|---|---|---|---|---|---|
| Tâche 1 | 1 | Déployer Forgejo avec les valeurs par défaut, vous connecter en tant qu'administrateur généré, pousser un dépôt et identifier chaque ressource créée | 35–50 min | Référence | Aucun |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Acheminer les alertes de surveillance vers des personnes et apposer des libellés d'imputation des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générés | 15 min | Non (alerte/tableau de bord uniquement) | Aucun |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Choisir la version de Forgejo avec `application_version`, identifier les champs de nommage sans effet et ceux d'identité qui sont immuables | 10 min | Non | Aucun |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et apprendre quels paramètres d'exécution ne prennent effet qu'à la création | 30 min | Oui (davantage de pods) | Aucun |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Injecter une configuration simple et des secrets Secret Manager dans le pod, et observer la conversion automatique des valeurs ressemblant à des identifiants en un Secret Kubernetes | 20 min | Négligeable | Aucun (vous créez un secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce (grace period), et verrouiller l'espace de noms avec une NetworkPolicy sans perturber le trafic | 30 min | Non | Le maillage de services (service mesh) nécessite ASM (indisponible dans les projets gérés par RAD) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance par une séquence écriture–redémarrage–lecture | 35 min | Oui (un disque de 10 Go par pod) | Aucun |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Maintenir l'application disponible pendant les mises à niveau des nœuds à l'aide d'un PodDisruptionBudget et répartir les réplicas sur plusieurs zones | 20 min | Oui (un second pod) | Aucun |
| [Lab 10](#lab-10--observability-group-10) | 10 | Ajuster les sondes de démarrage, de vivacité et de disponibilité (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité (uptime check) ainsi qu'une alerte personnalisée | 25 min | Faible (test de disponibilité) | Aucun |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service auxiliaire (sibling) joint par l'application via une URL injectée | 30 min | Faible (un pod supplémentaire) | Aucun |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Signer l'image pour Binary Authorization et consulter la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy | 20 min (BinAuthz) | Non | **CI/CD et Cloud Deploy nécessitent un dépôt GitHub + un jeton** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Prouver que les dépôts Git sur le partage NFS survivent au remplacement d'un pod, et constater que la VM NFS fournit également Redis | 20 min | Non | Aucun |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application et le chiffrer avec CMEK | 30 min | Faible (bucket, clé KMS) | Aucun |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Identifier les variables Redis injectées par le module (Forgejo n'est pas configuré pour les utiliser) et voir comment un mot de passe les modifie | 15 min | Non | Aucun |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | Créer des alias pour les variables de connexion à la base de données pour les applications aux noms non standard et exécuter une véritable rotation de mot de passe | 40 min | Faible (job de rotation) | Aucun |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, identifier le fichier lu lors d'une restauration et comprendre pourquoi les dépôts nécessitent leur propre sauvegarde | 25 min | Faible (bucket de sauvegarde) | Aucun |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application | 20 min | Négligeable | Vous préparez un bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspecter la Gateway, le certificat `nip.io` et la vérification de santé déjà exécutés par la référence, migrer Forgejo vers votre propre domaine et contrôler son IP statique | 40 min | Oui (équilibreur de charge mondial + IP) | Domaine personnel optionnel (enregistrement DNS) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Exiger une authentification Google en amont de l'application avec IAP | 30 min | Faible | **Écran de consentement OAuth + client OAuth** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Associer un WAF Cloud Armor qui bloque les injections SQL/XSS et limite le débit (rate-limiting), et observer ce que fait et ne fait pas `enable_cdn` | 35 min | Oui (politique Armor, équilibreur de charge) | Aucun |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Activer l'audit des logs du projet ; analyser un périmètre VPC Service Controls en mode simulation (dry-run) | 15 min | Oui (volume de logs) | **VPC-SC nécessite une organisation** |

## Objectifs {#objectives}

À la fin de ce lab, vous saurez :

- Déployer Forgejo sur GKE Autopilot depuis la plateforme RAD, vous connecter en tant qu'administrateur généré et localiser chaque ressource Kubernetes et Google Cloud provisionnée.
- Expliquer où Forgejo conserve son état — PostgreSQL pour les métadonnées, le partage NFS pour les dépôts et les données — et comment le module configure son URL publique.
- Modifier n'importe quel groupe de paramètres sur un déploiement en cours d'exécution et prouver que chaque modification a bien pris effet en relisant l'objet en direct.
- Reconnaître les paramètres que ce module affiche mais n'utilise pas.
- Exploiter, observer, dépanner et supprimer le déploiement.

## Prérequis {#prerequisites}

- **Services_GCP** (fournit le VPC, le cluster GKE Autopilot, Cloud SQL, le serveur NFS qui héberge également Redis, Artifact Registry et les comptes de service partagés dont ce module dépend). Vous n'avez pas besoin de le déployer vous-même au préalable : la plateforme détecte automatiquement s'il existe déjà dans le projet cible et le provisionne avant ce module si ce n'est pas le cas (voir la Tâche 1).
- Un projet Google Cloud avec la **facturation activée**.
- **gcloud CLI** et **kubectl** installés, plus `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`) ; `gcloud auth login` et
  `gcloud auth application-default login` terminés.
- Le rôle IAM **Propriétaire du projet** (Project Owner, ou équivalent) sur le projet, afin de pouvoir lire le cluster, Secret Manager et Monitoring. `kubectl` requiert au moins **Développeur Kubernetes Engine**.
- **Vous apportez votre propre projet ?** Avant le premier déploiement dans ce projet, RAD vous demande d'exécuter un seul script de préparation : choisissez **Copy for Cloud Shell**, collez-le dans Cloud Shell en tant que propriétaire (Owner) du projet, puis saisissez `yes` lorsqu'il le demande. Le script prouve que vous contrôlez le projet et donne au compte de service de déploiement de RAD les rôles dont il a besoin, jamais **Owner**. Un projet que RAD crée pour vous n'en a pas besoin.
- **Mode avancé pour les modifications ultérieures.** Le formulaire de création ne demande que la première page de saisie (et, dans un projet créé par RAD, guère plus que le nom du tenant et la région). Toutes les autres saisies — y compris chaque paramètre des labs de fonctionnalités ci-dessous — se modifient ensuite à l'aide du bouton **Update** sur la page du déploiement après avoir coché **Enable advanced mode**, accessible à tous les comptes tant que les builds sont inclus dans le prix (sur un environnement de lab, seul un administrateur peut l'utiliser). Les mises à jour n'entraînent jamais de frais de module.
- **Accès à la plateforme RAD** avec l'autorisation de déployer des modules dans le projet.
- `curl` et `git` sur votre poste de travail.

Définissez ces variables d'environnement une seule fois ; chaque tâche et lab ci-dessous les réutilise :

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="forgejo"            # application_name (Group 3) — change if you chose another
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
export WL="deploy/$SERVICE"                # Forgejo runs as a Deployment by default
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Exécutez à nouveau le bloc de noms dérivés après la Tâche 1, une fois que l'espace de noms existe. Trois autres variables proviennent du déploiement en cours d'exécution et sont définies dans la Tâche 1 : `HOST` (le nom d'hôte HTTPS public), `URL` et
`DB_SECRET`.

## Comment modifier les paramètres dans les labs de fonctionnalités {#how-to-change-settings-in-the-feature-labs}

- **Le flux de mise à jour (Update).** Ouvrez le déploiement depuis la page **Deployments**, cliquez sur **Update**, cochez **Enable advanced mode** pour afficher tous les groupes, modifiez uniquement les paramètres nommés dans le lab, puis soumettez. La plateforme recalcule le plan (re-plan) et applique le module sur le même déploiement. Les extraits HCL de chaque lab indiquent les valeurs à saisir ; chaque ligne correspond à un champ de formulaire portant le même nom.
- **Mise à jour sécurisée ou non (Update-safe vs not).** Le tableau des paramètres de chaque lab comporte une colonne **Update-safe** tirée des métadonnées du module. Un champ signalé comme sécurisé pour la mise à jour peut être modifié sur un déploiement en cours d'exécution. Un champ **ne disposant pas** de ce fanion affiche un avertissement avant que vous ne le modifiiez, car la modification peut détruire ou remplacer une ressource (un bucket, la charge de travail, une adresse IP). Lorsque le déploiement est configuré sur **Enforce Update Safe**, les champs non signalés sont en lecture seule — c'est la plateforme qui protège un déploiement de production, il ne s'agit pas d'un bug. Dans un projet de lab, lisez l'avertissement, comprenez ce qui sera remplacé, puis continuez.
- **Certains champs sont masqués dans les projets gérés par RAD.** Quelques paramètres (VPC-SC, service mesh, `protect_sensitive_environment_variables`) sont retirés du formulaire lorsque le projet est géré par RAD et sont rétablis côté serveur lors de la mise à jour. Ils restent documentés ci-dessous ; exécutez ces parties dans un projet apporté par vos soins.
- **La validation au moment du plan fait partie de l'apprentissage.** Si une combinaison est invalide, la mise à jour échoue au stade du **plan** avec une erreur nommant les variables, et rien n'est modifié. Plusieurs labs vous en présentent délibérément un.
- **Un lab à la fois.** Appliquez un lab, vérifiez-le, puis effectuez un **Revert** (ou conservez les modifications si un lab ultérieur indique qu'il s'appuie dessus). Mélanger les labs rend difficile l'identification de la cause de chaque changement.
- **Vérifiez en relisant la ressource déployée.** Chaque étape de vérification (Verify) lit l'objet en direct — `kubectl get … -o jsonpath`, `gcloud … describe`, une variable d'environnement à l'intérieur du pod, un `curl` de l'endpoint, ou une séquence écriture-redémarrage-lecture pour le stockage. Lorsque ce module a été testé groupe par groupe, plusieurs paramètres se sont appliqués avec succès (en vert) sans rien modifier (ils sont signalés dans la section *Watch out for* de chaque lab). Un apply réussi ne constitue pas une preuve.

---

## Tâche 1 — Déployer la configuration de référence [Automatisé] {#task-1--deploy-the-baseline-automated}

La ligne de base (baseline) correspond aux valeurs par défaut du module. Le groupe 1 (`project_id`, `tenant_id`, `region`) est le seul groupe que vous devez configurer, il est donc abordé ici plutôt que dans son propre lab.

Ce que les valeurs par défaut vous apportent : un pod Forgejo (2 vCPU / 2 Go) sous un HorizontalPodAutoscaler qui peut monter jusqu'à trois réplicas (`min_instance_count = 0` est porté à un, car le HPA ne descend jamais en dessous d'un réplica) ; un Deployment avec la stratégie **Recreate** (car le NFS est monté) ; un side-car Cloud SQL Auth Proxy ; le partage NFS à `/mnt/nfs`, hébergeant `APP_DATA_PATH` et la racine des dépôts `/mnt/nfs/git/repositories` ; Redis activé (`enable_redis = true`, desservi par la machine virtuelle du serveur NFS, bien que Forgejo ne soit pas configuré pour l'utiliser — Lab 15) ; l'extension `uuid-ossp` ; des sondes HTTP de démarrage, de vivacité et de disponibilité (readiness) sur `/api/healthz` ; une passerelle (Gateway) avec une IP globale réservée, un certificat géré par Google et un nom d'hôte HTTPS `<ip-with-dashes>.nip.io` (`enable_custom_domain = true`) ; un PodDisruptionBudget ; `SECRET_KEY`, `INTERNAL_TOKEN`, le mot de passe administrateur et le mot de passe de la base de données dans Secret Manager, synchronisés dans l'espace de noms et lus par Forgejo à partir de fichiers montés ; ainsi que les buckets `gcs-<service>-data` et `gcs-<service>-backups`, aucun d'eux n'étant utilisé par Forgejo.

1. Ouvrez **Solutions → Solution Catalog → RAD modules** dans la navigation supérieure de la plateforme RAD, ouvrez **Forgejo (GKE)** depuis la liste **Platform Modules**, et choisissez **Configuration Form** sous *How would you like to configure this deployment?* (le formulaire s'ouvre sur **Conversational Assistant** si vous détenez des crédits achetés ou si vous êtes partenaire ou administrateur). Définissez `project_id`, conservez toutes les autres valeurs par défaut et cliquez sur **Deploy Module**. Examinez le coût estimé dans la boîte de dialogue **Deployment Confirmation** et cliquez sur **Submit** (si la boîte de dialogue ajoute une étape de confirmation, telle que la vérification d'un projet que vous apportez, complétez-la et cliquez sur **Confirm**). La page d'état du déploiement s'ouvre avec les journaux en temps réel.

2. La plateforme déploie d'abord Services_GCP si le projet ne l'a pas, puis compile l'image Forgejo avec Cloud Build (`application_version = "11.0.16"` ; `latest` correspondrait également à `11.0.16`), crée les secrets, l'espace de noms, les secrets Kubernetes synchronisés depuis Secret Manager et les buckets, exécute les jobs de base de données (le `db-create` du socle, le `db-init` de la configuration de Forgejo et le job d'extension) ainsi que le job de configuration NFS, et crée le Deployment et la Gateway. Forgejo crée et migre son propre schéma au premier démarrage, et le script de démarrage crée ensuite l'administrateur. Un premier déploiement prend environ **25 à 40 minutes**.

   > Sur un cluster flambant neuf, le premier apply peut se terminer avant que les ressources personnalisées Kubernetes (telles que la synchronisation Secret Manager) ne soient enregistrées. Le pipeline de création de la plateforme exécute automatiquement un deuxième apply compatible avec Kubernetes ; attendez-vous à deux phases d'apply dans les journaux.

3. Lorsque le déploiement indique un succès, réexécutez le bloc de noms dérivés de la section **Prerequisites** afin que `NS`, `SERVICE` et `PREFIX` soient renseignés, puis listez le contenu de l'espace de noms :

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Attendez-vous à trouver un Deployment `$SERVICE` avec un pod (`2/2` — Forgejo plus `cloud-sql-proxy`), un HPA avec un maximum de 3, des jobs de configuration terminés, un CronJob `$SERVICE-db-export` et une passerelle (Gateway) `${PREFIX}-gateway`.

4. Recherchez l'adresse publique et le secret de la base de données :

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "$URL  $DB_SECRET"
   ```

   La passerelle (Gateway) constitue le seul point d'entrée public : lorsqu'elle est active, le service Forgejo est créé en tant que `ClusterIP` même si `service_type` a pour valeur par défaut `LoadBalancer`. Il prend en charge uniquement le protocole HTTP, par conséquent effectuez vos opérations de clonage et de push via **HTTPS** ; le port SSH de Forgejo n'est pas exposé.

Paramètres du groupe 1 (affichés dans le formulaire, définis au moment du déploiement) :

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `project_id` | *(requis)* | **No** | L'ID du projet GCP dans lequel toutes les ressources du module sont déployées. Sélectionnez un projet existant sur la plateforme RAD ou saisissez l'ID d'un projet GCP externe. Pour votre propre projet sur RAD, exécutez le script de préparation que RAD vous affiche : il donne au compte de déploiement les rôles dont il a besoin, jamais Owner. (par ex. 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Identifiant du tenant utilisé pour nommer les ressources. Partagé par chaque module déployé sur le même tenant dans ce projet — réutilisez-le pour partager les ressources cloud de ce tenant, ou modifiez-le pour créer un espace de noms distinct. Doit comporter de 1 à 7 caractères alphanumériques minuscules, sans tirets (par ex. prod, dev, t1) — la limite supérieure est imposée par la limite de 30 caractères de l'ID de compte de service GCP. |
| `region` | `"us-central1"` | **No** | Région GCP pour le déploiement des ressources (par ex. 'us-central1'). Utilisée en repli lorsque la découverte réseau ne peut pas déterminer la région à partir des sous-réseaux VPC existants. |

## Tâche 2 — Accéder à la configuration de référence et la vérifier [Manuel] {#task-2--access--verify-the-baseline-manual}

1. **Health.** `/api/healthz` est le chemin des sondes de démarrage, de vivacité et de disponibilité (readiness), ainsi que de la vérification de santé de la passerelle (Gateway), qui nécessite un littéral `200` :

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/healthz"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"
   ```

   Le chemin de la passerelle ne faisait pas partie du test réutilisé (voir *What was tested*), il s'agit donc des valeurs attendues, et non de valeurs enregistrées.

   > Un certificat géré par Google et une passerelle flambant neufs peuvent prendre **5 à 15 minutes** après la fin du déploiement avant de répondre en HTTPS, et le certificat jusqu'une heure. En attendant, accédez au pod via un transfert de port (port-forward) : `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, puis
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/api/healthz`.

2. **Vérifiez la configuration de Forgejo.** Le point d'entrée exporte les paramètres de Forgejo dans son propre processus. Lisez-les donc dans ses journaux et à partir du fichier `app.ini` que l'image écrit à chaque démarrage :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "Forgejo DB wired|Forgejo public URL"
   kubectl exec -n "$NS" "$WL" -c "$APP" -- \
     grep -E "^(ROOT|ROOT_URL|DOMAIN|APP_DATA_PATH|INSTALL_LOCK|DISABLE_REGISTRATION) " /data/gitea/conf/app.ini
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /mnt/nfs /data
   ```

   Attendu : `Forgejo DB wired: host=127.0.0.1:5432 sslmode=disable name=<service> user=<service>` ;
   `Forgejo public URL wired: ROOT_URL=https://<a-b-c-d>.nip.io/ DOMAIN=<a-b-c-d>.nip.io` (le point d'entrée remplace la valeur par défaut `localhost` par `GKE_SERVICE_URL`) ; `ROOT =
   /mnt/nfs/git/repositories` et `APP_DATA_PATH = /mnt/nfs` ; `/mnt/nfs` un système de fichiers NFS et `/data` le propre disque du pod. *Les valeurs `ROOT` et `APP_DATA_PATH` ainsi que les deux systèmes de fichiers ont été observés lors de la référence (baseline) du 2026-09-10.*

3. **Connectez-vous.** Il n'y a pas de programme d'installation. Ouvrez `$URL` et connectez-vous en tant que `siteadmin` (l'identifiant `admin_username`) avec le mot de passe provenant du secret `secret-<tenant><hash>-forgejo-admin-password` :

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~forgejo.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Modifiez le mot de passe dans les paramètres utilisateur. L'inscription est désactivée, de sorte que des inconnus ne peuvent pas créer de compte ; vous ajoutez des utilisateurs sous **Site Administration → Accounts**. Pour permettre à tout le monde de s'inscrire, définissez `registration = "open"`.

   Un site créé par une ancienne version de module conserve l'inscription ouverte tant que vous ne définissez pas `registration = "closed"`. Vérifiez d'abord sa liste d'utilisateurs : la première personne inscrite est l'administrateur.

4. **Poussez un dépôt** pour prouver le parcours git de bout en bout. Créez un dépôt vide `lab` dans l'interface, puis :

   ```bash
   git clone "$URL/<your-user>/lab.git" && cd lab
   echo "# lab" > README.md && git add README.md && git commit -m init && git push origin HEAD
   cd .. && kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /mnt/nfs/git/repositories/<your-user>/
   # lab.git
   ```

   L'URL de clonage affichée par Forgejo sur la page du dépôt doit commencer par `$URL` — c'est `ROOT_URL` en action. Une URL de clonage `localhost` signifie que le point d'entrée n'a pas détecté d'URL de service.

5. **Découvrez ce que la référence (baseline) a provisionné :**

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~forgejo" --format="value(name)"
   ```

   Attendez-vous à `secret-<tenant><hash>-forgejo-secret-key`, `…-forgejo-internal-token` et `…-forgejo-admin-password`, ainsi qu'au mot de passe de la base de données. **Traitez les deux premiers comme permanents** : Forgejo chiffre les identifiants stockés (tels que les secrets d'authentification à deux facteurs) et signe les appels internes avec ceux-ci.

---

## Partie 2 — Labs de fonctionnalités {#part-2--feature-labs}

### Lab 2 — Identité de déploiement (Groupe 2) {#lab-2--deployment-identity-group-2}

> **Objectif :** Envoyer des alertes de surveillance à des personnes nommées et appliquer des libellés d'attribution des coûts à chaque ressource créée par le module.

**Vous allez :** ajouter `support_users` et voir apparaître les canaux de notification, les alertes par défaut et le tableau de bord GKE · ajouter `resource_labels` et confirmer qu'ils s'appliquent sur un espace de noms (namespace), un Deployment et un bucket **déjà existants**.
**Temps :** 15 min · **Coût :** aucun au-delà des objets d'alerte et de tableau de bord · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `support_users` | `[]` | Oui | Adresses e-mail des utilisateurs se voyant accorder un accès IAM au projet et ajoutés en tant que destinataires pour les alertes de surveillance et les notifications. (ex. ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Oui | Libellés fusionnés avec les libellés de chaque ressource (aux côtés des propres libellés `application`, `deployment`, `tenant`, `managed-by`, `module` du module). |

#### Étape 1 — Configurer {#step-1--configure}

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Étape 2 — Appliquer {#step-2--apply}

Cliquez sur **Update**. Attendez-vous à ce que les canaux de notification, deux règles d'alerte et un tableau de bord soient **créés**, et que les libellés soient **mis à jour sur place** sur l'espace de noms (namespace), le Deployment, les objets de compte de service (Service account) et les buckets. Rien n'est remplacé. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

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

Attendu : les deux libellés présents sur les trois ; un canal `$SERVICE-notification-0` avec votre adresse ; `$SERVICE-cpu-utilization-alert` et `$SERVICE-memory-utilization-alert` ; un tableau de bord `forgejo - GKE Dashboard (…)` (le titre est le `application_name` ; voir le Lab 3). Google envoie un e-mail de vérification aux nouvelles adresses de notification.

#### Pour aller plus loin {#explore-further}

- Ajoutez une deuxième adresse et confirmez qu'un deuxième canal `…-notification-1` apparaît.
- Ouvrez le tableau de bord dans **Monitoring → Dashboards** et générez du trafic (`for i in $(seq 50); do curl -s "$URL/api/healthz" >/dev/null; done`) pour voir bouger les panneaux de requêtes et de CPU.

#### Points de vigilance {#watch-out-for}

- Les clés et valeurs des libellés doivent être en minuscules (règles des libellés GCP). Un libellé invalide provoque l'échec de l'apply sur la première ressource GCP qui le rejette.
- `support_users` sert uniquement à l'envoi d'alertes. L'accès à l'application est contrôlé par IAP (Lab 20), et non par cette liste.

#### Rétablir {#revert}

```hcl
support_users   = []
resource_labels = {}
```

Le retour arrière (revert) supprime les canaux, les alertes et le tableau de bord (sauf si une autre fonction de surveillance — un test de disponibilité (uptime check) ou `alert_policies` — maintient la surveillance active).

---

### Lab 3 — Identité de l'application (Groupe 3) {#lab-3--application-identity-group-3}

> **Objectif :** Modifier ce que les opérateurs voient de l'application sans perturber aucun nom de ressource, et savoir quel champ d'identité ne doit jamais changer.

**Vous allez :** définir un nom d'affichage et une description et trouver où ils s'affichent · comprendre pourquoi `application_name` est fixe · voir ce que fait `application_version` sur un build personnalisé.
**Temps :** 10 min · **Coût :** aucun · **Prérequis / configuration externe :** le paramètre `support_users` du Lab 2 permet l'existence du tableau de bord, qui est l'endroit où le nom d'affichage apparaît.

#### Paramètres de ce groupe {#settings-in-this-group-1}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `application_name` | `"forgejo"` | **Non** | Nom de l'application utilisé dans la dénomination des ressources. Doit commencer par une lettre et ne contenir que des lettres minuscules, des chiffres et des tirets (1 à 20 caractères). (ex. "gkeapp") |
| `application_display_name` | `"Forgejo"` | Oui | Nom d'application lisible par l'homme à des fins d'affichage. (ex. "GKE Application") |
| `application_version` | `"11.0.16"` | Oui | Version de Forgejo à exécuter, sous forme de tag exact de son image. 'latest' désigne la version testée '11.0.16', afin qu'un site ne change pas de lui-même. Pour passer à une version plus récente, effectuez une sauvegarde, définissez le tag exact de cette version et lancez un apply. Un tag mouvant tel que '11' suit chaque nouvelle version sans test et n'est pas recommandé. |
| `description` | voir `variables.tf` | Oui | Brève description de l'objectif du déploiement Forgejo. Remplit le champ de description de la charge de travail GKE et la documentation de la plateforme. (ex. 'Forgejo - Open Source Headless CMS and Backend-as-a-Service') |

#### Étape 1 — Configurer {#step-1--configure-1}

```hcl
application_version = "<forgejo-tag>"     # an exact tag published for codeberg.org/forgejo/forgejo; was "11.0.16"
```

**Ce que font les paramètres du Groupe 3 dans ce module.** `application_version` est transmis au build de l'image en tant qu'argument `FORGEJO_VERSION` (`latest` correspond à `11.0.16`), il sélectionne donc la version de Forgejo.
`application_display_name` et `description` figurent tous deux sur le formulaire et ne modifient rien : la configuration de Forgejo définit le titre du tableau de bord sur `application_name` et ne comporte aucune description, et le module socle récupère les deux à cet endroit. Essayez-les si vous le souhaitez — le tableau de bord conserve son titre `forgejo - GKE Dashboard`.

#### Étape 2 — Appliquer {#step-2--apply-1}

**Update**. Cloud Build construit la nouvelle image (~3 à 5 minutes) et le pod est remplacé (Recreate, entraînant donc une brève interruption). Forgejo migre son schéma au démarrage. **Ne passez pas à une version plus ancienne** que celle en cours d'exécution : les migrations de Forgejo ne s'effectuent que vers l'avant.

#### Étape 3 — Vérifier {#step-3--verify-1}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/forgejo:<forgejo-tag>
curl -s "$URL/api/v1/version"; echo                                     # the running Forgejo version
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Pour aller plus loin {#explore-further-1}

- **Reconstruire sous le même tag :** les pods utilisent `imagePullPolicy: Always` pour les images personnalisées, de sorte qu'une image reconstruite sous un tag réutilisé est tout de même récupérée (pulled).

#### Points de vigilance {#watch-out-for-1}

- Une augmentation de version reconstruit l'image — cela teste Cloud Build autant que le module. Si le build échoue, la charge de travail conserve l'image précédente.
- La référence (baseline) utilise la stratégie **Recreate** (le stockage NFS est monté), de sorte qu'une mise à jour de version provoque une brève interruption pendant que l'ancien pod s'arrête avant que le nouveau ne démarre. Sauvegardez d'abord la base de données et le partage (Lab 17).

#### Rétablir {#revert-1}

```hcl
application_version = "11.0.16"     # only if 11.0.16 is not older than the release you moved to
```

### Lab 4 — Exécution et mise à l'échelle (Groupe 4) {#lab-4--runtime--scaling-group-4}

> **Objectif :** contrôler le nombre de répliques de réplicas en cours d'exécution et leur taille, choisir entre l'autoscaling horizontal (HPA) et vertical (VPA), et comprendre quels paramètres de runtime ne sont appliqués qu'à la création de la charge de travail.

**Vous allez :** consulter le plancher et le plafond du HPA · augmenter le délai d'expiration de l'équilibreur de charge · redimensionner le conteneur de l'application et voir le pod remplacé par la nouvelle taille · constater que le plan refuse un VPA avec un minimum supérieur à 1.
**Temps :** 30 min · **Coût :** chaque pod supplémentaire est facturé pour ses demandes de CPU et de mémoire (Autopilot facture les requêtes) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-2}

| Variable | Valeur par défaut | Modifiable sans interruption | Ce qu'elle fait |
|---|---|---|---|
| `deploy_application` | `true` | **Non** | Définit sur true pour déployer l'infrastructure de l'application. Si défini sur false, seules les ressources partagées (secrets, stockage, IAM) sont créées sans déployer la charge de travail GKE proprement dite. |
| `enable_vertical_pod_autoscaling` | `false` | **Non** | Active l'autoscaling vertical des pods (VPA). Lorsqu'il est activé, le HPA basé sur le CPU et la mémoire est désactivé pour éviter les conflits. Le VPA optimise automatiquement les requêtes de ressources (par ex., false). |
| `container_image_source` | `"custom"` | **Non** | Source de l'image conteneur : 'custom' (par défaut — construit le wrapper Forgejo léger qui ajoute un point d'entrée de plateforme composant la connexion à la base de données au runtime) ou 'prebuilt' (image officielle forgejo/forgejo directement). Transmis au socle. (par ex., 'prebuilt' ou 'custom') |
| `min_instance_count` | `0` | Oui | Nombre minimal de réplicas de pods (0 à 1 000). Définissez sur 0 pour passer à zéro en cas d'inactivité (économique). |
| `max_instance_count` | `3` | Oui | HPA `maxReplicas` ; constitue également le plafond de coût. Doit être supérieur ou égal au minimum (vérification au moment du plan). |
| `container_image` | `""` | Oui | Image conteneur pré-construite (par ex., 'nginx:latest', 'us-docker.pkg.dev/cloudrun/container/hello'). Requise lorsque container_image_source='prebuilt' sauf si l'on utilise un application_module. Non référencée — définir cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_port` | `3000` | Oui | Port sur lequel le conteneur écoute ; le Service le cible. Doit correspondre à l'application : Forgejo écoute sur le port 3000, et `GITEA__server__HTTP_PORT` ainsi que les sondes suivent cette valeur. |
| `timeout_seconds` | `300` | Oui | Délai d'expiration de la requête en secondes (0 à 3 600). Temps maximal qu'une requête peut prendre (par ex., 300). |
| `container_protocol` | `"http1"` | Oui | Version du protocole HTTP utilisée par le backend du Service Kubernetes. Utilisez 'http1' pour le protocole HTTP/1.1 standard (par défaut pour la plupart des applications), ou 'h2c' pour HTTP/2 en clair (requis pour les services gRPC). |
| `enable_image_mirroring` | `true` | Oui | Active la mise en miroir des images de conteneurs vers Artifact Registry. Lorsqu'elle est activée, l'image est récupérée depuis la source et poussée vers l'Artifact Registry du projet. Requise pour certaines applications afin de garantir la stabilité et la disponibilité (par ex., true). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le module décide si l'image est copiée. |
| `enable_cloudsql_volume` | `true` | Oui | Active le sidecar Cloud SQL Auth Proxy pour les connexions à la base de données. Lorsqu'il est activé, Cloud SQL Auth Proxy s'exécute en tant que conteneur sidecar, permettant les connexions via localhost (par ex., true). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Oui | Chemin de montage pour le socket Unix Cloud SQL (par ex., '/cloudsql'). Utilisé uniquement lorsque enable_cloudsql_volume est à true. |
| `service_annotations` | `{}` | Oui | Annotations personnalisées appliquées à la ressource Service Kubernetes. À utiliser pour une configuration avancée de GKE ou de l'équilibreur de charge qui n'est pas exposée en tant qu'attribut Terraform de premier niveau (par ex., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }). |
| `service_labels` | `{}` | Oui | Étiquettes personnalisées appliquées spécifiquement à la ressource Service Kubernetes. Celles-ci s'ajoutent à resource_labels et peuvent être utilisées pour l'attribution des coûts au niveau du service ou pour le regroupement opérationnel (par ex., &#123; category = "production", tier = "frontend" }). |
| `cpu_limit` | `"2000m"` | Oui | Limite de CPU allouée à chaque instance de conteneur Forgejo. Spécifiée en millicores (par ex., '1000m' = 1 vCPU) ou en nombres entiers (par ex., '2'). Les opérations de l'API Forgejo et la transformation des actifs bénéficient d'au moins 1 vCPU (par ex., '1000m', '2000m'). |
| `memory_limit` | `"2Gi"` | Oui | Limite de mémoire allouée à chaque instance de conteneur Forgejo. Spécifiée en Mio ou Gio (par ex., '512Mi', '2Gi'). Forgejo nécessite au moins 512 Mio ; 2 Gio ou plus sont recommandés pour les déploiements comportant des fichiers d'actifs ou de nombreux utilisateurs d'API simultanés (par ex., '1Gi', '2Gi'). |

#### Étape 1 — Configurer {#step-1--configure-2}

```hcl
min_instance_count = 1          # HPA floor (see Watch out for before raising it)
max_instance_count = 3          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "1000m"    # the pod is replaced with the new size (see Verify)
memory_limit       = "1Gi"
```

#### Étape 2 — Appliquer {#step-2--apply-2}

**Mise à jour**. Le HPA est mis à jour sur place et le pod est remplacé par la nouvelle taille (Recreate, prévoyez donc une brève interruption). ~5 minutes.

**Quels champs de dimensionnement sont en direct ici.** `cpu_limit` et `memory_limit` (Groupe 4) atteignent le paramètre `container_resources` de la configuration Forgejo, que le socle utilise ; la propre variable `container_resources` du socle correspond ici au groupe 0 et n'est pas transmise.

#### Étape 3 — Vérifier {#step-3--verify-2}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 3  REPLICAS 1
kubectl get pods -n "$NS" -l app="$APP"                               # one pod, 2/2 Running

# The size the running pod has
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Attendu : le HPA affiche `1/3` et les colonnes de ressources indiquent les nouvelles limites, avec `1` de CPU et `1Gi` (Autopilot peut arrondir une taille à une valeur qu'il autorise). *L'enregistrement `App_GKE` couvre le HPA ; les nouvelles tailles sont lues à partir du code du socle (`App_GKE/container_sizes.tf`).*

#### Pour aller plus loin {#explore-further-2}

- **Prouver la protection du plan :** définissez `enable_vertical_pod_autoscaling = true` alors que `min_instance_count = 2`. La mise à jour échoue au moment du plan avec le message *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Essayez ensuite `min_instance_count = 1` avec le VPA activé : cela s'applique, `kubectl get vpa -n "$NS"` affiche `$SERVICE-vpa`, et `kubectl get hpa -n "$NS"` indique **No resources found**.
- **Image pré-construite :** `container_image_source = "prebuilt"` avec un paramètre `container_image` vide fait échouer le plan — essayez pour voir le message. Une véritable image pré-construite doit écouter sur `container_port` et répondre au chemin de la sonde, sinon le déploiement n'atteint jamais l'état Ready.

#### Points de vigilance {#watch-out-for-2}

- `service_annotations` et `service_labels` ne s'appliquent qu'à la **création** sur un déploiement en cours d'exécution : apply vert, pas de diff, aucun changement.
- Sur Autopilot, vous payez pour les **requêtes**. Ne pas définir de requêtes les rend égales aux limites.
- `max_instance_count` multiplié par les connexions de base de données par pod doit rester inférieur à la limite `max_connections` de Cloud SQL.
- **Réfléchissez bien avant d'exécuter deux pods Forgejo.** Tous deux partageraient les référentiels et le répertoire de file d'attente LevelDB de Forgejo sur le partage NFS (le module ne définit aucun emplacement de file d'attente, les files d'attente résident donc sous `APP_DATA_PATH`, et le test du 10-09-2026 a observé `queues` sur le partage). LevelDB prend un verrou exclusif pour toute la durée de vie du processus, de sorte qu'un second pod est susceptible d'échouer ou de se battre pour y accéder. Déplacer la file d'attente vers Redis (Lab 15) est la solution habituelle pour les serveurs de la famille Gitea multi-instances ; cela n'a pas été testé ici.
- `container_port` doit rester à 3000 : `GITEA__server__HTTP_PORT` et les sondes suivent cette valeur.

#### Rétablir {#revert-2}

```hcl
min_instance_count = 0
max_instance_count = 3
timeout_seconds    = 300
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

Le pod est remplacé une fois de plus, avec sa taille d'origine.

---

### Lab 5 — Variables d'environnement et secrets (Groupe 5) {#lab-5--environment-variables--secrets-group-5}

> **Objectif :** transmettre de manière sécurisée la configuration et les secrets au pod — les valeurs en clair sous forme de variables d'environnement, les secrets de Secret Manager via la synchronisation GKE Secret Manager et les valeurs en clair ayant l'apparence d'identifiants automatiquement retirées de la spécification du pod.

**Vous allez :** créer un secret Secret Manager et l'injecter en tant que variable d'environnement · ajouter des variables d'environnement en clair · observer une valeur nommée comme un jeton devenir un `secretKeyRef` · lire le planning de rotation.
**Durée :** 20 min · **Coût :** négligeable (un secret) · **Prérequis / configuration externe :** aucun — vous créez le secret à l'étape 1.

#### Paramètres de ce groupe {#settings-in-this-group-3}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `environment_variables` | `{}` | Oui | Variables d'environnement statiques pour l'application sous forme de paires clé-valeur (par ex. &#123;APP_ENV='production', LOG_LEVEL='info'}). |
| `secret_environment_variables` | `{}` | Oui | Variables d'environnement provenant de Secret Manager. Associez le nom de la variable d'environnement au nom du secret Secret Manager (par ex. &#123;API_KEY='my-api-key-secret'}). |
| `protect_sensitive_environment_variables` | `true` | Oui | Déplace toute entrée `environment_variables` dont le nom se termine par `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… dans le Secret Kubernetes `<PREFIX>-explicit-secrets`, injecté sous le même nom. |
| `secret_rotation_period` | `"2592000s"` | Oui | Planning de rotation des secrets. Configure les notifications Pub/Sub (par ex. '2592000s' pour 30 jours, '7776000s' pour 90 jours). |
| `secret_propagation_delay` | `30` | Oui | Nombre de secondes à attendre après la création ou la mise à jour d'un secret avant l'exécution des étapes dépendantes. |

#### Étape 1 — Configurer {#step-1--configure-3}

Créez d'abord le secret (une référence à un secret manquant fait échouer le déploiement). Épinglez la réplica à votre région — les projets gérés par RAD refusent les secrets répliqués globalement :

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Puis dans **Update** :

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/healthz"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Étape 2 — Appliquer {#step-2--apply-3}

**Update**. Le secret est ajouté au SecretSync, les Secrets Kubernetes sont mis à jour et le pod fait l'objet d'un retour arrière (roll). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-3}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/healthz / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/healthz
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Un pod qui est `2/2 Running` constitue en soi une preuve ici : un élément `secretKeyRef` irrésoluble empêche un pod de démarrer.

#### Pour aller plus loin {#explore-further-3}

- Ajoutez une nouvelle version au secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). La synchronisation Secret Manager → Kubernetes effectue une rotation environ toutes les **120 s**, de sorte qu'en 1 à 2 minutes environ, `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` affiche `v2`. Le processus **en cours d'exécution** conserve l'ancienne valeur — les variables d'environnement sont lues au démarrage — jusqu'à ce que vous le redémarriez : `kubectl rollout restart "$WL" -n "$NS"`.
- Essayez un nom comportant un double souligné (`LAB__KEY`) et observez le rejet de la synchronisation.
- Forgejo ignore les noms `LAB_*`. Les variables `environment_variables` en clair permettent de modifier les paramètres propres à Forgejo : tout paramètre `GITEA__<section>__<KEY>` que vous définissez est fusionné après celui du module, il l'emporte donc (par exemple `GITEA__service__REQUIRE_SIGNIN_VIEW = "true"`). La limite du double souligné s'applique uniquement à `secret_environment_variables`, de sorte qu'un paramètre Forgejo contenant un secret ne peut pas être transmis via cette table sous son nom `GITEA__`.

#### Points de vigilance {#watch-out-for-3}

- Le secret référencé doit exiger d'exister avant la mise à jour ; sinon, le plan ou le démarrage du pod échoue.
- `secret_rotation_period` ne fait l'objet d'aucune rotation — il programme uniquement des notifications.
- Les valeurs ayant fait l'objet d'une rotation atteignent le Secret Kubernetes en 2 minutes environ, mais n'atteignent le **pod** qu'au redémarrage.

#### Rétablir {#revert-3}

```hcl
environment_variables        = {}       # keep any GITEA__ settings you want to retain, e.g. REQUIRE_SIGNIN_VIEW
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Supprimez ensuite le secret du lab : `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — Configuration du backend GKE (Groupe 6) {#lab-6--gke-backend-config-group-6}

> **Objectif :** déterminer la manière dont la charge de travail est exposée au sein du cluster et dont elle se déploie, et isoler l'espace de noms à l'aide d'une NetworkPolicy sans couper le trafic réel.

**Vous allez :** voir ce que font `public_domain` et `public_url` · modifier l'affinité de session · définir le délai de grâce et le délai d'expiration du déploiement · activer la segmentation réseau et prouver que Forgejo continue de desservir ses clients et d'atteindre sa base de données.
**Durée :** 30 min · **Coût :** aucun · **Prérequis / configuration externe :** le service mesh requiert Cloud Service Mesh sur le cluster et n'est pas disponible dans les projets gérés par RAD ; les CIDRs `prereq_*` s'appliquent uniquement à un cluster intégré (et non au chemin du socle de ce lab).

#### Paramètres de ce groupe {#settings-in-this-group-4}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `configure_service_mesh` | `false` | **Non** | Active l'injection du service mesh Istio pour l'espace de noms de l'application. Lorsque cette option est définie sur true, le module ajoute le libellé 'istio-injection: enabled' à l'espace de noms, ce qui amène Istio à injecter un sidecar Envoy dans chaque pod. Requiert l'installation de Cloud Service Mesh ou d'Anthos Service Mesh sur le cluster. |
| `service_type` | `"LoadBalancer"` | **Non** | Type de service Kubernetes : 'ClusterIP' (interne uniquement), 'LoadBalancer' (accès externe) ou 'NodePort'. 'ClusterIP' seul ne rend pas le site interne : définissez également enable_custom_domain sur false et laissez enable_cdn et enable_cloud_armor désactivés (par ex. 'ClusterIP' ou 'LoadBalancer'). |
| `workload_type` | `"Deployment"` | **Non** | Type de charge de travail Kubernetes : 'Deployment' (sans état) ou 'StatefulSet' (avec état) (par ex. 'Deployment' ou 'StatefulSet'). |
| `termination_grace_period_seconds` | `30` | Oui | Délai de grâce SIGTERM → SIGKILL (0–3600). |
| `enable_network_segmentation` | `false` | **Non** | Active les règles NetworkPolicy Kubernetes pour la micro-segmentation, en restreignant le trafic de pod à pod au sein du même espace de noms (par ex. false). |
| `gke_cluster_name` | `""` | **Non** | Cluster cible ; vide = découvrir le cluster Services_GCP. |
| `namespace_name` | `""` | **Non** | Espace de noms explicite ; vide = `SERVICE`. Un site installé conserve son espace de noms : une mise à jour qui le modifie est refusée, car elle supprimerait le site ainsi que ses disques. Pour le déplacer, effectuez un nouveau déploiement et restaurez-y une sauvegarde. |
| `session_affinity` | `"ClientIP"` | Oui | `ClientIP` (avec affinité par IP client) ou `None`. |
| `deployment_timeout` | `1800` | Oui | Durée pendant laquelle l'apply attend la fin du déploiement. |
| `public_domain` | `"localhost"` | Oui | Domaine public sur lequel Forgejo est desservi. Définit GITEA__server__DOMAIN et est utilisé pour construire les URL de clonage de dépôts et les liens. Définissez-le sur votre domaine personnalisé en production ; par défaut 'localhost' (par ex. 'git.example.com'). |
| `public_url` | `""` | Oui | URL racine publique complète de l'instance Forgejo. Définit GITEA__server__ROOT_URL. Laissez vide pour dériver automatiquement 'http://&lt;public_domain>/' (par ex. 'https://git.example.com/'). |
| `deployment_strategy` | `null` | **Non** | Stratégie de mise à jour du Deployment Kubernetes : 'RollingUpdate' (sans interruption, deux Pods se chevauchent brièvement) ou 'Recreate' (arrêt complet de l'ancien Pod avant le démarrage du nouveau). Laissez la valeur à null pour l'inférer : Recreate pour les applications adossées à NFS, RollingUpdate dans le cas contraire. Non référencé — la définition de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |

#### Étape 1 — Configurer {#step-1--configure-4}

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

`extra_service_ports` constitue le groupe 0 de ce module et n'est pas transmis.

**`public_domain` et `public_url` (ce groupe est spécifique au module).** Ils deviennent les variables
`DOMAIN` et `ROOT_URL` de Forgejo — l'adresse que Forgejo affiche dans chaque commande de clonage et à partir de laquelle il construit les liens, webhooks et callbacks OAuth. S'ils sont laissés aux valeurs par défaut (`localhost` et vide), le point d'entrée les remplace par l'adresse indiquée dans `GKE_SERVICE_URL`, ce qui correspond au comportement attendu. Ne les définissez que pour un domaine personnalisé, et dans ce cas, définissez **les deux** : avec le seul paramètre `public_domain`, `ROOT_URL` devient `http://<domain>/` — du trafic HTTP en clair derrière une passerelle HTTPS. La modification de l'un ou l'autre redémarre le pod (le lab 19 traite du domaine proprement dit).

#### Étape 2 — Appliquer {#step-2--apply-4}

**Update**. Le Service est mis à jour sur place, une NetworkPolicy est créée et la modification du modèle de pod déclenche un rollout (Recreate : une brève interruption). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-4}

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: the Gateway path, the database and the NFS share still work
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthz"              # 200
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/repos/search"      # 200 — a query that reads PostgreSQL
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /mnt/nfs/git/repositories     # your repositories
```

La NetworkPolicy autorise explicitement l'équilibreur de charge et les plages de tests de santé (health-checks), le trafic client sur le port du conteneur (un équilibreur de charge L4 préserve l'IP client), le DNS, le trafic HTTPS vers les API Google, ainsi que le trafic sortant (egress) vers l'IP privée Cloud SQL réelle et vers l'hôte Redis.

#### Pour aller plus loin {#explore-further-4}

- `deployment_strategy` est transmis et prend effet, bien que sa description indique "Non référencé". Laissez-le à `null` (valeur inférée `Recreate`) : `RollingUpdate` exécute brièvement deux pods Forgejo sur les mêmes dépôts et files d'attente LevelDB sur le partage, ce que `Recreate` évite précisément.
- `service_type` ne modifie rien de visible lorsque la passerelle est activée — le Service est déjà `ClusterIP` derrière elle.
- `namespace_name = "lab-shared"` (lors d'un déploiement neuf) place l'application dans un espace de noms que vous nommez ; `NS` et `SERVICE` diffèrent alors.

#### Points de vigilance {#watch-out-for-4}

- N'activez la segmentation qu'après avoir cartographié le trafic réel de l'application. Le module couvre la base de données, Redis, le DNS, les API Google et l'équilibreur de charge (LB) ; tout le reste (une API tierce sur un port autre que le port 443, un autre espace de noms) est bloqué.
- `configure_service_mesh = true` dans un projet géré par RAD échoue lors de l'apply avec l'erreur `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Rétablir {#revert-4}

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

---

### Lab 7 — StatefulSet / PVC (Groupe 7) {#lab-7--statefulset--pvc-group-7}

> **Objectif :** Donner à chaque réplica son propre disque de bloc persistant en basculant la charge de travail sur un StatefulSet, et prouver que les données survivent au remplacement d'un pod.

**Vous allez :** convertir le Deployment en StatefulSet avec un PVC HDD de 10 GiB · ajouter un Service sans tête (headless) · écrire un fichier marqueur, supprimer le pod, puis relire le marqueur depuis le réplica de remplacement.
**Temps :** 35 min · **Coût :** un disque persistant standard de 10 GiB par réplica (conservé jusqu'à sa suppression) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-5}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `false` | **Non** | Activer le Persistent Volume Claim pour le StatefulSet. Utilisé uniquement lorsque workload_type est 'StatefulSet'. (par ex., false) |
| `stateful_pvc_size` | `"10Gi"` | Oui | Taille du PVC, par ex. `"10Gi"` — requis lorsqu'il est activé (vérification lors du plan). |
| `stateful_pvc_mount_path` | `"/data"` | **Non** | Emplacement du montage du PVC — requis lorsqu'il est activé ; doit être différent de `nfs_mount_path` et de tout montage GCS (vérification lors du plan). |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **Non** | StorageClass Kubernetes utilisée pour provisionner les PVC du StatefulSet. Détermine le type de disque et le mode d'accès. Laissez à null pour utiliser la StorageClass par défaut du cluster. Pour GKE Autopilot, 'standard-rwo' (Balanced PD, ReadWriteOnce) est la valeur par défaut. (par ex., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `true` | **Non** | Créer un service sans tête (headless) pour le StatefulSet afin de permettre des identités réseau stables. (par ex., true) |
| `stateful_pod_management_policy` | `"OrderedReady"` | Oui | `OrderedReady` ou `Parallel`. |
| `stateful_update_strategy` | `"RollingUpdate"` | Oui | `RollingUpdate` ou `OnDelete`. |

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
```

Ce module ne propose pas `stateful_fs_group` ; l'image du wrapper s'exécute en tant que root, le PVC est donc accessible en écriture sans intervention.

#### Étape 2 — Appliquer {#step-2--apply-5}

Le formulaire avertit : `workload_type` et `stateful_pvc_enabled` ne sont pas update-safe. Le Deployment `$SERVICE` est **détruit** et un StatefulSet `$SERVICE` est créé, attendez-vous donc à une courte interruption. Environ 10 minutes. Ensuite :

```bash
export WL="sts/$SERVICE"
```

#### Étape 3 — Vérifier {#step-3--verify-5}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/healthz"   # still serving: 200
```

#### Pour aller plus loin {#explore-further-5}

- Essayez `stateful_pvc_mount_path = "/mnt/nfs"` (le chemin NFS) : le plan échoue — *"A container cannot mount two volumes at one path."*
- Définissez `stateful_pvc_enabled = true` avec `workload_type = "Deployment"` : le plan échoue de même que les compagnons de taille/chemin s'ils sont absents.
- **Forgejo n'a pas besoin de ce disque.** Ses dépôts et données se trouvent sur le partage NFS à `/mnt/nfs`, qui reste monté en parallèle ; ne pointez pas non plus `stateful_pvc_mount_path` vers `/data` — c'est là que l'image régénère `app.ini` à chaque démarrage, un disque placé ici ne persisterait donc rien d'utile.
- Le stockage par pod n'est pas du stockage partagé : un second réplica obtient son propre PVC, mais partagerait tout de même les dépôts et les files d'attente LevelDB sur NFS (Lab 4).

#### Points de vigilance {#watch-out-for-5}

- Modifier `stateful_pvc_storage_class` ultérieurement n'affecte que les nouveaux PVC ; les disques existants conservent leur classe sans différence dans le plan (diff).
- La classe par défaut `standard-rwo` utilise des SSD et le quota régional `SSD_TOTAL_GB` est faible sur les projets de lab ; passer l'échelle à zéro **conserve** les PVC.
- Une mise à jour de StatefulSet échoue parfois avec l'erreur *"Missing Resource Identity After Update"* (un bug du provider). Le changement a généralement bien pris effet : relancez **Update** à l'identique ; l'opération se termine.

#### Rétablir {#revert-5}

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

Le StatefulSet est remplacé par un Deployment (`export WL="deploy/$SERVICE"`). **Les PVC ne sont pas supprimés avec le StatefulSet** — supprimez-les pour cesser d'être facturé : `kubectl delete pvc -n "$NS" -l app="$APP"` (ou `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Fiabilité (Groupe 9) {#lab-9--reliability-group-9}

> **Objectif :** Permettre à l'application de continuer à servir du trafic lors de perturbations volontaires telles que les mises à niveau de nœuds Autopilot, et répartir les réplicas sur plusieurs domaines de défaillance.

**Vous allez :** exécuter deux réplicas avec un PDB autorisant exactement une seule éviction · ajouter des contraintes de répartition de topologie (topology spread constraints) et les observer sur la spécification du pod · identifier quelles valeurs de PDB bloquent indéfiniment les drainages.
**Temps :** 20 min · **Coût :** un deuxième pod · **Prérequis / configuration externe :** un déploiement que vous pouvez vous permettre de perturber. Deux pods Forgejo partagent les dépôts et les files d'attente LevelDB sur le partage NFS, ce que Forgejo ne prend pas en charge sans déplacer les files d'attente hors de LevelDB (Lab 4, *Watch out for*). Lisez ce lab, ou exécutez-le sur un déploiement jetable et vérifiez les journaux du second pod à la recherche d'erreurs de file d'attente.

#### Paramètres de ce groupe {#settings-in-this-group-6}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Oui | Crée le PDB `<PREFIX>-pdb`. Ignoré automatiquement lorsque `max_instance_count` vaut 1. |
| `pdb_min_available` | `"1"` | Oui | Nombre ou pourcentage qui doit rester opérationnel. Un nombre doit être strictement inférieur à `max_instance_count` (vérification lors du plan). |
| `enable_topology_spread` | `false` | Oui | Ajoute `topologySpreadConstraints` de zone et de nœud à la spécification du pod. |
| `topology_spread_strict` | `false` | Oui | `true` = `DoNotSchedule` (les pods peuvent rester Pending) ; `false` = `ScheduleAnyway`. |

#### Étape 1 — Configurer {#step-1--configure-6}

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 3
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Étape 2 — Appliquer {#step-2--apply-6}

**Update**. Le PDB est mis à jour, le modèle de pod intègre les contraintes de répartition (via un rollout), et le HPA passe l'échelle à 2. Environ 5 à 10 minutes. Sur un StatefulSet (si vous avez conservé le Lab 7), vous pourriez rencontrer l'erreur du provider "Missing Resource Identity" — relancez **Update**.

#### Étape 3 — Vérifier {#step-3--verify-6}

*Vérifié sur `App_GKE`*, qui appelle le même code du module socle (Foundation) ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Pour aller plus loin {#explore-further-6}

- Définissez `pdb_min_available = "50%"` avec `min_instance_count = 1` : `ALLOWED DISRUPTIONS` est `0` — 50 % d'un réplica arrondi à l'entier supérieur donne un, de sorte qu'un pod unique ne peut jamais être évincé volontairement.
- Définissez `pdb_min_available = "5"` avec `max_instance_count = 5` : le plan échoue — un PDB exigeant tous les réplicas bloquerait définitivement les drainages de nœuds.
- `topology_spread_strict = true` avec deux réplicas parvient généralement à se planifier sur Autopilot ; avec plus de réplicas que de zones, surveillez les événements `FailedScheduling`.

#### Points de vigilance {#watch-out-for-6}

- Un PDB dont le minimum est égal au nombre de réplicas bloque tout drainage et toute mise à niveau GKE. Conservez une marge.
- `pdb_min_available = "1"` sur un réplica unique autorise zéro perturbation ; c'est pourquoi le module ignore le PDB lorsque `max_instance_count` vaut 1.

#### Rétablir {#revert-6}

```hcl
min_instance_count     = 0
max_instance_count     = 3
pdb_min_available      = "1"
enable_topology_spread = false
```

### Lab 10 — Observabilité (Groupe 10) {#lab-10--observability-group-10}

> **Objectif :** ajuster les sondes qui déterminent le démarrage, la vivacité et la disponibilité d'un pod, et ajouter une surveillance synthétique et basée sur des métriques.

**Vous allez :** définir les minutages des sondes et les observer sur le pod en direct · créer un test de disponibilité (uptime check) sur l'hôte `nip.io` par défaut · ajouter une politique d'alerte personnalisée.
**Temps :** 25 min · **Coût :** faible (exécutions de tests de disponibilité) · **Prérequis / configuration externe :** le composant `support_users` du Lab 2 si vous souhaitez que les alertes notifient quelqu'un.

#### Paramètres de ce groupe {#settings-in-this-group-7}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `health_check_config` | voir `variables.tf` | Oui | Sondes de vivacité et de disponibilité (mêmes champs ; valeurs par défaut 15/5/30/3). Lorsque la passerelle (Gateway) est active (Labs 19 à 21), elle pilote également la règle `HealthCheckPolicy` de l'équilibreur de charge. Lorsque App_GKE est déployé directement, il s'agit de la variable active. |
| `startup_probe_config` | voir `variables.tf` | Oui | Sonde de démarrage : `type` (`HTTP`/`TCP`), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (3). |
| `uptime_check_config` | voir `variables.tf` | **Non** | Configuration du test de disponibilité. Surveille la disponibilité du service et envoie des alertes en cas d'échec. Exemple : &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Oui | Alertes personnalisées : `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (par défaut `ALIGN_MEAN` ; utilisez `ALIGN_RATE` pour les compteurs). |
| `startup_probe` | voir `variables.tf` | Oui | Configuration de la sonde de démarrage Kubernetes, qui détermine quand le conteneur Forgejo est prêt à recevoir du trafic après son démarrage. Kubernetes n'acheminera pas de requêtes vers le pod tant que cette sonde n'aura pas réussi. L'endpoint '/api/healthz' renvoie 200 lorsque Forgejo a terminé ses migrations de base de données et accepte les requêtes de l'API. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/healthz", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }. |
| `liveness_probe` | voir `variables.tf` | Oui | Configuration de la sonde de vivacité Kubernetes, qui vérifie périodiquement si le conteneur Forgejo en cours d'exécution est sain. Si la sonde échoue failure_threshold fois consécutives, Kubernetes redémarre le conteneur. L'endpoint '/api/healthz' confirme que Forgejo et sa connexion à la base de données sont opérationnels. Exemple : &#123; enabled = true, type = "HTTP", path = "/api/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Quels paramètres de sonde sont actifs ici.** Le wrapper transmet `startup_probe` et `liveness_probe` à la configuration de Forgejo, et le socle construit la sonde de démarrage du pod à partir de la première, ainsi que sa sonde de vivacité, sa sonde de disponibilité (readiness) et le composant HealthCheckPolicy de la passerelle à partir de la seconde. Les deux utilisent par défaut le protocole HTTP `/api/healthz` sur le port 3000, l'endpoint de santé non authentifié de Forgejo. `health_check_config` et `startup_probe_config` suivent également ce format et sont transmis, mais le socle ne les lit pas pour ce module ; les modifier ne change rien.

#### Étape 1 — Configurer {#step-1--configure-7}

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/healthz"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 10
  failure_threshold     = 30      # ~5 min: first start runs Forgejo's schema migrations
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/healthz"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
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

#### Étape 2 — Appliquer {#step-2--apply-7}

**Mise à jour**. Le modèle de pod change (un rollout), un test de disponibilité et une politique d'alerte sont créés. ~5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-7}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 10, failureThreshold 30

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

Après quelques minutes, **Monitoring → Uptime checks** indique que le test réussit depuis plusieurs régions.

#### Pour aller plus loin {#explore-further-7}

- Modifiez `uptime_check_config.path` en `/api/healthz` et comparez : le chemin d'une sonde prouve moins de choses que la page chargée par les utilisateurs.
- Provoquez volontairement une panne de la sonde de vivacité (`path = "/nope"`) : l'application renvoie 404, le kubelet redémarre le conteneur toutes les `failure_threshold × period_seconds`, et `kubectl get pods` montre que les redémarrages augmentent. Rétablissez la situation rapidement.

#### Points de vigilance {#watch-out-for-7}

- Un test de disponibilité n'est créé que lorsque l'endpoint dispose d'un hôte public stable : un service LoadBalancer avec `reserve_static_ip = true` (testé en tant que `<ip>.nip.io` via HTTP), un domaine personnalisé ou la passerelle avec `enable_custom_domain = true`. Sur une IP éphémère ou un service ClusterIP, le test est ignoré silencieusement.
- Les clés non déclarées sur l'objet (par exemple `period` au lieu de `check_interval`) sont ignorées sans erreur et la valeur par défaut est utilisée. Vérifiez l'orthographe.
- Un chemin de sonde qui renvoie 3xx ou 204 satisfait le kubelet mais fait échouer la vérification de santé de la passerelle (qui exige un 200 littéral) dès que vous atteignez le Lab 19.

#### Rétablir {#revert-7}

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/api/healthz", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 10 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/api/healthz", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/" }
alert_policies       = []
```

---

---

### Lab 11 — Automatisation des charges de travail (Groupe 11) {#lab-11--workload-automation-group-11}

> **Objectif :** exécuter des jobs d'initialisation ponctuels dans un ordre contrôlé, un CronJob planifié et un service connexe que l'application atteint via une URL injectée.

**Vous allez :** ajouter une chaîne ordonnée de jobs init aux côtés du composant intégré `db-init` · ajouter un CronJob et l'exécuter à la demande · ajouter un service connexe `nginx` et l'appeler depuis l'intérieur du conteneur de l'application.
**Temps :** 30 min · **Coût :** un petit pod supplémentaire · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-8}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `initialization_jobs` | `[]` | Oui | Jobs d'initialisation (init jobs). Jobs Kubernetes à exécuter avant l'application. Exemple : [&#123; name = "db-setup", description = "", image = null, command = ["sh", "init.sh"], args = [], env_vars = &#123;}, secret_env_vars = &#123;}, cpu_limit = "1000m", memory_limit = "512Mi", timeout_seconds = 600, max_retries = 1, task_count = 1, execution_mode = "TASK", mount_nfs = false, mount_gcs_volumes = [], depends_on_jobs = [], execute_on_apply = false, script_path = null }]. IMPORTANT sur GKE : depends_on_jobs ordonne la CRÉATION des jobs, et non leur ACHÈVEMENT. execute_on_apply contrôle également si Terraform ATTEND la fin du job (wait_for_completion), et sa valeur par défaut est ici false. Par conséquent, un job dépendant est créé dès que l'objet Job de son prédécesseur existe, plutôt qu'après la réussite de ce dernier – les deux pods s'exécutent alors en même temps. Mesuré : un job de base effectuant une pause de 45 s et son dépendant affichaient tous deux active=1 à la même seconde. Définissez execute_on_apply = true sur le PRÉDÉCESSEUR lorsque le dépendant a réellement besoin qu'il soit terminé, ou dotez le dépendant d'une boucle de nouvelle tentative bornée. Sur Cloud Run, cela ne s'applique pas – les init jobs y s'achèvent avant que le service ne soit créé. |
| `cron_jobs` | `[]` | Oui | Les jobs planifiés (cron) s'exécutent dans le cluster selon une programmation récurrente. |
| `additional_services` | `[]` | **Non** | Services compagnons supplémentaires déployés aux côtés de l'application. La suppression d'une entrée dotée d'un persistent_volume entraîne la suppression de ce disque et de ses données. |

#### Étape 1 — Configurer {#step-1--configure-8}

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

#### Étape 2 — Appliquer {#step-2--apply-8}

**Mise à jour**. De nouveaux jobs, un CronJob, un déploiement et un service pour `nginx`, ainsi qu'un rollout de l'application (qui intègre `NGINX_URL`). L'apply attend environ 45 s pour `lab-base`. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-8}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE-nginx:80"        # 200
```

#### Pour aller plus loin {#explore-further-8}

- Retirez `execute_on_apply = true` de `lab-base` et relancez (modifiez son `args` pour que le job soit recréé). Les deux jobs démarrent désormais à la même seconde : `depends_on_jobs` ordonne la **création** du job ; seul `execute_on_apply = true` amène Terraform à attendre son **achèvement**.
- Les chaînes sont prises en charge jusqu'à quatre niveaux de profondeur (base → dépendant → enchaîné → profond). Un cinquième niveau ou un cycle fait échouer le plan en nommant les jobs non placés.
- Définissez `suspend = true` sur le CronJob et confirmez que `kubectl get cronjob` affiche `SUSPEND True`.

#### Points de vigilance {#watch-out-for-8}

- Vos jobs s'exécutent en plus du composant intégré `db-init`. L'un de vos jobs portant le nom `db-init` le remplacerait, veillez donc à choisir un autre nom.
- Le schéma de Forgejo n'est pas créé par un job : Forgejo le migre au démarrage.
- L'image de Forgejo ne contient pas Python ; le service connexe est appelé depuis un pod jetable `curl` à la place.
- Les jobs ne sont recréés que lorsque leur définition ou leur script monté change ; un apply sans modification laisse les jobs terminés tranquilles.
- Les pods compagnons sont facturés comme n'importe quel pod.
- Supprimez les jobs de test manuels que vous créez (`kubectl delete job lab-cron-manual -n "$NS"`) ; le module ne les gère pas.

#### Rétablir {#revert-8}

```hcl
initialization_jobs = []      # the built-in db-init stays
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Groupe 12) {#lab-12--cicd-group-12}

> **Objectif :** Activer l'autorisation binaire pour cette application, observer son comportement (ce qu'elle bloque et ne bloque pas) et comprendre la configuration du pipeline Cloud Build déclenché par GitHub ainsi que du pipeline de promotion Cloud Deploy.

**Ce que vous allez faire :** activer l'autorisation binaire et consulter le paramètre du cluster ainsi que la stratégie du projet · constater que la stratégie par défaut ne bloque rien · parcourir les paramètres CI/CD et Cloud Deploy.
**Durée :** 20 min pour l'autorisation binaire ; +40 min pour la CI/CD si vous possédez un dépôt · **Coût :** aucun pour BinAuthz ; minutes Cloud Build pour la CI/CD · **Prérequis / configuration externe :** **[Configuration externe requise pour la CI/CD]** un dépôt GitHub contenant un Dockerfile, ainsi qu'un jeton d'accès personnel GitHub (GitHub Personal Access Token) (`repo`, `admin:repo_hook`) ou une installation de l'application Cloud Build sur GitHub. L'autorisation binaire ne nécessite aucun élément externe.

#### Paramètres de ce groupe {#settings-in-this-group-9}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Oui | Active le déclencheur automatisé Cloud Build pour la CI/CD. Lorsqu'il est activé, les *pushes* sur la branche principale construisent et déploient automatiquement votre application (par exemple, false). |
| `github_repository_url` | `""` | Oui | URL du dépôt GitHub pour la CI/CD automatisée (par exemple, 'https://github.com/username/repo'). Requis lors de l'utilisation de déclencheurs Cloud Build pour des déploiements automatisés. |
| `github_token` | `""` | Oui | Jeton d'accès personnel GitHub (PAT). Requis lorsque enable_cicd_trigger est défini sur true. Pour le générer : https://github.com/settings/tokens -> Generate new token (classic). Portées (scopes) : repo, admin:repo_hook, workflow, read:user, user:email, read:org. |
| `github_app_installation_id` | `""` | Oui | ID d'installation de l'application GitHub. Pour le trouver, rendez-vous sur https://github.com/settings/installations -> Configure Google Cloud Build -> Copier l'ID depuis l'URL (par exemple, .../installations/12345678). |
| `cicd_trigger_config` | voir `variables.tf` | Oui | Configuration du déclencheur Cloud Build pour le pipeline CI/CD automatisé. Configurez les motifs de branches, les fichiers inclus/ignorés et les paramètres de build. Exemple : &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
| `enable_cloud_deploy` | `false` | **Non** | Active Google Cloud Deploy pour un pipeline de promotion géré Dev → Staging → Prod. Lorsqu'il est activé, Cloud Build crée une *release* Cloud Deploy (déployant automatiquement sur dev) au lieu de déployer directement sur GKE. Effectuez la promotion vers staging et prod via la console Cloud ou la commande 'gcloud deploy releases promote'. Nécessite enable_cicd_trigger = true. |
| `cloud_deploy_stages` | voir `variables.tf` | **Non** | Liste ordonnée des étapes du pipeline Cloud Deploy. Chaque étape définit une cible d'espace de noms GKE et des contrôles de promotion optionnels. Les noms d'étapes deviennent des noms de profils Skaffold et doivent être uniques. Valeur par défaut : dev → staging → prod (prod nécessite une approbation). Exemple : [&#123; name = "value", target_name = "value", namespace = "value", cluster = "value", project_id = "value", region = "value", require_approval = false, auto_promote = false }]. La suppression d'une étape de la liste supprime la base de données et les buckets de cette étape. |
| `enable_binary_authorization` | `false` | **Non** | Signe l'image de conteneur pour l'autorisation binaire. Cela ne bloque rien en soi : la stratégie par défaut (ALWAYS_ALLOW) autorise l'exécution de toutes les images. Les images sont refusées uniquement lorsque le cluster les vérifie et que la stratégie du projet exige des attestation. Les deux sont définis dans Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Oui | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |

#### Étape 1 — Configurer {#step-1--configure-9}

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
```

#### Étape 2 — Appliquer {#step-2--apply-9}

**Mise à jour** (le formulaire avertit qu'elle n'est pas modifiable sans recréer). Attendez-vous à ce que l'attestateur, la note et la clé de signature KMS soient créés ou réutilisés, et que l'image soit signée. La stratégie du projet reste inchangée. Environ 5 à 8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-9}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**Cela ne bloque rien en soi.** Avec la stratégie par défaut, `ALWAYS_ALLOW`, chaque image s'exécute. Les images sont refusées uniquement lorsque la stratégie du projet exige des attestations **et** que le cluster vérifie les images. Les deux sont configurés dans `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), et s'appliquent ensuite à chaque pod du cluster.

#### Visite guidée de la CI/CD (en lecture seule sauf si vous possédez un dépôt) {#cicd-walkthrough-read-only-unless-you-have-a-repository}

Avec un dépôt et un jeton, vous configureriez :

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Vérifiez avec `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, poussez un commit, et observez **Cloud Build → History** construire et déployer une nouvelle image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). L'ajout de `enable_cloud_deploy = true` crée un pipeline de livraison (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) et un espace de noms par étape ; les promotions vers `prod` attendent une approbation.

#### Pour aller plus loin {#explore-further-9}

- Une stratégie qui exige des attestations (`REQUIRE_ATTESTATION`, définie dans `Services_GCP`) refuse toute image qui n'a pas été signée par chaque attestateur de la stratégie, retours arrière compris. `Services_GCP` possède son propre attestateur, l'image de cette application est donc refusée tant que celui-ci ne l'a pas signée également. N'essayez ceci que dans un projet jetable, et consultez `kubectl get events -n "$NS"` pour les refus liés à `image policy webhook`.

#### Points de vigilance {#watch-out-for-9}

- La stratégie d'autorisation binaire est un **singleton à l'échelle du projet** : son durcissement affecte l'ensemble des charges de travail de tous les espaces de noms du projet, et pas seulement cette application.
- Cloud Deploy sans le déclencheur CI/CD est refusé lors de l'apply — les *releases* proviennent exclusivement du pipeline.
- Sous Cloud Deploy, le Service de l'espace de noms de base n'est pas créé ; les charges de travail s'exécutent dans des espaces de noms propres à chaque étape.

#### Rétablir {#revert-9}

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 13 — Stockage NFS (Groupe 13) {#lab-13--nfs-storage-group-13}

> **Objectif :** Prouver que les dépôts et les données de Forgejo résident sur le partage NFS et survivent au remplacement d'un pod, et reconnaître que la machine virtuelle (VM) NFS fournit également Redis.

**Ce que vous allez faire :** déplacer le point de montage vers un nouveau chemin et observer le suivi de la racine des dépôts · écrire, redémarrer, lire · comparer `NFS_SERVER_IP` avec `REDIS_HOST`.
**Durée :** 20 min · **Coût :** aucun (serveur NFS partagé) · **Prerequisites / external setup :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-10}

| Variable | Valeur par défaut | Modifiable sans recréer (Update-safe) | Ce qu'elle fait |
|---|---|---|---|
| `enable_nfs` | `true` | **Non** | Monte le partage NFS de Services_GCP (sous-arbre spécifique à l'application `/share/<SERVICE>`) dans le pod et les Jobs qui le demandent. Rend également disponible l'hôte Redis par défaut. |
| `nfs_mount_path` | `"/mnt/nfs"` | **Non** | Chemin de montage dans le conteneur. Ne doit pas être égal à `stateful_pvc_mount_path` (vérification au moment du plan). |
| `nfs_instance_name` | `""` | **Non** | Utilise une VM NFS spécifique au lieu d'en découvrir une. |
| `nfs_instance_base_name` | `"app-nfs"` | Oui | Nom de base pour une machine virtuelle NFS intégrée (inline) (déploiements autonomes uniquement). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le serveur de fichiers est découvert ou créé par la plateforme. |

#### Étape 1 — Configurer {#step-1--configure-10}

```hcl
enable_nfs     = true
nfs_mount_path = "/srv/shared"        # APP_DATA_PATH and the repository ROOT follow this path
```

**Ce que `nfs_mount_path` contrôle ici.** La configuration de Forgejo définit
`GITEA__server__APP_DATA_PATH` sur cette valeur et `GITEA__repository__ROOT` sur `<nfs_mount_path>/git/repositories`.
Le partage en lui-même correspond au même répertoire sur le serveur NFS, quel que soit le chemin à l'intérieur du pod ; par conséquent, vos
dépôts devraient réapparaître sous le nouveau chemin. Cela découle du code et n'a pas été testé ;
poussez un commit avant et après. `nfs_volume_name` et `job_active_deadline_seconds` appartiennent au groupe 0 dans
ce module et ne sont pas transmis.

#### Étape 2 — Appliquer {#step-2--apply-10}

**Mise à jour**. Le modèle de pod change et le pod est recréé (stratégie Recreate : une brève interruption). Environ 5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-10}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   nfs-data-volume
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker
kubectl exec -n "$NS" "$WL" -c "$APP" -- grep -E "^(ROOT|APP_DATA_PATH) " /data/gitea/conf/app.ini
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /srv/shared/git/repositories   # your repositories, still there
git -C lab pull                                                           # from Task 2: still works

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Pour aller plus loin {#explore-further-10}

- `ls /srv/shared` affiche l'ensemble du répertoire de données de Forgejo : `git`, `queues`, `jwt`, `packages`, `repo-archive` et d'autres. `queues` est LevelDB — un stockage basé sur des verrous sur NFS, ce qui explique pourquoi un deuxième réplica est risqué (Lab 4).
- **Ne définissez pas `enable_nfs = false` sur un déploiement comportant des dépôts.** `APP_DATA_PATH` et la racine du dépôt pointeraient alors vers un chemin vide sur le propre disque du pod, chaque dépôt apparaîtrait vide ou manquant, et tout élément poussé serait perdu lors du redémarrage suivant.

#### Points de vigilance {#watch-out-for-10}

- Montez le partage là où l'application **écrit réellement** — ici, le module configure Forgejo pour pointer vers le montage, de sorte que les deux évoluent de concert. Un montage sur un mauvais chemin vous donne un partage sain et vide tandis que les données restent sur le disque éphémère du pod — seule une séquence écriture–redémarrage–lecture le prouve.
- Les stockages basés sur des verrous (SQLite, LevelDB, bbolt, LMDB) se comportent mal sur NFS ; utilisez un disque par pod (Lab 7) pour ceux-ci.

#### Rétablir {#revert-10}

```hcl
nfs_mount_path = "/mnt/nfs"
```

La racine des dépôts revient à son emplacement d'origine avec le montage. Le fichier marqueur reste sur le partage (`/share/<SERVICE>`).

### Lab 14 — Cloud Storage (Groupe 14) {#lab-14--cloud-storage-group-14}

> **Objectif :** provisionner un bucket d'application, le monter dans le pod avec le pilote CSI GCS Fuse, y écrire en tant qu'utilisateur d'application non root et le chiffrer avec une clé gérée par le client.

**Vous allez :** créer un bucket `assets` avec versionnage · le monter sur `/srv/gcs` avec des options de montage de propriété · écrire un fichier depuis le pod et le retrouver dans le bucket · activer CMEK sur les buckets.
**Durée :** 30 min · **Coût :** faible (stockage de bucket, une version de clé KMS) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-11}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **Non** | Commutateur principal pour les buckets dans `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **Non** | Buckets Cloud Storage à provisionner pour l'application — chaque entrée définit un suffixe de nom, un emplacement, une classe de stockage, le versionnage et les contrôles d'accès. |
| `gcs_volumes` | `[]` | **Non** | Volumes GCS Fuse. Monte les buckets GCS via CSI. Exemple : [&#123; name = "gcs-pvc", bucket_name = "my-bucket", mount_path = "/data", readonly = false, mount_options = "value" }]. |
| `manage_storage_kms_iam` | `false` | **Non** | Crée (ou réutilise) un trousseau KMS et `storage-key`, accorde l'accès à l'agent de service GCS et définit CMEK comme clé par défaut des buckets. |
| `enable_artifact_registry_cmek` | `false` | **Non** | Crée une clé Artifact Registry ; elle s'applique uniquement à un registre créé par ce module lui-même, ce qu'il ne fait pas sur un socle Services_GCP. |
| `max_images_to_retain` | `7` | Oui | Protection contre la suppression d'images — uniquement pour un registre créé par le module ; aucun effet sur le registre partagé Services_GCP. |
| `delete_untagged_images` | `true` | Oui | Même portée que ci-dessus. |
| `image_retention_days` | `30` | Oui | Même portée que ci-dessus. |

#### Étape 1 — Configurer {#step-1--configure-11}

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },            # keep the module's default bucket
  { name_suffix = "assets", versioning_enabled = true },   # -> gs://gcs-<SERVICE>-assets
]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid 1000 is the image's
  # "git" user, which runs Forgejo (kubectl exec runs as root)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Étape 2 — Appliquer {#step-2--apply-11}

**Update** (attention : `storage_buckets` et `manage_storage_kms_iam` ne sont pas update-safe). Un bucket et éventuellement une clé KMS sont créés, et le pod est recréé avec le sidecar Fuse. ~8 minutes.

#### Étape 3 — Vérifier {#step-3--verify-11}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

L'écriture doit atteindre le **bucket**, et ne pas seulement réussir dans le conteneur — la dernière commande le prouve.

#### Pour aller plus loin {#explore-further-11}

- Vérifiez le propriétaire du processus Forgejo avec `kubectl exec -n "$NS" "$WL" -c "$APP" -- ps -o user,comm` avant de vous fier à `uid=1000` ; le pilote GKE Fuse ne définit pas par défaut un propriétaire inscriptible pour les utilisateurs non root, les options doivent donc correspondre au processus qui écrit.
- Forgejo ne lit pas ce bucket ; ses données restent sur NFS. Le montage illustre le mécanisme.
- Téléchargez un fichier depuis votre shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) et répertoriez-le depuis le pod après l'expiration du cache de statistiques (60 s).
- Notez que le bucket de sauvegarde `gcs-$SERVICE-backups` (Lab 17) est créé indépendamment de `storage_buckets`.

#### Points de vigilance {#watch-out-for-11}

- `storage_buckets` n'est **pas** update-safe et `force_destroy` a pour valeur par défaut `true` : la suppression d'une entrée supprime le bucket **avec son contenu**.
- `mount_options` remplace la liste par défaut — redéfinissez toujours `implicit-dirs` et les TTL du cache.
- Les paramètres de rétention du registre et `enable_artifact_registry_cmek` ne modifient rien sur un socle Services_GCP, dont le registre partagé gère sa propre politique.
- Un chemin de montage GCS ne doit pas être égal au chemin de montage PVC (vérification au moment du plan).

#### Rétablir {#revert-11}

```hcl
gcs_volumes            = []
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

Les trousseaux et clés KMS ne peuvent pas être supprimés dans GCP ; la clé reste (inutilisée) dans le projet.

---


---

### Lab 15 — Cache Redis (Groupe 15) {#lab-15--redis-cache-group-15}

> **Objectif :** pointer l'application vers un serveur Redis et comprendre exactement quelles variables le module injecte, avec et sans mot de passe.

**Vous allez :** modifier le port Redis · définir `redis_auth` et voir `REDIS_URL` disparaître et `REDIS_AUTH` apparaître en tant que secret.
**Durée :** 15 min · **Coût :** aucun · **Prérequis / configuration externe :** aucun. `enable_redis` a pour valeur par défaut `true` ici, mais la configuration de Forgejo ne définit aucun paramètre `GITEA__cache__*`, `GITEA__session__*` ou `GITEA__queue__*`, de sorte que Forgejo n'utilise pas le Redis injecté ; ce lab inspecte la configuration injectée.

#### Paramètres de ce groupe {#settings-in-this-group-12}

| Variable | Valeur par défaut | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | Oui | Active Redis en tant que backend de cache et de session de Forgejo. Lorsqu'il est défini sur true et qu'aucun redis_host n'est fourni, le module utilise par défaut l'IP du serveur NFS comme hôte Redis. Recommandé pour les déploiements Forgejo de production afin d'améliorer les temps de réponse de l'API et de prendre en charge les extensions de mise en cache. |
| `redis_host` | `""` | Oui | Nom d'hôte ou adresse IP du serveur Redis utilisé par Forgejo pour le stockage du cache et des sessions. Laissez vide pour utiliser par défaut l'IP du serveur NFS lorsque enable_redis est true. Remplacez par un hôte Redis externe tel qu'une instance Cloud Memorystore. (par ex., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Oui | Port TCP sur lequel le serveur Redis est à l'écoute. Doit correspondre au port configuré sur l'instance Redis. Forgejo l'utilise pour se connecter pour les opérations de cache et de session. (par ex., '6379') |
| `redis_auth` | `""` | Oui | Mot de passe d'authentification pour le serveur Redis. Laissez vide si l'instance Redis ne nécessite pas d'authentification. Pour les déploiements de production utilisant Memorystore avec AUTH activé, définissez cette valeur sur la chaîne d'authentification de l'instance. Masqué dans les plans et les journaux, mais une copie peut être stockée dans l'état Terraform, restreignez donc l'accès à l'état. La définition d'une valeur MODIFIE également ce que le socle injecte : tant que ce champ est vide, le socle injecte REDIS_URL (redis://host:port) ; une fois défini, le socle injecte REDIS_AUTH en tant que SECRET plutôt qu'en tant que variable d'environnement simple et CÈSSE d'injecter REDIS_URL, de sorte que le mot de passe n'est jamais placé dans une URL composée par la plateforme. Un module dont l'application lit REDIS_URL doit donc le construire lui-même avec le mot de passe intégré. |

#### Étape 1 — Configurer {#step-1--configure-12}

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Étape 2 — Appliquer {#step-2--apply-12}

**Update**. Le Secret explicite (explicit-secrets) est mis à jour et le pod redémarre. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-12}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Comparez avec la référence, où `REDIS_URL` est présent et `REDIS_AUTH` absent. (`REDIS_URL` est `redis://<nfs-ip>:6379/<number>`, ou une référence à un Secret Kubernetes lorsque le Redis partagé demande un mot de passe.) Forgejo n'en lit aucun.

#### Pour aller plus loin {#explore-further-12}

- Définissez `enable_redis = false` : toutes les variables `REDIS_*` disparaissent et Forgejo se comporte exactement comme avant.
- **Rendre Redis utile.** Forgejo peut conserver ses files d'attente (ainsi que le cache et les sessions) dans Redis via `environment_variables`, par exemple `GITEA__queue__TYPE = "redis"` et `GITEA__queue__CONN_STR = "redis://<nfs-ip>:6379/0"`. Cela retirerait les files d'attente LevelDB du partage NFS — le prérequis pour un second réplica (Lab 4). Non testé ici ; consultez d'abord la feuille de triche de configuration de Forgejo pour votre version.
- Pointez `redis_host` vers l'adresse IP privée d'une instance Memorystore (`gcloud redis instances list --region="$REGION"`) pour un Redis géré.

#### Points de vigilance {#watch-out-for-12}

- Une application qui lit `REDIS_URL` doit le construire elle-même une fois que `redis_auth` est défini, car le module arrête de composer une URL plutôt que d'y intégrer le mot de passe.
- Pointer `redis_host` vers une adresse inexistante se déploie correctement et échoue uniquement à l'intérieur de l'application. Avec la segmentation réseau (Lab 6) activée, le NetworkPolicy autorise l'accès sortant (egress) vers l'hôte Redis configuré.

#### Rétablir {#revert-12}

```hcl
redis_port = "6379"
redis_auth = ""
```

---


---

### Lab 16 — Configuration de la base de données (Groupe 16) {#lab-16--database-configuration-group-16}

> **Objectif :** Adapter la connexion à la base de données aux noms de variables attendus par une application, comprendre quels paramètres de base de données sont inerts ou dangereux, et exécuter une véritable rotation de mot de passe.

**Vous allez :** ajouter des variables d'environnement d'alias pour l'hôte, l'utilisateur, le nom et le port · confirmer que `db_name`/`db_user` ne renomment rien · activer la rotation automatique des mots de passe, la déclencher et confirmer que Forgejo se reconnecte.
**Temps :** 40 min · **Coût :** faible (un Cloud Run Job de rotation, un service dispatcher et un déclencheur Eventarc) · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-13}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **Non** | Type de base de données : MYSQL, POSTGRES, SQLSERVER (ou versions spécifiques telles que MYSQL_8_0, POSTGRES_15). (par ex. 'MYSQL' ou 'POSTGRES') |
| `database_password_length` | `32` | **Non** | Longueur du mot de passe généré (16 à 64). **La modifier sur un déploiement en cours rompt l'authentification à la base de données** jusqu'à ce que le job `db-create` soit relancé. |
| `enable_postgres_extensions` | `true` | Oui | Active l'installation automatique des extensions PostgreSQL. Applicable uniquement lors de l'utilisation de bases de données PostgreSQL. (par ex. false) |
| `postgres_extensions` | `["uuid-ossp"]` | Oui | Liste des extensions PostgreSQL à installer (par ex. ['postgis', 'uuid-ossp', 'pg_trgm']). Extensions courantes : postgis, cube, earthdistance, unaccent, pg_stat_statements, uuid-ossp, pg_trgm. |
| `enable_mysql_plugins` | `false` | Oui | Active l'installation automatique des plugins et composants MySQL. Applicable uniquement lors de l'utilisation de bases de données MySQL. (par ex. false) |
| `mysql_plugins` | `[]` | Oui | Liste des plugins MySQL à installer (par ex. ['audit_log', 'validate_password']). Plugins courants : validate_password, audit_log, clone, group_replication, authentication_ldap_simple. |
| `enable_auto_password_rotation` | `false` | Oui | Déploie un Cloud Run Job de rotation `<SERVICE>-pw-rotator`, un service dispatcher et un déclencheur Eventarc activé par le planning de rotation du secret (`secret_rotation_period`). |
| `rotation_propagation_delay_sec` | `90` | Oui | Nombre de secondes que le système de rotation attend après l'ajout de la nouvelle version du secret avant de désactiver l'ancienne. |
| `sql_instance_name` | `""` | **Non** | Utiliser une instance Cloud SQL spécifique au lieu de découvrir celle de Services_GCP. |
| `sql_instance_base_name` | `"app-sql"` | Oui | Nom de base pour une instance intégrée (autonome uniquement). |
| `db_name` | `"forgejo"` | Oui | Nom de la base de données PostgreSQL à créer au sein de l'instance Cloud SQL pour Forgejo. Injecté dans le conteneur Forgejo en tant que GITEA__database__NAME. — le renommage nécessite une migration manuelle des données. (par ex. 'forgejo') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_user` | `"forgejo"` | Oui | Nom d'utilisateur de la base de données PostgreSQL créé pour Forgejo. Injecté dans le conteneur Forgejo en tant que GITEA__database__USER. Le mot de passe est généré automatiquement, stocké dans Secret Manager, et injecté en tant que GITEA__database__PASSWD. (par ex. 'forgejo') Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application dispose d'une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `db_host_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'hôte de la base de données (`127.0.0.1` sur GKE avec le proxy). |
| `db_name_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le nom de la base de données. |
| `db_port_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant le port de la base de données. |
| `db_user_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire portant l'utilisateur de la base de données. |

#### Étape 1 — Configurer {#step-1--configure-13}

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Étape 2 — Appliquer {#step-2--apply-13}

**Apply** (Mise à jour). Le pod redémarre avec les nouvelles variables d'environnement ; le job de rotation, le dispatcher et le déclencheur sont créés. ~8 minutes.

**Comment Forgejo accède à sa base de données.** Le point d'entrée construit `GITEA__database__HOST`, `NAME` et
`USER` à partir de `DB_HOST`, `DB_NAME` et `DB_USER` injectés, avec `SSL_MODE=disable` sur le
proxy `127.0.0.1` ; Forgejo lit le mot de passe dans le fichier secret monté nommé dans
`GITEA__database__PASSWD__FILE`. Les alias sont destinés à autre chose que vous exécutez dans le pod ; Forgejo
les ignore. L'alias du mot de passe (`db_password_env_var_name`) est ici de groupe 0 et n'est pas transmis.
`db_name` et `db_user` atteignent le socle et la configuration de Forgejo mais ne renomment rien : la
base de données et l'utilisateur portent toujours le nom du service. `enable_postgres_extensions` et
`postgres_extensions` (par défaut `uuid-ossp`) sont actifs — le job d'extension installe la liste.
`mysql_plugins` n'a aucun effet sur PostgreSQL.

#### Étape 3 — Vérifier {#step-3--verify-13}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# db_name/db_user created nothing
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Effectuez maintenant une vraie rotation du mot de passe. Le job attend que le Secret Kubernetes contienne le nouveau mot de passe, puis redémarre Forgejo lui-même :

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

kubectl rollout status "$WL" -n "$NS" --timeout=300s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/v1/repos/search"   # 200 — Forgejo queried PostgreSQL with the NEW password
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "Forgejo DB wired"
```

#### Pour aller plus loin {#explore-further-13}

- `database_type = "NONE"` avec `enable_cloudsql_volume = true` entraîne l'échec du plan. N'allez pas plus loin : la configuration de Forgejo code en dur `GITEA__database__DB_TYPE = postgres`.
- `enable_postgres_extensions = true` avec `database_type = "MYSQL"` entraîne l'échec du plan.

#### Points de vigilance {#watch-out-for-13}

- **Ne modifiez pas `database_password_length` sur un déploiement en cours d'exécution.** Cela écrit une nouvelle version du secret pendant que la base de données conserve l'ancien mot de passe, et l'ancienne version est détruite — toutes les connexions échouent jusqu'à ce que le job `db-create` soit relancé. Utilisez plutôt la rotation.
- Pendant une rotation, les nouvelles connexions à la base de données échouent jusqu'à ce que le redémarrage soit terminé. Si le redémarrage échoue, le job de rotation écrit une ligne `ERROR` dans ses journaux ; redémarrez alors la charge de travail vous-même (`kubectl rollout restart "$WL" -n "$NS"`).
- Sur GKE, toutes les variables d'hôte de base de données, y compris `DB_IP` et l'alias d'hôte, se résolvent en `127.0.0.1` (le proxy). Sur Cloud Run, le même alias se résume à l'adresse IP privée de l'instance — ne supposez pas qu'elles correspondent d'une plateforme à l'autre.

#### Rétablir {#revert-13}

```hcl
db_name                       = "forgejo"
db_user                       = "forgejo"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

La désactivation de la rotation supprime le job, le dispatcher et le déclencheur ; le mot de passe actuel (ayant subi la rotation) reste valide.

---


---

### Lab 17 — Sauvegarde et maintenance (Groupe 17) {#lab-17--backup--maintenance-group-17}

> **Objectif :** Planifier l'exportation de la base de données, effectuer une sauvegarde à la demande et restaurer un fichier de sauvegarde dans la base de données.

**Vous allez :** modifier le planning CronJob et la rétention des sauvegardes · exécuter un export immédiat et trouver le fichier dans le bucket de sauvegarde · apprendre quel fichier lit une restauration · comprendre pourquoi les répertoires (repositories) ont besoin de leur propre sauvegarde.
**Temps :** 25 min · **Coût :** faible (stockage dans le bucket de sauvegarde) · **Prérequis / configuration externe :** aucun. Une restauration nécessite un dump personnel préparé dans `gs://gcs-<SERVICE>-backups/` ; Forgejo ne fournit aucun exemple de dump.

#### Paramètres de ce groupe {#settings-in-this-group-14}

| Variable | Valeur par défaut | Update-safe | Ce qu'elle fait |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Oui | Planification Cron pour les sauvegardes automatisées de la base de données et du NFS (par ex. '0 2 * * *' pour tous les jours à 2h du matin). Laissez vide pour désactiver les sauvegardes planifiées. |
| `backup_retention_days` | `7` | Oui | Nombre de jours pendant lesquels le job de sauvegarde conserve ses archives dans `gcs-<SERVICE>-backups` : une fois qu'une nouvelle sauvegarde est terminée, il supprime les plus anciennes et conserve les trois plus récentes. Ne correspond pas à une règle de cycle de vie du bucket. |
| `enable_backup_import` | `false` | **Non** | Active l'importation automatique de la sauvegarde de la base de données lors du déploiement. Le fichier est lu depuis le bucket de sauvegardes. (par ex. false) |
| `backup_source` | `"gcs"` | Oui | Laisser sur `gcs` : sur GKE, l'importation lit uniquement le bucket de sauvegardes. `gdrive` est refusé au moment du plan. |
| `backup_format` | `"sql"` | Oui | Format du fichier de sauvegarde : 'sql', 'tar', 'gz', 'tgz', 'tar.gz', 'zip' ou 'auto'. Le format 'auto' le détecte à partir de l'extension du fichier. (par ex. 'sql' ou 'tar') |
| `backup_uri` | `""` | **Non** | Non utilisé. L'importation lit `backup_file`, un nom de fichier présent dans le bucket de sauvegardes. |

#### Étape 1 — Configurer {#step-1--configure-14}

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Ce que couvre la sauvegarde de la base de données — et ce qu'elle ne couvre pas.** L'export est un dump PostgreSQL :
utilisateurs, organisations, tickets (issues), pull requests et les *enregistrements* des répertoires (repositories). Les données git elles-mêmes se trouvent sur le partage NFS
(`/mnt/nfs/git/repositories`), qu'aucun job de module ne sauvegarde. Restaurer la base de
données seule donne des répertoires qui existent dans l'interface utilisateur avec des contenus manquants ou obsolètes — ce que le lab 13 fractionné évite pour les redémarrages. Copiez également le partage, par exemple avec l'outil `forgejo dump` de Forgejo, ou en
archivant `/mnt/nfs` depuis le pod. Ni l'un ni l'autre n'a été testé dans le test réutilisé.

**Restauration (lue à partir du code, non exécutée sur ce module).** Une sauvegarde ne s'applique qu'à une base de données **vide** ; sur un site qui contient déjà des données, l'importation s'arrête et ne modifie rien. Créez donc un deuxième déploiement avec un autre `application_name` et `deploy_application = false`, et copiez le fichier de sauvegarde dans son bucket de sauvegardes. Mettez ensuite à jour ce déploiement avec `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (le nom du fichier uniquement) et `backup_format = "auto"`. Vérifiez le résultat, puis configurez `enable_backup_import = false`.

#### Étape 2 — Appliquer {#step-2--apply-14}

**Apply** (Mise à jour). Le planning du CronJob et le paramètre de rétention du job de sauvegarde sont mis à jour. ~3 minutes.

#### Étape 3 — Vérifier {#step-3--verify-14}

*Vérifié sur `App_GKE`*, qui appelle le même code du socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Étape 4 — Désactiver l'importation {#step-4--switch-the-import-off}

Si vous aviez activé l'importation, désactivez-la à nouveau :

```hcl
enable_backup_import = false
```

#### Pour aller plus loin {#explore-further-14}

- Téléchargez l'export que vous venez de faire (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) et examinez son contenu : la table `repository` liste vos répertoires, mais aucun objet git ne s'y trouve. Pour le restaurer, copiez-le vers `gs://gcs-$SERVICE-backups/backup.sql`.

#### Points de vigilance {#watch-out-for-14}

- Une importation ne remplace jamais les données d'un site en cours d'exécution : elle s'arrête avec le message *"already has … tables, so the backup was not restored"* ("contient déjà … tables, la sauvegarde n'a donc pas été restaurée"), et la mise à jour échoue. Configurez `enable_backup_import = false` et relancez la mise à jour.
- Supprimez votre Job manuel par la suite : `kubectl delete job lab-export-now -n "$NS"`.

#### Rétablir {#revert-14}

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---


---

### Lab 18 — Scripts SQL personnalisés (Groupe 18) {#lab-18--custom-sql-scripts-group-18}

> **Objectif :** Exécuter vos propres scripts SQL, dans un ordre garanti, sur la base de données de l'application pendant le déploiement.

**Vous allez :** préparer deux scripts dont l'ordre importe · les exécuter en tant qu'utilisateur de l'application · lire les logs du job prouvant l'ordre.
**Temps :** 20 min · **Coût :** négligeable · **Prérequis / configuration externe :** un bucket GCS que vous créez (Étape 1). Le module accorde au compte de service de la charge de travail un accès en lecture à ce bucket.

#### Paramètres de ce groupe {#settings-in-this-group-15}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **Non** | Activer l'exécution de scripts SQL personnalisés depuis GCS lors de l'initialisation. Utile pour initialiser des données, créer des schémas supplémentaires ou exécuter du DDL personnalisé. (ex. : false) |
| `custom_sql_scripts_bucket` | `""` | Oui | Nom du bucket GCS contenant les scripts SQL personnalisés (sans le préfixe gs://, ex. : 'my-bucket'). Utilisé uniquement lorsque enable_custom_sql_scripts a la valeur true. |
| `custom_sql_scripts_path` | `""` | Oui | Préfixe de chemin dans le bucket GCS pour les scripts SQL (ex. : 'scripts/init/'). Les scripts seront exécutés par ordre alphabétique. Nommez les scripts avec des préfixes numériques pour définir l'ordre (ex. : 001_schema.sql, 002_data.sql). ex. : 'backup.sql'. |
| `custom_sql_scripts_use_root` | `false` | Oui | Exécuter les scripts SQL personnalisés en tant qu'utilisateur root de la base de données au lieu de l'utilisateur de l'application. Activez cette option pour les scripts qui nécessitent des privilèges élevés (ex. : création d'utilisateurs, installation d'extensions). (ex. : false) |

#### Étape 1 — Configurer {#step-1--configure-15}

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

#### Étape 2 — Appliquer {#step-2--apply-15}

**Update** (avertissement sur `enable_custom_sql_scripts`). Une attribution IAM sur le bucket et le job de scripts sont créés. ~5 minutes.

#### Étape 3 — Vérifier {#step-3--verify-15}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Pour aller plus loin {#explore-further-15}

- Ajoutez `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) et modifiez n'importe quel script pour que le job soit recréé ; le compteur augmente à chaque exécution car `02` n'est pas idempotent — concevez vos scripts pour qu'ils puissent être réexécutés en toute sécurité.
- `custom_sql_scripts_use_root = true` et un script `CREATE EXTENSION IF NOT EXISTS pg_trgm;` montrent quand le rôle root est nécessaire.

#### Points de vigilance {#watch-out-for-15}

- Les scripts s'exécutent dans l'ordre des **noms de fichiers** ; préfixez-les par `01-`, `02-`…
- Les scripts doivent exister avant la mise à jour ; un préfixe manquant fait en sorte que le job ne trouve rien.

#### Rétablir {#revert-15}

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Supprimez ensuite le bucket préparé (la tâche 6 le liste également) : `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Accès et réseau (Groupe 19) {#lab-19--access--networking-group-19}

> **Objectif :** Exposer l'application en HTTPS via l'équilibreur de charge global Gateway API — avec un certificat `nip.io` sans configuration ou votre propre domaine — et contrôler son IP statique.

**Vous allez :** relire la passerelle (Gateway) que le socle déploie déjà (`enable_custom_domain = true`, sans domaine) · vérifier le certificat géré et consulter `https://<a-b-c-d>.nip.io` · voir la sonde de santé de la passerelle refléter la sonde de vivacité · passer à votre propre domaine · comprendre l'impact du renommage de l'IP statique.
**Temps :** 40 min (l'émission du certificat représente l'essentiel) · **Coût :** un équilibreur de charge d'application externe global et une IP statique globale · **Prérequis / configuration externe :** aucun pour `nip.io` ; un domaine et la possibilité de créer un enregistrement DNS `A` si vous utilisez le vôtre.

#### Paramètres de ce groupe {#settings-in-this-group-16}

| Variable | Valeur par défaut | Update-safe | Rôle |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Oui | Tags réseau appliqués aux nœuds et pods GKE. Utilisés pour cibler les règles de pare-feu VPC. Le tag par défaut 'nfsserver' est requis pour la connectivité NFS lorsque enable_nfs a la valeur true. Ajoutez des tags supplémentaires selon vos besoins pour des règles de pare-feu personnalisées. (ex. : ['allow-ingress', 'nfsserver']) Non affiché dans le formulaire : ce paramètre n'a aucun effet ; le cluster détermine les tags de ses machines. |
| `enable_custom_domain` | `true` | **Non** | Définir sur true pour activer la configuration d'un domaine personnalisé via l'API Gateway de Kubernetes avec des certificats SSL. Une fois activé, une passerelle avec une IP statique sera automatiquement provisionnée. (ex. : false) |
| `application_domains` | `[]` | **Non** | Liste des domaines personnalisés pour l'application (ex. : ['app.example.com', 'www.example.com']). Si enable_custom_domain a la valeur true et que cette liste est vide, un domaine nip.io basé sur l'IP statique générée automatiquement sera utilisé pour les tests. |
| `reserve_static_ip` | `true` | Oui | Réserver une IP externe statique pour une configuration de point de terminaison prévisible (true/false). Recommandé pour la production. |
| `static_ip_name` | `""` | **Non** | Nom de l'IP statique réservée. Laissez vide pour générer automatiquement à partir du préfixe de la ressource. |

#### Étape 1 — Configurer {#step-1--configure-16}

Le socle possède déjà ces valeurs, le chemin `nip.io` ne nécessite donc aucune mise à jour — passez directement à l'étape 3 :

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

Pour utiliser votre propre domaine à la place, définissez `application_domains = ["git.example.com"]` et, après l'apply, créez un enregistrement `A` pointant vers l'IP de la passerelle. Vérifiez ensuite la ligne de log `Forgejo public URL` : si `ROOT_URL` ne mentionne pas votre domaine, configurez également `public_domain = "git.example.com"` et `public_url = "https://git.example.com/"` (Lab 6) afin que les URL de clonage et les liens l'utilisent. Le chemin du domaine n'a pas été testé dans le test réutilisé.

#### Étape 2 — Appliquer {#step-2--apply-16}

Uniquement pour la variante avec domaine personnalisé : **Update**, ~10 minutes, puis jusqu'une heure pour le certificat (il reste `PROVISIONING` tant que le DNS ne pointe pas vers la passerelle). Le socle a déjà créé l'IP globale `$SERVICE-gateway-ip`, la passerelle `$PREFIX-gateway`, l'objet HTTPRoute `$PREFIX-route`, un `HealthCheckPolicy`, un `GCPBackendPolicy`, ainsi que les objets Certificate Manager `$SERVICE-cert-nipio` / `$SERVICE-cert-map`.

#### Étape 3 — Vérifier {#step-3--verify-16}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/healthz

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/healthz"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
kubectl logs -n "$NS" "$WL" -c "$APP" | grep "Forgejo public URL"     # ROOT_URL=https://<a-b-c-d>.nip.io/
```

Une nouvelle passerelle peut renvoyer `404`/`502` ou refuser le TLS pendant 5 à 15 minutes après avoir signalé `PROGRAMMED`, et le certificat prend généralement entre 10 et 60 minutes. Ne diagnostiquez pas le module pendant cette période.

#### Pour aller plus loin {#explore-further-16}

- **Confirmer l'absence de seconde porte d'entrée.** `kubectl get svc "$SERVICE" -n "$NS"` affiche désormais `ClusterIP` avec `EXTERNAL-IP <none>` : tant que la passerelle est active, un paramètre `LoadBalancer` est créé sous la forme `ClusterIP`, de sorte que rien n'atteint les pods contournant IAP ou Cloud Armor. L'ancienne IP L4 est libérée lorsque vous activez la passerelle, et une nouvelle lui est attribuée si vous la désactivez à nouveau. `NodePort` n'est pas converti et ses ports de nœud ne se trouvent pas derrière la passerelle — évitez-le avec IAP ou Cloud Armor.
- La passerelle étant active, ajoutez `uptime_check_config = { enabled = true, path = "/" }` (Lab 10) : la vérification sonde désormais `https://<a-b-c-d>.nip.io`.
- **Renommage de l'IP statique (non compatible avec la mise à jour) :** `static_ip_name = "lab-gke-ip"` réadresse la passerelle — nouvelle IP, nouvel hôte `nip.io`, nouveau certificat et nouveau `ROOT_URL` lors du redémarrage du pod : l'URL `origin` de chaque clone existant doit être mise à jour (`git remote set-url`). Vérifiez avec `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Définissez `network_tags = ["lab-tag", "nfsserver"]` et confirmez que rien ne change (`kubectl get nodes -o wide` ne montre aucun nouveau tag, NFS toujours monté).

#### Points de vigilance {#watch-out-for-16}

- Désactiver la passerelle (`enable_custom_domain = false`, avec Cloud Armor et IAP également désactivés) remplace l'adresse publique par une IP d'équilibreur de charge régional desservie en clair sur `http://`, et l'URL `ROOT_URL` de Forgejo s'ajuste en conséquence. Mettez à jour les enregistrements DNS, les favoris et les remotes Git en conséquence.
- Utilisez le format avec des **tirets** `nip.io` (`1-2-3-4.nip.io`) ; le format avec des points résout également l'adresse mais n'a pas de certificat.
- Un certificat géré par Google pour votre propre domaine reste `PROVISIONING` tant que le DNS ne pointe pas vers l'IP de la passerelle.

#### Rétablir {#revert-16}

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

Ce sont les valeurs par défaut : la passerelle est conservée. Si vous avez utilisé votre propre domaine, supprimez-le de `application_domains`, remettez `public_domain`/`public_url` à leur valeur par défaut `localhost`/vide, et supprimez l'enregistrement DNS.

---


---

### Lab 20 — Identity-Aware Proxy (Groupe 20) {#lab-20--identity-aware-proxy-group-20}

> **Objectif :** Exiger une connexion Google, limitée à des utilisateurs ou des groupes désignés, avant qu'un utilisateur n'accède à l'application.

**Vous allez :** créer un client OAuth · activer IAP sur le backend de la Gateway · observer une requête anonyme redirigée vers la connexion Google et la réussite d'une session de navigateur autorisée.
**Durée :** 30 min · **Coût :** faible · **Prérequis / configuration externe :** **[Configuration externe requise]** un écran de consentement OAuth et un client OAuth 2.0 (uniquement via la console — la création programmatique est dépréciée) ; la Gateway active (la valeur `enable_custom_domain = true` du socle) ; `enable_cdn = false`. Vous pouvez lire ce lab sans la configuration externe — les contrôles au moment du plan de l'étape 2 se déclenchent sans elle.

#### Paramètres de ce groupe {#settings-in-this-group-17}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_iap` | `false` | Oui | Active l'Identity-Aware Proxy (IAP) pour l'authentification et l'autorisation via la Gateway Kubernetes. Nécessite que enable_custom_domain ou enable_cdn soit à true. IAP offre une sécurité zéro-trust avec l'authentification Google, protégeant votre application avec un contrôle d'accès de niveau entreprise. (par ex., false) |
| `iap_authorized_users` | `[]` | Oui | Liste des e-mails d'utilisateurs autorisés à accéder via IAP (par ex., ['user:alice@example.com', 'serviceAccount:ci@project.iam.gserviceaccount.com']). Les utilisateurs doivent posséder un compte Google. Les comptes de service peuvent être utilisés pour un accès automatisé. |
| `iap_authorized_groups` | `[]` | Oui | Liste des groupes Google autorisés à accéder via IAP (par ex., ['group:engineering@example.com']). L'utilisation de groupes simplifie la gestion des accès. Au moins l'un des paramètres iap_authorized_users ou iap_authorized_groups doit être spécifié lorsque IAP est activé. |
| `iap_oauth_client_id` | `""` | Oui | ID client OAuth pour IAP. Requis lorsque enable_iap est à true. À créer dans la console Google Cloud > APIs & Services > Credentials (API et services > Identifiants). |
| `iap_oauth_client_secret` | `""` | Oui | Secret du client OAuth pour IAP. Requis lorsque enable_iap est à true. À créer dans la console Google Cloud > APIs & Services > Credentials (API et services > Identifiants). |
| `iap_support_email` | `""` | Oui | Contact de support pour l'écran de consentement. Requis (vérification au moment du plan). Non affiché dans le formulaire : ce paramètre n'a aucun effet ; Google ne permet plus à un déploiement de définir l'adresse sur la page de connexion. |

#### Étape 1 — Configuration externe (Console) {#step-1--external-setup-console}

1. **APIs & Services → OAuth consent screen** (API et services → Écran de consentement OAuth) : configurez-le (type *Internal* si votre projet se trouve dans une organisation, sinon *External*), avec votre e-mail de support.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** (API et services → Identifiants → Créer des identifiants → ID client OAuth), type **Application Web**. Créez-le, puis modifiez-le et ajoutez l'URI de redirection autorisé `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (en remplaçant par le nouvel ID client).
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

Essayez d'abord **sans** l'ID client ni le secret : le plan échoue avec l'erreur *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — ainsi que le contrôle associé pour une identité autorisée. Renseignez-les ensuite et effectuez un **Update**. Comptez environ 5 à 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-17}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Ouvrez `https://$HOST/` dans un navigateur connecté en tant qu'utilisateur autorisé : après la connexion, vous accédez à Forgejo. Un utilisateur ne figurant pas sur la liste voit s'afficher une page d'accès refusé par IAP.

#### Pour aller plus loin {#explore-further-17}

- Avec IAP activé, `git clone` en HTTPS depuis votre poste de travail est également redirigé vers la connexion Google — git en ligne de commande ne peut pas l'utiliser. IAP convient à un Forgejo utilisé exclusivement via le navigateur.
- Essayez `enable_cdn = true` avec IAP activé : le plan échoue — *"Cloud CDN and IAP cannot be enabled together."*

#### À surveiller {#watch-out-for-17}

- IAP protège uniquement le chemin de la **Gateway**. Lorsque la Gateway est active, un service `LoadBalancer` est créé en tant que `ClusterIP`, il n'y a donc pas de deuxième adresse (voir le lab 19 *Pour aller plus loin*) ; `service_type = "NodePort"` n'est pas converti et ne se trouve pas derrière IAP — ne les combinez pas.
- Le rôle d'accès IAP est accordé au niveau du **projet**, il donne donc également accès aux autres applications protégées par IAP dans le même projet aux mêmes personnes.
- Une liste d'autorisation vide est refusée au moment du plan plutôt que de bloquer l'accès à tout le monde.

#### Rétablir {#revert-17}

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` vers `https://$HOST/api/healthz` renvoie à nouveau le code 200. Supprimez le client OAuth dans la console si vous n'en avez plus l'utilité.

---


---

### Lab 21 — Cloud Armor et CDN (Groupe 21) {#lab-21--cloud-armor--cdn-group-21}

> **Objectif :** Placer un WAF Cloud Armor en amont de l'application pour bloquer les attaques courantes et limiter le débit des clients, et observer précisément le rôle de `enable_cdn` sur GKE.

**Vous allez :** activer Cloud Armor (ce qui active la Gateway avec un certificat `nip.io` même sans le lab 19) · trouver la règle associée au service backend de la Gateway · observer les sondes SQLi/XSS passer du code 200 au code 403 · activer le CDN hors bande.
**Durée :** 35 min (propagation des règles ~5–10 min) · **Coût :** une politique Cloud Armor (frais mensuels + par règle) et l'équilibreur de charge global · **Prérequis / configuration externe :** aucun.

#### Paramètres de ce groupe {#settings-in-this-group-18}

| Variable | Valeur par défaut | Modifiable sans recréation | Ce qu'elle fait |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **Non** | Crée la politique `<SERVICE>-waf-policy` (SQLi, XSS, LFI, RCE aux priorités 1000–1003 ; blocage basé sur le débit à 500 req/min par IP à la priorité 2000 ; autorisation par défaut) et l'associe via `GCPBackendPolicy`. Active la Gateway. Nécessite `service_type = "LoadBalancer"` ou `enable_custom_domain` (vérification au moment du plan). |
| `admin_ip_ranges` | `[]` | Oui | Plages CIDR d'administration. IP autorisées pour un accès privilégié. (par ex., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Oui | **Non appliqué.** Lorsque Armor est activé, le module crée et associe toujours sa propre `<SERVICE>-waf-policy` ; lorsque Armor est désactivé, aucune politique n'est associée. |
| `enable_cdn` | `false` | Oui | Définir à true pour activer Cloud CDN via GCPBackendPolicy afin d'accélérer la diffusion de contenu à l'échelle mondiale. Configure automatiquement l'API Gateway avec les paramètres CDN. (par ex., false) |

#### Étape 1 — Configurer {#step-1--configure-17}

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Étape 2 — Appliquer {#step-2--apply-17}

**Update** (avertissement : `enable_cloud_armor` ne peut pas être modifié sans recréation). La Gateway du socle est réutilisée ; la politique est créée et associée à son service backend. Environ 10 minutes.

#### Étape 3 — Vérifier {#step-3--verify-18}

*Vérifié sur `App_GKE`*, qui appelle le même code de socle ; cette étape n'a pas été réexécutée sur ce module.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/healthz"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/api/healthz?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/api/healthz?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Activez vous-même le CDN (le module ne le peut pas), puis confirmez :

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Pour aller plus loin {#explore-further-18}

- Envoyez 600 requêtes en moins d'une minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/healthz"; done | sort | uniq -c`) — dès que la règle de limitation de débit se déclenche, les réponses passent au code `429`.
- Ajoutez votre propre IP publique (`curl -s https://ifconfig.me`) en tant que `admin_ip_ranges = ["<your-ip>/32"]` ; la sonde XSS renvoie alors le code 200, car la priorité 100 vous autorise avant les règles du WAF.

#### À surveiller {#watch-out-for-18}

- Les règles mettent **5 à 10 minutes** à se propager ; un code 200 immédiat sur une sonde d'attaque ne signifie pas un échec.
- `cloud_armor_policy_name` ne sélectionne pas de politique — seule la politique propre du module est toujours associée.
- Armor protège uniquement la Gateway. Une IP L4 externe restante sur le service (lab 19 *Pour aller plus loin*) n'est pas protégée.
- Un paramètre CDN ajouté hors bande est géré par le contrôleur de Gateway de GKE, qui peut le réinitialiser lors de sa réconciliation — revérifiez `enableCDN` après des mises à jour ultérieures.

#### Rétablir {#revert-18}

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

La politique est détachée et supprimée ; la Gateway reste active, car `enable_custom_domain = true` fait partie du socle.

Un push git constitue un gros `POST` ; si les pushs commencent à échouer avec l'erreur `403` alors que le WAF est actif, consultez le champ `enforcedSecurityPolicy` du journal de l'équilibreur de charge (tâche 4) pour identifier la règle qui a correspondu. Non testé ici.

---

### Lab 22 — VPC Service Controls et journalisation d'audit (Groupe 22) {#lab-22--vpc-service-controls--audit-logging-group-22}

> **Objectif :** Activer les journaux d'audit Cloud détaillés pour le projet et comprendre comment le module déploie — ou refuse honnêtement de déployer — un périmètre VPC Service Controls.

**Vous allez :** activer les journaux d'audit d'accès aux données et les consulter · demander un périmètre VPC-SC en mode simulation (dry-run) et lire le rapport du module indiquant s'il a été créé.
**Temps :** 15 min · **Coût :** volume Cloud Logging accru · **Prérequis / configuration externe :** **[Configuration externe requise pour VPC-SC]** le projet doit appartenir à une **organisation**, l'opérateur du déploiement a besoin du rôle d'administrateur Access Context Manager au niveau de l'organisation, `admin_ip_ranges` ne doit pas être vide, et un projet imbriqué dans un dossier requiert `organization_id`. Dans un projet géré par RAD, les champs VPC-SC sont masqués. L'audit logging ne nécessite rien en externe.

#### Paramètres de ce groupe {#settings-in-this-group-19}

| Variable | Valeur par défaut | Modifiable en toute sécurité | Fonction |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Oui | Crée un périmètre standard avec des niveaux d'accès pour le VPC, les IP d'administration, IAP et CI/CD. Ignore l'action avec un avertissement (et signale `vpc_sc_enabled = false`) lorsqu'aucune organisation n'est trouvée, que `admin_ip_ranges` est vide ou que l'opérateur du déploiement n'a pas les permissions nécessaires. |
| `vpc_cidr_ranges` | `[]` | Oui | CIDR VPC pour le niveau d'accès réseau ; vide = découvert (valeur de repli `10.0.0.0/8`). |
| `vpc_sc_dry_run` | `true` | Oui | Journalise les violations sans bloquer. Conservez `true` tant que les journaux ne contiennent pas d'anomalies. |
| `organization_id` | `""` | Oui | Nécessaire pour les projets imbriqués dans un dossier ; découvert automatiquement sinon. |
| `enable_audit_logging` | `false` | **Non** | Active les journaux d'audit Cloud détaillés pour tous les services GCP pris en charge dans le projet. Capture les événements DATA_READ, DATA_WRITE et ADMIN_READ en plus de l'événement par défaut ADMIN_WRITE. Recommandé pour les environnements soumis à des exigences de conformité. Augmente le volume des journaux et les coûts de stockage Cloud Logging associés. |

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

*Vérifié sur `App_GKE`*, qui fait appel au même code de socle ; cette étape n'a pas été réexécutée sur ce module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/api/healthz" >/dev/null   # generate traffic, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

Si vous avez également demandé le VPC-SC, le journal du déploiement contient un avertissement lorsque le périmètre est ignoré, et les sorties de la plateforme indiquent `vpc_sc_enabled = false` sans nom de périmètre : le module indique ce qui s'est réellement produit plutôt que ce que vous avez demandé. Où il est créé : `gcloud access-context-manager perimeters list --policy=<policy-id>` et les violations en mode simulation (dry-run) sous `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Pour aller plus loin {#explore-further-19}

- Dans **IAM et administration → Journaux d'audit**, consultez les cases à cocher par service configurées par le module.
- Avec un périmètre en mode simulation (dry-run), examinez une journée de journaux de violation avant de configurer `vpc_sc_dry_run = false`.

#### Points de vigilance {#watch-out-for-19}

- Les configurations d'audit sont **globales au projet** : elles affectent la journalisation (et le coût) de chaque service du projet, et une autre application qui les gère également peut les écraser ou les supprimer.
- Appliquer VPC-SC sans examiner les journaux du mode simulation (dry-run) peut interrompre simultanément la récupération d'images, le proxy Cloud SQL et les lectures Secret Manager.

#### Rétablir {#revert-19}

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Tâche 3 — Exploiter et maintenir en conditions opérationnelles (Jour 2) [Manuel] {#task-3--operate--keep-it-running-day-2-manual}

1. **Inspecter la charge de travail** — contrôleur, pods, autoscaler, budget de perturbation et volumes :

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Mettre à l'échelle** en modifiant `min_instance_count` / `max_instance_count` et en cliquant sur **Update** sur la page de détails du déploiement — le module gère la spécification de la charge de travail et le HPA, de sorte que la mise à l'échelle est une modification de configuration, et non un `kubectl scale` manuel (une modification manuelle est écrasée par le HPA ou le prochain apply). Le HPA ne réduit jamais la taille en dessous de 1 réplica, donc `min_instance_count = 0` ne met pas l'application en veille ; pour libérer de la capacité de cluster sur un projet de lab, supprimez le déploiement lorsque vous avez terminé (Tâche 6).

3. **Mettre à jour la version de l'application** en modifiant `application_version` via **Update** sur la page de détails du déploiement ; une nouvelle image est construite et les pods sont remplacés (Recreate tant que NFS est monté, attendez-vous donc à une brève interruption).

4. **Redémarrer les pods** pour prendre en compte les secrets renouvelés ou une image redéployée :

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

6. **Relancer un job de configuration de base de données** (par exemple après un changement de mot de passe manuel) en le recréant à partir de sa définition :

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspecter la base de données** — l'instance partagée utilise une adresse IP privée, utilisez donc **Cloud SQL → votre instance → Cloud SQL Studio** : connectez-vous à la base de données `$SERVICE` en tant qu'utilisateur `$SERVICE` avec le mot de passe indiqué dans `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`. Vérifiez l'instance elle-même avec :

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Tâche 4 — Observer : Journaux et surveillance [Manuel] {#task-4--observe-logging--monitoring-manual}

1. **Journaux** — depuis `kubectl` ou l'explorateur de journaux (Logs Explorer) :

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Forgejo's router and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Filtre de l'explorateur de journaux (remplacez l'espace de noms) :

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Ajoutez `resource.labels.container_name="forgejo"` pour l'application seule, ou `severity>=ERROR` pour les échecs.

2. **Surveillance** — avec `support_users` activé (Lab 2), ouvrez **Monitoring → Dashboards → forgejo - GKE Dashboard**, et examinez **Alerting → Policies** (utilisation du processeur et de la mémoire, ainsi que votre alerte du Lab 10) et **Uptime checks** (Lab 10). La page **Kubernetes Engine → Workloads** affiche le processeur, la mémoire et le nombre de redémarrages par pod.

3. **Vue de l'équilibreur de charge** — une fois la passerelle (Gateway) active (Labs 19–21), **Network services → Load balancing** affiche le taux de requête, la latence et l'état des serveurs principaux (backend), et les décisions de Cloud Armor apparaissent dans les journaux de requêtes de l'équilibreur de charge (`resource.type="http_load_balancer"`, champ `jsonPayload.enforcedSecurityPolicy`).

---

## Tâche 5 — Dépanner et déboguer [Manuel] {#task-5--troubleshoot--debug-manual}

Techniques durables, ainsi que les types de pannes observés lors du test de ce module groupe par groupe sur un projet en direct.

- **L'apply a réussi mais il n'y a pas de charge de travail (pas d'espace de noms, pas de pods).** Le module découvre le cluster et lit son état en empruntant l'identité (impersonation) de `resource_creator_identity` ; si cet emprunt d'identité est refusé, la lecture de l'état échoue. Les versions antérieures considéraient cela comme « aucun cluster » et ignoraient toutes les ressources Kubernetes tout en signalant un succès. Le module **provoque désormais l'échec du plan** avec le message *"Cluster '…' was discovered … but its status could not be read"* (Le cluster '...' a été découvert... mais son état n'a pas pu être lu) et la commande `gcloud … --impersonate-service-account` exacte pour le reproduire. Corrigez l'autorisation d'emprunt d'identité ou (en dehors de la plateforme) utilisez l'identité de l'appelant.
- **Pod non Ready / CrashLoopBackOff :** inspectez les événements et les journaux :

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` avec `reason: Error` correspond à une **interruption par la sonde**, et non à une saturation de la mémoire (out-of-memory, qui signale `OOMKilled`). Vérifiez que le chemin de la sonde renvoie un code littéral 200 au niveau du pod (Tâche 2, étape 1).
- **Forgejo ne parvient pas à joindre sa base de données** (le journal indique une erreur de connexion après `Forgejo DB wired`) : vérifiez que le sidecar `cloud-sql-proxy` est en cours d'exécution (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), que les jobs `db-create`/`db-init` ont réussi et que `$PREFIX-secrets` existe. Si la segmentation réseau est activée (Lab 6), vérifiez la règle Cloud SQL de la NetworkPolicy. Une rotation de mot de passe redémarre les pods d'elle-même ; si son journal indique `ERROR` pour le redémarrage, redémarrez-les vous-même (Lab 16).
- **Le job d'initialisation a échoué ou ne s'est jamais exécuté :** `kubectl get jobs -n "$NS"` et `kubectl logs -n "$NS" job/<name> --all-containers`. Un job qui atteint `job_active_deadline_seconds` signale `DeadlineExceeded` — sur un cluster Autopilot à froid, le provisionnement des nœuds est décompté du budget. Une chaîne de dépendance de plus de quatre niveaux provoque l'échec du plan plutôt que de s'exécuter silencieusement sans effet.
- **Pod en attente (Pending) :** les événements `kubectl describe pod` indiquent la raison — `exceeded quota` (une ResourceQuota créée en dehors de ce module), `Insufficient cpu/memory` pendant qu'Autopilot ajoute un nœud (veuillez patienter) ou `FailedScaleUp` (quota de processeur du projet — réduisez la taille des autres applications). Un PVC `Pending` sur SSD signifie souvent que le quota régional `SSD_TOTAL_GB` est épuisé ; utilisez `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **Pas d'IP externe / `<pending>` :** `kubectl describe svc "$SERVICE" -n "$NS"` ; un quota d'adresses (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) est épuisé — libérez les adresses inutilisées (`gcloud compute addresses list --filter="status=RESERVED"`).
- **La passerelle (Gateway) renvoie 503 / 404 / pas de TLS :** attendez 5 à 15 minutes après `PROGRAMMED` et jusqu'à une heure pour le certificat. Si le problème persiste, testez le chemin de santé au niveau du pod — la vérification de santé de la passerelle nécessite un code HTTP littéral `200`, tandis que kubelet accepte les redirections. `gcloud compute backend-services get-health` affichant `EMPTY` n'apporte pas d'informations utiles ; fiez-vous à la réponse HTTP passant par l'équilibreur de charge.
- **Un paramètre a été appliqué mais rien n'a changé :** consultez la section *Points de vigilance* du lab — `service_annotations`/`service_labels` (valables uniquement lors de la création), `container_resources` (non utilisé par ce module), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, les paramètres de rétention du registre (sans effet sur un socle) et les clés d'objet mal orthographiées (ignorées silencieusement).
- **La mise à jour du StatefulSet échoue avec l'erreur "Missing Resource Identity After Update" :** un bug du fournisseur. Réexécutez **Update** sans modifier les paramètres ; lors des tests, la deuxième exécution a fonctionné dans les deux cas.
- **Échec de la construction ou de la mise en miroir de l'image :** consultez **Cloud Build → History** ; la charge de travail conserve sa version d'image précédente.
- **Erreurs 403 / de permission de l'application :** le pod s'exécute avec le compte de service Kubernetes (SA) lié par Workload Identity à `gke-sa-<PREFIX>` ; chaque secret lu par l'application doit accorder à ce SA `secretAccessor` (le module s'en charge pour les secrets qu'il connaît — vérifiez avec `gcloud secrets get-iam-policy`).

Consultez la section *Pièges de configuration* du guide de configuration pour connaître les spécificités liées à certains paramètres.

---

## Tâche 6 — Démanteler [Automatisé] {#task-6--tear-down-automated}

Sur la page **Deployments**, ouvrez le déploiement et cliquez sur l'icône **Trash** (**Delete**). La suppression exécute `terraform destroy` et est irréversible (l'enregistrement du déploiement est conservé dans l'historique). Si un déploiement est bloqué et que la plateforme RAD ne peut plus le gérer (par exemple après des modifications manuelles qui entrent en conflit avec l'état Terraform), utilisez plutôt **Purge** (depuis la même boîte de dialogue **Delete**) — cela supprime le déploiement des registres de RAD **sans** détruire les ressources cloud (cela fait oublier le déploiement à RAD). Cela supprime tout ce que le module a créé — la charge de travail Kubernetes
et l'espace de noms, la base de données et l'utilisateur, les secrets Secret Manager, les buckets GCS,
les jobs Kubernetes, la passerelle et les adresses IP statiques, la règle Cloud Armor et les objets de surveillance. Les ressources appartenant à **Services_GCP**
(le VPC, le cluster GKE, le serveur Cloud SQL partagé, le serveur NFS, le registre) sont gérées séparément et ne sont
pas supprimées ici.

**Ce que les labs de fonctionnalités laissent derrière eux — supprimez-les vous-même :**

| Laissé par | Quoi | Comment le supprimer |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (créé en dehors du module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (et leurs disques) si vous avez restauré l'état du StatefulSet avant la suppression | `kubectl get pvc -A \| grep "$SERVICE"` ; supprimez-les, puis vérifiez `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Jobs manuels (`lab-cron-manual`, `lab-export-now`) | Supprimés avec l'espace de noms ; supprimez-les plus tôt avec `kubectl delete job … -n "$NS"` |
| Lab 14 | Trousseau KMS et `storage-key` (GCP ne supprime jamais les clés) | Rien à faire ; les clés désactivées/inutilisées coûtent peu. Détruisez les versions de clés dans **Security → Key Management** si nécessaire |
| Lab 18 | Votre bucket SQL étagé | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | Enregistrements DNS `A` pour votre propre domaine | Supprimez-les auprès de votre fournisseur DNS |
| Lab 20 | Client OAuth et écran de consentement | **APIs & Services → Credentials** |
| Lab 21 | CDN activé hors bande | Supprimé avec le service backend lorsque la passerelle est supprimée |
| Lab 12 | Attestateur Binary Authorization, note et clé de signature ; politique de projet | Partagé avec d'autres applications — à conserver sauf si le projet vous appartient exclusivement |

Après la suppression, confirmez :

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

Une adresse IP statique ou une adresse VPC peut prendre 20 à 30 minutes pour être libérée après la suppression de son équilibreur de charge ; si une suppression échoue sur une adresse encore utilisée, patientez et réessayez.

---

### Notes spécifiques à Forgejo pour les tâches 3 à 6 {#forgejo-specific-notes-for-tasks-36}

- **Mises à niveau.** Définissez `application_version` sur un tag Forgejo plus récent (Lab 3) ; Forgejo migre son
  schéma au démarrage. Sauvegardez d'abord la base de données (Lab 17) **ainsi que** le partage — les migrations ne vont
  que de l'avant. Avec NFS monté, le déploiement utilise la stratégie **Recreate**, attendez-vous donc à une courte interruption.
- **Les URL de clonage affichent `localhost` ou le mauvais hôte.** Lisez la ligne de journal `Forgejo public URL`. Le
  point d'entrée remplace uniquement la valeur par défaut `localhost` ; un paramètre `public_domain`/`public_url` explicite (Lab 6)
  l'emporte sur l'URL du service.
- **Un dépôt apparaît dans l'interface utilisateur mais son contenu est manquant.** La base de données et le partage sont désynchronisés — une restauration de base de données sans le partage correspondant, ou un pod qui s'est exécuté sans le montage NFS.
  Vérifiez `grep "^ROOT " /data/gitea/conf/app.ini` et `df -h /mnt/nfs` dans le pod (Tâche 2).
- **Un deuxième pod échoue ou les files d'attente se bloquent.** Deux pods partagent les files d'attente LevelDB sur NFS (Lab 4). Conservez un seul
  réplica, ou déplacez les files d'attente vers Redis (Lab 15).
- **Erreur 503 de la passerelle alors que le pod est Ready.** Testez `/api/healthz` au niveau du pod (`kubectl port-forward`,
  Tâche 2). Si quelqu'un a pointé `liveness_probe.path` vers une page qui redirige, le kubelet transmet la requête mais
  pas la passerelle.
- **Le clonage SSH ne fonctionne pas.** Seul le protocole HTTP(S) est exposé ; utilisez des remotes HTTPS.
- **Ne faites jamais pivoter `SECRET_KEY` ou `INTERNAL_TOKEN`.** Forgejo chiffre les secrets stockés avec le premier
  et signe les appels internes avec le second.
- **Démontage.** La suppression du déploiement supprime la base de données Forgejo, les secrets et l'espace de noms ;
  les dépôts situés sur le partage NFS disparaissent avec le répertoire de partage de l'application. Exportez la base de données et copiez
  d'abord le partage si vous en avez besoin.


## Annexe — Variables de câblage de la plateforme du groupe 0 {#appendix--group-0-platform-wiring-variables}

Celles-ci ne sont jamais affichées sur le formulaire ; la plateforme les définit.

| Variable | Valeur par défaut | Modifiable en toute sécurité | Ce qu'elle fait |
|---|---|---|---|
| `module_description` | voir `variables.tf` | **Non** | Décrit l'objectif du module. Utilisé pour la documentation et l'affichage dans l'interface utilisateur. Ne pas modifier sauf en cas de personnalisation du module. (par ex., "Forgejo : Déployer le service Git auto-hébergé Forgejo sur Google Kubernetes Engine avec PostgreSQL géré et stockage NFS persistant.") |
| `module_documentation` | voir `variables.tf` | **Non** | URL menant à la documentation externe pour ce module. Affichée dans l'interface utilisateur de la plateforme comme référence d'aide. Métadonnées uniquement. (par ex., 'https://docs.radmodules.dev/docs/modules/Forgejo_GKE') |
| `module_dependency` | `["Services_GCP"]` | **Non** | Liste les autres modules de la plateforme qui doivent être déployés avant celui-ci. Utilisé par la plateforme pour imposer l'ordre de déploiement. Métadonnées uniquement. (par ex., ['Services_GCP']) |
| `requires_services` | voir `variables.tf` | **Non** | Carte explicite des ressources approvisionnées par Services_GCP dont ce module a besoin, indépendamment des valeurs par défaut actuelles des variables propres à Services_GCP. La plateforme lit cette carte (et non module_services, qui est une liste lisible par l'homme pour l'interface de confirmation de déploiement) pour décider quels basculements create_* de Services_GCP doivent être activés lors de l'approvisionnement automatique ou de la mise à jour du déploiement Services_GCP partagé pour le projet de destination. Les clés reflètent les noms des variables booléennes de Services_GCP 1:1. create_redis et create_filestore_nfs doivent rester à false pour le chemin de déploiement automatisé : la machine virtuelle NFS+Redis Compute Engine gratuite (create_network_filesystem) est ce que chaque déploiement automatisé obtient ; passer à Cloud Memorystore/Filestore géré est une optimisation manuelle post-déploiement, et non quelque chose qu'une chaîne de dépendances automatisée doit demander de son propre chef. |
| `module_services` | voir `variables.tf` | **Non** | Liste les services GCP activés ou consommés par ce module. Utilisé pour la documentation et la visibilité des services de la plateforme. Métadonnées uniquement. (par ex., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **Non** | Nombre de crédits de plateforme consommés lors du déploiement de ce module. Utilisé par le système de facturation de la plateforme. Métadonnées uniquement. (par ex., 100) |
| `require_credit_purchases` | `false` | **Non** | Impose une vérification du solde de crédits avant le déploiement. Si la valeur est true, les utilisateurs doivent disposer de suffisamment de crédits pour déployer ce module. Métadonnées uniquement. |
| `enable_purge` | `true` | **Non** | N'a aucun effet. La destruction d'un déploiement supprime toujours ses ressources, y compris la base de données et les fichiers. Effectuez d'abord une sauvegarde. |
| `public_access` | `true` | **Non** | Détermine si ce module est visible par tous les utilisateurs de la plateforme. Définissez sur true pour qu'il soit répertorié publiquement dans le catalogue ; false le restreint aux seuls utilisateurs autorisés. Métadonnées uniquement. |
| `require_services_gcp_module` | `true` | **Non** | Impose que le module Services_GCP soit déployé avant ce module. Lorsque la valeur est true, le déploiement échoue au moment de la planification avec une erreur claire si aucun réseau VPC géré par Services_GCP n'est détecté dans le projet. Définissez sur false pour autoriser un déploiement autonome avec des ressources prérequises intégrées. |
| `shared_users` | `[]` | **Non** | Liste des utilisateurs qui peuvent afficher et déployer ce module quel que soit le paramètre public_access. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Métadonnées uniquement. |
| `technical_support_users` | `[]` | **Non** | Liste des utilisateurs chargés de fournir un support technique pour ce module. Saisissez une ou plusieurs adresses e-mail d'utilisateurs. Le portail de déploiement achemine les demandes de support pour ce module vers ces utilisateurs. Métadonnées uniquement. |
| `resource_creator_identity` | voir `variables.tf` | Oui | Adresse e-mail du compte de service utilisé par Terraform pour créer et gérer les ressources dans le projet de destination. Nécessite le rôle Editor et les quelques rôles d'administration que le script de préparation de RAD accorde dans le projet cible ; Owner n'est pas nécessaire. Remplacez cette valeur par un compte de service propre au projet pour les déploiements en production. (par ex. 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `application_description` | `"Forgejo on GKE Autopilot"` | Oui | Brève description de l'application. Cette variable est présente pour des raisons de compatibilité d'interface mais n'est pas transmise à App_GKE — la variable `description` contrôle le champ de description de l'application et a la priorité sur le site d'appel de App_GKE. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_resources` | voir `variables.tf` | Oui | Limites de ressources du conteneur. Spécifiez le processeur (par ex., '1000m' pour 1 CPU) et la mémoire (par ex., '512Mi', '2Gi'). Exemple : &#123; cpu_limit = "value", memory_limit = "value", cpu_request = null, mem_request = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `container_build_config` | voir `variables.tf` | Oui | Configuration de build de conteneur personnalisée. Requise lorsque container_image_source='custom'. Fournissez le chemin ou le contenu du Dockerfile, le contexte de build et des arguments de build facultatifs. Exemple : &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;, artifact_repo_name = null, artifact_repo_name = null, artifact_repo_name = null }, artifact_repo_name = null }. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `network_name` | `""` | Oui | Nom du réseau VPC à utiliser pour ce déploiement. Laissez vide pour découvrir automatiquement un unique réseau géré par Services_GCP. Obligatoire lorsqu'il existe plus d'un réseau géré par Services_GCP dans le projet. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_multi_cluster_service` | `false` | Oui | Active les services multi-clusters (MCS) en créant un ServiceExport pour l'application. Permet au service d'être consommé depuis d'autres clusters GKE du même parc (fleet). Nécessite l'activation de la fonctionnalité GKE Hub Multi-Cluster Services sur le cluster. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `gke_cluster_selection_mode` | `"primary"` | Oui | Sélection du cluster. Stratégie de choix du cluster cible. (par ex., 'explicit', 'round-robin' ou 'primary') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `enable_resource_quota` | `false` | Oui | Crée un ResourceQuota Kubernetes dans l'espace de noms de l'application, limitant le nombre total de processeurs, de mémoire et d'objets que l'application peut consommer. Empêche une seule charge de travail de monopoliser les ressources du cluster dans les environnements partagés. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_requests` | `""` | Oui | Requêtes de processeur totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de processeur. Utilisé uniquement lorsque enable_resource_quota est à true. Accepte la notation de quantité de processeur Kubernetes. (par ex., '4', '4000m') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_cpu_limits` | `""` | Oui | Limites de processeur totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limite de processeur. Utilisé uniquement lorsque enable_resource_quota est à true. Doit être supérieur ou égal à quota_cpu_requests. (par ex., '8', '8000m') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_requests` | `""` | Oui | Requêtes de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de requêtes de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Accepte la notation de quantité de mémoire Kubernetes. (par ex., '4Gi', '8192Mi') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_memory_limits` | `""` | Oui | Limites de mémoire totales autorisées sur l'ensemble des pods de l'espace de noms. Laissez vide pour ne pas appliquer de quota de limite de mémoire. Utilisé uniquement lorsque enable_resource_quota est à true. Doit être supérieur ou égal à quota_memory_requests. (par ex., '8Gi', '16384Mi') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pods` | `""` | Oui | Nombre maximal de pods autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de pods. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex., '20') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_services` | `""` | Oui | Nombre maximal de Services Kubernetes autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de services. Utilisé uniquement lorsque enable_resource_quota est à true. (par ex., '10') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `quota_max_pvcs` | `""` | Oui | Nombre maximal de PersistentVolumeClaims autorisés dans l'espace de noms. Laissez vide pour ne pas appliquer de quota de nombre de PVC. Utilisé uniquement lorsque enable_resource_quota est à true et que workload_type est défini sur 'StatefulSet'. (par ex., '5') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **Non** | Plage CIDR pour le sous-réseau GKE intégré créé lorsqu'un VPC Services_GCP existe mais qu'aucun cluster GKE n'est présent. Ne doit pas chevaucher d'autres sous-réseaux du VPC. Chaque déploiement App_GKE partageant le même VPC doit utiliser un CIDR distinct. (par ex., '10.201.0.0/24') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_database_name` | `"gkeappdb"` | Oui | Nom de la base de données à créer au sein de l'instance Cloud SQL. Injecté dans l'application en tant que variable d'environnement DB_NAME. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'app_db', 'crm_production') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS la base de données. Les deux socles dérivent le nom réel de la base de données à partir du NOM DU SERVICE uniquement (database_name_full, avec les tirets remplacés par des traits de soulignement), de sorte que la base de données porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucune base de données et ne renomme rien. |
| `application_database_user` | `"gkeappuser"` | Oui | Nom d'utilisateur de l'utilisateur de base de données créé pour l'application. Injecté dans l'application en tant que variable d'environnement DB_USER. Utilisé uniquement lorsque database_type n'est pas 'NONE'. (par ex., 'app_user', 'crm_svc') Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. REMARQUE : cette valeur ne nomme PAS l'utilisateur de la base de données. Les deux socles dérivent l'utilisateur réel à partir du NOM DU SERVICE uniquement (database_user_full, avec les tirets remplacés par des traits de soulignement), de sorte que l'utilisateur porte toujours le nom du déploiement et jamais celui de cette variable. Conservée pour des raisons de compatibilité et INERTE : sa modification ne crée aucun utilisateur et ne renomme rien. |
| `backup_file` | `"backup.sql"` | Oui | Nom du fichier à importer, dans le bucket de sauvegardes. Lu uniquement lorsque `enable_backup_import = true`. |
| `explicit_secret_values` | `{}` | Oui | Valeurs sensibles brutes à injecter directement dans les secrets Kubernetes, en contournant les lectures de sources de données Secret Manager. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `scripts_dir` | `""` | Oui | Chemin d'accès au répertoire contenant les scripts d'initialisation et utilitaires. Par défaut, utilise le répertoire de scripts intégré au module lorsqu'il est laissé vide. À remplacer en cas de fourniture de scripts personnalisés depuis un module wrapper. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `application_module` | `""` | Oui | Sélectionnez un module d'application préconfiguré pour une configuration automatique. Laissez vide ou à null pour une configuration manuelle. Lors de l'utilisation d'un module, l'image de conteneur, le port, le type de base de données, les limites de ressources et d'autres paramètres sont configurés automatiquement. Vous pouvez toujours remplacer n'importe quelle valeur de module en définissant explicitement la variable correspondante. Non référencée — la modification de cette variable n'a aucun effet sur le déploiement dans ce module d'application. |
| `db_password_env_var_name` | `""` | Oui | Nom de variable d'environnement supplémentaire transportant le mot de passe de la base de données. |
| `impersonation_service_account` | `""` | Oui | Adresse e-mail du compte de service dont il faut emprunter l'identité lors de l'appel des API GCP depuis des scripts shell (scripts de découverte, mise en miroir d'images, configuration NFS, etc.). Requise pour les déploiements inter-projets où l'exécutant Terraform ne dispose pas de permissions directes sur le projet. Laissez vide pour utiliser les propres identifiants de l'exécutant. (par ex., 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Oui | Nombre maximal de secondes pendant lesquelles un déploiement attend que le job de configuration de la base de données (db-create) se termine avant d'avorter, afin qu'un job bloqué fasse échouer rapidement l'apply au lieu de rester suspendu jusqu'à l'expiration du délai d'attente global du build. Définissez cette valeur au moins sur la durée d'exécution propre au job plus une marge. |
| `nfs_volume_name` | `"nfs-data-volume"` | Oui | Nom du volume Kubernetes pour le montage. |
| `prereq_subnet_cidr_override` | `""` | **Non** | Remplacement de sous-réseau VPC intégré. Intégré uniquement. |
| `extra_service_ports` | `[]` | Oui | Ports supplémentaires à exposer sur le Service Kubernetes, pour une charge de travail qui utilise plusieurs protocoles sur le même pod. Reflète la variable App_GKE pour satisfaire aux vérifications de convention ; déclaré mais NON transmis par ce module, sa modification n'a donc aucun effet ici. Par défaut, une liste vide, ce qui restitue exactement le Service que ce module restituait auparavant. |
| `prereq_gke_master_cidr_override` | `""` | **Non** | `/28` du plan de contrôle du cluster intégré. Intégré uniquement. |
| `job_active_deadline_seconds` | `3600` | Oui | Budget de temps (murs) pour un job Kubernetes, mesuré à partir de la CRÉATION DU JOB - et non à partir du démarrage du pod. Sur Autopilot, cette distinction a son importance : le cluster passe à zéro, de sorte que le premier job après une période d'inactivité attend qu'un nœud soit approvisionné, et cette attente est déduite de ce budget avant qu'aucun travail ne commence. C'est également un budget unique partagé entre toutes les tentatives de backoff_limit. Déclaré ici pour refléter le socle ; main.tf ne le transmet pas, la valeur par défaut propre à App_GKE s'applique donc - le même modèle inerte que job_execution_wait_timeout. |

## Résumé {#summary}

| Partie | Ce que vous avez fait |
|---|---|
| Lab 2 — Deployment Identity | Acheminer les alertes de surveillance vers les destinataires et appliquer des libellés d'attribution des coûts sur chaque ressource, puis consulter le tableau de bord et les alertes générées |
| Lab 3 — Application Identity | Choisir la version de Forgejo avec `application_version`, voir quels champs de nommage ne modifient rien et quels champs d'identité sont immuables |
| Lab 4 — Runtime & Scaling | Dimensionner et mettre à l'échelle la charge de travail avec le HPA, choisir entre VPA et HPA, et comprendre quels paramètres de runtime ne prennent effet qu'à la création |
| Lab 5 — Environment Variables & Secrets | Injecter une configuration en clair et des secrets Secret Manager dans le pod, et observer la conversion automatique des valeurs au format d'identifiants en un Secret Kubernetes |
| Lab 6 — GKE Backend Config | Configurer le Service Kubernetes (ports, affinité), la stratégie de déploiement et le délai de grâce, puis verrouiller l'espace de noms avec une NetworkPolicy sans interrompre le trafic |
| Lab 7 — StatefulSet / PVC | Convertir la charge de travail en StatefulSet avec un disque persistant par pod et **prouver** la persistance grâce à un cycle écriture-redémarrage-lecture |
| Lab 9 — Reliability | Maintenir l'application disponible pendant les mises à niveau des nœuds grâce à un PodDisruptionBudget et répartir les réplicas entre les zones |
| Lab 10 — Observability | Ajuster les sondes de démarrage, de vivacité et de disponibilité (readiness) (qui pilotent également la vérification de santé de la Gateway), et ajouter un test de disponibilité et une alerte personnalisée |
| Lab 11 — Workload Automation | Exécuter des jobs d'initialisation ordonnés, un CronJob planifié et un service complémentaire que l'application atteint via une URL injectée |
| Lab 12 — CI/CD | Signer l'image pour Binary Authorization et lire la politique ; étudier le déclencheur Cloud Build piloté par GitHub et le pipeline Cloud Deploy |
| Lab 13 — NFS Storage | Prouver que les dépôts git situés sur le partage NFS survivent au remplacement d'un pod, et constater que la VM NFS fournit également Redis |
| Lab 14 — Cloud Storage | Provisionner un bucket, le monter dans le pod avec GCS Fuse, y écrire en tant qu'utilisateur non root de l'application et le chiffrer avec une CMEK |
| Lab 15 — Redis Cache | Voir quelles variables Redis le module injecte (Forgejo n'est pas configuré pour les utiliser) et comment un mot de passe les modifie |
| Lab 16 — Database Configuration | Faire un alias des variables de connexion à la base de données pour les applications aux noms non standard et exécuter une véritable rotation de mot de passe |
| Lab 17 — Backup & Maintenance | Planifier le CronJob d'export de la base de données, exécuter une sauvegarde à la demande, identifier le fichier lu lors d'une restauration et comprendre pourquoi les dépôts ont besoin de leur propre sauvegarde |
| Lab 18 — Custom SQL Scripts | Exécuter vos propres scripts SQL ordonnés depuis un bucket GCS vers la base de données de l'application |
| Lab 19 — Access & Networking | Inspecter la Gateway, le certificat `nip.io` et la vérification de santé que le socle exécute déjà, déplacer Forgejo vers votre propre domaine et contrôler son IP statique |
| Lab 20 — Identity-Aware Proxy | Exiger une connexion Google en amont de l'application avec IAP |
| Lab 21 — Cloud Armor & CDN | Associer un WAF Cloud Armor qui bloque les attaques SQLi/XSS et limite le taux de requêtes, et voir ce que fait et ne fait pas `enable_cdn` |
| Lab 22 — VPC Service Controls & Audit Logging | Activer l'audit logging du projet ; étudier un périmètre VPC Service Controls en mode simulation (dry-run) |
